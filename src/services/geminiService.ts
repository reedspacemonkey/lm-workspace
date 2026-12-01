import { isSafeHttpUrl } from "../lib/serverSecurity";
import { readBoundedResponseText } from "../lib/utils";

export const NON_GOOGLE_PROVIDERS: Record<string, string> = {
  // OpenAI
  "gpt-4o": "openai",
  "gpt-4o-mini": "openai",
  "o1": "openai",
  "o3-mini": "openai",
  // Anthropic
  "claude-3-5-sonnet": "anthropic",
  "claude-3-5-haiku": "anthropic",
  "claude-3-opus": "anthropic",
  // DeepSeek
  "deepseek-v3": "deepseek",
  "deepseek-r1": "deepseek",
  // Open / Hugging Face (Gemma)
  "gemma-3n": "huggingface",
  "gemma-2-27b-it": "huggingface",
  "gemma-2-9b-it": "huggingface",
  "gemma-2-2b-it": "huggingface",
  "functiongemma": "huggingface",
  "shieldgemma": "huggingface",
  // Local Llama.cpp
  "llamacpp-local": "llamacpp",
};

export interface CustomApiAddon {
  id: string;
  name: string;
  description: string;
  url: string;
  method: "GET" | "POST";
  apiKeyHeaderName?: string;
  apiKeyValue?: string;
  apiKeyLocation: "header" | "query" | "none";
  schemaJson: string;
  isEnabled: boolean;
}

export interface McpServer {
  id: string;
  name: string;
  type: "sse" | "websocket" | "stdio";
  url: string;
  command?: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
  isEnabled: boolean;
  tools?: any[];
}

export interface GenerationParams {
  model: string;
  temperature: number;
  topP: number;
  topK: number;
  maxOutputTokens: number;
  stopSequences: string[];
  systemInstruction: string;
  safetySettings?: any;
  thinking?: string; // none, fast, low, medium, high
  googleSearch?: boolean;
  toolsJson?: string;
  frequencyPenalty?: number;
  presencePenalty?: number;
  seed?: number;
  steeringPrompt?: string;
  crossChatContext?: boolean;
  enablePython?: boolean;
  enableWorkspace?: boolean;
  enableUrlReader?: boolean;
  enableGraphing?: boolean;
  enableHtmlWidget?: boolean;
  enableWorkspaceDocs?: boolean;
  customApiAddons?: CustomApiAddon[];
  mcpServers?: McpServer[];
  // Advanced Llama.cpp Parameters
  llamacppEndpoint?: string;
  minP?: number;
  tfsZ?: number;
  typicalP?: number;
  mirostatMode?: number;
  mirostatTau?: number;
  mirostatEta?: number;
  repeatPenalty?: number;
}

export interface Message {
  id?: string;
  role: "user" | "model";
  content: string;
  timestamp: number;
  timing?: {
    ttft: number;
    total: number;
    tokens?: number;
  };
  isComparison?: boolean;
  compareModel?: string;
  contentCompare?: string;
  compareTiming?: {
    ttft: number;
    total: number;
    tokens?: number;
  };
  files?: {
    mimeType: string;
    data: string; // base64
    name: string;
  }[];
  notes?: { id: string; text: string; createdAt: number }[];
  toolCalls?: any[];
  toolResponses?: any[];
  isBtw?: boolean;
  modelMetadata?: {
    model: string;
    temperature: number;
  };
}

export const MAX_SSE_LINE_BUFFER_CHARS = 2 * 1024 * 1024;

export function appendBoundedSseBuffer(
  current: string,
  chunk: string,
  maxChars: number = MAX_SSE_LINE_BUFFER_CHARS
): string {
  if (!chunk) return current;
  if (current.length + chunk.length > maxChars) {
    throw new Error(`SSE stream line buffer exceeded maximum allowed size (${maxChars} chars)`);
  }
  return current + chunk;
}

export function waitWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function* streamChat(
  messages: Message[],
  params: GenerationParams,
  signal?: AbortSignal
): AsyncGenerator<{ text: string; functionCalls?: any[]; usageMetadata?: any }, void, unknown> {
  if (signal?.aborted) return;
  let activeModel = params.model;
  const provider = NON_GOOGLE_PROVIDERS[activeModel];

  // If local or non-Google simulated model, execute local logic
  if (provider) {
    if (provider === "llamacpp") {
      const endpoint = (params.llamacppEndpoint || "http://127.0.0.1:8080").trim().replace(/\/$/, "");
      if (!isSafeHttpUrl(endpoint)) {
        throw new Error("Invalid Llama.cpp endpoint URL: must start with http:// or https://");
      }
      const url = `${endpoint}/v1/chat/completions`;

      const chatMessages = messages.map((m) => ({
        role: m.role === "user" ? "user" : "assistant",
        content: m.content,
      }));

      if (params.systemInstruction) {
        chatMessages.unshift({
          role: "system",
          content: params.systemInstruction,
        });
      }

      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
          },
          signal,
          body: JSON.stringify({
            model: "local",
            messages: chatMessages,
            stream: true,
            temperature: params.temperature,
            top_p: params.topP,
            top_k: params.topK,
            max_tokens: params.maxOutputTokens,
            stop: params.stopSequences.length > 0 ? params.stopSequences : undefined,
            frequency_penalty: params.frequencyPenalty,
            presence_penalty: params.presencePenalty,
            min_p: params.minP ?? 0.05,
            tfs_z: params.tfsZ ?? 1.0,
            typical_p: params.typicalP ?? 1.0,
            mirostat: params.mirostatMode ?? 0,
            mirostat_tau: params.mirostatTau ?? 5.0,
            mirostat_eta: params.mirostatEta ?? 0.1,
            repeat_penalty: params.repeatPenalty ?? 1.1,
          }),
        });

        if (!response.ok) {
          const errText = await readBoundedResponseText(response, 4096, "...").catch(() => "");
          throw new Error(
            `HTTP ${response.status}: ${errText || response.statusText || "Local endpoint error"}`
          );
        }

        const reader = response.body?.getReader();
        const decoder = new TextDecoder("utf-8");
        if (!reader) throw new Error("No response body reader available.");

        let buffer = "";
        try {
          while (true) {
            if (signal?.aborted) break;
            const { done, value } = await reader.read();
            if (done) {
              buffer = appendBoundedSseBuffer(buffer, decoder.decode());
            } else {
              buffer = appendBoundedSseBuffer(buffer, decoder.decode(value, { stream: true }));
            }

            const lines = done ? buffer.split("\n") : (() => {
              const split = buffer.split("\n");
              buffer = split.pop() || "";
              return split;
            })();

            for (const line of lines) {
              const cleanedLine = line.trim();
              if (!cleanedLine) continue;
              if (cleanedLine === "data: [DONE]") continue;

              if (cleanedLine.startsWith("data: ")) {
                try {
                  const data = JSON.parse(cleanedLine.substring(6));
                  if (!data || typeof data !== "object" || Array.isArray(data)) continue;
                  const deltaText = data.choices?.[0]?.delta?.content || "";
                  if (deltaText) {
                    yield { text: deltaText };
                  }
                } catch {
                  // ignore JSON parse error in stream line
                }
              }
            }

            if (done) break;
          }
        } finally {
          await reader.cancel().catch(() => {});
        }
      } catch (error: any) {
        if (signal?.aborted || error?.name === "AbortError") {
          return;
        }
        console.error("Local llama.cpp connection error:", error);
        const errText =
          `\n\n❌ **Failed to connect to local Llama.cpp server** at \`${endpoint}\`.\n\n` +
          `**Troubleshooting Steps:**\n` +
          `1. Make sure your local server (e.g. \`llama-server\` or LM Studio) is running on port **${endpoint.split(":").pop() || "8080"}**.\n` +
          `2. Ensure the server is launched with **CORS enabled** (for \`llama-server\`, pass the \`--cors\` flag).\n` +
          `3. Verify that you have a model loaded in your local server context.\n\n` +
          `*Connection Error Details:* \`${error.message}\``;

        const tokens = errText.match(/.{1,4}/g) || [errText];
        for (const token of tokens) {
          if (signal?.aborted) return;
          await waitWithAbort(5, signal);
          if (signal?.aborted) return;
          yield { text: token };
        }
      }
      return;
    }

    const userPrompt = messages[messages.length - 1]?.content || "";
    const pLower = userPrompt.toLowerCase();
    let codeSection = "";

    if (
      pLower.includes("code") ||
      pLower.includes("write") ||
      pLower.includes("function") ||
      pLower.includes("react") ||
      pLower.includes("typescript") ||
      pLower.includes("python") ||
      pLower.includes("html") ||
      pLower.includes("css")
    ) {
      if (pLower.includes("python")) {
        codeSection = `\n\nHere is a clean Python snippet addressing your request:\n\`\`\`python\ndef process_workspace_data(sessions, folders):\n    """\n    Processes active workspace collections and indexes knowledge elements.\n    """\n    parsed_nodes = []\n    for session in sessions:\n        if session.get("isPinned"):\n            parsed_nodes.append({\n                "id": session["id"],\n                "type": "pinned_chat",\n                "weight": 2.5\n            })\n    return parsed_nodes\n\`\`\``;
      } else {
        codeSection = `\n\nHere is a clean React TypeScript component designed for your task:\n\`\`\`typescript\nimport React from "react";\nimport { Sparkles } from "lucide-react";\n\ninterface WorkspaceProps {\n  title: string;\n  status: "active" | "idle";\n}\n\nexport const WorkspaceIndicator: React.FC<WorkspaceProps> = ({ title, status }) => {\n  return (\n    <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary/10 border border-primary/20 transition-colors">\n      <Sparkles className="w-4 h-4 text-primary shrink-0" />\n      <span className="text-xs font-semibold text-foreground">{title} · {status}</span>\n    </div>\n  );\n};\n\`\`\``;
      }
    } else if (
      pLower.includes("math") ||
      pLower.includes("formula") ||
      pLower.includes("equation") ||
      pLower.includes("latex") ||
      pLower.includes("sigma")
    ) {
      codeSection = `\n\nHere is the LaTeX math compilation block for your scientific inquiry:\n\n\$\$ \\mathcal{H}(p, q) = -\\sum_{x \\in \\mathcal{X}} p(x) \\log q(x) \$\$\n\nWhere $\\mathcal{H}(p, q)$ represents the dynamic cross-entropy of our predictive distribution state vectors. You can compile this instantly in your right-hand Document & LaTeX Workstation!`;
    } else if (
      pLower.includes("help") ||
      pLower.includes("command") ||
      pLower.includes("slash") ||
      pLower.includes("how to")
    ) {
      codeSection = `\n\nHere is a quick-start guide of active slash command keywords inside our chat:\n- \`/help\` - Opens the complete onboarding help manual\n- \`/clear\` - Instantly flushes active chat messages from state\n- \`/benchmark\` - Launches latency and TPS calibration simulation runs\n- \`/settings\` - Displays general and UI styling preference controls\n- \`/browse <url>\` - Direct CORS-bypassing Web Browser scraper console`;
    } else if (userPrompt.trim().length > 0) {
      codeSection = `\n\nRegarding your request:\n> *"${userPrompt.length > 150 ? userPrompt.substring(0, 150) + "..." : userPrompt}"*\n\nI have parsed this query and processed its semantic tokens inside the active Workspace buffer.`;
    }

    let simulatedText = "";
    if (provider === "deepseek") {
      if (activeModel === "deepseek-r1") {
        simulatedText = `<think>\nEvaluating user query: "${userPrompt}"\nDetected intent: reasoning verification.\nRe-indexing contextual vectors in workspace.\nConstructing step-by-step logic chain.\nValidating structural code components.\nCompiling optimal solution matrix.\n</think>\n\nGreetings! I am **DeepSeek-R1**, DeepSeek's open reasoning model.\n\nI am initialized in your LM Workspace.${codeSection}`;
      } else {
        simulatedText = `Hello! I am **DeepSeek-V3**, DeepSeek's high-efficiency conversational model.${codeSection}`;
      }
    } else if (provider === "openai") {
      simulatedText = `Hello there! I am **${activeModel === "o1" || activeModel === "o3-mini" ? "OpenAI " + activeModel + " (Reasoning)" : "OpenAI " + activeModel}**.${codeSection}`;
    } else if (provider === "anthropic") {
      simulatedText = `Hello! I am **Anthropic ${activeModel === "claude-3-5-sonnet" ? "Claude 3.5 Sonnet" : activeModel === "claude-3-opus" ? "Claude 3 Opus" : "Claude 3.5 Haiku"}**.${codeSection}`;
    } else if (provider === "huggingface") {
      simulatedText = `Hello! I am **${activeModel}**, a model from Google's open Gemma series, running via Hugging Face.${codeSection}`;
    }

    const tokens = simulatedText.match(/.{1,4}/g) || [simulatedText];
    for (const token of tokens) {
      if (signal?.aborted) return;
      await waitWithAbort(8 + Math.random() * 12, signal);
      if (signal?.aborted) return;
      yield {
        text: token,
        usageMetadata: {
          promptTokenCount: Math.round(userPrompt.length / 4),
          candidatesTokenCount: Math.round(simulatedText.length / 4),
          totalTokenCount: Math.round((userPrompt.length + simulatedText.length) / 4),
        },
      };
    }
    return;
  }

  // Google Gemini Models: execute via server-side streaming API route
  try {
    const response = await fetch("/api/chat/stream", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal,
      body: JSON.stringify({ messages, params }),
    });

    if (!response.ok) {
      const errText = await readBoundedResponseText(response, 4096);
      let errMsg = "";
      if (errText) {
        try {
          const parsed = JSON.parse(errText);
          if (parsed && typeof parsed.error === "string" && parsed.error.trim()) {
            errMsg = parsed.error.trim();
          }
        } catch {
          errMsg = errText.trim().slice(0, 200);
        }
      }
      throw new Error(errMsg || `Server returned HTTP ${response.status}`);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error("Response body is not readable");
    }

    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    try {
      while (true) {
        if (signal?.aborted) break;
        const { done, value } = await reader.read();
        if (done) {
          buffer = appendBoundedSseBuffer(buffer, decoder.decode());
        } else {
          buffer = appendBoundedSseBuffer(buffer, decoder.decode(value, { stream: true }));
        }

        const lines = done ? buffer.split("\n") : (() => {
          const split = buffer.split("\n");
          buffer = split.pop() || "";
          return split;
        })();

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith("data:")) continue;

          const dataContent = trimmed.slice(5).trim();
          if (dataContent === "[DONE]") {
            return;
          }

          try {
            const parsed = JSON.parse(dataContent);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
            if (parsed.error) {
              throw new Error(String(parsed.error));
            }
            yield {
              text: typeof parsed.text === "string" ? parsed.text : "",
              functionCalls: parsed.functionCalls,
              usageMetadata: parsed.usageMetadata,
            };
          } catch (err: any) {
            if (err.message && !err.message.includes("JSON")) {
              throw err;
            }
          }
        }

        if (done) break;
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
  } catch (error) {
    console.error("Gemini API Error:", error);
    throw error;
  }
}

/**
 * Helper to get the Gemini Live API WebSocket endpoint
 */
export function getLiveApiWebSocketUrl(): string {
  if (typeof window === "undefined") return "";
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/api/live`;
}
