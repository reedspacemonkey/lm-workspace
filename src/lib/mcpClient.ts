import { isSafeHttpUrl, isSafeWebSocketUrl, sanitizeMcpHeaders } from "./serverSecurity";
import { readBoundedJson, readBoundedResponseText } from "./utils";

export type McpTransportType = "sse" | "websocket" | "stdio";

export interface McpStdioConfig {
  serverId?: string;
  command: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
}

export interface McpConnectResult {
  connected: boolean;
  tools: any[];
  serverInfo?: Record<string, any>;
  cachedAt?: number;
  transport?: McpTransportType;
}

export function normalizeMcpStdioConfig(input: {
  id?: string;
  serverId?: string;
  command?: string;
  args?: string[] | string;
  cwd?: string;
  env?: Record<string, string>;
}): McpStdioConfig {
  const rawCommand = (input.command || "").trim();
  let command = rawCommand;
  let parsedArgs: string[] = [];

  if (Array.isArray(input.args)) {
    parsedArgs = input.args.map((a) => String(a).trim()).filter(Boolean);
  } else if (typeof input.args === "string" && input.args.trim()) {
    parsedArgs = input.args
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  }

  // If user pasted full command line into command field (e.g. "npx -y @modelcontextprotocol/server-memory") with empty args
  if (command && parsedArgs.length === 0 && /\s/.test(command)) {
    const parts = command.split(/\s+/).filter(Boolean);
    command = parts[0] || "";
    parsedArgs = parts.slice(1);
  }

  return {
    serverId: input.serverId || input.id || (command ? `stdio://${command} ${parsedArgs.join(" ")}`.trim() : undefined),
    command,
    args: parsedArgs,
    cwd: input.cwd?.trim() || undefined,
    env: input.env,
  };
}

export function buildJsonRpcRequest(
  method: string,
  params: Record<string, any> = {},
  id?: string | number
): { jsonrpc: "2.0"; id?: string | number; method: string; params: Record<string, any> } {
  const payload: { jsonrpc: "2.0"; id?: string | number; method: string; params: Record<string, any> } = {
    jsonrpc: "2.0",
    method,
    params,
  };
  if (id !== undefined) {
    payload.id = id;
  }
  return payload;
}

export const MAX_MCP_EVENT_FRAME_BYTES = 2 * 1024 * 1024;

export function parseBoundedMcpJsonMessage(
  rawData: unknown,
  maxChars: number = MAX_MCP_EVENT_FRAME_BYTES
): Record<string, any> | null {
  if (typeof rawData !== "string" || !rawData || rawData.length > maxChars) {
    return null;
  }
  try {
    const parsed = JSON.parse(rawData);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, any>;
  } catch {
    return null;
  }
}

function timeoutSignal(ms: number): AbortSignal | undefined {
  return typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
    ? AbortSignal.timeout(ms)
    : undefined;
}

export async function callMcpStdio(
  config: McpStdioConfig,
  toolName: string,
  args: any
): Promise<any> {
  const normalized = normalizeMcpStdioConfig(config);
  const res = await fetch("/api/mcp/call", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: timeoutSignal(15000),
    body: JSON.stringify({
      type: "stdio",
      url: normalized.serverId || `stdio://${normalized.command}`,
      command: normalized.command,
      args: normalized.args,
      cwd: normalized.cwd,
      env: normalized.env,
      toolName,
      toolArgs: args || {},
    }),
  });
  if (!res.ok) {
    const errText = await readBoundedResponseText(res, 16 * 1024, "...").catch(() => "");
    throw new Error(errText || `MCP stdio tool call failed (${res.status})`);
  }
  const data = await readBoundedJson(res, 2 * 1024 * 1024);
  return data.result;
}

export const callMcpWebSocket = (url: string, toolName: string, args: any): Promise<any> => {
  if (!isSafeWebSocketUrl(url)) {
    return Promise.reject(new Error("WebSocket MCP URL must use ws:// or wss://"));
  }
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let settled = false;

    const cleanup = () => {
      clearTimeout(timeout);
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      } catch {}
    };

    const finishResolve = (val: any) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(val);
    };

    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const timeout = setTimeout(() => {
      finishReject(new Error("WebSocket MCP tool call timed out after 10s"));
    }, 10000);

    ws.onopen = () => {
      if (settled) return;
      try {
        const callMsg = {
          jsonrpc: "2.0",
          id: "call-1",
          method: "tools/call",
          params: {
            name: toolName,
            arguments: args || {},
          },
        };
        ws.send(JSON.stringify(callMsg));
      } catch (sendErr: any) {
        finishReject(new Error(sendErr?.message || "Failed to send WebSocket MCP call"));
      }
    };

    ws.onmessage = (event) => {
      const response = parseBoundedMcpJsonMessage(event.data);
      if (!response) return;
      if (response.id === "call-1") {
        if (response.error) {
          finishReject(new Error(response.error.message || JSON.stringify(response.error)));
        } else {
          finishResolve(response.result);
        }
      }
    };

    ws.onerror = () => {
      finishReject(new Error("WebSocket connection error"));
    };

    ws.onclose = () => {
      finishReject(new Error("WebSocket closed before MCP response received"));
    };
  });
};

export const callMcpSSE = async (
  url: string,
  toolName: string,
  args: any,
  headers?: Record<string, string>
): Promise<any> => {
  if (!isSafeHttpUrl(url)) {
    throw new Error("SSE MCP URL must use http:// or https://");
  }
  // Try direct EventSource + POST first, falling back seamlessly to persistent /api/mcp/call proxy
  return new Promise((resolve, reject) => {
    let settled = false;
    let postTimer: ReturnType<typeof setTimeout> | null = null;
    const abortController = new AbortController();
    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource(url);
    } catch {
      eventSource = null;
    }
    let postUrl = url;

    const cleanup = () => {
      clearTimeout(timeout);
      if (postTimer) {
        clearTimeout(postTimer);
        postTimer = null;
      }
      abortController.abort();
      if (eventSource) {
        try {
          eventSource.close();
        } catch {}
      }
    };

    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("SSE MCP tool call timed out after 10s"));
    }, 10000);

    if (eventSource) {
      eventSource.addEventListener("endpoint", (event: any) => {
        try {
          const endpointUri = String(event.data || "");
          const resolved =
            endpointUri.startsWith("http://") || endpointUri.startsWith("https://")
              ? endpointUri
              : new URL(endpointUri, new URL(url)).toString();
          if (isSafeHttpUrl(resolved)) {
            postUrl = resolved;
          }
        } catch (e) {
          console.warn("Failed to resolve SSE endpoint URI", e);
        }
      });

      eventSource.addEventListener("message", (event: any) => {
        const response = parseBoundedMcpJsonMessage(event?.data);
        if (!response) return;
        if (response.id === "sse-call-1" && !settled) {
          settled = true;
          cleanup();
          if (response.error) {
            reject(new Error(response.error.message || JSON.stringify(response.error)));
          } else {
            resolve(response.result);
          }
        }
      });

      eventSource.onerror = () => {
        // Ignore transient EventSource errors while falling back to /api/mcp/call
      };
    }

    postTimer = setTimeout(async () => {
      if (settled) return;
      try {
        const callMsg = {
          jsonrpc: "2.0",
          id: "sse-call-1",
          method: "tools/call",
          params: {
            name: toolName,
            arguments: args || {},
          },
        };
        const safeHeaders = sanitizeMcpHeaders(headers);
        const postRes = await fetch(postUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...safeHeaders },
          body: JSON.stringify(callMsg),
          signal: abortController.signal,
        });
        if (!postRes.ok) {
          await postRes.body?.cancel?.().catch(() => {});
          throw new Error(`HTTP ${postRes.status} on message POST`);
        }
        const contentType = postRes.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          const json = await readBoundedJson(postRes, 2 * 1024 * 1024);
          if (json && (json.result !== undefined || json.error) && !settled) {
            settled = true;
            cleanup();
            if (json.error) {
              reject(new Error(json.error.message || JSON.stringify(json.error)));
            } else {
              resolve(json.result);
            }
          }
        } else {
          await postRes.body?.cancel?.().catch(() => {});
        }
      } catch (postErr: any) {
        if (settled || abortController.signal.aborted) return;
        let proxyErrMessage: string | null = null;
        try {
          const safeHeaders = sanitizeMcpHeaders(headers);
          const proxyRes = await fetch("/api/mcp/call", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: postUrl, toolName, args, headers: safeHeaders }),
            signal: abortController.signal,
          });
          if (proxyRes.ok && !settled) {
            const proxyJson = await readBoundedJson(proxyRes, 2 * 1024 * 1024);
            settled = true;
            cleanup();
            resolve(proxyJson.result);
            return;
          }
          if (!proxyRes.ok) {
            const errText = await readBoundedResponseText(proxyRes, 16 * 1024, "...").catch(() => "");
            if (errText) {
              try {
                const parsed = JSON.parse(errText);
                proxyErrMessage = parsed?.error ? String(parsed.error) : errText;
              } catch {
                proxyErrMessage = errText;
              }
            }
          } else {
            await proxyRes.body?.cancel?.().catch(() => {});
          }
        } catch {}

        if (!settled) {
          settled = true;
          cleanup();
          reject(new Error(proxyErrMessage || `Failed to POST MCP message: ${postErr.message}`));
        }
      }
    }, 300);
  });
};

export const connectMcpServer = async (
  urlOrConfig: string | ({ type?: McpTransportType; url?: string } & Partial<McpStdioConfig>),
  type: McpTransportType = "sse",
  headers?: Record<string, string>
): Promise<McpConnectResult> => {
  if (typeof urlOrConfig === "object") {
    const serverType = urlOrConfig.type || type;
    if (serverType === "stdio") {
      const stdio = normalizeMcpStdioConfig(urlOrConfig);
      const res = await fetch("/api/mcp/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: timeoutSignal(15000),
        body: JSON.stringify({
          type: "stdio",
          url: stdio.serverId,
          command: stdio.command,
          args: stdio.args,
          cwd: stdio.cwd,
          env: stdio.env,
        }),
      });
      if (!res.ok) {
        const errText = await readBoundedResponseText(res, 16 * 1024, "...").catch(() => "");
        let errMessage = errText;
        if (errText) {
          try {
            const errData = JSON.parse(errText);
            if (errData?.error) errMessage = String(errData.error);
          } catch {}
        }
        throw new Error(errMessage || `Failed to connect stdio MCP (${res.status})`);
      }
      const data = await readBoundedJson(res, 2 * 1024 * 1024);
      return {
        connected: true,
        tools: Array.isArray(data.tools) ? data.tools : [],
        serverInfo: data.serverInfo,
        cachedAt: data.cachedAt,
        transport: "stdio",
      };
    }
    return connectMcpServer(urlOrConfig.url || "", serverType, headers);
  }

  const url = urlOrConfig;
  if (type === "stdio") {
    return connectMcpServer({ type: "stdio", command: url, serverId: url }, "stdio");
  }

  if (type === "sse") {
    try {
      const res = await fetch("/api/mcp/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: timeoutSignal(15000),
        body: JSON.stringify({ url, headers, type: "sse" }),
      });
      if (res.ok) {
        const data = await readBoundedJson(res, 2 * 1024 * 1024);
        return {
          connected: true,
          tools: Array.isArray(data.tools) ? data.tools : [],
          serverInfo: data.serverInfo,
          cachedAt: data.cachedAt,
          transport: "sse",
        };
      }
      await res.body?.cancel?.().catch(() => {});
    } catch {
      // Fall through to direct browser EventSource discovery
    }
  }

  const tools = await discoverMcpTools(url, type);
  return {
    connected: true,
    tools,
    cachedAt: Date.now(),
    transport: type,
  };
};

export const discoverMcpTools = async (
  url: string,
  type: McpTransportType,
  headers?: Record<string, string>
): Promise<any[]> => {
  if (type === "stdio") {
    const res = await connectMcpServer({ type: "stdio", command: url, serverId: url }, "stdio");
    return res.tools;
  }
  if (type === "websocket") {
    if (!isSafeWebSocketUrl(url)) {
      throw new Error("WebSocket MCP URL must use ws:// or wss://");
    }
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      let settled = false;

      const cleanup = () => {
        clearTimeout(timeout);
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
            ws.close();
          }
        } catch {}
      };

      const finishResolve = (tools: any[]) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(tools);
      };

      const finishReject = (err: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const timeout = setTimeout(() => {
        finishReject(new Error("Discovery timed out"));
      }, 8000);

      ws.onopen = () => {
        if (settled) return;
        try {
          ws.send(
            JSON.stringify({
              jsonrpc: "2.0",
              id: "list-1",
              method: "tools/list",
              params: {},
            })
          );
        } catch (sendErr: any) {
          finishReject(new Error(sendErr?.message || "Failed to send WebSocket discovery request"));
        }
      };
      ws.onmessage = (event) => {
        const response = parseBoundedMcpJsonMessage(event.data);
        if (!response) return;
        if (response.id === "list-1") {
          if (response.error) {
            finishReject(new Error(response.error.message || JSON.stringify(response.error)));
          } else if (response.result && Array.isArray(response.result.tools)) {
            finishResolve(response.result.tools);
          } else {
            finishResolve([]);
          }
        }
      };
      ws.onerror = () => {
        finishReject(new Error("WebSocket error during discovery"));
      };
      ws.onclose = () => {
        finishReject(new Error("WebSocket closed during discovery"));
      };
    });
  } else {
    if (!isSafeHttpUrl(url)) {
      throw new Error("SSE MCP URL must use http:// or https://");
    }
    // Prefer server-side handshake gateway (/api/mcp/connect) to bypass CORS
    try {
      const proxyRes = await fetch("/api/mcp/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: timeoutSignal(12000),
        body: JSON.stringify({ url, headers }),
      });
      if (proxyRes.ok) {
        const data = await readBoundedJson(proxyRes, 2 * 1024 * 1024);
        if (Array.isArray(data.tools)) {
          return data.tools;
        }
      } else {
        await proxyRes.body?.cancel?.().catch(() => {});
      }
    } catch {
      // Fallback to direct EventSource discovery below
    }

    return new Promise((resolve, reject) => {
      const eventSource = new EventSource(url);
      let postUrl = url;
      let postTimer: ReturnType<typeof setTimeout> | null = null;
      const abortController = new AbortController();
      let settled = false;

      const cleanup = () => {
        clearTimeout(timeout);
        if (postTimer) {
          clearTimeout(postTimer);
          postTimer = null;
        }
        abortController.abort();
        eventSource.close();
      };

      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error("Discovery timed out"));
      }, 8000);

      eventSource.addEventListener("endpoint", (event: any) => {
        try {
          const endpointUri = String(event.data || "");
          const resolved =
            endpointUri.startsWith("http://") || endpointUri.startsWith("https://")
              ? endpointUri
              : new URL(endpointUri, new URL(url)).toString();
          if (isSafeHttpUrl(resolved)) {
            postUrl = resolved;
          }
        } catch {}
      });

      eventSource.addEventListener("message", (event: any) => {
        const response = parseBoundedMcpJsonMessage(event?.data);
        if (!response) return;
        if (response.id === "list-1" && !settled) {
          settled = true;
          cleanup();
          if (response.result && Array.isArray(response.result.tools)) {
            resolve(response.result.tools);
          } else {
            resolve([]);
          }
        }
      });

      eventSource.onerror = () => {
        if (!settled && eventSource.readyState === EventSource.CLOSED) {
          settled = true;
          cleanup();
          reject(new Error("SSE connection closed during MCP discovery"));
        }
      };

      postTimer = setTimeout(async () => {
        if (settled) return;
        try {
          const safeHeaders = sanitizeMcpHeaders(headers);
          const res = await fetch(postUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...safeHeaders },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: "list-1",
              method: "tools/list",
              params: {},
            }),
            signal: abortController.signal,
          });
          await res.body?.cancel?.().catch(() => {});
          if (!res.ok) {
            throw new Error(`HTTP ${res.status} on MCP tools/list POST`);
          }
        } catch (err) {
          if (!settled && !abortController.signal.aborted) {
            settled = true;
            cleanup();
            reject(err);
          }
        }
      }, 300);
    });
  }
};
