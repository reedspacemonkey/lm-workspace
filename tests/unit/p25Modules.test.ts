import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  resolveGeminiModelAlias,
  resolveThinkingLevelName,
  isSafeHttpUrl,
  isSafeWebSocketUrl,
  validateMcpHttpUrl,
  sanitizeStdioMcpSpec,
  sanitizeSyncConnectionParams,
  sanitizeSyncRelayFrame,
} from "@/lib/serverSecurity";
import { buildWebArtifactSrcdoc } from "@/lib/codeBlockActions";
import {
  executeSingleAgentToolCall,
  MAX_SELF_HEAL_ATTEMPTS,
  type ToolExecutionContext,
} from "@/lib/toolExecutor";

function createToolContext(overrides?: Partial<ToolExecutionContext>): ToolExecutionContext {
  return {
    requestToolApproval: vi.fn().mockResolvedValue(true),
    sessions: [],
    knowledge: [],
    appSettings: {
      customApiAddons: [],
      mcpServers: [],
      autonomousSelfHealMode: false,
    },
    selfHealTracker: { attempts: 0, maxAttempts: MAX_SELF_HEAL_ATTEMPTS },
    ...overrides,
  };
}

describe("P25 Audit: Backend Hardening, Stream Cancellation, Client XSS & Efficiency", () => {
  it("resolves Gemini model aliases and thinking levels deterministically", () => {
    expect(resolveGeminiModelAlias()).toBe("gemini-4-hydrogen");
    expect(resolveGeminiModelAlias("gemini-flash-latest")).toBe("gemini-4-hydrogen");
    expect(resolveGeminiModelAlias("gemini-pro-latest")).toBe("gemini-4-argon");
    expect(resolveGeminiModelAlias("gemini-flash-lite-latest")).toBe("gemini-3.1-flash-lite");
    expect(resolveGeminiModelAlias("gemini-4-carbon")).toBe("gemini-4-carbon");

    expect(resolveThinkingLevelName("none", "gemini-4-hydrogen")).toBeUndefined();
    expect(resolveThinkingLevelName("high", "gemini-1.5-pro")).toBeUndefined();
    expect(resolveThinkingLevelName("fast", "gemini-3.1-flash-lite")).toBe("MINIMAL");
    expect(resolveThinkingLevelName("fast", "gemini-4-hydrogen")).toBe("LOW");
    expect(resolveThinkingLevelName("medium", "gemini-4-argon")).toBe("MEDIUM");
    expect(resolveThinkingLevelName("high", "gemini-4-argon")).toBe("HIGH");
  });

  it("validates HTTP/WS schemes and blocks cloud metadata, private CIDRs, mapped IPv6 & credentials", () => {
    expect(isSafeHttpUrl("https://example.com/api")).toBe(true);
    expect(isSafeHttpUrl("http://example.com")).toBe(true);
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("data:text/html,hi")).toBe(false);
    expect(isSafeHttpUrl("file:///etc/passwd")).toBe(false);

    expect(isSafeWebSocketUrl("wss://mcp.example.com/ws")).toBe(true);
    expect(isSafeWebSocketUrl("ws://localhost:8080")).toBe(true);
    expect(isSafeWebSocketUrl("https://mcp.example.com")).toBe(false);

    const blockedUrls = [
      "",
      "not-a-url",
      "ftp://example.com/mcp",
      "file:///etc/passwd",
      "https://user:secret@api.example.com/mcp",
      "http://169.254.169.254/latest/meta-data/",
      "http://169.254.0.10/health",
      "http://metadata.google.internal/computeMetadata/v1/",
      "http://service.internal/admin",
      "http://100.100.100.200/latest/meta-data/",
      "http://10.0.0.5:8080/mcp",
      "http://172.16.4.2/mcp",
      "http://192.168.1.25/mcp",
      "http://100.64.10.2/mcp",
      "http://0.0.0.0:3000/mcp",
      "http://[::ffff:169.254.169.254]/latest",
      "http://[::ffff:a9fe:a9fe]/latest",
      "http://[fe80::1]/mcp",
      "http://[fc00::1]/mcp",
      "http://127.0.0.1:4567/mcp",
      "http://localhost:4567/mcp",
      "http://[::1]:4567/mcp",
    ];

    for (const target of blockedUrls) {
      expect(validateMcpHttpUrl(target, { allowLocalhost: false }).valid).toBe(false);
    }

    expect(validateMcpHttpUrl("https://mcp.example.com/sse").valid).toBe(true);
    expect(validateMcpHttpUrl("http://127.0.0.1:4567/mcp", { allowLocalhost: true }).valid).toBe(true);
    expect(validateMcpHttpUrl("http://[::ffff:7f00:1]:4567/mcp", { allowLocalhost: false }).valid).toBe(false);
    expect(
      validateMcpHttpUrl("http://custom.internal:9000/mcp", {
        allowLocalhost: false,
        allowedHosts: ["custom.internal"],
      }).valid
    ).toBe(true);
  });

  it("enforces stdio MCP command allowlists, flag checks, env filtering & traversal prevention", () => {
    const clean = sanitizeStdioMcpSpec(
      {
        command: "npx",
        args: ["-y", "@modelcontextprotocol/server-memory"],
        cwd: "sandbox/mcp",
        env: { CUSTOM_TOKEN: "ok", "BAD-KEY": "skip" },
      },
      {
        PATH: "/usr/bin",
        HOME: "/home/dev",
        GEMINI_API_KEY: "super-secret-key",
        AWS_SECRET_ACCESS_KEY: "aws-secret",
      }
    );

    expect(clean.command).toBe("npx");
    expect(clean.args).toEqual(["-y", "@modelcontextprotocol/server-memory"]);
    expect(clean.cwd).toBe("sandbox/mcp");
    expect(clean.env.PATH).toBe("/usr/bin");
    expect(clean.env.CUSTOM_TOKEN).toBe("ok");
    expect(clean.env.GEMINI_API_KEY).toBeUndefined();
    expect(clean.env.AWS_SECRET_ACCESS_KEY).toBeUndefined();
    expect(clean.env["BAD-KEY"]).toBeUndefined();

    expect(() => sanitizeStdioMcpSpec({ command: "bash", args: ["-c", "id"] })).toThrow();
    expect(() => sanitizeStdioMcpSpec({ command: "sh", args: [] })).toThrow();
    expect(() => sanitizeStdioMcpSpec({ command: "powershell.exe", args: [] })).toThrow();
    expect(() => sanitizeStdioMcpSpec({ command: "rm", args: ["-rf"] })).toThrow();
    expect(() => sanitizeStdioMcpSpec({ command: "node;id", args: [] })).toThrow();
    expect(() => sanitizeStdioMcpSpec({ command: "../bin/node", args: [] })).toThrow();
    expect(() => sanitizeStdioMcpSpec({ command: "node", args: ["-e", "process.exit(1)"] })).toThrow();
    expect(() => sanitizeStdioMcpSpec({ command: "python3", args: ["-c", "import os"] })).toThrow();
    expect(() =>
      sanitizeStdioMcpSpec({
        command: "node",
        args: ["server.js"],
        env: { NODE_OPTIONS: "--require=/tmp/evil.js" },
      })
    ).toThrow();
    expect(() =>
      sanitizeStdioMcpSpec({
        command: "python",
        args: ["srv.py"],
        env: { GEMINI_API_KEY: "override" },
      })
    ).toThrow();
  });

  it("sanitizes WebSocket /api/sync query params and relay frames without sender/room spoofing", () => {
    const params = sanitizeSyncConnectionParams(
      new URLSearchParams({
        room: "proj/../../admin room",
        peerId: "peer<script>1",
        peerName: "Alex\n\r\tDev",
        color: "javascript:alert(1)",
      })
    );
    expect(params.roomId).toBe("proj_.._.._admin_room");
    expect(params.peerId).toBe("peer_script_1");
    expect(params.peerName).toBe("Alex   Dev");
    expect(params.color).toBe("#8b5cf6");

    expect(sanitizeSyncRelayFrame(null, "p1", "r1")).toBeNull();
    expect(sanitizeSyncRelayFrame([], "p1", "r1")).toBeNull();
    expect(sanitizeSyncRelayFrame({ type: "ADMIN_EXEC" }, "p1", "r1")).toBeNull();

    const frame = sanitizeSyncRelayFrame(
      {
        type: "SYNC_SIGNAL",
        senderId: "spoofed-peer",
        roomId: "other-room",
        sessionId: "sess-123",
        action: "update",
        extraUnsafeProp: "dropped",
      },
      "auth-peer",
      "auth-room"
    );

    expect(frame).not.toBeNull();
    expect(frame?.type).toBe("SYNC_SIGNAL");
    expect(frame?.senderId).toBe("auth-peer");
    expect(frame?.roomId).toBe("auth-room");
    expect(frame?.sessionId).toBe("sess-123");
    expect(frame?.extraUnsafeProp).toBeUndefined();
  });

  it("neutralizes script breakouts and raw HTML injection in Pyodide, Mermaid, and JSX sandbox srcdocs", () => {
    const pyDoc = buildWebArtifactSrcdoc('print("</script><script>alert(1)</script>")', "python");
    expect(pyDoc).toContain("\\u003c/script\\u003e");
    expect(pyDoc).not.toContain('innerHTML = "<span');
    expect(pyDoc).toContain("document.createTextNode");

    const mermaidDoc = buildWebArtifactSrcdoc('graph TD\nA["<img src=x onerror=alert(1)>"]-->B', "mermaid");
    expect(mermaidDoc).toContain("&lt;img src=x onerror=alert(1)");
    expect(mermaidDoc).toContain("-->B");
    expect(mermaidDoc).not.toContain("<img src=x onerror=alert(1)>");

    const jsxDoc = buildWebArtifactSrcdoc('const x = "</script>";', "jsx");
    expect(jsxDoc).toContain("<\\/script>");
  });

  it("blocks internal/unsafe URLs in read_url_content and caps search_past_sessions in a single pass", async () => {
    const fetchFn = vi.fn();
    const ctx = createToolContext({
      deps: { fetchFn },
      sessions: Array.from({ length: 12 }, (_, i) => ({
        id: `s-${i}`,
        title: `Vector Notes ${i}`,
        updatedAt: 1000 + i,
        params: {
          model: "gemini-flash-latest",
          temperature: 0.7,
          topP: 0.95,
          topK: 40,
          maxOutputTokens: 2048,
          stopSequences: [],
          systemInstruction: "",
        },
        messages: [
          {
            role: "user" as const,
            content: `Query about WebGPU vector pipeline item ${i}`,
            timestamp: 1000 + i,
          },
        ],
      })),
    });

    const blockedMeta = await executeSingleAgentToolCall(
      { name: "read_url_content", args: { url: "http://169.254.169.254/latest/meta-data/" } },
      ctx
    );
    expect(blockedMeta.success).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();

    const blockedJs = await executeSingleAgentToolCall(
      { name: "read_url_content", args: { url: "javascript:alert(1)" } },
      ctx
    );
    expect(blockedJs.success).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();

    const searchRes = await executeSingleAgentToolCall(
      { name: "search_past_sessions", args: { query: "WebGPU vector" } },
      ctx
    );
    expect(searchRes.sessions).toHaveLength(5);
    expect(searchRes.result_count).toBeGreaterThanOrEqual(5);
  });

  it("preserves backend & client audit hardening invariants across server.ts and UI modules", () => {
    const root = process.cwd();
    const serverSrc = fs.readFileSync(path.join(root, "server.ts"), "utf8");
    const sidebarSrc = fs.readFileSync(path.join(root, "src/components/WorkspaceSidebar.tsx"), "utf8");
    const mathSrc = fs.readFileSync(path.join(root, "src/components/MathPreview.tsx"), "utf8");
    const browserSrc = fs.readFileSync(path.join(root, "src/components/WebBrowserPanel.tsx"), "utf8");
    const mcpSrc = fs.readFileSync(path.join(root, "src/lib/mcpClient.ts"), "utf8");
    const geminiSrc = fs.readFileSync(path.join(root, "src/services/geminiService.ts"), "utf8");

    expect(serverSrc).toContain('res.on("close"');
    expect(serverSrc).toContain("abortSignal");
    expect(serverSrc).toContain("activeStream.return");
    expect(serverSrc).toContain('redirect: "manual"');
    expect(serverSrc).toContain("validateMcpHttpUrl");
    expect(serverSrc).toContain("sanitizeStdioMcpSpec");
    expect(serverSrc).toContain("MAX_STDIO_BUFFER_BYTES");
    expect(serverSrc).toContain("syncHeartbeatTimer");
    expect(serverSrc).toContain("sanitizeSyncRelayFrame");
    expect(serverSrc).toContain("parseAcceptEncoding");
    expect(serverSrc).toContain('acceptedEncodings.has("br")');
    expect(serverSrc).toContain("${resolvedBase}.gz");
    expect(serverSrc).toContain('limit: "50mb"');
    expect(serverSrc).toContain('limit: "1mb"');
    expect(serverSrc).toContain("SIGTERM");

    expect(sidebarSrc).not.toContain("wrapper.innerHTML");
    expect(mathSrc).not.toContain("innerHTML = `<span");
    expect(browserSrc).toContain("isSafeHttpUrl");
    expect(mcpSrc).toContain("isSafeWebSocketUrl");
    expect(mcpSrc).toContain("isSafeHttpUrl");
    expect(geminiSrc).toContain("signal");
  });
});
