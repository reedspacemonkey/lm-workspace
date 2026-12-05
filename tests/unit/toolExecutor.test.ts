import { describe, it, expect, vi } from "vitest";
import {
  executeSingleAgentToolCall,
  executeAgentToolBatch,
  stripHtmlToPlainText,
  formatToolStatusBanner,
  MAX_SELF_HEAL_ATTEMPTS,
  type ToolExecutionContext,
} from "../../src/lib/toolExecutor";

function createBaseContext(overrides?: Partial<ToolExecutionContext>): ToolExecutionContext {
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

describe("toolExecutor", () => {
  it("enforces HITL denial on execute_terminal_command and write_file without running sandboxes", async () => {
    const getWebContainer = vi.fn();
    const denyCtx = createBaseContext({
      requestToolApproval: vi.fn().mockResolvedValue(false),
      deps: { getWebContainer },
    });

    const termRes = await executeSingleAgentToolCall(
      { name: "execute_terminal_command", args: { command: "rm -rf /tmp/x" } },
      denyCtx
    );
    expect(termRes.deniedByUser).toBe(true);
    expect(termRes.success).toBe(false);
    expect(termRes.durationMs).toBeTypeOf("number");

    const writeRes = await executeSingleAgentToolCall(
      { name: "write_file", args: { path: "app.ts", content: "export const x = 1;" } },
      denyCtx
    );
    expect(writeRes.deniedByUser).toBe(true);
    expect(writeRes.success).toBe(false);
    expect(getWebContainer).not.toHaveBeenCalled();
  });

  it("bounds autonomousSelfHeal iterations cleanly up to MAX_SELF_HEAL_ATTEMPTS (3)", async () => {
    const tracker = { attempts: 0, maxAttempts: MAX_SELF_HEAL_ATTEMPTS };
    const ctx = createBaseContext({
      appSettings: { autonomousSelfHealMode: true },
      selfHealTracker: tracker,
      deps: {
        runPythonCode: vi.fn().mockResolvedValue({
          stdout: "",
          stderr: "ZeroDivisionError: division by zero",
          result: undefined,
        }),
      },
    });

    const r1 = await executeSingleAgentToolCall(
      { name: "execute_python_code", args: { code: "1/0" } },
      ctx
    );
    const r2 = await executeSingleAgentToolCall(
      { name: "execute_python_code", args: { code: "1/0" } },
      ctx
    );
    const r3 = await executeSingleAgentToolCall(
      { name: "execute_python_code", args: { code: "1/0" } },
      ctx
    );
    const r4 = await executeSingleAgentToolCall(
      { name: "execute_python_code", args: { code: "1/0" } },
      ctx
    );

    expect(r1.autonomousSelfHeal?.active).toBe(true);
    expect(r1.autonomousSelfHeal?.iteration).toBe(1);
    expect(r3.autonomousSelfHeal?.active).toBe(true);
    expect(r3.autonomousSelfHeal?.iteration).toBe(3);
    expect(r4.autonomousSelfHeal?.active).toBe(false);
    expect(r4.autonomousSelfHeal?.iteration).toBe(3);
    expect(r4.reflectionHint).toContain("traceback");
  });

  it("searches sessions, knowledge items, and semantic vector matches in search_past_sessions", async () => {
    const ctx = createBaseContext({
      sessions: [
        {
          id: "sess-1",
          title: "CRDT Collaboration Design",
          tags: ["yjs", "sync"],
          messages: [{ role: "user", content: "How does Yjs merge concurrent edits?", timestamp: 1 } as any],
        },
      ],
      knowledge: [
        {
          id: "k-1",
          subject: "Yjs Vector Architecture",
          description: "IndexedDB persistence + BroadcastChannel",
          content: "Uses y-indexeddb and Relay frames for peer convergence.",
          tags: ["yjs"],
        },
      ],
      deps: {
        searchVectorIndex: vi.fn().mockReturnValue([
          {
            score: 0.92,
            chunk: {
              sourceTitle: "Yjs Note",
              sourceType: "knowledge",
              text: "CRDT convergence over offline indexedDB.",
            },
          },
        ] as any),
      },
    });

    const res = await executeSingleAgentToolCall(
      { name: "search_past_sessions", args: { query: "yjs" } },
      ctx
    );

    expect(res.result_count).toBe(3);
    expect(res.sessions).toHaveLength(1);
    expect(res.knowledge_hub_items).toHaveLength(1);
    expect(res.semantic_vector_matches[0].similarity).toBe("92%");
  });

  it("strips script/style HTML safely in read_url_content and stripHtmlToPlainText", async () => {
    const clean = stripHtmlToPlainText(
      "<html><body><script>alert(1)</script><style>.a{}</style><div>Hello <b>Workspace</b></div></body></html>"
    );
    expect(clean).toBe("Hello Workspace");

    const fetchFn = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          finalUrl: "https://example.com",
          title: "Example",
          markdown: "<html><body><h1>Docs</h1><script>bad()</script></body></html>",
          text: "Docs",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    const ctx = createBaseContext({
      deps: {
        fetchFn: fetchFn as any,
      },
    });

    const res = await executeSingleAgentToolCall(
      { name: "read_url_content", args: { url: "https://example.com" } },
      ctx
    );
    expect(fetchFn).toHaveBeenCalledWith(
      "/api/web/fetch",
      expect.objectContaining({ method: "POST" })
    );
    expect(res.success).toBe(true);
    expect(res.content).toBe("Docs");
  });

  it("aggregates tool batches and formats diagnostic or success status banners", async () => {
    const onStart = vi.fn();
    const ctx = createBaseContext({
      deps: {
        listVirtualFiles: vi.fn().mockResolvedValue(["package.json", "src/main.ts"]),
      },
    });

    const batch = await executeAgentToolBatch(
      [{ name: "list_workspace_files", args: { directory: "." } }],
      ctx,
      onStart
    );

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(batch.anyFailures).toBe(false);
    expect(batch.functionResponses[0].response.count).toBe(2);
    expect(batch.statusBanner).toContain("Tool Executed");
    expect(formatToolStatusBanner(true, true, 2, 3)).toContain("Iteration 2/3");
  });
});
