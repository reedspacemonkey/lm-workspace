import express from "express";
import fs from "node:fs";
import http from "http";
import path from "path";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, ThinkingLevel, Modality } from "@google/genai";
import {
  resolveGeminiModelAlias,
  resolveThinkingLevelName,
  resolveThinkingMaxOutputTokens,
  validateMcpHttpUrl,
  sanitizeStdioMcpSpec,
  sanitizeSyncConnectionParams,
  sanitizeSyncRelayFrame,
  normalizeMcpCacheKey,
  sanitizeGenerationConfig,
  createFixedWindowRateLimiter,
  resolveRateLimitClientKey,
  formatGeminiMcpFunctionName,
  normalizeChatContents,
  sanitizeGeminiFunctionName,
  sanitizeCustomFunctionDeclarations,
  isAllowedWsOrigin,
  sanitizeMcpHeaders,
  parseAcceptEncoding,
  sanitizeOpenApiResponseSchema,
  resolveToolConflictPlan,
  stripSecretsFromCustomAddons,
  resolveValidatedRedirectTarget,
  extractWebDocumentFromHtml,
  parseDuckDuckGoHtmlResults,
} from "./src/lib/serverSecurity";
import { ToolSecretStore, executeServerToolRequest } from "./src/lib/toolSecretStore";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(process.cwd());

const app = express();
app.set("trust proxy", 1);
const server = http.createServer(app);
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
const SERVER_START_MS = Date.now();

// Initialize Gemini SDK with User-Agent header as required
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Scoped body limits: 50MB only for multimodal LLM endpoints, 1MB elsewhere
const standardJsonParser = express.json({ limit: "1mb" });
const llmJsonParser = express.json({ limit: "50mb" });
app.use((req, res, next) => {
  if (req.path === "/api/chat/stream" || req.path === "/api/generate") {
    return llmJsonParser(req, res, next);
  }
  return standardJsonParser(req, res, next);
});
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Security headers & Cross-Origin Isolation headers required for WebContainers (SharedArrayBuffer)
app.use((_req, res, next) => {
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

const ALLOW_LOCALHOST_MCP = process.env.ALLOW_LOCALHOST_MCP === "true";
const MCP_ALLOWED_HOSTS = (process.env.MCP_ALLOWED_HOSTS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const EXTRA_STDIO_COMMANDS = (process.env.MCP_STDIO_ALLOWED_COMMANDS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const toolSecretStore = new ToolSecretStore(path.resolve(WORKSPACE_ROOT, ".uaw-tool-secrets.json"));

const llmRateLimiter = createFixedWindowRateLimiter({ windowMs: 60_000, maxRequests: 60 });
const mcpRateLimiter = createFixedWindowRateLimiter({ windowMs: 60_000, maxRequests: 90 });
const liveUpgradeRateLimiter = createFixedWindowRateLimiter({ windowMs: 60_000, maxRequests: 20 });

function enforceApiRateLimit(
  limiter: ReturnType<typeof createFixedWindowRateLimiter>
): express.RequestHandler {
  return (req, res, next) => {
    const clientIp = resolveRateLimitClientKey(
      req.ip,
      req.headers["x-forwarded-for"],
      req.socket.remoteAddress
    );
    const verdict = limiter.check(clientIp);
    res.setHeader("X-RateLimit-Remaining", String(verdict.remaining));
    if (!verdict.allowed) {
      res.setHeader("Retry-After", String(verdict.retryAfterSec));
      return res.status(429).json({
        error: "Rate limit exceeded. Please wait before retrying.",
        retryAfterSec: verdict.retryAfterSec,
      });
    }
    return next();
  };
}

// Health check endpoint
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "LM Workspace Backend",
    timestamp: Date.now(),
    uptimeSec: Math.round((Date.now() - SERVER_START_MS) / 1000),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    activeSyncRooms: syncRooms.size,
    connectedMcpCount: connectedMcpServers.size,
  });
});

// Abort-aware sleep helper preventing lingering backoff timers when clients cancel
function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new Error("Request aborted by client"));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("Request aborted by client"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

// Exponential Backoff with Full Jitter for upstream Gemini Gateway resilience
async function executeWithRetry<T>(
  operationName: string,
  fn: () => Promise<T>,
  maxRetries = 2,
  baseDelayMs = 800,
  signal?: AbortSignal
): Promise<T> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new Error("Request aborted by client");
    }
    try {
      return await fn();
    } catch (err: any) {
      if (signal?.aborted) {
        throw err;
      }
      const status =
        err?.status ||
        err?.statusCode ||
        (typeof err?.message === "string" && err.message.includes("429") ? 429 : 0);
      const isTransient =
        status === 429 ||
        status === 503 ||
        (typeof err?.message === "string" &&
          (err.message.includes("RESOURCE_EXHAUSTED") ||
            err.message.includes("overloaded") ||
            err.message.includes("Service Unavailable")));

      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      const maxDelay = baseDelayMs * Math.pow(2, attempt);
      const jitterDelay = Math.floor(Math.random() * maxDelay) + 150;
      console.warn(
        `[Gemini Gateway ${operationName}] Transient rate/server error (${status}). Retrying attempt ${attempt + 1}/${maxRetries} in ${jitterDelay}ms...`
      );
      await sleepWithAbort(jitterDelay, signal);
    }
  }
  throw new Error("Retry attempts exhausted");
}

function toThinkingLevelEnum(
  levelName: ReturnType<typeof resolveThinkingLevelName>
): ThinkingLevel | undefined {
  if (levelName === "HIGH") return ThinkingLevel.HIGH;
  if (levelName === "MEDIUM") return ThinkingLevel.MEDIUM;
  if (levelName === "LOW") return ThinkingLevel.LOW;
  if (levelName === "MINIMAL") return ThinkingLevel.MINIMAL;
  return undefined;
}

function writeSseStreamChunk(res: express.Response, chunk: any): void {
  if (res.writableEnded) return;
  if (chunk?.functionCalls && chunk.functionCalls.length > 0) {
    res.write(
      `data: ${JSON.stringify({ text: "", functionCalls: chunk.functionCalls, usageMetadata: chunk.usageMetadata })}\n\n`
    );
  } else if (chunk?.text) {
    res.write(
      `data: ${JSON.stringify({ text: chunk.text, usageMetadata: chunk.usageMetadata })}\n\n`
    );
  } else if (chunk?.usageMetadata) {
    res.write(
      `data: ${JSON.stringify({ text: "", usageMetadata: chunk.usageMetadata })}\n\n`
    );
  }
}

// 1. Chat Streaming Endpoint
app.post("/api/chat/stream", enforceApiRateLimit(llmRateLimiter), async (req, res) => {
  const { messages, params } = req.body || {};

  if (!messages || !Array.isArray(messages)) {
    res.status(400).json({ error: "Missing or invalid 'messages' array" });
    return;
  }

  const contents = normalizeChatContents(messages);
  if (contents.length === 0) {
    res.status(400).json({ error: "Chat 'messages' array must include at least one non-empty turn" });
    return;
  }

  if (!process.env.GEMINI_API_KEY?.trim()) {
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.write(
      `data: ${JSON.stringify({ error: "Server GEMINI_API_KEY is not configured." })}\n\n`
    );
    res.write("data: [DONE]\n\n");
    res.end();
    return;
  }

  // Validate OpenAPI 3.0.3 structured output schema before opening SSE stream
  let structuredResponseSchema: Record<string, any> | undefined;
  if (params?.structuredOutputEnabled) {
    const schemaCheck = sanitizeOpenApiResponseSchema(params.responseSchemaJson);
    if (!schemaCheck.valid || !schemaCheck.schema) {
      res.status(400).json({
        error: schemaCheck.error || "Invalid OpenAPI 3.0.3 structured output schema.",
      });
      return;
    }
    structuredResponseSchema = schemaCheck.schema;
  }

  const customFunctions: any[] = [];

  if (params?.crossChatContext === true) {
    customFunctions.push({
      name: "search_past_sessions",
      description:
        "Search across all of the user's past chat sessions, conversation messages, and Knowledge Hub workspace documentation notes. Use this tool whenever the user asks about older chats, past context, previously discussed topics, or documented subjects.",
      parameters: {
        type: "OBJECT",
        properties: {
          query: {
            type: "STRING",
            description: "The search keyword, topic, or semantic query to look up in past chats and knowledge base.",
          },
        },
        required: ["query"],
      },
    });
  }

  const activeFunctions: any[] = [];

  if (params?.enableWorkspace === true) {
    activeFunctions.push(
      {
        name: "execute_terminal_command",
        description:
          "Execute a command in the workspace sandbox terminal natively inside the workspace. For example: 'npm install', 'ls -la', 'node script.js'",
        parameters: {
          type: "OBJECT",
          properties: {
            command: {
              type: "STRING",
              description: "The shell command to execute.",
            },
          },
          required: ["command"],
        },
      },
      {
        name: "write_file",
        description: "Write content to a file in the workspace sandbox filesystem.",
        parameters: {
          type: "OBJECT",
          properties: {
            path: {
              type: "STRING",
              description: "The path of the file to write.",
            },
            content: {
              type: "STRING",
              description: "The content to write to the file.",
            },
          },
          required: ["path", "content"],
        },
      },
      {
        name: "read_file",
        description: "Read the contents of a file in the workspace sandbox filesystem.",
        parameters: {
          type: "OBJECT",
          properties: {
            path: {
              type: "STRING",
              description: "The path of the file to read.",
            },
          },
          required: ["path"],
        },
      },
      {
        name: "list_workspace_files",
        description:
          "List files and directories within the workspace virtual filesystem. Returns an array of file/directory entries.",
        parameters: {
          type: "OBJECT",
          properties: {
            directory: {
              type: "STRING",
              description: "The directory path to list (e.g. '.' or 'src'). Defaults to current directory.",
            },
          },
        },
      },
      {
        name: "delete_workspace_file",
        description:
          "Delete a file or recursively remove a directory from the workspace filesystem.",
        parameters: {
          type: "OBJECT",
          properties: {
            path: {
              type: "STRING",
              description: "The path of the file or directory to delete.",
            },
          },
          required: ["path"],
        },
      }
    );
  }

  if (params?.enablePython === true) {
    activeFunctions.push({
      name: "execute_python_code",
      description:
        "Run Python code client-side in an isolated interactive Python sandbox (Pyodide). Returns standard output, error logs, and evaluated values.",
      parameters: {
        type: "OBJECT",
        properties: {
          code: {
            type: "STRING",
            description: "The complete, valid Python code to be run in the sandbox.",
          },
        },
        required: ["code"],
      },
    });
  }

  if (params?.enableUrlReader === true) {
    activeFunctions.push({
      name: "read_url_content",
      description:
        "Scrape, read, or download the clean text/markdown content of any public URL or website.",
      parameters: {
        type: "OBJECT",
        properties: {
          url: {
            type: "STRING",
            description: "The full, absolute HTTP or HTTPS URL to read or scrape.",
          },
        },
        required: ["url"],
      },
    });
  }

  if (params?.enableGraphing !== false) {
    activeFunctions.push({
      name: "graph_math_expression",
      description:
        "Plot one or more mathematical functions, equations, or points on an interactive graphing calculator canvas inside the workspace.",
      parameters: {
        type: "OBJECT",
        properties: {
          title: {
            type: "STRING",
            description: "Short descriptive title for the graph.",
          },
          expressions: {
            type: "ARRAY",
            description:
              "List of mathematical expressions or equations to plot (e.g. 'y = x^2 - 4', 'sin(x)', '2*x + 1').",
            items: {
              type: "OBJECT",
              properties: {
                expression: {
                  type: "STRING",
                  description: "LaTeX or algebraic equation/function in x.",
                },
                label: {
                  type: "STRING",
                  description: "Optional curve label.",
                },
                color: {
                  type: "STRING",
                  description: "Optional CSS hex color.",
                },
              },
              required: ["expression"],
            },
          },
          xMin: { type: "NUMBER", description: "Optional minimum x bound (default -8)." },
          xMax: { type: "NUMBER", description: "Optional maximum x bound (default 8)." },
          yMin: { type: "NUMBER", description: "Optional minimum y bound (default -6)." },
          yMax: { type: "NUMBER", description: "Optional maximum y bound (default 6)." },
          engine: {
            type: "STRING",
            description: "Optional graphing renderer: 'plotter' (default) or 'geogebra'.",
          },
        },
        required: ["expressions"],
      },
    });
  }

  const seenFunctionNames = new Set<string>(
    activeFunctions.map((decl) => decl.name).filter(Boolean)
  );

  const safeCustomAddons = stripSecretsFromCustomAddons<any>(params?.customApiAddons);
  if (safeCustomAddons.length > 0) {
    safeCustomAddons.forEach((addon: any) => {
      if (addon?.isEnabled && addon?.name) {
        const sanitizedName = sanitizeGeminiFunctionName(addon.name);
        if (!sanitizedName || seenFunctionNames.has(sanitizedName)) {
          return;
        }
        let parametersObj: Record<string, any> = { type: "OBJECT", properties: {} };
        try {
          if (
            addon.schemaJson &&
            typeof addon.schemaJson === "string" &&
            addon.schemaJson.trim() &&
            addon.schemaJson.length <= 256 * 1024
          ) {
            const schemaCheck = sanitizeOpenApiResponseSchema(addon.schemaJson);
            if (schemaCheck.valid && schemaCheck.schema) {
              parametersObj = schemaCheck.schema;
            } else {
              const parsedSchema = JSON.parse(addon.schemaJson);
              if (parsedSchema && typeof parsedSchema === "object" && !Array.isArray(parsedSchema)) {
                parametersObj = parsedSchema;
              }
            }
          }
        } catch (e) {
          console.error("Failed to parse schema for addon", addon.name, e);
        }
        seenFunctionNames.add(sanitizedName);
        customFunctions.push({
          name: sanitizedName,
          description: (addon.description || "") + " [Custom Executable Function]",
          parameters: parametersObj,
        });
      }
    });
  }

  if (params?.mcpServers && Array.isArray(params.mcpServers)) {
    params.mcpServers.forEach((mcpServer: any) => {
      if (mcpServer?.isEnabled && Array.isArray(mcpServer.tools)) {
        mcpServer.tools.forEach((mcpTool: any) => {
          if (!mcpTool?.name) return;
          const mcpFunctionName = formatGeminiMcpFunctionName(mcpServer.id, mcpTool.name);
          if (!mcpFunctionName || seenFunctionNames.has(mcpFunctionName)) {
            return;
          }
          let mcpParams = mcpTool.inputSchema;
          if (
            !mcpParams ||
            typeof mcpParams !== "object" ||
            Array.isArray(mcpParams) ||
            Object.keys(mcpParams).length === 0
          ) {
            mcpParams = { type: "OBJECT", properties: {} };
          }
          seenFunctionNames.add(mcpFunctionName);
          customFunctions.push({
            name: mcpFunctionName,
            description: (mcpTool.description || "") + ` [MCP Tool from ${mcpServer.name || "Server"}]`,
            parameters: mcpParams,
          });
        });
      }
    });
  }

  const allFunctionDeclarations = [...activeFunctions, ...customFunctions];
  if (
    params?.toolsJson &&
    typeof params.toolsJson === "string" &&
    params.toolsJson.trim() !== "" &&
    params.toolsJson.length <= 256 * 1024
  ) {
    try {
      const parsedTools = JSON.parse(params.toolsJson);
      const safeCustomTools = sanitizeCustomFunctionDeclarations(parsedTools, 64);
      for (const customTool of safeCustomTools) {
        if (customTool.name && !seenFunctionNames.has(customTool.name)) {
          seenFunctionNames.add(customTool.name);
          allFunctionDeclarations.push(customTool);
        }
      }
    } catch (e) {
      console.error("Failed to parse tools JSON", e);
    }
  }

  const toolConflictPlan = resolveToolConflictPlan({
    structuredOutputActive: Boolean(structuredResponseSchema),
    googleSearchRequested: params?.googleSearch === true,
    functionDeclarations: allFunctionDeclarations,
  });

  const activeModel = resolveGeminiModelAlias(params?.model);
  const thinkingLevelName = resolveThinkingLevelName(params?.thinking, activeModel);
  const thinkingLevel = toThinkingLevelEnum(thinkingLevelName);
  const sanitizedStreamConfig = sanitizeGenerationConfig(params) || {};

  let finalSystemInstruction =
    typeof params?.systemInstruction === "string" ? params.systemInstruction : "";
  if (params?.enableWorkspaceDocs) {
    finalSystemInstruction +=
      "\n[WORKSPACE SYSTEM GUIDANCE]\nYou are operating inside LM Workspace with integrated LaTeX editor, D3 semantic map, sandbox terminal, Python Pyodide engine, and CORS browser scraper.";
  }
  if (typeof params?.steeringPrompt === "string" && params.steeringPrompt.trim()) {
    finalSystemInstruction += `\n\n[STEERING INSTRUCTION]\n${params.steeringPrompt}`;
  }

  // Set SSE response headers including reverse-proxy flush hints
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  if (toolConflictPlan.notice) {
    res.write(`data: ${JSON.stringify({ text: "", notice: toolConflictPlan.notice })}\n\n`);
  }

  let isClientDisconnected = false;
  const streamAbortController = new AbortController();
  let activeStream: AsyncGenerator<any, void, unknown> | null = null;
  const sseKeepaliveTimer = setInterval(() => {
    if (!isClientDisconnected && !res.writableEnded) {
      try {
        res.write(": keepalive\n\n");
      } catch {
        // ignore write errors on closed sockets
      }
    }
  }, 15_000);
  sseKeepaliveTimer.unref?.();

  res.on("close", () => {
    clearInterval(sseKeepaliveTimer);
    if (!res.writableEnded) {
      isClientDisconnected = true;
      streamAbortController.abort();
      if (activeStream && typeof activeStream.return === "function") {
        void activeStream.return().catch(() => {});
      }
    }
  });

  try {
    const isThinkingActive = Boolean(thinkingLevel);
    const stream = await executeWithRetry(
      "Stream",
      () =>
        ai.models.generateContentStream({
          model: activeModel,
          contents,
          config: {
            systemInstruction: finalSystemInstruction || undefined,
            temperature: sanitizedStreamConfig.temperature,
            topP: sanitizedStreamConfig.topP,
            topK: sanitizedStreamConfig.topK,
            maxOutputTokens: resolveThinkingMaxOutputTokens(
              sanitizedStreamConfig.maxOutputTokens,
              thinkingLevelName
            ),
            stopSequences: sanitizedStreamConfig.stopSequences,
            thinkingConfig: isThinkingActive ? { thinkingLevel } : undefined,
            tools: toolConflictPlan.tools,
            responseMimeType: structuredResponseSchema ? "application/json" : undefined,
            responseSchema: structuredResponseSchema || undefined,
            safetySettings: sanitizedStreamConfig.safetySettings,
            frequencyPenalty: sanitizedStreamConfig.frequencyPenalty,
            presencePenalty: sanitizedStreamConfig.presencePenalty,
            seed: sanitizedStreamConfig.seed,
            abortSignal: streamAbortController.signal,
          },
        }),
      2,
      800,
      streamAbortController.signal
    );
    activeStream = stream as unknown as AsyncGenerator<any, void, unknown>;

    for await (const chunk of stream) {
      if (isClientDisconnected) {
        break;
      }
      writeSseStreamChunk(res, chunk);
    }

    if (!isClientDisconnected && !res.writableEnded) {
      res.write("data: [DONE]\n\n");
      res.end();
    }
  } catch (error: any) {
    if (isClientDisconnected || streamAbortController.signal.aborted) {
      if (!res.writableEnded) res.end();
      return;
    }

    console.error("Server Gemini API Error:", error?.message || error);
    const isQuotaOrNotFound =
      error?.status === 429 ||
      error?.statusCode === 429 ||
      error?.status === 404 ||
      (typeof error?.message === "string" &&
        (error.message.includes("429") ||
          error.message.includes("404") ||
          error.message.includes("RESOURCE_EXHAUSTED") ||
          error.message.includes("overloaded") ||
          error.message.includes("not found")));

    if (isQuotaOrNotFound && activeModel !== "gemini-3.1-flash-lite") {
      try {
        console.warn(
          `[Gemini Gateway] Primary model ${activeModel} hit quota/error. Cascading defensively to fallback tier gemini-3.1-flash-lite...`
        );
        if (!isClientDisconnected && !res.writableEnded) {
          res.write(
            `data: ${JSON.stringify({
              text: structuredResponseSchema
                ? ""
                : `\n\n> 🛡️ **Gateway Fallback Tier Activated**: Primary model (${activeModel}) encountered rate/quota constraints. Automatically cascaded to fallback tier (gemini-3.1-flash-lite)...\n\n`,
              fallbackModel: "gemini-3.1-flash-lite",
              primaryModel: activeModel,
            })}\n\n`
          );
        }

        const fallbackThinkingLevelName = resolveThinkingLevelName(
          params?.thinking,
          "gemini-3.1-flash-lite"
        );
        const fallbackThinkingLevel = toThinkingLevelEnum(fallbackThinkingLevelName);
        const fallbackStream = await executeWithRetry(
          "Stream Fallback",
          () =>
            ai.models.generateContentStream({
              model: "gemini-3.1-flash-lite",
              contents,
              config: {
                systemInstruction: finalSystemInstruction || undefined,
                temperature: sanitizedStreamConfig.temperature,
                topP: sanitizedStreamConfig.topP,
                topK: sanitizedStreamConfig.topK,
                frequencyPenalty: sanitizedStreamConfig.frequencyPenalty,
                presencePenalty: sanitizedStreamConfig.presencePenalty,
                seed: sanitizedStreamConfig.seed,
                maxOutputTokens: resolveThinkingMaxOutputTokens(
                  sanitizedStreamConfig.maxOutputTokens,
                  fallbackThinkingLevelName
                ),
                stopSequences: sanitizedStreamConfig.stopSequences,
                thinkingConfig: fallbackThinkingLevel
                  ? { thinkingLevel: fallbackThinkingLevel }
                  : undefined,
                tools: toolConflictPlan.tools,
                responseMimeType: structuredResponseSchema ? "application/json" : undefined,
                responseSchema: structuredResponseSchema || undefined,
                safetySettings: sanitizedStreamConfig.safetySettings,
                abortSignal: streamAbortController.signal,
              },
            }),
          2,
          800,
          streamAbortController.signal
        );
        activeStream = fallbackStream as unknown as AsyncGenerator<any, void, unknown>;

        for await (const chunk of fallbackStream) {
          if (isClientDisconnected) break;
          writeSseStreamChunk(res, chunk);
        }

        if (!isClientDisconnected && !res.writableEnded) {
          res.write("data: [DONE]\n\n");
          res.end();
        }
        return;
      } catch (fallbackErr: any) {
        if (isClientDisconnected || streamAbortController.signal.aborted) {
          if (!res.writableEnded) res.end();
          return;
        }
        console.error("Gateway Fallback Tier also failed:", fallbackErr?.message || fallbackErr);
      }
    }

    if (!isClientDisconnected && !res.writableEnded) {
      res.write(
        `data: ${JSON.stringify({ error: error?.message || "Gemini stream generation error" })}\n\n`
      );
      res.end();
    }
  } finally {
    clearInterval(sseKeepaliveTimer);
  }
});

// 2. Single One-Shot Generation Endpoint
app.post("/api/generate", enforceApiRateLimit(llmRateLimiter), async (req, res) => {
  const abortController = new AbortController();
  let isClientDisconnected = false;
  res.on("close", () => {
    if (!res.writableEnded) {
      isClientDisconnected = true;
      abortController.abort();
    }
  });

  try {
    const {
      model,
      contents,
      prompt,
      config,
      systemInstruction,
      generationConfig,
      structuredOutputEnabled,
      responseSchemaJson,
    } = req.body || {};
    const rawContents = contents ?? prompt;
    const sanitizedContents =
      typeof rawContents === "string"
        ? rawContents.trim()
        : Array.isArray(rawContents)
          ? rawContents.filter(
              (item) => item && typeof item === "object" && !Array.isArray(item)
            )
          : null;
    const hasValidContents =
      (typeof sanitizedContents === "string" && sanitizedContents.length > 0) ||
      (Array.isArray(sanitizedContents) && sanitizedContents.length > 0);
    if (!hasValidContents) {
      return res.status(400).json({ error: "Missing required 'contents' or 'prompt' payload" });
    }
    if (!process.env.GEMINI_API_KEY?.trim()) {
      return res.status(503).json({ error: "Server GEMINI_API_KEY is not configured." });
    }
    const requestContents = sanitizedContents;

    const rawSchemaInput =
      config?.responseSchema ??
      generationConfig?.responseSchema ??
      (structuredOutputEnabled ? responseSchemaJson : undefined);
    let sanitizedResponseSchema: Record<string, any> | undefined;
    if (structuredOutputEnabled || rawSchemaInput !== undefined) {
      const schemaCheck = sanitizeOpenApiResponseSchema(rawSchemaInput);
      if (!schemaCheck.valid || !schemaCheck.schema) {
        return res.status(400).json({
          error: schemaCheck.error || "Invalid OpenAPI 3.0.3 response schema.",
        });
      }
      sanitizedResponseSchema = schemaCheck.schema;
    }

    const activeModel = resolveGeminiModelAlias(model);
    const sanitizedGenConfig = sanitizeGenerationConfig(generationConfig);
    const sanitizedConfig = sanitizeGenerationConfig(config);
    const mergedConfig =
      sanitizedGenConfig || sanitizedConfig || sanitizedResponseSchema || typeof systemInstruction === "string"
        ? {
            ...(sanitizedGenConfig || {}),
            ...(sanitizedConfig || {}),
            ...(sanitizedResponseSchema
              ? { responseMimeType: "application/json", responseSchema: sanitizedResponseSchema }
              : {}),
            ...(typeof systemInstruction === "string" && systemInstruction.trim()
              ? { systemInstruction }
              : {}),
            abortSignal: abortController.signal,
          }
        : { abortSignal: abortController.signal };

    let response: any;
    let fallbackModelUsed: string | undefined;
    try {
      response = await executeWithRetry(
        "Generate",
        () =>
          ai.models.generateContent({
            model: activeModel,
            contents: requestContents,
            config: mergedConfig,
          }),
        2,
        800,
        abortController.signal
      );
    } catch (primaryErr: any) {
      if (isClientDisconnected || abortController.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      const isQuotaOrNotFound =
        primaryErr?.status === 429 ||
        primaryErr?.statusCode === 429 ||
        primaryErr?.status === 404 ||
        (typeof primaryErr?.message === "string" &&
          (primaryErr.message.includes("429") ||
            primaryErr.message.includes("404") ||
            primaryErr.message.includes("RESOURCE_EXHAUSTED") ||
            primaryErr.message.includes("overloaded") ||
            primaryErr.message.includes("not found")));

      if (isQuotaOrNotFound && activeModel !== "gemini-3.1-flash-lite") {
        console.warn(
          `[Gemini Generate Gateway] Primary model ${activeModel} hit quota/error. Cascading defensively to fallback tier gemini-3.1-flash-lite...`
        );
        fallbackModelUsed = "gemini-3.1-flash-lite";
        response = await executeWithRetry(
          "Generate Fallback",
          () =>
            ai.models.generateContent({
              model: "gemini-3.1-flash-lite",
              contents: requestContents,
              config: mergedConfig,
            }),
          2,
          800,
          abortController.signal
        );
      } else {
        throw primaryErr;
      }
    }

    if (isClientDisconnected || res.writableEnded) return;
    res.json({
      text: response?.text ?? "",
      usageMetadata: response?.usageMetadata,
      ...(fallbackModelUsed ? { fallbackModel: fallbackModelUsed } : {}),
    });
  } catch (error: any) {
    if (isClientDisconnected || abortController.signal.aborted) {
      if (!res.writableEnded) res.end();
      return;
    }
    console.error("Gemini Generate Error:", error?.message || error);
    res.status(500).json({ error: error?.message || "Failed to generate content" });
  }
});

// 2b. Server-Side Tool Secret Store & Proxy Execution Gateway
app.post("/api/tools/secrets", enforceApiRateLimit(mcpRateLimiter), (req, res) => {
  try {
    const { toolId, headerName, queryParamName, secretValue } = req.body || {};
    const status = toolSecretStore.setSecret({
      toolId,
      headerName,
      queryParamName,
      secretValue,
    });
    res.json(status);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Invalid tool secret payload" });
  }
});

app.get("/api/tools/secrets/status", enforceApiRateLimit(mcpRateLimiter), (_req, res) => {
  res.json({ secrets: toolSecretStore.getStatusMap() });
});

app.delete("/api/tools/secrets/:toolId", enforceApiRateLimit(mcpRateLimiter), (req, res) => {
  const deleted = toolSecretStore.deleteSecret(req.params.toolId);
  res.json({ deleted, toolId: req.params.toolId });
});

app.post("/api/tools/execute", enforceApiRateLimit(mcpRateLimiter), async (req, res) => {
  try {
    const { toolId, url, method, headers, queryParamMap, bodyTemplate, args } = req.body || {};
    const outcome = await executeServerToolRequest(
      { toolId, url, method, headers, queryParamMap, bodyTemplate, args },
      {
        secretStore: toolSecretStore,
        allowLocalhost: ALLOW_LOCALHOST_MCP,
        allowedHosts: MCP_ALLOWED_HOSTS,
      }
    );
    res.status(outcome.statusCode).json(outcome.payload);
  } catch (err: any) {
    res.status(500).json({
      ok: false,
      status: 500,
      resultText: "",
      error: err?.message || "Tool execution proxy failed",
    });
  }
});

// 3. Persistent Server-Side MCP Proxy Gateway (HTTP SSE + Hardened Local stdio Subprocess JSON-RPC 2.0)
interface StdioMcpSpec {
  command: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
}

const MAX_STDIO_BUFFER_BYTES = 2 * 1024 * 1024;
const MAX_MCP_HTTP_RESPONSE_BYTES = 4 * 1024 * 1024;
const MAX_CONNECTED_MCP_SERVERS = 32;
const MCP_IDLE_TTL_MS = 30 * 60 * 1000;

class StdioMcpConnection {
  private child: ChildProcessWithoutNullStreams | null = null;
  private buffer = "";
  private nextId = 1;
  private pending = new Map<
    string,
    { resolve: (val: any) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }
  >();
  public closed = false;

  constructor(private readonly spec: StdioMcpSpec) {}

  public start(): void {
    if (this.child && !this.closed) return;
    this.closed = false;
    this.buffer = "";
    const spawned = spawn(this.spec.command, this.spec.args, {
      cwd: this.spec.cwd || WORKSPACE_ROOT,
      env: this.spec.env || {},
      stdio: ["pipe", "pipe", "pipe"],
      shell: false,
    });
    this.child = spawned;

    spawned.stdin.on("error", () => {});
    spawned.stdout.on("error", () => {});
    spawned.stderr.on("error", () => {});

    spawned.stdout.setEncoding("utf8");
    spawned.stdout.on("data", (chunk: string) => {
      if (this.buffer.length + chunk.length > MAX_STDIO_BUFFER_BYTES) {
        this.buffer = "";
        this.close();
        return;
      }
      this.buffer += chunk;
      let newlineIdx = this.buffer.indexOf("\n");
      while (newlineIdx !== -1) {
        const line = this.buffer.slice(0, newlineIdx).trim();
        this.buffer = this.buffer.slice(newlineIdx + 1);
        newlineIdx = this.buffer.indexOf("\n");
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          if (
            msg &&
            typeof msg === "object" &&
            !Array.isArray(msg) &&
            msg.id !== undefined &&
            msg.id !== null
          ) {
            const key = String(msg.id);
            const entry = this.pending.get(key);
            if (entry) {
              clearTimeout(entry.timer);
              this.pending.delete(key);
              if (msg.error) {
                const errMsg =
                  typeof msg.error === "object" && typeof msg.error.message === "string"
                    ? msg.error.message
                    : JSON.stringify(msg.error);
                entry.reject(new Error(errMsg));
              } else {
                entry.resolve(msg);
              }
            }
          }
        } catch {
          // Ignore non-JSON diagnostic stdout lines cleanly
        }
      }
    });

    spawned.stderr.setEncoding("utf8");
    spawned.stderr.on("data", (chunk: string) => {
      const text = chunk.trim();
      if (text) {
        console.warn(`[MCP stdio stderr: ${this.spec.command}]`, text.slice(0, 400));
      }
    });

    const rejectAll = (reason: string) => {
      this.closed = true;
      if (this.child === spawned) {
        this.child = null;
      }
      for (const [key, entry] of this.pending.entries()) {
        clearTimeout(entry.timer);
        entry.reject(new Error(reason));
        this.pending.delete(key);
      }
    };

    spawned.on("error", (err) => {
      rejectAll(`MCP stdio process failed: ${err.message}`);
    });

    spawned.on("exit", (code, signal) => {
      rejectAll(`MCP stdio process exited (${code ?? signal ?? "unknown"})`);
    });
  }

  public request(method: string, params: Record<string, any> = {}, timeoutMs = 15000): Promise<any> {
    if (!this.child || this.closed) {
      this.start();
    }
    const child = this.child;
    if (!child || !child.stdin.writable) {
      return Promise.reject(new Error("MCP stdio process stdin is not writable"));
    }
    const id = `stdio-${this.nextId++}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP stdio request "${method}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      const payload = JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";
      try {
        child.stdin.write(payload, "utf8");
      } catch (writeErr: any) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new Error(writeErr?.message || "Failed to write to MCP stdio stdin"));
      }
    });
  }

  public notify(method: string, params: Record<string, any> = {}): void {
    if (!this.child || this.closed || !this.child.stdin.writable) return;
    try {
      this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n", "utf8");
    } catch {
      // ignore closed pipe on notification
    }
  }

  public close(): void {
    this.closed = true;
    for (const [key, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error("MCP stdio connection terminated"));
      this.pending.delete(key);
    }
    if (this.child) {
      const proc = this.child;
      this.child = null;
      try {
        proc.kill("SIGTERM");
      } catch {}
      const killTimer = setTimeout(() => {
        try {
          if (!proc.killed) {
            proc.kill("SIGKILL");
          }
        } catch {
          // ignore already exited process
        }
      }, 2000);
      killTimer.unref?.();
    }
  }
}

interface CachedMcpServer {
  url: string;
  type: "sse" | "stdio";
  serverInfo?: Record<string, any>;
  tools: any[];
  connectedAt: number;
  lastUsedAt: number;
  headers?: Record<string, string>;
  stdioSpec?: StdioMcpSpec;
  stdioProc?: StdioMcpConnection;
}

const connectedMcpServers = new Map<string, CachedMcpServer>();

function pruneMcpServerCache(): void {
  const now = Date.now();
  for (const [key, entry] of connectedMcpServers.entries()) {
    if (now - entry.lastUsedAt > MCP_IDLE_TTL_MS) {
      entry.stdioProc?.close();
      connectedMcpServers.delete(key);
    }
  }
  while (connectedMcpServers.size >= MAX_CONNECTED_MCP_SERVERS) {
    const oldestKey = connectedMcpServers.keys().next().value;
    if (!oldestKey) break;
    const oldest = connectedMcpServers.get(oldestKey);
    oldest?.stdioProc?.close();
    connectedMcpServers.delete(oldestKey);
  }
}

function resolveConfinedStdioCwd(requestedCwd?: string): string {
  if (!requestedCwd || !requestedCwd.trim()) return WORKSPACE_ROOT;
  const resolved = path.resolve(WORKSPACE_ROOT, requestedCwd.trim());
  if (resolved !== WORKSPACE_ROOT && !resolved.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error("stdio MCP working directory must remain inside workspace root");
  }
  return resolved;
}

async function postMcpJsonRpc(
  url: string,
  payload: Record<string, any>,
  customHeaders?: Record<string, string>,
  timeoutMs = 12000
): Promise<any> {
  const validation = validateMcpHttpUrl(url, {
    allowLocalhost: ALLOW_LOCALHOST_MCP,
    allowedHosts: MCP_ALLOWED_HOSTS,
  });
  if (!validation.valid || !validation.url) {
    throw new Error(validation.reason || "Blocked MCP target URL");
  }

  const safeHeaders = sanitizeMcpHeaders(customHeaders);
  const res = await fetch(validation.url.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...safeHeaders,
    },
    body: JSON.stringify(payload),
    redirect: "manual",
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (res.status >= 300 && res.status < 400) {
    await res.body?.cancel?.().catch(() => {});
    throw new Error(`MCP Server attempted HTTP redirect (${res.status}), rejected by security policy`);
  }

  if (!res.ok) {
    await res.body?.cancel?.().catch(() => {});
    throw new Error(`MCP Server responded with status ${res.status} ${res.statusText}`);
  }

  const contentLengthHeader = Number(res.headers.get("content-length"));
  if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_MCP_HTTP_RESPONSE_BYTES) {
    await res.body?.cancel?.().catch(() => {});
    throw new Error(`MCP server response exceeds maximum allowed size (${MAX_MCP_HTTP_RESPONSE_BYTES} bytes)`);
  }

  const contentType = res.headers.get("content-type") || "";
  let rawText = "";
  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_MCP_HTTP_RESPONSE_BYTES) {
            throw new Error(
              `MCP server response stream exceeded maximum allowed size (${MAX_MCP_HTTP_RESPONSE_BYTES} bytes)`
            );
          }
          rawText += decoder.decode(value, { stream: true });
        }
      }
      rawText += decoder.decode();
    } finally {
      await reader.cancel().catch(() => {});
    }
  } else {
    const declaredLength = Number(res.headers.get("content-length") || "0");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_MCP_HTTP_RESPONSE_BYTES) {
      await res.body?.cancel?.().catch(() => {});
      throw new Error(
        `MCP server response exceeded maximum allowed size (${MAX_MCP_HTTP_RESPONSE_BYTES} bytes)`
      );
    }
    rawText = await res.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_MCP_HTTP_RESPONSE_BYTES) {
      throw new Error(
        `MCP server response exceeded maximum allowed size (${MAX_MCP_HTTP_RESPONSE_BYTES} bytes)`
      );
    }
  }
  if (!rawText.trim()) return {};

  if (
    contentType.includes("text/event-stream") ||
    rawText.trimStart().startsWith("event:") ||
    rawText.trimStart().startsWith("data:")
  ) {
    const dataLines = rawText
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    for (let i = dataLines.length - 1; i >= 0; i--) {
      try {
        const parsed = JSON.parse(dataLines[i]);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed;
        }
      } catch {
        // continue searching previous SSE data frame
      }
    }
    throw new Error("MCP server returned unreadable SSE response");
  }

  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid JSON-RPC object");
    }
    return parsed;
  } catch {
    throw new Error("MCP server returned invalid JSON response");
  }
}

async function connectStdioMcpServer(
  keyUrl: string,
  spec: StdioMcpSpec
): Promise<CachedMcpServer> {
  const safeSpec = sanitizeStdioMcpSpec(spec, process.env, EXTRA_STDIO_COMMANDS);
  const confinedCwd = resolveConfinedStdioCwd(safeSpec.cwd);
  const finalizedSpec: StdioMcpSpec = {
    command: safeSpec.command,
    args: safeSpec.args,
    cwd: confinedCwd,
    env: safeSpec.env,
  };

  pruneMcpServerCache();
  const prev = connectedMcpServers.get(keyUrl);
  if (prev?.stdioProc) {
    prev.stdioProc.close();
  }
  const proc = new StdioMcpConnection(finalizedSpec);
  proc.start();

  try {
    let serverInfo: Record<string, any> | undefined;
    try {
      const initData = await proc.request("initialize", {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "lm-workspace", version: "1.0.0" },
      });
      serverInfo = initData?.result?.serverInfo;
      proc.notify("notifications/initialized", {});
    } catch {
      // Allow minimal stdio MCP servers that skip initialize
    }

    const listData = await proc.request("tools/list", {});
    const tools = Array.isArray(listData?.result?.tools) ? listData.result.tools : [];
    const now = Date.now();
    const entry: CachedMcpServer = {
      url: keyUrl,
      type: "stdio",
      serverInfo,
      tools,
      connectedAt: now,
      lastUsedAt: now,
      stdioSpec: finalizedSpec,
      stdioProc: proc,
    };
    connectedMcpServers.set(keyUrl, entry);
    return entry;
  } catch (err) {
    proc.close();
    throw err;
  }
}

app.use("/api/mcp", enforceApiRateLimit(mcpRateLimiter));

app.post("/api/mcp/connect", async (req, res) => {
  const handshakeStartMs = Date.now();
  try {
    const { url, headers, type, command, args, cwd, env } = req.body || {};

    if (type === "stdio" || (!url && command)) {
      if (!command || typeof command !== "string") {
        return res.status(400).json({ error: "Missing required command parameter for stdio MCP server" });
      }
      const parsedArgs = Array.isArray(args)
        ? args.map((a) => String(a))
        : typeof args === "string" && args.trim()
          ? args.trim().split(/\s+/)
          : [];
      const keyUrl = normalizeMcpCacheKey(url, "stdio", command);
      try {
        const entry = await connectStdioMcpServer(keyUrl, {
          command: command.trim(),
          args: parsedArgs,
          cwd: typeof cwd === "string" && cwd.trim() ? cwd.trim() : undefined,
          env: env && typeof env === "object" ? env : undefined,
        });
        return res.json({
          connected: true,
          type: "stdio",
          url: entry.url,
          serverInfo: entry.serverInfo,
          protocolVersion: "2024-11-05",
          handshakeMs: Date.now() - handshakeStartMs,
          tools: entry.tools,
          cachedAt: entry.connectedAt,
        });
      } catch (validationErr: any) {
        return res.status(400).json({ error: validationErr.message || "Invalid stdio MCP configuration" });
      }
    }

    if (!url || typeof url !== "string") {
      return res.status(400).json({ error: "Missing required MCP url parameter" });
    }

    const urlCheck = validateMcpHttpUrl(url, {
      allowLocalhost: ALLOW_LOCALHOST_MCP,
      allowedHosts: MCP_ALLOWED_HOSTS,
    });
    if (!urlCheck.valid || !urlCheck.url) {
      return res.status(400).json({ error: urlCheck.reason || "Blocked MCP URL" });
    }
    const cleanUrl = urlCheck.url.toString();
    const safeHeaders = sanitizeMcpHeaders(headers);

    let serverInfo: Record<string, any> | undefined;
    let protocolVersion = "2024-11-05";
    try {
      const initData: any = await postMcpJsonRpc(
        cleanUrl,
        {
          jsonrpc: "2.0",
          id: `mcp-init-${Date.now()}`,
          method: "initialize",
          params: {
            protocolVersion: "2024-11-05",
            capabilities: {},
            clientInfo: { name: "lm-workspace", version: "1.0.0" },
          },
        },
        safeHeaders
      );
      serverInfo = initData?.result?.serverInfo;
      if (typeof initData?.result?.protocolVersion === "string") {
        protocolVersion = initData.result.protocolVersion;
      }

      await postMcpJsonRpc(
        cleanUrl,
        {
          jsonrpc: "2.0",
          method: "notifications/initialized",
          params: {},
        },
        safeHeaders,
        4000
      ).catch(() => {});
    } catch {
      // Some minimal HTTP MCP bridges skip initialize and respond directly to tools/list
    }

    const listData: any = await postMcpJsonRpc(
      cleanUrl,
      {
        jsonrpc: "2.0",
        id: `mcp-list-${Date.now()}`,
        method: "tools/list",
        params: {},
      },
      safeHeaders
    );

    if (listData?.error) {
      return res.status(400).json({ error: listData.error.message || JSON.stringify(listData.error) });
    }

    pruneMcpServerCache();
    const tools = Array.isArray(listData?.result?.tools) ? listData.result.tools : [];
    const connectedAt = Date.now();
    const handshakeMs = connectedAt - handshakeStartMs;
    const entry: CachedMcpServer = {
      url: cleanUrl,
      type: "sse",
      serverInfo,
      tools,
      connectedAt,
      lastUsedAt: connectedAt,
      headers: safeHeaders,
    };
    connectedMcpServers.set(cleanUrl, entry);

    res.json({
      connected: true,
      type: "sse",
      url: cleanUrl,
      serverInfo,
      protocolVersion,
      handshakeMs,
      tools,
      cachedAt: entry.connectedAt,
    });
  } catch (err: any) {
    console.error("MCP Connect Error:", err?.message || err);
    res.status(502).json({ error: err?.message || "Failed to establish MCP server handshake" });
  }
});

app.get("/api/mcp/tools", (req, res) => {
  const rawTargetUrl = typeof req.query.url === "string" ? req.query.url : null;
  if (rawTargetUrl) {
    const targetKey = normalizeMcpCacheKey(rawTargetUrl);
    const cached = connectedMcpServers.get(targetKey) ?? connectedMcpServers.get(rawTargetUrl.trim());
    if (!cached) {
      return res.status(404).json({ error: "MCP server not connected in gateway cache" });
    }
    return res.json({
      url: cached.url,
      type: cached.type,
      serverInfo: cached.serverInfo,
      tools: cached.tools,
      connectedAt: cached.connectedAt,
    });
  }

  const servers = Array.from(connectedMcpServers.values()).map((s) => ({
    url: s.url,
    type: s.type,
    serverInfo: s.serverInfo,
    tools: s.tools,
    connectedAt: s.connectedAt,
  }));
  res.json({ servers });
});

app.post("/api/mcp/call", async (req, res) => {
  try {
    const { url, toolName, args, toolArgs, headers, type, command, cwd, env } = req.body || {};
    if (!toolName || typeof toolName !== "string") {
      return res.status(400).json({ error: "Missing required MCP toolName parameter" });
    }

    const resolvedArgs = toolArgs !== undefined ? toolArgs : args;
    const keyUrl = normalizeMcpCacheKey(url, type, command);
    const cached = keyUrl ? connectedMcpServers.get(keyUrl) : undefined;

    if (type === "stdio" || cached?.type === "stdio") {
      let stdioEntry = cached;
      if (!stdioEntry || !stdioEntry.stdioProc || stdioEntry.stdioProc.closed) {
        const cmd = command || stdioEntry?.stdioSpec?.command;
        if (!cmd || typeof cmd !== "string") {
          return res.status(400).json({ error: "Missing command specification for stdio MCP server" });
        }
        const parsedArgs = Array.isArray(args)
          ? args.map((a: any) => String(a))
          : stdioEntry?.stdioSpec?.args || [];
        try {
          stdioEntry = await connectStdioMcpServer(keyUrl || `stdio://${cmd}`, {
            command: cmd.trim(),
            args: parsedArgs,
            cwd: typeof cwd === "string" ? cwd : stdioEntry?.stdioSpec?.cwd,
            env: env && typeof env === "object" ? env : stdioEntry?.stdioSpec?.env,
          });
        } catch (validationErr: any) {
          return res.status(400).json({ error: validationErr.message || "Invalid stdio MCP configuration" });
        }
      }
      stdioEntry.lastUsedAt = Date.now();
      const callData = await stdioEntry.stdioProc!.request("tools/call", {
        name: toolName,
        arguments: resolvedArgs || {},
      });
      return res.json({ result: callData?.result });
    }

    if (!url || typeof url !== "string") {
      return res.status(400).json({ error: "Missing required MCP url parameter" });
    }

    const urlCheck = validateMcpHttpUrl(url, {
      allowLocalhost: ALLOW_LOCALHOST_MCP,
      allowedHosts: MCP_ALLOWED_HOSTS,
    });
    if (!urlCheck.valid || !urlCheck.url) {
      return res.status(400).json({ error: urlCheck.reason || "Blocked MCP URL" });
    }

    if (cached) {
      cached.lastUsedAt = Date.now();
    }

    const cachedHeaders = cached?.headers;
    const mergedHeaders = { ...(cachedHeaders || {}), ...sanitizeMcpHeaders(headers) };
    const data: any = await postMcpJsonRpc(
      urlCheck.url.toString(),
      {
        jsonrpc: "2.0",
        id: `mcp-call-${Date.now()}`,
        method: "tools/call",
        params: {
          name: toolName,
          arguments: resolvedArgs || {},
        },
      },
      mergedHeaders
    );

    if (data.error) {
      return res.status(400).json({ error: data.error.message || JSON.stringify(data.error) });
    }
    res.json({ result: data.result });
  } catch (err: any) {
    console.error("MCP Proxy Call Error:", err?.message || err);
    res.status(500).json({ error: err?.message || "Failed to execute MCP proxy call" });
  }
});

app.post("/api/mcp/disconnect", (req, res) => {
  const { url, type, command } = req.body || {};
  const cacheKey = normalizeMcpCacheKey(url, type, command);
  if (!cacheKey) {
    return res.status(400).json({ error: "Missing MCP url/serverId to disconnect" });
  }
  const existing = connectedMcpServers.get(cacheKey);
  if (existing?.stdioProc) {
    existing.stdioProc.close();
  }
  connectedMcpServers.delete(cacheKey);
  if (typeof url === "string" && url.trim() && url.trim() !== cacheKey) {
    const alt = connectedMcpServers.get(url.trim());
    alt?.stdioProc?.close();
    connectedMcpServers.delete(url.trim());
  }
  res.json({ disconnected: true, url: cacheKey });
});

// 3b. SSRF-Safe Web Reader Fetch & Search Proxy Endpoints
const MAX_WEB_FETCH_BYTES = 2 * 1024 * 1024;
const WEB_FETCH_TIMEOUT_MS = 12_000;
const MAX_WEB_REDIRECT_HOPS = 3;

function isAllowedWebContentType(contentType: string): boolean {
  const ct = String(contentType || "").toLowerCase().trim();
  if (!ct) return true;
  if (ct.startsWith("text/")) return true;
  if (
    ct.includes("application/json") ||
    ct.includes("application/xml") ||
    ct.includes("application/xhtml+xml") ||
    ct.includes("+xml") ||
    ct.includes("+json")
  ) {
    return true;
  }
  return false;
}

async function readBoundedWebResponseText(
  res: globalThis.Response,
  maxBytes = MAX_WEB_FETCH_BYTES
): Promise<string> {
  const declaredLength = Number(res.headers.get("content-length") || "0");
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    await res.body?.cancel?.().catch(() => {});
    throw new Error(`Response exceeded maximum allowed size (${maxBytes} bytes)`);
  }

  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let totalBytes = 0;
    let rawText = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            throw new Error(`Response stream exceeded maximum allowed size (${maxBytes} bytes)`);
          }
          rawText += decoder.decode(value, { stream: true });
        }
      }
      rawText += decoder.decode();
    } finally {
      await reader.cancel().catch(() => {});
    }
    return rawText;
  }

  const rawText = await res.text();
  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    throw new Error(`Response exceeded maximum allowed size (${maxBytes} bytes)`);
  }
  return rawText;
}

async function performSafeWebFetch(
  rawUrl: string,
  externalSignal?: AbortSignal
): Promise<
  | {
      ok: true;
      finalUrl: string;
      status: number;
      contentType: string;
      headers: Record<string, string>;
      rawText: string;
    }
  | { ok: false; statusCode: number; error: string }
> {
  const initialCheck = validateMcpHttpUrl(rawUrl, { allowLocalhost: false });
  if (!initialCheck.valid || !initialCheck.url) {
    return {
      ok: false,
      statusCode: 400,
      error: initialCheck.reason || "Invalid URL",
    };
  }

  let currentUrl = initialCheck.url.toString();
  const combinedController = new AbortController();
  const timeoutId = setTimeout(() => combinedController.abort(), WEB_FETCH_TIMEOUT_MS);
  const onExternalAbort = () => combinedController.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeoutId);
      return { ok: false, statusCode: 499, error: "Request aborted" };
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    for (let hop = 0; hop <= MAX_WEB_REDIRECT_HOPS; hop++) {
      const response = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: combinedController.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; LMWorkspaceReader/1.0)",
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.9,text/plain;q=0.8,*/*;q=0.5",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location") || "";
        await response.body?.cancel?.().catch(() => {});
        if (hop >= MAX_WEB_REDIRECT_HOPS) {
          return {
            ok: false,
            statusCode: 502,
            error: `Exceeded maximum redirects (${MAX_WEB_REDIRECT_HOPS})`,
          };
        }
        const hopValidation = resolveValidatedRedirectTarget(location, currentUrl);
        if (!hopValidation.valid || !hopValidation.nextUrl) {
          return {
            ok: false,
            statusCode: 400,
            error: hopValidation.reason || "Blocked unsafe redirect target",
          };
        }
        currentUrl = hopValidation.nextUrl;
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel?.().catch(() => {});
        return {
          ok: false,
          statusCode: response.status >= 400 && response.status < 600 ? response.status : 502,
          error: `Target server returned HTTP ${response.status}`,
        };
      }

      const contentType = response.headers.get("content-type") || "";
      if (!isAllowedWebContentType(contentType)) {
        await response.body?.cancel?.().catch(() => {});
        return {
          ok: false,
          statusCode: 415,
          error: `Unsupported binary content type (${contentType || "unknown"})`,
        };
      }

      const safeHeaders: Record<string, string> = {};
      for (const key of ["content-type", "cache-control", "last-modified", "etag", "server"]) {
        const val = response.headers.get(key);
        if (val) safeHeaders[key] = val.slice(0, 512);
      }

      const rawText = await readBoundedWebResponseText(response, MAX_WEB_FETCH_BYTES);
      return {
        ok: true,
        finalUrl: currentUrl,
        status: response.status,
        contentType,
        headers: safeHeaders,
        rawText,
      };
    }

    return { ok: false, statusCode: 502, error: "Too many redirects" };
  } catch (err: any) {
    if (combinedController.signal.aborted) {
      return {
        ok: false,
        statusCode: externalSignal?.aborted ? 499 : 504,
        error: externalSignal?.aborted ? "Request aborted" : "Web request timed out after 12s",
      };
    }
    return {
      ok: false,
      statusCode: 502,
      error: err?.message || "Failed to retrieve target URL",
    };
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

app.post("/api/web/fetch", enforceApiRateLimit(mcpRateLimiter), async (req, res) => {
  const rawUrl = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  if (!rawUrl) {
    return res.status(400).json({ ok: false, error: "Missing required URL" });
  }
  const abortController = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };
  res.on("close", handleClose);

  try {
    const outcome = await performSafeWebFetch(rawUrl, abortController.signal);
    if ("error" in outcome) {
      return res.status(outcome.statusCode).json({
        ok: false,
        url: rawUrl,
        error: outcome.error,
      });
    }

    const extracted = extractWebDocumentFromHtml(
      outcome.rawText,
      outcome.finalUrl,
      outcome.contentType
    );

    return res.json({
      ok: true,
      url: rawUrl,
      finalUrl: outcome.finalUrl,
      status: outcome.status,
      contentType: outcome.contentType,
      headers: outcome.headers,
      title: extracted.title,
      text: extracted.text,
      markdown: extracted.markdown,
      links: extracted.links,
      rawExcerpt: outcome.rawText.slice(0, 64_000),
    });
  } finally {
    res.off("close", handleClose);
  }
});

app.post("/api/web/search", enforceApiRateLimit(mcpRateLimiter), async (req, res) => {
  const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  if (!query) {
    return res.status(400).json({ ok: false, error: "Missing search query" });
  }
  const maxResults =
    typeof req.body?.maxResults === "number" && Number.isFinite(req.body.maxResults)
      ? Math.max(1, Math.min(20, Math.trunc(req.body.maxResults)))
      : 12;

  const abortController = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };
  res.on("close", handleClose);

  try {
    const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query.slice(0, 500))}`;
    const outcome = await performSafeWebFetch(searchUrl, abortController.signal);
    if ("error" in outcome) {
      return res.status(outcome.statusCode).json({
        ok: false,
        query,
        results: [],
        error: outcome.error,
      });
    }

    const results = parseDuckDuckGoHtmlResults(outcome.rawText, maxResults);
    return res.json({
      ok: true,
      query,
      results,
    });
  } finally {
    res.off("close", handleClose);
  }
});

// 4. Multi-Path WebSocket Infrastructure: Gemini Live API + Real-Time Collab Sync Relay
const MAX_LIVE_SESSIONS = 16;
const MAX_SYNC_ROOMS = 256;
const MAX_PEERS_PER_ROOM = 64;
const liveWss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });
const syncWss = new WebSocketServer({ noServer: true, maxPayload: 1 * 1024 * 1024 });
const activeLiveClosers = new Set<() => void>();

interface SyncPeer {
  ws: WebSocket;
  peerId: string;
  peerName: string;
  color: string;
  joinedAt: number;
}

const syncRooms = new Map<string, Map<string, SyncPeer>>();

const broadcastRoomPresence = (roomId: string) => {
  const room = syncRooms.get(roomId);
  if (!room || room.size === 0) return;

  let hasOpenSocket = false;
  for (const peer of room.values()) {
    if (peer.ws.readyState === WebSocket.OPEN) {
      hasOpenSocket = true;
      break;
    }
  }
  if (!hasOpenSocket) return;

  const peers = Array.from(room.values()).map((p) => ({
    id: p.peerId,
    name: p.peerName,
    color: p.color,
    joinedAt: p.joinedAt,
  }));
  const payload = JSON.stringify({
    type: "ROOM_PRESENCE",
    roomId,
    peers,
  });
  for (const peer of room.values()) {
    if (peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(payload);
    }
  }
};

// Route HTTP Upgrade headers to dedicated WebSocket instances
server.on("upgrade", (request, socket, head) => {
  try {
    const url = new URL(request.url || "", `http://${request.headers.host || "localhost"}`);
    const pathname = url.pathname;

    if (pathname === "/api/live" || pathname === "/api/sync") {
      if (isShuttingDown) {
        socket.write("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      if (
        !isAllowedWsOrigin(
          request.headers.origin,
          request.headers.host,
          request.headers["x-forwarded-host"]
        )
      ) {
        socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }

      if (pathname === "/api/live") {
        if (liveWss.clients.size >= MAX_LIVE_SESSIONS) {
          socket.write("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
          socket.destroy();
          return;
        }
        const clientKey = resolveRateLimitClientKey(
          undefined,
          request.headers["x-forwarded-for"],
          request.socket.remoteAddress
        );
        const verdict = liveUpgradeRateLimiter.check(clientKey);
        if (!verdict.allowed) {
          socket.write("HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n");
          socket.destroy();
          return;
        }
        liveWss.handleUpgrade(request, socket, head, (ws) => {
          liveWss.emit("connection", ws, request);
        });
      } else {
        syncWss.handleUpgrade(request, socket, head, (ws) => {
          syncWss.emit("connection", ws, request);
        });
      }
    } else if (pathname.startsWith("/api/")) {
      socket.destroy();
    }
    // Non-API upgrades (e.g. Vite) pass through
  } catch {
    socket.destroy();
  }
});

// A. Gemini Live API WebSocket Handler
liveWss.on("connection", async (clientWs) => {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify({ error: "Server GEMINI_API_KEY is not configured." }));
      clientWs.close(1011, "Gemini API key not configured");
    }
    return;
  }

  if (liveWss.clients.size > MAX_LIVE_SESSIONS) {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify({ error: "Live session capacity reached" }));
      clientWs.close(1013, "Live session capacity reached");
    }
    return;
  }

  let session: any = null;
  let closed = false;

  const closeSession = () => {
    if (closed) return;
    closed = true;
    activeLiveClosers.delete(closeSession);
    try {
      session?.close?.();
    } catch {
      // ignore close errors on torn-down live session
    }
    session = null;
  };
  activeLiveClosers.add(closeSession);

  clientWs.on("close", closeSession);
  clientWs.on("error", () => {
    closeSession();
    try {
      clientWs.close();
    } catch {}
  });

  try {
    session = await ai.live.connect({
      model: "gemini-3.8-live",
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: "Zephyr" } },
        },
        systemInstruction: "You are a helpful assistant inside LM Workspace.",
      },
      callbacks: {
        onmessage: (message) => {
          if (closed || clientWs.readyState !== WebSocket.OPEN) return;
          for (const part of message.serverContent?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
            }
          }
          if (message.serverContent?.interrupted && clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ interrupted: true }));
          }
        },
        onerror: (err: any) => {
          console.error("Upstream Live API error:", err?.message || err);
          if (!closed && clientWs.readyState === WebSocket.OPEN) {
            try {
              clientWs.send(
                JSON.stringify({ error: err?.message || "Upstream Live API session error" })
              );
            } catch {}
          }
          closeSession();
          if (clientWs.readyState === WebSocket.OPEN) {
            try {
              clientWs.close(1011, "Upstream live session error");
            } catch {}
          }
        },
        onclose: () => {
          closeSession();
          if (clientWs.readyState === WebSocket.OPEN) {
            try {
              clientWs.close(1000, "Upstream live session closed");
            } catch {}
          }
        },
      },
    });

    if (closed) {
      try {
        session?.close?.();
      } catch {}
      return;
    }

    clientWs.on("message", (data) => {
      if (closed || !session) return;
      try {
        const raw = typeof data === "string" ? data : data.toString();
        if (raw.length > 4 * 1024 * 1024) return;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
        if (
          typeof parsed.audio === "string" &&
          parsed.audio.length > 0 &&
          parsed.audio.length <= 2_000_000
        ) {
          session.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (typeof parsed.text === "string" && parsed.text.length > 0) {
          session.sendRealtimeInput({
            text: parsed.text.slice(0, 16000),
          });
        }
      } catch (e: any) {
        if (!(e instanceof SyntaxError)) {
          console.error("Live API input error:", e?.message || e);
        }
      }
    });
  } catch (err: any) {
    console.error("Live API connection error:", err?.message || err);
    closeSession();
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify({ error: err?.message || "Live API connection failed" }));
      clientWs.close();
    }
  }
});

// B. Real-Time Collaborative Presence & Sync Relay Handler (with 30s ping / 60s zombie eviction)
syncWss.on("connection", (clientWs, req) => {
  try {
    const url = new URL(req.url || "", `http://${req.headers.host || "localhost"}`);
    const { roomId, peerId, peerName, color } = sanitizeSyncConnectionParams(url.searchParams);

    if (!syncRooms.has(roomId)) {
      if (syncRooms.size >= MAX_SYNC_ROOMS) {
        clientWs.close(1013, "Sync room capacity reached");
        return;
      }
      syncRooms.set(roomId, new Map());
    }
    const room = syncRooms.get(roomId)!;
    if (!room.has(peerId) && room.size >= MAX_PEERS_PER_ROOM) {
      clientWs.close(1013, "Sync room peer limit reached");
      return;
    }

    const wsWithAlive = clientWs as WebSocket & { isAlive?: boolean };
    wsWithAlive.isAlive = true;
    wsWithAlive.on("pong", () => {
      wsWithAlive.isAlive = true;
    });

    const previousPeer = room.get(peerId);
    if (previousPeer && previousPeer.ws !== clientWs) {
      try {
        previousPeer.ws.close(4000, "Replaced by newer peer connection");
      } catch {
        try {
          previousPeer.ws.terminate();
        } catch {}
      }
    }

    room.set(peerId, { ws: clientWs, peerId, peerName, color, joinedAt: Date.now() });
    broadcastRoomPresence(roomId);

    clientWs.on("message", (raw) => {
      try {
        const rawStr = typeof raw === "string" ? raw : raw.toString();
        if (rawStr.length > 1024 * 1024) return;
        const msg = JSON.parse(rawStr);
        const safeFrame = sanitizeSyncRelayFrame(msg, peerId, roomId);
        if (!safeFrame) return;

        const forwardPayload = JSON.stringify(safeFrame);
        for (const [id, peer] of room.entries()) {
          if (id !== peerId && peer.ws.readyState === WebSocket.OPEN) {
            peer.ws.send(forwardPayload);
          }
        }
      } catch (err: any) {
        if (!(err instanceof SyntaxError)) {
          console.error("[Sync Relay] Message dispatch error:", err?.message || err);
        }
      }
    });

    clientWs.on("close", () => {
      const currentRoom = syncRooms.get(roomId);
      if (currentRoom && currentRoom.get(peerId)?.ws === clientWs) {
        currentRoom.delete(peerId);
        if (currentRoom.size === 0) {
          syncRooms.delete(roomId);
        } else {
          broadcastRoomPresence(roomId);
        }
      }
    });

    clientWs.on("error", () => {
      try {
        clientWs.close();
      } catch {}
    });
  } catch (err: any) {
    console.error("[Sync Relay] Connection setup error:", err?.message || err);
    try {
      clientWs.close();
    } catch {}
  }
});

// Heartbeat interval: pings every 30s and terminates sockets unresponsive for two cycles (60s)
const syncHeartbeatTimer = setInterval(() => {
  for (const client of syncWss.clients) {
    const ws = client as WebSocket & { isAlive?: boolean };
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch {
      ws.terminate();
    }
  }
}, 30000);
syncHeartbeatTimer.unref();

// Express JSON / payload error handler returning structured JSON instead of stack traces
app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!err) return next();
  if (err.type === "entity.too.large" || err.status === 413) {
    return res.status(413).json({ error: "Request JSON payload exceeds allowed limit" });
  }
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({ error: "Malformed JSON request body" });
  }
  return res.status(err.status || 500).json({ error: err.message || "Internal server error" });
});

// 5. Vite Middleware (Dev) or Static Assets with Precompressed .br/.gz Delivery (Prod)
const STATIC_CONTENT_TYPES: Record<string, string> = {
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
};

// Return structured JSON 404 for unknown /api/* routes in both dev and production
app.all("/api/*", (_req, res) => {
  res.status(404).json({ error: "API route not found" });
});

const isProd = process.env.NODE_ENV === "production";
if (!isProd) {
  const enableHmr = process.env.ENABLE_HMR === "true";
  if (!enableHmr) {
    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript");
      res.setHeader("Cache-Control", "no-store");
      res.send(`const sheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
const cspNonce = "document" in globalThis ? document.querySelector("meta[property=csp-nonce]")?.nonce : void 0;
let lastInsertedStyle;
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (cspNonce) {
      style.setAttribute("nonce", cspNonce);
    }
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => {
        lastInsertedStyle = void 0;
      }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.parentNode?.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== "." && url[0] !== "/")) return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return \`\${pathname}?\${queryToInject}\${search ? "&" + search.slice(1) : ""}\${hash || ""}\`;
}
export function createHotContext(_ownerPath) {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay {}
`);
    });
  }
  const vitePromise = (async () => {
    const { createServer: createViteServer } = await import("vite");
    return createViteServer({
      server: enableHmr
        ? {
            middlewareMode: true,
            hmr: { server },
          }
        : {
            middlewareMode: true,
            hmr: false,
            ws: false,
          },
      appType: "spa",
    });
  })();
  vitePromise.catch((err) => {
    console.error("[LM Workspace] Failed to initialize Vite dev middleware:", err);
  });
  app.use(async (req, res, next) => {
    try {
      const vite = await vitePromise;
      vite.middlewares(req, res, next);
    } catch (err) {
      next(err);
    }
  });
} else {
  const distDir = path.resolve(__dirname, "dist");

  // Serve precompressed .br / .gz production bundles when client accepts them
  app.use((req, res, next) => {
    if ((req.method !== "GET" && req.method !== "HEAD") || req.headers.range) {
      return next();
    }
    let rawRelPath: string;
    try {
      rawRelPath = decodeURIComponent(req.path || "/").replace(/^\/+/, "");
    } catch {
      return next();
    }
    const cleanRelPath = rawRelPath === "" ? "index.html" : rawRelPath;
    if (cleanRelPath.endsWith(".br") || cleanRelPath.endsWith(".gz")) {
      return next();
    }
    const resolvedBase = path.resolve(distDir, cleanRelPath);
    if (!resolvedBase.startsWith(distDir + path.sep)) {
      return next();
    }
    const ext = path.extname(resolvedBase).toLowerCase();
    const contentType = STATIC_CONTENT_TYPES[ext];
    if (!contentType) {
      return next();
    }

    const acceptedEncodings = parseAcceptEncoding(req.headers["accept-encoding"]);
    const acceptsBr = acceptedEncodings.has("br");
    const acceptsGzip = acceptedEncodings.has("gzip");
    const candidate = acceptsBr && fs.existsSync(`${resolvedBase}.br`)
      ? { file: `${resolvedBase}.br`, encoding: "br" }
      : acceptsGzip && fs.existsSync(`${resolvedBase}.gz`)
        ? { file: `${resolvedBase}.gz`, encoding: "gzip" }
        : null;

    if (!candidate) return next();

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Encoding", candidate.encoding);
    res.setHeader("Vary", "Accept-Encoding");
    if (ext === ".html") {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    } else if (req.path.startsWith("/assets/")) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } else {
      res.setHeader("Cache-Control", "public, max-age=3600");
    }
    return res.sendFile(candidate.file);
  });

  app.use(
    "/assets",
    express.static(path.resolve(distDir, "assets"), {
      maxAge: "1y",
      immutable: true,
    })
  );
  app.use(
    express.static(distDir, {
      maxAge: "1h",
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(".html")) {
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        }
      },
    })
  );
  app.get("*", (_req, res) => {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.sendFile(path.resolve(distDir, "index.html"));
  });
}

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, "0.0.0.0", () => {
  console.log(`[LM Workspace] Server listening on http://0.0.0.0:${PORT}`);
});

// Graceful shutdown releasing child MCP subprocesses, Live sessions, WebSocket servers, and timers
let isShuttingDown = false;
const shutdownServer = () => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  clearInterval(syncHeartbeatTimer);
  for (const closeLive of Array.from(activeLiveClosers)) {
    closeLive();
  }
  for (const entry of connectedMcpServers.values()) {
    entry.stdioProc?.close();
  }
  connectedMcpServers.clear();
  for (const client of liveWss.clients) {
    try {
      client.close(1001, "Server shutting down");
    } catch {}
  }
  for (const client of syncWss.clients) {
    try {
      client.close(1001, "Server shutting down");
    } catch {}
  }
  try {
    liveWss.close();
  } catch {}
  try {
    syncWss.close();
  } catch {}
  const forceExitTimer = setTimeout(() => {
    process.exit(0);
  }, 5000);
  forceExitTimer.unref?.();
  server.close(() => {
    clearTimeout(forceExitTimer);
    process.exit(0);
  });
};

process.on("SIGTERM", shutdownServer);
process.on("SIGINT", shutdownServer);
