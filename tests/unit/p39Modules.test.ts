import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { readBoundedJson } from "@/lib/utils";
import { applyModelSpecificParams, DEFAULT_GENERATION_PARAMS } from "@/constants/models";

const ROOT = process.cwd();

describe("P39 Bounded JSON Streams, Quota-Safe Storage, Sync Frame Caps & UI Focus/Typography Consistency", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("1. readBoundedJson parses valid streaming/non-streaming payloads and cancels oversized streams immediately", async () => {
    const encoder = new TextEncoder();

    // Valid chunked JSON stream
    const validStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('{"ok":true,'));
        controller.enqueue(encoder.encode('"tools":["alpha","beta"]}'));
        controller.close();
      },
    });
    const parsed = await readBoundedJson<{ ok: boolean; tools: string[] }>(
      new Response(validStream, { status: 200 }),
      4096
    );
    expect(parsed).toEqual({ ok: true, tools: ["alpha", "beta"] });

    // Oversized stream triggers cancellation immediately before buffering full body
    let cancelled = false;
    const oversizedStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('{"data":"'));
        controller.enqueue(encoder.encode("x".repeat(256)));
      },
      cancel() {
        cancelled = true;
      },
    });
    await expect(
      readBoundedJson(new Response(oversizedStream, { status: 200 }), 64)
    ).rejects.toThrow("JSON response exceeded maximum allowed size (64 bytes)");
    expect(cancelled).toBe(true);

    // Non-stream Response fallback still enforces UTF-8 byte ceiling
    const bigTextMock = {
      body: null,
      text: async () => JSON.stringify({ data: "é".repeat(40) }), // > 64 UTF-8 bytes
    };
    await expect(readBoundedJson(bigTextMock, 64)).rejects.toThrow(
      "JSON response exceeded maximum allowed size (64 bytes)"
    );
  });

  it("2. MCP, Llama.cpp, Compaction & Local stream callers wire readBoundedJson and bounded error reads", () => {
    const mcpClientCode = fs.readFileSync(path.join(ROOT, "src/lib/mcpClient.ts"), "utf8");
    const llamaSectionCode = fs.readFileSync(
      path.join(ROOT, "src/components/RightPanelLlamaSection.tsx"),
      "utf8"
    );
    const useChatStreamCode = fs.readFileSync(
      path.join(ROOT, "src/hooks/useChatStream.ts"),
      "utf8"
    );
    const geminiServiceCode = fs.readFileSync(
      path.join(ROOT, "src/services/geminiService.ts"),
      "utf8"
    );

    // Zero raw .json() calls left in mcpClient.ts, RightPanelLlamaSection.tsx, or useChatStream.ts
    expect(mcpClientCode).not.toMatch(/\.\s*json\s*\(/);
    expect(mcpClientCode).toContain("readBoundedJson(");
    expect(mcpClientCode).toContain("readBoundedResponseText(");

    expect(llamaSectionCode).not.toMatch(/\.\s*json\s*\(/);
    expect(llamaSectionCode).toContain("readBoundedJson(res, 512 * 1024)");

    expect(useChatStreamCode).not.toMatch(/\.\s*json\s*\(/);
    expect(useChatStreamCode).toContain("readBoundedJson(res, 256 * 1024)");

    expect(geminiServiceCode).toContain('readBoundedResponseText(response, 4096, "...")');
  });

  it("3. applyModelSpecificParams safely handles malformed storage, non-finite overrides, and storage exceptions", () => {
    // Throw on localStorage.getItem
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("SecurityError: storage disabled");
      },
      setItem: () => {},
      removeItem: () => {},
    });
    const safeDefault = applyModelSpecificParams(DEFAULT_GENERATION_PARAMS);
    expect(safeDefault.temperature).toBe(DEFAULT_GENERATION_PARAMS.temperature);

    // Array or invalid fields inside storage should fall back cleanly
    vi.stubGlobal("localStorage", {
      getItem: () =>
        JSON.stringify({
          temperature: "invalid",
          topP: Number.POSITIVE_INFINITY,
          topK: 42,
          maxOutputTokens: null,
        }),
      setItem: () => {},
      removeItem: () => {},
    });
    const sanitized = applyModelSpecificParams(DEFAULT_GENERATION_PARAMS);
    expect(sanitized.temperature).toBe(DEFAULT_GENERATION_PARAMS.temperature);
    expect(sanitized.topP).toBe(DEFAULT_GENERATION_PARAMS.topP);
    expect(sanitized.topK).toBe(42);
    expect(sanitized.maxOutputTokens).toBe(DEFAULT_GENERATION_PARAMS.maxOutputTokens);

    // Array JSON value is ignored cleanly
    vi.stubGlobal("localStorage", {
      getItem: () => "[1,2,3]",
      setItem: () => {},
      removeItem: () => {},
    });
    const fromArray = applyModelSpecificParams(DEFAULT_GENERATION_PARAMS);
    expect(fromArray.topK).toBe(DEFAULT_GENERATION_PARAMS.topK);
  });

  it("4. server.ts pre-checks MCP content-length fallback & yjsDraft.ts bounds incoming WS sync frames", () => {
    const serverCode = fs.readFileSync(path.join(ROOT, "server.ts"), "utf8");
    const yjsDraftCode = fs.readFileSync(path.join(ROOT, "src/lib/yjsDraft.ts"), "utf8");

    expect(serverCode).toContain('res.headers.get("content-length")');
    expect(serverCode).toContain("declaredLength > MAX_MCP_HTTP_RESPONSE_BYTES");

    expect(yjsDraftCode).toContain("msg.stateVectorB64.length <= 128 * 1024");
    expect(yjsDraftCode).toContain("msg.updateB64.length <= 1024 * 1024");
  });

  it("5. UI controls contain zero heavy ring-3 focus styling and calmed micro-badges in cards/tree", () => {
    const uiDir = path.join(ROOT, "src/components/ui");
    const uiFiles = fs.readdirSync(uiDir).filter((f) => f.endsWith(".tsx"));
    for (const file of uiFiles) {
      const contents = fs.readFileSync(path.join(uiDir, file), "utf8");
      expect(contents, `${file} should not use ring-3`).not.toContain("ring-3");
    }

    const attachmentCard = fs.readFileSync(
      path.join(ROOT, "src/components/MessageAttachmentCard.tsx"),
      "utf8"
    );
    const branchTree = fs.readFileSync(
      path.join(ROOT, "src/components/BranchingTreeView.tsx"),
      "utf8"
    );
    expect(attachmentCard).not.toContain("uppercase tracking-wider");
    expect(branchTree).not.toContain("uppercase tracking-wider");
  });
});
