import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import {
  applyRemoteYjsUpdate,
  applyTextDiffToYText,
  encodeYjsState,
} from "../../src/lib/yjsDraft";
import {
  buildGeminiSDKSnippet,
  calculateContextBudget,
  classifyPromptDomain,
  estimateTextTokens,
  formatWorkspaceExportFilename,
} from "../../src/lib/workspaceHelpers";
import {
  getPythonWorkerStats,
  isPythonRunning,
  recyclePythonWorker,
} from "../../src/lib/pythonRunner";
import { connectMcpServer, discoverMcpTools } from "../../src/lib/mcpClient";
import type { GenerationParams, Message } from "../../src/services/geminiService";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("yjsDraft CRDT convergence", () => {
  it("applies minimal prefix/suffix text diffs and skips identical mutations", () => {
    const doc = new Y.Doc();
    const yText = doc.getText("draft");

    expect(applyTextDiffToYText(doc, yText, "Hello world", "local")).toBe(true);
    expect(yText.toString()).toBe("Hello world");

    // No-op when value matches
    expect(applyTextDiffToYText(doc, yText, "Hello world", "local")).toBe(false);

    // Middle replacement preserves outer characters cleanly
    expect(applyTextDiffToYText(doc, yText, "Hello CRDT world!", "local")).toBe(true);
    expect(yText.toString()).toBe("Hello CRDT world!");

    doc.destroy();
  });

  it("converges deterministically across two independent Y.Doc peers", () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const textA = docA.getText("draft");
    const textB = docB.getText("draft");

    // Seed shared base document on A and sync to B
    applyTextDiffToYText(docA, textA, "Architecture:\n", "seed");
    applyRemoteYjsUpdate(docB, encodeYjsState(docA));
    expect(textB.toString()).toBe("Architecture:\n");

    // Concurrent divergent edits on peer A and peer B
    textA.insert(textA.length, "- Local IndexedDB\n");
    textB.insert(textB.length, "- Yjs CRDT Relay\n");

    const stateA = encodeYjsState(docA);
    const stateB = encodeYjsState(docB);

    applyRemoteYjsUpdate(docA, stateB);
    applyRemoteYjsUpdate(docB, stateA);

    expect(textA.toString()).toBe(textB.toString());
    expect(textA.toString()).toContain("- Local IndexedDB");
    expect(textA.toString()).toContain("- Yjs CRDT Relay");

    docA.destroy();
    docB.destroy();
  });
});

describe("workspaceHelpers utilities", () => {
  it("classifies prompt domains across code, math, writing, analysis, and general", () => {
    expect(classifyPromptDomain("Refactor this TypeScript API function")).toBe("code");
    expect(classifyPromptDomain("Prove the integral theorem using LaTeX $$x^2$$")).toBe("math");
    expect(classifyPromptDomain("Write a blog article draft about local-first apps")).toBe("writing");
    expect(classifyPromptDomain("Compare pros and cons and evaluate latency")).toBe("analysis");
    expect(classifyPromptDomain("Hello there!")).toBe("general");
  });

  it("calculates context window budget and cache eligibility threshold (32k)", () => {
    const msgs: Message[] = [
      { id: "1", role: "user", content: "hi", timestamp: 1000 },
      { id: "2", role: "model", content: "hello", timestamp: 1001, timing: { ttft: 120, total: 850, tokens: 32800 } },
    ];

    const budget = calculateContextBudget("Summarize", [{ data: "a".repeat(200) }], msgs, "Be helpful.");
    expect(budget.composerPromptTokens).toBe(2 + 20);
    expect(budget.historyTokens).toBe(32801);
    expect(budget.systemPromptTokens).toBe(3);
    expect(budget.totalEstimatedContextTokens).toBe(32826);
    expect(budget.isCacheEligible).toBe(true);
    expect(estimateTextTokens("abcdefgh")).toBe(2);
  });

  it("generates @google/genai SDK snippets and sanitized export filenames", () => {
    const params: GenerationParams = {
      model: "gemini-flash-latest",
      temperature: 0.7,
      topP: 0.95,
      topK: 40,
      maxOutputTokens: 4096,
      frequencyPenalty: 0,
      presencePenalty: 0,
      systemInstruction: "Act concisely.",
      stopSequences: ["END"],
      safetySettings: [],
      googleSearch: false,
      thinking: "none",
      toolsJson: "",
    };

    const snippet = buildGeminiSDKSnippet("gemini-flash-latest", params);
    expect(snippet).toContain('import { GoogleGenAI } from "@google/genai"');
    expect(snippet).toContain('model: "gemini-flash-latest"');
    expect(snippet).toContain("systemInstruction:");
    expect(snippet).toContain("stopSequences:");

    const fixedDate = new Date(2026, 10, 14, 9, 5, 3);
    const filename = formatWorkspaceExportFilename("P9 Audit: CRDT / Perf!", "md", fixedDate);
    expect(filename).toBe("lm_workspace_p9_audit_crdt_perf_20261114_090503.md");
  });
});

describe("pythonRunner worker guardrails", () => {
  it("exposes bounded recycling limits (25 runs / 512 MB heap) and resets cleanly", () => {
    recyclePythonWorker();
    const stats = getPythonWorkerStats();
    expect(stats).toEqual({
      active: false,
      runCount: 0,
      maxRunsBeforeRecycle: 25,
      maxHeapMb: 512,
    });
    expect(isPythonRunning()).toBe(false);
  });
});

describe("mcpClient gateway discovery", () => {
  it("connects via /api/mcp/connect proxy for SSE servers and returns discovered tools", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        tools: [{ name: "search_docs", description: "Search docs", inputSchema: { type: "object" } }],
        serverInfo: { name: "local-mcp", version: "1.0.0" },
        cachedAt: 1700000000000,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const conn = await connectMcpServer("https://mcp.example.com/sse", "sse", { Authorization: "Bearer tok" });
    expect(conn.connected).toBe(true);
    expect(conn.tools).toHaveLength(1);
    expect(conn.tools[0].name).toBe("search_docs");
    expect(conn.serverInfo).toEqual({ name: "local-mcp", version: "1.0.0" });

    const tools = await discoverMcpTools("https://mcp.example.com/sse", "sse");
    expect(tools).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/mcp/connect",
      expect.objectContaining({ method: "POST" })
    );
  });
});
