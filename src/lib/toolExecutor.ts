/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ToolOriginCategory } from "@/components/McpPermissionDialog";
import type { ChatSession, KnowledgeItem } from "./db";
import { callMcpSSE, callMcpStdio, callMcpWebSocket, type McpStdioConfig } from "./mcpClient";
import { vectorIndex } from "./vectorRAG";
import {
  formatGeminiMcpFunctionName,
  normalizeSafeVirtualPath,
  sanitizeGeminiFunctionName,
  validateMcpHttpUrl,
} from "./serverSecurity";
import { executeSandboxedJavaScript } from "./wasmShell";
import { readBoundedResponseText } from "./utils";

const MAX_TOOL_TERMINAL_OUTPUT_CHARS = 256 * 1024;
const MAX_TOOL_READ_FILE_CHARS = 1024 * 1024;

export const MAX_SELF_HEAL_ATTEMPTS = 3;

export interface AgentToolCall {
  name: string;
  args?: Record<string, any>;
}

export type RequestToolApprovalFn = (
  toolName: string,
  origin: ToolOriginCategory,
  riskLevel: "elevated" | "high",
  description: string,
  args: Record<string, any>
) => Promise<boolean>;

export interface ToolExecutionDependencies {
  getWebContainer?: () => Promise<any>;
  executeVirtualCommand?: (
    command: string
  ) => Promise<{ output: string; exitCode: number; truncated?: boolean }>;
  writeVirtualFile?: (path: string, contents: string) => Promise<void>;
  readVirtualFile?: (path: string) => Promise<string>;
  listVirtualFiles?: (dir: string) => Promise<string[]>;
  removeVirtualFile?: (path: string) => Promise<boolean>;
  runPythonCode?: (code: string) => Promise<{ stdout?: string; stderr?: string; result?: any }>;
  callMcpWebSocket?: (url: string, toolName: string, args: any) => Promise<any>;
  callMcpSSE?: (url: string, toolName: string, args: any) => Promise<any>;
  callMcpStdio?: (config: McpStdioConfig, toolName: string, args: any) => Promise<any>;
  fetchFn?: typeof fetch;
  dispatchWorkspaceEvent?: (action: "write" | "delete", path: string) => void;
  dispatchOpenArtifact?: (artifact: { code: string; language: string }) => void;
  searchVectorIndex?: (query: string) => ReturnType<typeof vectorIndex.search>;
}

export interface ToolExecutionContext {
  requestToolApproval: RequestToolApprovalFn;
  sessions: Pick<ChatSession, "id" | "title" | "tags" | "messages">[];
  knowledge: Pick<KnowledgeItem, "id" | "subject" | "description" | "content" | "tags">[];
  appSettings: {
    customApiAddons?: any[];
    mcpServers?: any[];
    autonomousSelfHealMode?: boolean;
    permissionGraphingCanvas?: boolean;
  };
  selfHealTracker: { attempts: number; maxAttempts?: number };
  deps?: ToolExecutionDependencies;
}

export interface ToolCallResponseEntry {
  name: string;
  response: any;
}

export interface ToolBatchResult {
  functionResponses: ToolCallResponseEntry[];
  anyFailures: boolean;
  statusBanner: string;
}

export function hasPythonStderrError(stderr?: string): boolean {
  if (!stderr || typeof stderr !== "string") return false;
  return /(?:traceback\s*\(most recent call last\)|^\s*[a-z_][\w.]*(?:error|exception|exit|interrupt)\b(?::|\s|$)|\b(?:systemexit|keyboardinterrupt|syntaxerror|nameerror|typeerror|valueerror|runtimeerror|importerror|modulenotfounderror|keyerror|indexerror|attributeerror|zerodivisionerror|assertionerror|memoryerror|recursionerror|overflowerror|oserror|ioerror|filenotfounderror)\b|\berror\b|\bexception\b)/im.test(
    stderr
  );
}

function defaultDispatchWorkspaceEvent(action: "write" | "delete", path: string) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("workspace-files-updated", {
        detail: { action, path },
      })
    );
  }
}

function defaultDispatchOpenArtifact(artifact: { code: string; language: string }) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("open-artifact", {
        detail: artifact,
      })
    );
  }
}

export function stripHtmlToPlainText(rawHtmlOrText: string): string {
  if (!rawHtmlOrText) return "";
  if (
    rawHtmlOrText.includes("<html") ||
    rawHtmlOrText.includes("<body") ||
    rawHtmlOrText.includes("<div")
  ) {
    if (typeof DOMParser !== "undefined") {
      const parser = new DOMParser();
      const doc = parser.parseFromString(rawHtmlOrText, "text/html");
      doc
        .querySelectorAll("script, style, svg, header, footer, nav, iframe, link")
        .forEach((el) => el.remove());
      return (doc.body?.innerText || doc.documentElement?.innerText || rawHtmlOrText)
        .replace(/\s+/g, " ")
        .trim()
        .substring(0, 15000);
    }
    return rawHtmlOrText
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .substring(0, 15000);
  }
  return rawHtmlOrText.replace(/\s+/g, " ").trim().substring(0, 15000);
}

export function formatToolStatusBanner(
  anyFailures: boolean,
  autonomousSelfHealMode: boolean | undefined,
  selfHealAttempts: number,
  maxAttempts: number = MAX_SELF_HEAL_ATTEMPTS
): string {
  if (!anyFailures) {
    return `\n\n> ✅ **Tool Executed**: Successfully completed.\n\n`;
  }
  if (autonomousSelfHealMode && selfHealAttempts <= maxAttempts) {
    return `\n\n> 🩺 **Autonomous Self-Healing Loop (Iteration ${selfHealAttempts}/${maxAttempts})**: Diagnosed tool failure. Sub-agent initiating corrective reflection...\n\n`;
  }
  return `\n\n> ⚠️ **Tool Alert**: Tool execution returned error or non-zero exit code.\n\n`;
}

export async function executeSingleAgentToolCall(
  call: AgentToolCall,
  ctx: ToolExecutionContext
): Promise<any> {
  const { name, args } = call;
  const toolStartTime = Date.now();
  const maxAttempts = ctx.selfHealTracker.maxAttempts ?? MAX_SELF_HEAL_ATTEMPTS;
  const dispatchEvent = ctx.deps?.dispatchWorkspaceEvent ?? defaultDispatchWorkspaceEvent;
  const dispatchArtifact = ctx.deps?.dispatchOpenArtifact ?? defaultDispatchOpenArtifact;
  const doFetch = ctx.deps?.fetchFn ?? fetch;

  let functionResult: any = null;

  try {
    if (name === "execute_terminal_command" && args?.command) {
      const approved = await ctx.requestToolApproval(
        name,
        "Terminal Sandbox",
        "high",
        "Execute shell command inside WebContainer sandbox.",
        args || {}
      );
      if (!approved) {
        functionResult = {
          deniedByUser: true,
          success: false,
          error: "Tool execution denied by user via HITL Permission Gate.",
        };
      } else {
        let output = "";
        let outputTruncated = false;
        let exitCode = 0;

        if (ctx.deps?.executeVirtualCommand) {
          const execRes = await ctx.deps.executeVirtualCommand(args.command);
          output = execRes.output || "";
          exitCode = execRes.exitCode;
          outputTruncated = Boolean(execRes.truncated);
        } else if (ctx.deps?.getWebContainer) {
          const wc = await ctx.deps.getWebContainer();
          const shell = await wc.spawn("jsh", ["-c", args.command]);
          const pipePromise = shell.output
            .pipeTo(
              new WritableStream({
                write(data) {
                  if (outputTruncated) return;
                  const chunk = String(data);
                  if (output.length + chunk.length > MAX_TOOL_TERMINAL_OUTPUT_CHARS) {
                    output +=
                      chunk.slice(0, Math.max(0, MAX_TOOL_TERMINAL_OUTPUT_CHARS - output.length)) +
                      "\n...[output truncated at 256 KB]";
                    outputTruncated = true;
                  } else {
                    output += chunk;
                  }
                },
              })
            )
            .catch(() => {});
          exitCode = await shell.exit;
          await Promise.race([pipePromise, new Promise<void>((r) => setTimeout(r, 40))]);
        } else {
          const { executeVirtualCommand } = await import("./webcontainer");
          const execRes = await executeVirtualCommand(
            args.command,
            MAX_TOOL_TERMINAL_OUTPUT_CHARS
          );
          output = execRes.output;
          exitCode = execRes.exitCode;
          outputTruncated = Boolean(execRes.truncated);
        }

        if (exitCode === 0) {
          dispatchEvent("write", ".");
        }

        functionResult = {
          output,
          exitCode,
          truncated: outputTruncated || undefined,
          success: exitCode === 0,
          reflectionHint:
            exitCode !== 0
              ? `Diagnostic: Shell command exited with error code ${exitCode}. Inspect output, identify missing dependencies or invalid syntax, and issue an autonomous self-healing fix.`
              : undefined,
        };
      }
    } else if (name === "write_file" && args?.path && args?.content !== undefined) {
      const safePath = normalizeSafeVirtualPath(args.path);
      if (!safePath || safePath === ".") {
        functionResult = {
          success: false,
          error: "Invalid file path: traversal segments or null bytes are not permitted.",
        };
      } else {
        const approved = await ctx.requestToolApproval(
          name,
          "Workspace Filesystem",
          "high",
          `Create or overwrite workspace file "${safePath}".`,
          { path: safePath, bytes: String(args.content).length }
        );
        if (!approved) {
          functionResult = {
            deniedByUser: true,
            success: false,
            error: "File write denied by user via HITL Permission Gate.",
          };
        } else {
          if (ctx.deps?.writeVirtualFile) {
            await ctx.deps.writeVirtualFile(safePath, String(args.content));
          } else if (ctx.deps?.getWebContainer) {
            const wc = await ctx.deps.getWebContainer();
            const pathParts = safePath.split("/");
            if (pathParts.length > 1) {
              const dir = pathParts.slice(0, -1).join("/");
              if (dir) {
                await wc.spawn("mkdir", ["-p", dir]).then((p: any) => p.exit);
              }
            }
            await wc.fs.writeFile(safePath, args.content);
          } else {
            const { writeVirtualFile } = await import("./webcontainer");
            await writeVirtualFile(safePath, String(args.content));
          }
          dispatchEvent("write", safePath);
          functionResult = { success: true, path: safePath };
        }
      }
    } else if (name === "read_file" && args?.path) {
      const safePath = normalizeSafeVirtualPath(args.path);
      if (!safePath || safePath === ".") {
        functionResult = {
          success: false,
          error: "Invalid file path: traversal segments or null bytes are not permitted.",
        };
      } else {
        let rawContent: string;
        if (ctx.deps?.readVirtualFile) {
          rawContent = await ctx.deps.readVirtualFile(safePath);
        } else if (ctx.deps?.getWebContainer) {
          const wc = await ctx.deps.getWebContainer();
          rawContent = await wc.fs.readFile(safePath, "utf8");
        } else {
          const { readVirtualFile } = await import("./webcontainer");
          rawContent = await readVirtualFile(safePath);
        }
        const content =
          typeof rawContent === "string" && rawContent.length > MAX_TOOL_READ_FILE_CHARS
            ? `${rawContent.slice(0, MAX_TOOL_READ_FILE_CHARS)}\n...[file truncated at 1 MB]`
            : rawContent;
        functionResult = { content, path: safePath };
      }
    } else if (name === "list_workspace_files") {
      const listFn =
        ctx.deps?.listVirtualFiles ??
        (async (dir: string) => (await import("./webcontainer")).listVirtualFiles(dir));
      const rawDir = args?.directory || ".";
      const safeDir = normalizeSafeVirtualPath(rawDir);
      if (!safeDir) {
        functionResult = {
          error: "Invalid directory path: traversal segments or null bytes are not permitted.",
          success: false,
        };
      } else {
        try {
          const entries = await listFn(safeDir);
          functionResult = {
            directory: safeDir,
            count: entries.length,
            entries,
            success: true,
          };
        } catch (listErr: any) {
          functionResult = {
            error: `Failed to list files in ${safeDir}: ${listErr.message}`,
            success: false,
          };
        }
      }
    } else if (name === "delete_workspace_file" && args?.path) {
      const safePath = normalizeSafeVirtualPath(args.path);
      if (!safePath || safePath === ".") {
        functionResult = {
          success: false,
          error: "Invalid file path: traversal segments or null bytes are not permitted.",
        };
      } else {
        const approved = await ctx.requestToolApproval(
          name,
          "Workspace Filesystem",
          "high",
          `Delete workspace file "${safePath}".`,
          { path: safePath }
        );
        if (!approved) {
          functionResult = {
            deniedByUser: true,
            success: false,
            error: "File deletion denied by user via HITL Permission Gate.",
          };
        } else {
          const removeFn =
            ctx.deps?.removeVirtualFile ??
            (async (p: string) => (await import("./webcontainer")).removeVirtualFile(p));
          try {
            const deleted = await removeFn(safePath);
            if (deleted) {
              dispatchEvent("delete", safePath);
            }
            functionResult = {
              path: safePath,
              deleted,
              success: deleted,
            };
          } catch (rmErr: any) {
            functionResult = {
              error: `Failed to delete ${safePath}: ${rmErr.message}`,
              success: false,
            };
          }
        }
      }
    } else if (name === "search_past_sessions" && args?.query) {
      const query = String(args.query);
      const vectorMatches = ctx.deps?.searchVectorIndex
        ? ctx.deps.searchVectorIndex(query)
        : vectorIndex.search(query, { topK: 6, minScore: 0.25 });

      const queryLower = query.toLowerCase();
      const results: any[] = [];
      for (const s of ctx.sessions) {
        const titleMatch = s.title.toLowerCase().includes(queryLower);
        const tagMatch = Boolean(s.tags && s.tags.some((t) => t.toLowerCase().includes(queryLower)));
        const matchingMessages: string[] = [];
        let firstUserMessage = "";

        for (const m of s.messages) {
          if (!firstUserMessage && m.role === "user") {
            firstUserMessage = m.content.slice(0, 500);
          }
          if (matchingMessages.length < 3 && m.content.toLowerCase().includes(queryLower)) {
            matchingMessages.push(m.content.slice(0, 500));
          }
        }

        if (titleMatch || tagMatch || matchingMessages.length > 0) {
          results.push({
            id: s.id,
            title: s.title,
            tags: s.tags,
            first_message: firstUserMessage,
            matching_messages: matchingMessages,
          });
          if (results.length >= 5) break;
        }
      }

      const knowledgeResults: any[] = [];
      for (const k of ctx.knowledge) {
        if (
          k.subject.toLowerCase().includes(queryLower) ||
          k.description.toLowerCase().includes(queryLower) ||
          k.content.toLowerCase().includes(queryLower) ||
          (k.tags && k.tags.some((t) => t.toLowerCase().includes(queryLower)))
        ) {
          knowledgeResults.push({
            id: k.id,
            subject: k.subject,
            description: k.description,
            excerpt: k.content.slice(0, 500),
          });
          if (knowledgeResults.length >= 5) break;
        }
      }

      functionResult = {
        result_count: results.length + knowledgeResults.length + vectorMatches.length,
        semantic_vector_matches: vectorMatches.map((v) => ({
          source: v.chunk.sourceTitle,
          type: v.chunk.sourceType,
          similarity: `${Math.round(v.score * 100)}%`,
          excerpt: v.chunk.text.slice(0, 400),
        })),
        sessions: results,
        knowledge_hub_items: knowledgeResults,
      };
    } else if (name === "execute_python_code" && args?.code) {
      const runPy =
        ctx.deps?.runPythonCode ??
        (async (code: string) => (await import("./pythonRunner")).runPythonCode(code));
      const pyRes = await runPy(args.code);
      const hasErr = hasPythonStderrError(pyRes.stderr);
      functionResult = {
        stdout: pyRes.stdout,
        stderr: pyRes.stderr,
        result: pyRes.result,
        success: !hasErr,
        reflectionHint: hasErr
          ? `Diagnostic: Python code raised an exception. Reflect on the traceback, correct the imports or algorithmic logic, and self-heal with corrected code.`
          : undefined,
      };
    } else if (name === "read_url_content" && args?.url) {
      try {
        const targetUrl = String(args.url).trim();
        const urlCheck = validateMcpHttpUrl(targetUrl, { allowLocalhost: false });
        if (!urlCheck.valid || !urlCheck.url) {
          functionResult = {
            success: false,
            error: `Blocked unsafe URL target: ${urlCheck.reason || "Invalid URL"}`,
          };
        } else {
          const safeUrl = urlCheck.url.toString();
          const fetchOpts =
            typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
              ? { signal: AbortSignal.timeout(15000) }
              : undefined;
          let text = "";
          try {
            const res = await doFetch(safeUrl, fetchOpts);
            if (res.ok) {
              text = await readBoundedResponseText(res, MAX_TOOL_READ_FILE_CHARS);
            } else {
              await res.body?.cancel?.().catch(() => {});
              throw new Error(`Status ${res.status}`);
            }
          } catch {
            const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(safeUrl)}`;
            const proxyRes = await doFetch(proxyUrl, fetchOpts);
            if (proxyRes.ok) {
              const rawProxy = await readBoundedResponseText(
                proxyRes,
                MAX_TOOL_READ_FILE_CHARS * 2
              );
              let json: any = null;
              try {
                json = JSON.parse(rawProxy);
              } catch {
                throw new Error("CORS proxy returned non-JSON payload.");
              }
              text =
                json && typeof json === "object" && !Array.isArray(json) && typeof json.contents === "string"
                  ? json.contents
                  : "";
            } else {
              await proxyRes.body?.cancel?.().catch(() => {});
              throw new Error("CORS proxy bypassed fetch failed.");
            }
          }

          const cappedText =
            typeof text === "string" && text.length > MAX_TOOL_READ_FILE_CHARS
              ? text.slice(0, MAX_TOOL_READ_FILE_CHARS)
              : String(text || "");
          text = stripHtmlToPlainText(cappedText);

          functionResult = {
            success: true,
            url: safeUrl,
            characters_scraped: text.length,
            content: text,
          };
        }
      } catch (e: any) {
        functionResult = {
          success: false,
          error: `Web scrape failed: ${e.message}`,
        };
      }
    } else if (name === "graph_math_expression") {
      if (ctx.appSettings.permissionGraphingCanvas === false) {
        functionResult = {
          success: false,
          error: "Interactive Graphing Canvas is disabled in Workspace Capabilities & Permissions.",
        };
      } else {
        const rawList = Array.isArray(args?.expressions)
          ? args.expressions
          : typeof args?.expression === "string"
            ? [args.expression]
            : [];
        const normalizedSpecs = rawList
          .slice(0, 12)
          .map((entry: any, idx: number) => {
            if (typeof entry === "string") {
              return {
                id: `curve-${idx + 1}`,
                expression: entry.trim(),
                visible: true,
              };
            }
            if (entry && typeof entry === "object" && typeof entry.expression === "string") {
              return {
                id: `curve-${idx + 1}`,
                expression: entry.expression.trim(),
                label: typeof entry.label === "string" ? entry.label.trim() : undefined,
                color: typeof entry.color === "string" ? entry.color.trim() : undefined,
                visible: true,
              };
            }
            return null;
          })
          .filter((item): item is NonNullable<typeof item> => Boolean(item && item.expression));

        if (normalizedSpecs.length === 0) {
          functionResult = {
            success: false,
            error: "Provide at least one math expression to graph.",
          };
        } else {
          const { compileGraphEvaluator } = await import("./mathSolver");
        const curves = normalizedSpecs.map((spec) => {
          const compiled = compileGraphEvaluator(spec.expression, spec.label);
          return {
            expression: spec.expression,
            label: spec.label || spec.expression,
            ok: compiled.ok,
            kind: compiled.kind,
            error: compiled.error,
          };
        });
        const finiteOrUndefined = (val: unknown) =>
          typeof val === "number" && Number.isFinite(val) ? val : undefined;

        const graphPayload = {
          title:
            typeof args?.title === "string" && args.title.trim()
              ? args.title.trim().slice(0, 120)
              : "Interactive Function Graph",
          expressions: normalizedSpecs,
          xMin: finiteOrUndefined(args?.xMin),
          xMax: finiteOrUndefined(args?.xMax),
          yMin: finiteOrUndefined(args?.yMin),
          yMax: finiteOrUndefined(args?.yMax),
          engine: args?.engine === "geogebra" ? "geogebra" : "plotter",
        };

        dispatchArtifact({
          code: JSON.stringify(graphPayload, null, 2),
          language: "graph",
        });

          functionResult = {
            success: curves.some((c) => c.ok),
            title: graphPayload.title,
            engine: graphPayload.engine,
            plottedCount: curves.filter((c) => c.ok).length,
            curves,
          };
        }
      }
    } else {
      const matchedAddon = (ctx.appSettings.customApiAddons || []).find(
        (addon: any) =>
          addon.name === name || sanitizeGeminiFunctionName(addon.name) === name
      );
      if (matchedAddon && matchedAddon.isEnabled) {
        const isLocalJsHandler =
          !String(matchedAddon.url || "").trim() &&
          typeof matchedAddon.handlerCode === "string" &&
          matchedAddon.handlerCode.trim().length > 0;
        const isMutatingApi =
          isLocalJsHandler || (matchedAddon.method && matchedAddon.method !== "GET");
        const approved = !isMutatingApi
          ? true
          : await ctx.requestToolApproval(
              name,
              "Custom API",
              "high",
              isLocalJsHandler
                ? `Run local sandboxed JavaScript handler "${matchedAddon.name}"`
                : `Send HTTP ${matchedAddon.method || "GET"} request via server proxy to ${matchedAddon.url}`,
              args || {}
            );
        if (!approved) {
          functionResult = {
            deniedByUser: true,
            success: false,
            error: "Custom function call denied by user via HITL Permission Gate.",
          };
        } else if (isLocalJsHandler) {
          const execRes = executeSandboxedJavaScript(matchedAddon.handlerCode, args || {});
          if (execRes.exitCode !== 0) {
            functionResult = {
              success: false,
              stdout: execRes.stdout,
              stderr: execRes.stderr,
              exitCode: execRes.exitCode,
              error: execRes.stderr.trim() || "Sandboxed JavaScript handler failed.",
            };
          } else {
            const trimmedOut = execRes.stdout.trim();
            if (trimmedOut) {
              try {
                functionResult = JSON.parse(trimmedOut);
              } catch {
                functionResult = {
                  success: true,
                  stdout: execRes.stdout,
                };
              }
            } else {
              functionResult = { success: true, stdout: "" };
            }
          }
        } else {
          const fetchOptions: RequestInit = {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              toolId: matchedAddon.id,
              url: matchedAddon.url,
              method: matchedAddon.method || "GET",
              ...(matchedAddon.queryParamMap ? { queryParamMap: matchedAddon.queryParamMap } : {}),
              ...(matchedAddon.bodyTemplate ? { bodyTemplate: matchedAddon.bodyTemplate } : {}),
              args: args || {},
            }),
            ...(typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
              ? { signal: AbortSignal.timeout(16000) }
              : {}),
          };

          const res = await doFetch("/api/tools/execute", fetchOptions);
          if (!res.ok) {
            const errRaw = await readBoundedResponseText(res, MAX_TOOL_READ_FILE_CHARS).catch(() => "");
            let errPayload: any = null;
            try {
              errPayload = errRaw ? JSON.parse(errRaw) : null;
            } catch {}
            throw new Error(
              errPayload?.error || `API HTTP Error: ${res.status} ${res.statusText}`.trim()
            );
          }

          const proxyRaw = await readBoundedResponseText(res, MAX_TOOL_READ_FILE_CHARS);
          let proxyPayload: any = null;
          try {
            proxyPayload = proxyRaw ? JSON.parse(proxyRaw) : null;
          } catch {
            proxyPayload = null;
          }

          if (!proxyPayload || typeof proxyPayload !== "object") {
            throw new Error("Invalid response from server tool execution proxy.");
          }
          if (!proxyPayload.ok) {
            throw new Error(
              proxyPayload.error ||
                `API HTTP Error: ${proxyPayload.status || 502} ${proxyPayload.statusText || ""}`.trim()
            );
          }

          const textData = typeof proxyPayload.resultText === "string" ? proxyPayload.resultText : "";
          try {
            functionResult = JSON.parse(textData);
          } catch {
            functionResult = { responseText: textData };
          }
        }
      } else if (name.startsWith("mcp_")) {
        const servers = ctx.appSettings.mcpServers || [];
        let matchedServer: any = null;
        let mcpToolName = "";
        let serverIdHash = "";

        for (const s of servers) {
          const safeId = String(s.id || "").replace(/[^a-zA-Z0-9_]/g, "_");
          const formattedToolMatch = Array.isArray(s.tools)
            ? s.tools.find(
                (t: any) =>
                  t?.name && formatGeminiMcpFunctionName(s.id, t.name) === name
              )
            : undefined;
          if (formattedToolMatch?.name) {
            matchedServer = s;
            mcpToolName = formattedToolMatch.name;
            serverIdHash = safeId;
            break;
          }
          const fullPrefix = `mcp_${safeId}_`;
          const directPrefix = `${safeId}_`;
          if (safeId && name.startsWith(fullPrefix)) {
            matchedServer = s;
            mcpToolName = name.slice(fullPrefix.length);
            serverIdHash = safeId;
            break;
          }
          if (safeId.startsWith("mcp_") && name.startsWith(directPrefix)) {
            matchedServer = s;
            mcpToolName = name.slice(directPrefix.length);
            serverIdHash = safeId;
            break;
          }
        }

        if (!matchedServer) {
          const parts = name.split("_");
          serverIdHash = parts[1] || "";
          mcpToolName = parts.slice(2).join("_");
          matchedServer = servers.find(
            (s: any) =>
              s.id.replace(/[^a-zA-Z0-9_]/g, "_") === serverIdHash || s.id === serverIdHash
          );
        }

        if (matchedServer && matchedServer.isEnabled) {
          const approved = await ctx.requestToolApproval(
            mcpToolName,
            "MCP Server",
            "elevated",
            `Invoke MCP tool "${mcpToolName}" via connected server "${matchedServer.name}".`,
            args || {}
          );
          if (!approved) {
            functionResult = {
              deniedByUser: true,
              success: false,
              error: "MCP tool execution denied by user via HITL Permission Gate.",
            };
          } else if (matchedServer.type === "stdio") {
            const stdioCall = ctx.deps?.callMcpStdio ?? callMcpStdio;
            functionResult = await stdioCall(
              {
                serverId: matchedServer.url || matchedServer.id,
                command: matchedServer.command || matchedServer.url || "",
                args: Array.isArray(matchedServer.args) ? matchedServer.args : [],
                cwd: matchedServer.cwd,
                env: matchedServer.env,
              },
              mcpToolName,
              args
            );
          } else if (matchedServer.type === "websocket") {
            const wsCall = ctx.deps?.callMcpWebSocket ?? callMcpWebSocket;
            functionResult = await wsCall(matchedServer.url, mcpToolName, args);
          } else {
            const sseCall = ctx.deps?.callMcpSSE ?? callMcpSSE;
            functionResult = await sseCall(matchedServer.url, mcpToolName, args);
          }
        } else {
          throw new Error(
            `MCP Server not found or is disabled for ID hash ${serverIdHash}`
          );
        }
      } else {
        functionResult = {
          error: `Function ${name} not implemented or missing args.`,
        };
      }
    }
  } catch (e: any) {
    functionResult = { error: e.message };
  }

  if (functionResult && typeof functionResult === "object" && !functionResult.durationMs) {
    functionResult.durationMs = Date.now() - toolStartTime;
  }

  const hasToolFailed = Boolean(
    functionResult?.error ||
      (typeof functionResult?.exitCode === "number" && functionResult.exitCode !== 0) ||
      functionResult?.success === false
  );

  if (hasToolFailed && ctx.appSettings.autonomousSelfHealMode) {
    if (ctx.selfHealTracker.attempts < maxAttempts) {
      ctx.selfHealTracker.attempts++;
      functionResult.autonomousSelfHeal = {
        active: true,
        iteration: ctx.selfHealTracker.attempts,
        maxIterations: maxAttempts,
        instruction: `[AUTONOMOUS_SELF_HEAL_LOOP]: Attempt ${ctx.selfHealTracker.attempts} of ${maxAttempts}. Tool '${name}' failed. Diagnose the root cause, identify the required adjustment or missing dependency/path, and execute a corrective tool call now.`,
      };
    } else {
      functionResult.autonomousSelfHeal = {
        active: false,
        iteration: ctx.selfHealTracker.attempts,
        maxIterations: maxAttempts,
        instruction: `[AUTONOMOUS_SELF_HEAL_LOOP]: Maximum recovery attempts reached (${maxAttempts}/${maxAttempts}). Cease retrying tools and present a comprehensive diagnostic explanation and manual remediation options to the user.`,
      };
    }
  }

  return functionResult;
}

export async function executeAgentToolBatch(
  calls: AgentToolCall[],
  ctx: ToolExecutionContext,
  onToolStart?: (call: AgentToolCall) => void
): Promise<ToolBatchResult> {
  const functionResponses: ToolCallResponseEntry[] = [];
  for (const call of calls) {
    onToolStart?.(call);
    const response = await executeSingleAgentToolCall(call, ctx);
    functionResponses.push({ name: call.name, response });
  }

  const anyFailures = functionResponses.some(
    (r) =>
      r.response?.error ||
      (typeof r.response?.exitCode === "number" && r.response.exitCode !== 0) ||
      r.response?.success === false
  );

  const statusBanner = formatToolStatusBanner(
    anyFailures,
    ctx.appSettings.autonomousSelfHealMode,
    ctx.selfHealTracker.attempts,
    ctx.selfHealTracker.maxAttempts ?? MAX_SELF_HEAL_ATTEMPTS
  );

  return {
    functionResponses,
    anyFailures,
    statusBanner,
  };
}
