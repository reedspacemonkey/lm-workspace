import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeSafeVirtualPath,
  sanitizeCustomFunctionDeclarations,
  sanitizeGenerationConfig,
} from "@/lib/serverSecurity";
import { executeSingleAgentToolCall } from "@/lib/toolExecutor";
import { recyclePythonWorker, runPythonCode } from "@/lib/pythonRunner";
import { callMcpWebSocket } from "@/lib/mcpClient";
import { VirtualShellEngine } from "@/lib/wasmShell";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  recyclePythonWorker();
});

describe("P30 Audit: Backend Clamping, Sandbox Reliability, MCP Tear-Down & Timer Hygiene", () => {
  it("validates virtual filesystem paths cleanly in normalizeSafeVirtualPath", () => {
    expect(normalizeSafeVirtualPath(".")).toBe(".");
    expect(normalizeSafeVirtualPath("./")).toBe(".");
    expect(normalizeSafeVirtualPath("notes/todo.md")).toBe("notes/todo.md");
    expect(normalizeSafeVirtualPath("./src\\lib//app.ts")).toBe("src/lib/app.ts");
    expect(normalizeSafeVirtualPath("/workspace/main.py")).toBe("/workspace/main.py");

    expect(normalizeSafeVirtualPath("")).toBeNull();
    expect(normalizeSafeVirtualPath("   ")).toBeNull();
    expect(normalizeSafeVirtualPath("/")).toBeNull();
    expect(normalizeSafeVirtualPath("../secrets.txt")).toBeNull();
    expect(normalizeSafeVirtualPath("dir/../../etc/passwd")).toBeNull();
    expect(normalizeSafeVirtualPath("notes\0.md")).toBeNull();
  });

  it("clamps numeric generation parameters and sanitizes custom function declarations", () => {
    const cfg = sanitizeGenerationConfig({
      temperature: 99,
      topP: -0.5,
      topK: 42.9,
      maxOutputTokens: 5_000_000,
      frequencyPenalty: -9,
      presencePenalty: 5,
      seed: 123.8,
      thinkingConfig: { thinkingLevel: "HIGH" },
      injectedKey: "ignored",
    });

    expect(cfg).toEqual({
      temperature: 2,
      topP: 0,
      topK: 42,
      maxOutputTokens: 1_048_576,
      frequencyPenalty: -2,
      presencePenalty: 2,
      seed: 123,
      thinkingConfig: { thinkingLevel: "HIGH" },
    });

    const sanitizedTools = sanitizeCustomFunctionDeclarations(
      [
        null,
        { name: "" },
        {
          name: "99 api/query",
          description: "x".repeat(3000),
          parameters: { type: "object", properties: { q: { type: "string" } } },
        },
        { name: "second_tool" },
      ],
      2
    );

    expect(sanitizedTools).toHaveLength(2);
    expect(sanitizedTools[0].name).toBe("fn_99_api_query");
    expect(sanitizedTools[0].description?.length).toBe(2048);
    expect(sanitizedTools[1]).toEqual({ name: "second_tool" });
    expect(sanitizeCustomFunctionDeclarations("not-an-array")).toEqual([]);
  });

  it("blocks traversal paths and bounds 256 KB terminal output in toolExecutor", async () => {
    const approvalSpy = vi.fn().mockResolvedValue(true);

    const baseContext = {
      sessions: [],
      knowledge: [],
      appSettings: {},
      selfHealTracker: { attempts: 0 },
      requestToolApproval: approvalSpy,
    };

    const writeTraversal = await executeSingleAgentToolCall(
      { name: "write_file", args: { path: "../../etc/shadow", content: "nope" } },
      baseContext
    );
    expect(writeTraversal.success).toBe(false);
    expect(writeTraversal.error).toContain("Invalid file path");
    expect(approvalSpy).not.toHaveBeenCalled();

    const oversizedChunk = "A".repeat(300 * 1024);
    const terminalRes = await executeSingleAgentToolCall(
      { name: "execute_terminal_command", args: { command: "yes" } },
      {
        ...baseContext,
        deps: {
          getWebContainer: async () =>
            ({
              spawn: async () => ({
                output: new ReadableStream<string>({
                  start(controller) {
                    controller.enqueue(oversizedChunk);
                    controller.close();
                  },
                }),
                exit: Promise.resolve(0),
              }),
            }) as any,
        },
      }
    );

    expect(terminalRes.success).toBe(true);
    expect(terminalRes.truncated).toBe(true);
    expect(terminalRes.output).toContain("...[output truncated at 256 KB]");
    expect(terminalRes.output.length).toBeLessThan(270 * 1024);

    const erroredTerminalRes = await executeSingleAgentToolCall(
      { name: "execute_terminal_command", args: { command: "err" } },
      {
        ...baseContext,
        deps: {
          getWebContainer: async () =>
            ({
              spawn: async () => ({
                output: new ReadableStream<string>({
                  start(controller) {
                    controller.error(new Error("simulated premature close"));
                  },
                }),
                exit: Promise.resolve(1),
              }),
            }) as any,
        },
      }
    );
    expect(erroredTerminalRes.success).toBe(false);
    expect(erroredTerminalRes.exitCode).toBe(1);
  });

  it("resolves structured timeout result in runPythonCode instead of rejecting", async () => {
    vi.useFakeTimers();

    class HangingWorker {
      onmessage: ((ev: any) => void) | null = null;
      onerror: ((ev: any) => void) | null = null;
      private listeners = new Map<string, Set<(ev: any) => void>>();
      addEventListener(type: string, cb: (ev: any) => void) {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set());
        this.listeners.get(type)!.add(cb);
      }
      removeEventListener(type: string, cb: (ev: any) => void) {
        this.listeners.get(type)?.delete(cb);
      }
      postMessage() {
        // Intentionally never replies to trigger timeout watchdog
      }
      terminate() {}
    }

    vi.stubGlobal("Worker", HangingWorker as any);
    if (!URL.createObjectURL) {
      vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:mock", revokeObjectURL: () => {} }));
    } else {
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock");
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    }

    const promise = runPythonCode("while True: pass", undefined, 5000);
    await vi.advanceTimersByTimeAsync(5005);

    const result = await promise;
    expect(result.stderr).toContain("timed out after 5s");
    expect(result.workerRecycled).toBe(true);
    expect(result.stdout).toBe("");
  });

  it("fails fast on premature WebSocket close in callMcpWebSocket", async () => {
    class MockWebSocket {
      static CONNECTING = 0;
      static OPEN = 1;
      static CLOSED = 3;
      readyState = MockWebSocket.CONNECTING;
      onopen: (() => void) | null = null;
      onmessage: ((e: any) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      constructor(_url: string) {
        queueMicrotask(() => {
          this.readyState = MockWebSocket.CLOSED;
          this.onclose?.();
        });
      }
      send() {}
      close() {
        this.readyState = MockWebSocket.CLOSED;
      }
    }

    vi.stubGlobal("WebSocket", MockWebSocket as any);
    await expect(
      callMcpWebSocket("wss://mcp.example.com/ws", "ping", {})
    ).rejects.toThrow("WebSocket closed before MCP response received");
  });

  it("handles invalid grep regex cleanly and bounds shell command history in VirtualShellEngine", async () => {
    const shell = new VirtualShellEngine();
    const badGrep = await shell.execute('grep "[" README.md');
    expect(badGrep.exitCode).toBe(2);
    expect(badGrep.stderr).toContain("invalid regular expression");

    for (let i = 0; i < 215; i++) {
      await shell.execute(`echo cmd-${i}`);
    }
    const hist = await shell.execute("history");
    const lines = hist.stdout.trim().split("\n");
    expect(lines.length).toBeLessThanOrEqual(200);
  });

  it("verifies server hardening and tracked timer cleanup across components", () => {
    const root = process.cwd();
    const serverSrc = fs.readFileSync(path.join(root, "server.ts"), "utf8");
    expect(serverSrc).toContain("sanitizeCustomFunctionDeclarations");
    expect(serverSrc).toContain("body?.cancel");
    expect(serverSrc).toContain("if (isShuttingDown)");
    expect(serverSrc).toContain("parsed.audio.length <= 2_000_000");

    const collabSrc = fs.readFileSync(path.join(root, "src/lib/collabSync.ts"), "utf8");
    expect(collabSrc).toContain("isMountedRef");

    const trackedComponents = [
      ["src/components/AgentTraceInspector.tsx", "copiedRawTimerRef"],
      ["src/components/DiffReviewModal.tsx", "copiedPatchTimerRef"],
      ["src/components/OpenSourceInterfacesModal.tsx", "copiedTimerRef"],
      ["src/components/PromptLibrary.tsx", "copiedTimerRef"],
      ["src/components/MessageAttachmentCard.tsx", "copiedTimerRef"],
      ["src/components/RightPanelOutline.tsx", "highlightTimerRef"],
      ["src/components/DocBuilder.tsx", "focusTimerRef"],
      ["src/components/PlainTextAttachmentDialog.tsx", "replaceFocusTimerRef"],
      ["src/components/EquationEditor.tsx", "templateInsertTimerRef"],
      ["src/components/WebContainerPanel.tsx", "fitTimerRef"],
      ["src/components/WorkspaceOverlays.tsx", "gitOpenTimerRef"],
      ["src/components/RightControlPanel.tsx", "draftFocusTimerRef"],
      ["src/components/WorkspaceSidebar.tsx", "dragGhostTimerRef"],
    ] as const;

    for (const [relPath, refName] of trackedComponents) {
      const content = fs.readFileSync(path.join(root, relPath), "utf8");
      expect(content).toContain(refName);
    }
  });
});
