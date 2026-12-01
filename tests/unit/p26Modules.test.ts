import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { streamChat, type GenerationParams, type Message } from "@/services/geminiService";

const BASE_PARAMS: GenerationParams = {
  model: "llamacpp-local",
  temperature: 0.7,
  topP: 0.95,
  topK: 40,
  maxOutputTokens: 1024,
  stopSequences: [],
  systemInstruction: "Be concise.",
  llamacppEndpoint: "http://127.0.0.1:8080",
};

const SAMPLE_MESSAGES: Message[] = [
  { role: "user", content: "Hello workspace", timestamp: 1700000000000 },
];

describe("P26 Audit: Stream Abort Safety, Bundle Splitting & UI Contrast/A11y Polish", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("aborts cleanly before and during simulated fallback streaming on llamacpp-local", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});

    // 1. Pre-aborted signal returns immediately without invoking fetch
    const preAborted = new AbortController();
    preAborted.abort();
    const preChunks: string[] = [];
    for await (const chunk of streamChat(SAMPLE_MESSAGES, BASE_PARAMS, preAborted.signal)) {
      if (chunk.text) preChunks.push(chunk.text);
    }
    expect(preChunks).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();

    // 2. Mid-stream abort terminates error fallback token loop early
    const midController = new AbortController();
    const midChunks: string[] = [];
    for await (const chunk of streamChat(SAMPLE_MESSAGES, BASE_PARAMS, midController.signal)) {
      if (chunk.text) {
        midChunks.push(chunk.text);
        if (midChunks.length >= 2) {
          midController.abort();
        }
      }
    }
    expect(midChunks.length).toBeGreaterThanOrEqual(2);
    expect(midChunks.length).toBeLessThan(10);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("removes legacy archive dead code and animate-pulse snippets from geminiService", () => {
    const root = process.cwd();
    expect(fs.existsSync(path.join(root, "src/archive/old_sliding_code.txt"))).toBe(false);

    const geminiSrc = fs.readFileSync(path.join(root, "src/services/geminiService.ts"), "utf8");
    expect(geminiSrc).not.toContain("animate-pulse");
    expect(geminiSrc).toContain("if (signal?.aborted) return;");
  });

  it("lazy-loads heavy markdown and modal bundles out of the main entry path", () => {
    const root = process.cwd();
    const msgBubbleSrc = fs.readFileSync(path.join(root, "src/components/MessageBubble.tsx"), "utf8");
    const overlaysSrc = fs.readFileSync(path.join(root, "src/components/WorkspaceOverlays.tsx"), "utf8");
    const composerSrc = fs.readFileSync(path.join(root, "src/components/ChatComposer.tsx"), "utf8");

    expect(msgBubbleSrc).toContain("lazy(");
    expect(msgBubbleSrc).toContain("./FastMarkdownView");
    expect(msgBubbleSrc).toContain("<Suspense");
    expect(msgBubbleSrc).not.toMatch(/^import\s+\{[^}]*FastMarkdownView/m);

    expect(overlaysSrc).toContain("lazy(");
    expect(overlaysSrc).toContain("./FastMarkdownView");
    expect(overlaysSrc).toContain("<Suspense");
    expect(overlaysSrc).not.toMatch(/^import\s+\{[^}]*FastMarkdownView/m);

    expect(composerSrc).toContain("lazy(");
    expect(composerSrc).toContain("./PlainTextAttachmentDialog");
    expect(composerSrc).toContain("<Suspense");
  });

  it("enforces dual-theme contrast, 11px micro-typography floor, and aria-labels across polished panels", () => {
    const root = process.cwd();
    const tiptapSrc = fs.readFileSync(path.join(root, "src/components/TiptapCodeBlock.tsx"), "utf8");
    const integrationsSrc = fs.readFileSync(
      path.join(root, "src/components/SettingsIntegrations.tsx"),
      "utf8"
    );
    const headerSrc = fs.readFileSync(path.join(root, "src/components/WorkspaceHeader.tsx"), "utf8");
    const sidebarSrc = fs.readFileSync(path.join(root, "src/components/WorkspaceSidebar.tsx"), "utf8");
    const benchSrc = fs.readFileSync(path.join(root, "src/components/BenchmarkLabView.tsx"), "utf8");
    const mapSrc = fs.readFileSync(path.join(root, "src/components/SemanticMap.tsx"), "utf8");
    const traceSrc = fs.readFileSync(path.join(root, "src/components/AgentTraceInspector.tsx"), "utf8");

    expect(tiptapSrc).toContain("text-zinc-400 hover:text-zinc-100");
    expect(integrationsSrc).toContain("bg-muted/40 dark:bg-zinc-950");

    expect(headerSrc).toContain('aria-label="Exit Benchmarking"');
    expect(headerSrc).toContain('aria-label="Collaboration and sync status"');
    expect(headerSrc).not.toContain("text-[10px]");

    expect(sidebarSrc).not.toContain("text-[10px]");
    expect(benchSrc).not.toContain("text-[10px]");
    expect(benchSrc).toContain("aria-label={`Copy ${modelName} output`}");

    expect(mapSrc).toContain('aria-label="Close semantic map"');
    expect(mapSrc).toContain('aria-label="Close details panel"');
    expect(mapSrc).not.toContain("text-[10px]");

    expect(traceSrc).toContain("text-blue-600 dark:text-blue-400");
    expect(traceSrc).toContain("text-emerald-600 dark:text-emerald-400");
    expect(traceSrc).not.toContain("text-[10px]");
  });
});
