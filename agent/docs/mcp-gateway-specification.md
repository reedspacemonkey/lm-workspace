# Anthropic Model Context Protocol (MCP) Integration Specification
**Universal Context & Tool Interoperability Standard for LM Workspace**
*Status: Approved Engineering Specification | Version: 1.0.0*

---

## 1. Architectural Motivation & Executive Summary

### 1.1 Motivation for Standardized Tooling
LM Workspace integrates built-in local tools (`execute_python_code`, `read_url_content`, `search_past_sessions`, `write_file`, `read_file`, `list_workspace_files`, `delete_workspace_file`) inside `src/lib/toolExecutor.ts`. Beyond built-ins, developers also need dynamic extensibility:
- Attaching new databases or APIs should work without modifying `src/lib/toolExecutor.ts` or redeploying.
- Third-party systems (PostgreSQL, GitHub, Notion, Slack, Jira, Figma) should not require bundling static client credentials.
- Structured schemas and tool parameters should be discovered dynamically between external servers and the LLM.

### 1.2 The Model Context Protocol (MCP) Solution
The **Model Context Protocol (MCP)**, open-sourced by Anthropic, is an open standard designed to connect AI assistants to tools, data sources, and computational sandboxes via standardized **JSON-RPC 2.0** messages.

By implementing an **MCP Client Gateway**, LM Workspace achieves:
1. **Dynamic Tool Extensibility:** Users can attach any community or custom MCP server simply by entering an SSE/HTTP endpoint or running a local CLI daemon.
2. **Standardized Context Payloads:** Automatic schema validation and structured metadata injection across tools, prompts, and resources.
3. **Decoupled Security Boundaries:** Separation of execution sandboxes from the client UI with explicit human-in-the-loop authorization.

---

## 2. High-Level Gateway Architecture

Because web browsers run inside sandboxed environments without direct host OS process-spawning capabilities (`child_process`), LM Workspace implements a **Hybrid Transport Gateway**:

```
 ┌──────────────────────────────────────────────────────────────┐
 │                      BROWSER CLIENT (React)                  │
 │                                                              │
 │  • Tool Permission UI Modal (User Approval Gate)            │
 │  • Dynamic MCP Settings & Connection Registry                │
 │  • GoogleGenAI Function Declaration Mapper                   │
 └──────────────────────────────┬───────────────────────────────┘
                                │ JSON-RPC over HTTP / SSE
 ┌──────────────────────────────▼───────────────────────────────┐
 │                  EXPRESS BACKEND GATEWAY (server.ts)         │
 │                                                              │
 │  • /api/mcp/connect   (Validates & initializes transports)   │
 │  • /api/mcp/tools     (Aggregates tools from all active svrs)│
 │  • /api/mcp/call      (Dispatches tool call with auth token) │
 │  • /api/mcp/disconnect(Tears down cached HTTP/stdio session) │
 └──────────────┬───────────────────────────────┬───────────────┘
                │ SSE / Streamable HTTP         │ Local stdio Subprocess
 ┌──────────────▼───────────────┐ ┌─────────────▼───────────────┐
 │    Remote MCP Server (SSE)   │ │   Local Host MCP Server     │
 │  (e.g., GitHub, Postgres,    │ │  (e.g., SQLite, local git,  │
 │   Filesystem, Google Drive)  │ │   custom developer script)  │
 └──────────────────────────────┘ └─────────────────────────────┘
```

---

## 3. Protocol Message Exchange & Lifecycle

MCP follows a strict JSON-RPC 2.0 lifecycle:

### Phase 1: Initialization & Handshake
The client initiates the connection and negotiates protocol capabilities:

```json
// Client -> Server (Request: initialize)
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "initialize",
  "params": {
    "protocolVersion": "2024-11-05",
    "capabilities": {
      "roots": { "listChanged": true },
      "sampling": {}
    },
    "clientInfo": {
      "name": "lm-workspace",
      "version": "1.0.0"
    }
  }
}
```

```json
// Server -> Client (Response: initialize)
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "protocolVersion": "2024-11-05",
    "capabilities": {
      "tools": { "listChanged": true },
      "resources": { "subscribe": true },
      "prompts": {}
    },
    "serverInfo": {
      "name": "postgres-mcp-server",
      "version": "0.4.1"
    }
  }
}
```

```json
// Client -> Server (Notification: initialized)
{
  "jsonrpc": "2.0",
  "method": "notifications/initialized"
}
```

---

### Phase 2: Tool Discovery (`tools/list`)
Upon initialization, the client queries available tools:

```json
// Client -> Server (Request: tools/list)
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/list",
  "params": {}
}
```

```json
// Server -> Client (Response: tools/list)
{
  "jsonrpc": "2.0",
  "id": 2,
  "result": {
    "tools": [
      {
        "name": "query_database",
        "description": "Execute a read-only SQL SELECT statement against the connected PostgreSQL database.",
        "inputSchema": {
          "type": "object",
          "properties": {
            "sql": {
              "type": "string",
              "description": "SQL query string"
            }
          },
          "required": ["sql"]
        }
      }
    ]
  }
}
```

---

### Phase 3: Tool Invocation (`tools/call`)
When the LLM generates a function call, the client executes it via the server:

```json
// Client -> Server (Request: tools/call)
{
  "jsonrpc": "2.0",
  "id": 3,
  "method": "tools/call",
  "params": {
    "name": "query_database",
    "arguments": {
      "sql": "SELECT id, name, email FROM users ORDER BY created_at DESC LIMIT 5;"
    }
  }
}
```

```json
// Server -> Client (Response: tools/call)
{
  "jsonrpc": "2.0",
  "id": 3,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "[{\"id\":101,\"name\":\"Alice\",\"email\":\"alice@example.com\"},{\"id\":102,\"name\":\"Bob\",\"email\":\"bob@example.com\"}]"
      }
    ],
    "isError": false
  }
}
```

---

## 4. Google GenAI Function Declaration Translation

To present MCP tools to Google Gemini (`@google/genai`), the gateway normalizes every `mcp_<serverId>_<toolName>` identifier via `formatGeminiMcpFunctionName(serverId, toolName)` (`src/lib/serverSecurity.ts`) so declarations satisfy Gemini's `^[a-zA-Z_][a-zA-Z0-9_.:-]{0,63}$` naming contract (applying a deterministic FNV-1a suffix when combined names exceed 64 characters) and translates JSON Schema `inputSchema` definitions into `FunctionDeclaration` objects; `src/lib/toolExecutor.ts` reverses the mapping back to the upstream server's exact `tool.name` on dispatch:

```typescript
export function mapMcpToolToGeminiFunction(serverId: string, tool: McpTool): any {
  return {
    name: formatGeminiMcpFunctionName(serverId, tool.name),
    description: tool.description,
    parameters: {
      type: "OBJECT",
      properties: tool.inputSchema.properties || {},
      required: tool.inputSchema.required || [],
    },
  };
}
```

---

## 5. Defensive Security & Human-in-the-Loop Governance

### 5.1 Defense-in-Depth & Least Privilege
External MCP servers and host subprocesses operate outside the browser's origin boundary. LM Workspace enforces multi-layer controls across client and server:
1. **Interactive Permission Gate (`McpPermissionDialog.tsx`):**
   - External MCP tools (`mcp_*`), non-GET REST add-ons, and mutating workspace tools (`write_file`, `delete_workspace_file`, `execute_terminal_command`) require explicit user approval (`Allow Once`, `Allow All This Session`, or `Deny`) with inspected JSON arguments unless opted out in Settings.
2. **Server-Side SSRF & Redirect Guards (`src/lib/serverSecurity.ts`):**
   - `/api/mcp/connect`, `/api/mcp/tools`, and `/api/mcp/call` validate remote URLs with `validateMcpHttpUrl(...)` before issuing requests, blocking non-HTTP(S) protocols, embedded URL credentials, cloud metadata endpoints (`169.254.169.254`, `metadata.google.internal`), and private/link-local/loopback CIDR ranges (unless explicitly enabled via `ALLOW_LOCALHOST_MCP=true` or `MCP_ALLOWED_HOSTS`). Server requests use `redirect: "manual"` and fail closed on 3xx redirects.
3. **Subprocess (`stdio`) Confinement (`sanitizeStdioMcpSpec`):**
   - Host `stdio` servers are restricted to an executable allowlist (`npx`, `uvx`, `node`, `python`, `python3`, `deno`, `bun`, `docker` by default, extendable via `MCP_ALLOWED_COMMANDS`), reject shell metacharacters, raw shells, and inline eval flags (`-e`/`--eval`/`-c`), strip server secrets (`GEMINI_API_KEY`) & loader injection env vars (`NODE_OPTIONS`, `LD_*`, `PYTHONPATH`), confine `cwd` inside the workspace root, and cap line buffers (`MAX_STDIO_BUFFER_BYTES = 2 MB`).
4. **Execution Timeout Watchdogs, Response Bounds, Rate Limits & Cache Bounds:**
   - `/api/mcp/*` routes enforce a per-IP fixed-window rate limiter (`mcpRateLimiter`: `90` requests / `60s` via `createFixedWindowRateLimiter` in `src/lib/serverSecurity.ts`) returning `429` with `X-RateLimit-Remaining` and `Retry-After`, and WebSocket upgrades validate origin headers (`isAllowedWsOrigin`) with `/api/live` throttled at `20/min` (`liveUpgradeRateLimiter`).
   - Server HTTP/SSE requests enforce a `12s` timeout and cap outbound MCP HTTP responses at `4 MB` (`MAX_MCP_HTTP_RESPONSE_BYTES = 4 * 1024 * 1024` via `Content-Length` pre-check and bounded chunk reader) (`StdioMcpConnection` enforces `15s` request timeouts and wraps `stdin.write` failures cleanly); client WS/SSE fallbacks enforce `10s` timeouts; active MCP session caches normalize keys via `normalizeMcpCacheKey` and are capped (`MAX_CONNECTED_MCP_SERVERS = 32`) with 30-minute idle eviction closing child processes.

---

## 6. Implemented Architecture in `server.ts`

```typescript
// Implemented Endpoint Surface in server.ts (validated by src/lib/serverSecurity.ts)
// - POST /api/mcp/connect    -> mcpRateLimiter + validateMcpHttpUrl (or sanitizeStdioMcpSpec + cwd confinement)
//                              -> normalizeMcpCacheKey -> JSON-RPC initialize -> notifications/initialized -> tools/list
// - POST /api/mcp/tools      -> mcpRateLimiter -> Aggregate or refresh cached tools with timeout + SSRF guards
// - POST /api/mcp/call       -> mcpRateLimiter -> Execute tools/call (HTTP/SSE w/ redirect: "manual" + 4 MB cap or stdio JSON-RPC)
// - POST /api/mcp/disconnect -> Cleanly close stdio subprocesses and remove normalized cached session entry
```

---

## 7. Implementation Status (Verified through P31)
- [x] **Persistent Server-Side MCP Session & Handshake Proxy (`/api/mcp/connect`, `/api/mcp/tools`, `/api/mcp/call`, `/api/mcp/disconnect` in `server.ts`)**: Implemented server-side JSON-RPC `initialize` -> `notifications/initialized` -> `tools/list` handshake with canonical `normalizeMcpCacheKey` indexing, proxy-aware rate-limit keys (`app.set("trust proxy", 1)` + `resolveRateLimitClientKey`), and bounded `connectedMcpServers` cache (cap `32`, 30m idle eviction), per-IP fixed-window `mcpRateLimiter` (`90/min`), exported `sanitizeMcpHeaders` (stripping hop-by-hop headers, invalid names, & CRLF/NUL characters), dual JSON + SSE `data:` parsing with malformed JSON fallback handling, `12s` HTTP timeout, `4 MB` bounded response streaming (`MAX_MCP_HTTP_RESPONSE_BYTES`) with unread `body?.cancel()` cleanup on redirects/errors, `redirect: "manual"` network validation, and Gemini-compliant `formatGeminiMcpFunctionName` / `sanitizeGeminiFunctionName` declaration formatting (`src/lib/serverSecurity.ts`).
- [x] **Local `stdio` Subprocess MCP Transport (`StdioMcpConnection` in `server.ts` & `SettingsIntegrations.tsx`)**: Implemented host JSON-RPC 2.0 `stdio` transport (`15s` timeout, `2 MB` stdout buffer cap, `try/catch` guarded `stdin.write`, and automatic `proc.close()` teardown when `initialize`/`tools/list` fails) hardened by `sanitizeStdioMcpSpec` (command allowlist, shell/eval flag blocking, `cwd` workspace confinement, filtered env excluding `GEMINI_API_KEY`), paired with `formatGeminiMcpFunctionName` exact matching + multi-underscore `mcp_<id>_<tool>` fallback resolution in `src/lib/toolExecutor.ts`.
- [x] **Client Transport Helpers (`src/lib/mcpClient.ts`)**: Implemented `connectMcpServer`, `callMcpWebSocket`, `callMcpSSE`, `discoverMcpTools`, and `disconnectMcpServer` with `isSafeWebSocketUrl`/`isSafeHttpUrl` checks, `ws.onclose` fast-fail + full listener detachment, `AbortSignal.timeout` (`12s`/`15s`) + `AbortController` SSE POST teardown, and unread error/non-JSON response `body?.cancel?.()` cleanup.
- [x] **Interactive HITL Tool Permission Gate (`src/components/McpPermissionDialog.tsx`)**: Implemented explicit human-in-the-loop modal intercepting state-mutating and external tool calls (`mcp_*`, non-GET REST add-ons, `write_file`, `delete_workspace_file`, `execute_terminal_command`) with structured JSON argument inspection and `Allow Once`, `Allow All This Session`, and `Deny` controls (togglable via `requireToolApproval` in `SettingsDialog.tsx`).
