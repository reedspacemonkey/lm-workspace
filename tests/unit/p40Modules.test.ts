import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  appendBoundedSseBuffer,
  MAX_SSE_LINE_BUFFER_CHARS,
  streamChat,
} from "@/services/geminiService";
import { loadCustomSlashCommands, CUSTOM_SLASH_COMMANDS_STORAGE_KEY } from "@/lib/slashCommands";
import { VirtualShellEngine } from "@/lib/wasmShell";
import { DEFAULT_APP_SETTINGS, normalizeAppSettings } from "@/constants/settings";
import { parseBoundedMcpJsonMessage } from "@/lib/mcpClient";
import { DEFAULT_GENERATION_PARAMS } from "@/constants/models";

const ROOT = process.cwd();

describe("P40 SSE Buffer Caps, Strict Storage Schemas, WS/MCP Frame Bounds & Server/Settings Validation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("1. geminiService enforces bounded SSE line buffers and flushes final partial chunks", async () => {
    expect(MAX_SSE_LINE_BUFFER_CHARS).toBe(2 * 1024 * 1024);
    expect(appendBoundedSseBuffer("data: ", '{"text":"ok"}', 64)).toBe('data: {"text":"ok"}');
    expect(() => appendBoundedSseBuffer("x".repeat(40), "y".repeat(30), 64)).toThrow(
      "SSE stream line buffer exceeded maximum allowed size (64 chars)"
    );

    const encoder = new TextEncoder();
    const trailingStream = new ReadableStream<Uint8Array>({
      start(controller) {
        // Final SSE data line without trailing newline should flush cleanly on done
        controller.enqueue(encoder.encode('data: {"text":"final chunk"}'));
        controller.close();
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(trailingStream, { status: 200 }))
    );

    const chunks: string[] = [];
    for await (const part of streamChat(
      [{ role: "user", content: "hi", timestamp: 1 }],
      { ...DEFAULT_GENERATION_PARAMS, model: "gemini-flash-latest" }
    )) {
      if (part.text) chunks.push(part.text);
    }
    expect(chunks).toEqual(["final chunk"]);
  });

  it("2. loadCustomSlashCommands validates, normalizes, and deduplicates persisted commands", () => {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) =>
        key === CUSTOM_SLASH_COMMANDS_STORAGE_KEY
          ? JSON.stringify([
              null,
              42,
              [],
              { command: "  ", promptText: "empty" },
              { command: "review", promptText: "Review this code" },
              { command: "/review", label: "Duplicate", promptText: "Should be skipped" },
              {
                command: "/explain ",
                label: " Explain ",
                description: " Detailed summary ",
                promptText: "Explain clearly",
              },
              { command: "/missing-prompt", promptText: 123 },
            ])
          : null,
      setItem: () => {},
      removeItem: () => {},
    });

    const loaded = loadCustomSlashCommands();
    expect(loaded).toEqual([
      {
        command: "/review",
        label: "review",
        description: "",
        promptText: "Review this code",
      },
      {
        command: "/explain",
        label: "Explain",
        description: "Detailed summary",
        promptText: "Explain clearly",
      },
    ]);

    vi.stubGlobal("localStorage", {
      getItem: () => '{"not":"an-array"}',
      setItem: () => {},
      removeItem: () => {},
    });
    expect(loadCustomSlashCommands()).toEqual([]);
  });

  it("3. VirtualShellEngine ignores corrupt/prototype VFS storage keys & validates npm scripts", async () => {
    const maliciousJson =
      '{"__proto__":{"type":"file","content":"pwn"},' +
      '"relative.txt":{"type":"file","content":"bad"},' +
      '"/workspace/badnode":[1,2],' +
      '"/workspace/valid.txt":{"type":"file","content":"ok","updatedAt":"nan"},' +
      '"/workspace/wrongtype":{"type":"symlink","content":"skip"}}';

    vi.stubGlobal("localStorage", {
      getItem: () => maliciousJson,
      setItem: () => {},
      removeItem: () => {},
    });

    const shell = new VirtualShellEngine(true);
    expect(shell.readFile("/workspace/valid.txt")).toBe("ok");
    expect(shell.readFile("relative.txt")).toBeNull();
    expect(shell.readFile("/workspace/badnode")).toBeNull();
    expect(shell.readFile("/workspace/wrongtype")).toBeNull();

    shell.writeFile("/workspace/package.json", JSON.stringify(["invalid-array"]));
    const arrayPkgRes = await shell.execute("npm run start");
    expect(arrayPkgRes.exitCode).toBe(1);
    expect(arrayPkgRes.stderr).toContain("Invalid package.json structure");

    shell.writeFile(
      "/workspace/package.json",
      JSON.stringify({ scripts: { start: { bad: true } } })
    );
    const badScriptRes = await shell.execute("npm start");
    expect(badScriptRes.exitCode).toBe(1);
    expect(badScriptRes.stderr).toContain('Missing script: "start"');
  });

  it("4. normalizeAppSettings rejects arrays & parseBoundedMcpJsonMessage guards WS/SSE frames", () => {
    const normalizedFromArray = normalizeAppSettings(["garbage"] as any);
    expect(normalizedFromArray).toEqual(DEFAULT_APP_SETTINGS);
    expect((normalizedFromArray as any)[0]).toBeUndefined();

    expect(parseBoundedMcpJsonMessage('{"id":"list-1","result":{}}')).toEqual({
      id: "list-1",
      result: {},
    });
    expect(parseBoundedMcpJsonMessage("null")).toBeNull();
    expect(parseBoundedMcpJsonMessage("[1,2,3]")).toBeNull();
    expect(parseBoundedMcpJsonMessage(123 as any)).toBeNull();
    expect(parseBoundedMcpJsonMessage("{bad")).toBeNull();
    expect(parseBoundedMcpJsonMessage('{"id":"x"}', 4)).toBeNull();
  });

  it("5. SettingsIntegrations, collabSync & server enforce URL, frame, schema-size & timeout invariants", () => {
    const settingsIntegrationsCode = fs.readFileSync(
      path.join(ROOT, "src/components/SettingsIntegrations.tsx"),
      "utf8"
    );
    const collabSyncCode = fs.readFileSync(
      path.join(ROOT, "src/lib/collabSync.ts"),
      "utf8"
    );
    const serverCode = fs.readFileSync(path.join(ROOT, "server.ts"), "utf8");

    expect(settingsIntegrationsCode).toContain("isSafeWebSocketUrl(trimmedUrl)");
    expect(settingsIntegrationsCode).toContain("isSafeHttpUrl(trimmedUrl)");
    expect(settingsIntegrationsCode).toContain("parseJsonObjectInput");
    expect(settingsIntegrationsCode).toContain("testMcpRunIdRef");
    expect(settingsIntegrationsCode).toContain("MCP tool test timed out after 16s");

    expect(collabSyncCode).toContain('typeof event.data !== "string" || event.data.length > 1024 * 1024');
    expect(collabSyncCode).toContain('new Set(["typing", "generating", "idle"])');

    expect(serverCode).toContain("addon.schemaJson.length <= 256 * 1024");
    expect(serverCode).toContain('throw new Error("Invalid JSON-RPC object")');
  });
});
