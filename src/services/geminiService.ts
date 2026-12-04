import { isSafeHttpUrl, stripSecretsFromCustomAddons } from "../lib/serverSecurity";
import { readBoundedResponseText } from "../lib/utils";

export const NON_GOOGLE_PROVIDERS: Record<string, string> = {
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
  /** Transient legacy/form-only secret field — stripped before persistence and chat requests. */
  apiKeyValue?: string;
  apiKeyLocation: "header" | "query" | "none";
  schemaJson: string;
  isEnabled: boolean;
  handlerCode?: string;
  queryParamMap?: Record<string, string>;
  bodyTemplate?: string;
  secretConfigured?: boolean;
  secretHint?: string;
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
  structuredOutputEnabled?: boolean;
  responseSchemaJson?: string;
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

export interface StreamChatChunk {
  text: string;
  functionCalls?: any[];
  usageMetadata?: any;
  fallbackModel?: string;
  primaryModel?: string;
  notice?: string;
}

export async function* streamChat(
  messages: Message[],
  params: GenerationParams,
  signal?: AbortSignal
): AsyncGenerator<StreamChatChunk, void, unknown> {
  if (signal?.aborted) return;
  let activeModel = params.model || "";
  const provider = NON_GOOGLE_PROVIDERS[activeModel];

  // If local Llama.cpp model, execute local OpenAI-compatible stream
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
      const stopList = Array.isArray(params.stopSequences) ? params.stopSequences : [];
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
          stop: stopList.length > 0 ? stopList : undefined,
          frequency_penalty: params.frequencyPenalty,
          presence_penalty: params.presencePenalty,
          ...(typeof params.seed === "number" && Number.isFinite(params.seed)
            ? { seed: Math.trunc(params.seed) }
            : {}),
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

  const normalizedLower = activeModel.toLowerCase();
  const isGoogleBackedModel =
    !normalizedLower ||
    normalizedLower.startsWith("gemini") ||
    normalizedLower.startsWith("gemma-4");
  if (!isGoogleBackedModel) {
    throw new Error(
      `Model "${activeModel}" is not configured with a live backend. Please select a Google Gemini model or Llama.cpp (Local).`
    );
  }

  const safeParams: GenerationParams = Array.isArray(params.customApiAddons)
    ? {
        ...params,
        customApiAddons: stripSecretsFromCustomAddons<CustomApiAddon>(params.customApiAddons),
      }
    : params;

  // Google Gemini Models: execute via server-side streaming API route
  try {
    const response = await fetch("/api/chat/stream", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal,
      body: JSON.stringify({ messages, params: safeParams }),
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
              fallbackModel:
                typeof parsed.fallbackModel === "string" ? parsed.fallbackModel : undefined,
              primaryModel:
                typeof parsed.primaryModel === "string" ? parsed.primaryModel : undefined,
              notice: typeof parsed.notice === "string" ? parsed.notice : undefined,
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
