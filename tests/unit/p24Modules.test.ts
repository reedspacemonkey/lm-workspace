import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  WELCOME_GREETINGS_FILE_PATH,
  WELCOME_HEADINGS,
  formatContextBudgetSummary,
  formatWelcomeHeading,
  getAllUniqueWelcomeHeadings,
  pickWelcomeHeading,
} from "@/lib/workspaceHelpers";
import { computeArtifactDiffPair, type ChatArtifact } from "@/lib/docWorkstation";
import { buildSymbolicMathScript, normalizeLatexToSympyInput } from "@/lib/pythonRunner";
import { buildJsonRpcRequest, normalizeMcpStdioConfig } from "@/lib/mcpClient";
import { executeSingleAgentToolCall } from "@/lib/toolExecutor";
import {
  computeCosineSimilarity,
  detectWebGpuCapability,
  generateNeuralProjectedVector,
  scoreVectorsBatchWebGpu,
  vectorIndex,
} from "@/lib/vectorRAG";
import { DEFAULT_APP_SETTINGS, normalizeAppSettings } from "@/constants/settings";
import {
  buildPastedTextAttachment,
  decodeTextAttachment,
  findTextMatchRanges,
  isTextAttachment,
  replaceAllTextMatches,
  updateTextAttachment,
} from "@/lib/workspaceArchive";
import {
  getSupportedThinkingLevels,
  getThinkingLevelLabel,
  normalizeThinkingForModel,
} from "@/constants/models";
import { BASE_SLASH_COMMANDS } from "@/constants/presets";
import { filterSlashCommands, stripTrailingSlashToken } from "@/lib/slashCommands";

describe("P24 Modules: 64 Greetings, Canvas Diff, SymPy Math, Stdio MCP & WebGPU Vector RAG", () => {
  it("validates 64 curated welcome greetings, deduplication, safe [name] formatting, and style modes", () => {
    const root = process.cwd();
    const rawJson = JSON.parse(
      fs.readFileSync(path.join(root, WELCOME_GREETINGS_FILE_PATH), "utf8")
    );

    for (const bucket of ["morning", "afternoon", "evening", "night"] as const) {
      expect(rawJson[bucket]).toHaveLength(16);
      expect(WELCOME_HEADINGS[bucket]).toHaveLength(16);
      for (const heading of rawJson[bucket]) {
        expect(heading.length).toBeLessThanOrEqual(55);
        expect(heading.endsWith("!")).toBe(false);
      }
    }

    const unique = getAllUniqueWelcomeHeadings();
    expect(unique.length).toBe(new Set(unique).size);
    expect(unique.length).toBeGreaterThanOrEqual(60);

    expect(formatWelcomeHeading("Good afternoon, [name]", "Alice")).toBe("Good afternoon, Alice");
    expect(formatWelcomeHeading("Good afternoon, [name]", "")).toBe("Good afternoon");
    expect(formatWelcomeHeading("Back at it, {name}?", "Bob")).toBe("Back at it, Bob?");
    expect(formatWelcomeHeading("Back at it, {name}?", "")).toBe("Back at it?");

    expect(pickWelcomeHeading({ style: "off" })).toBe("");
    expect(pickWelcomeHeading({ style: "neutral", seed: 1 })).toBe("Ready when you are.");

    const first = WELCOME_HEADINGS.morning[0];
    const avoided = pickWelcomeHeading({
      style: "playful",
      hour: 9,
      seed: 0,
      previousHeading: first,
      persistLast: false,
    });
    expect(avoided).not.toBe(first);
    expect(avoided).toBe(WELCOME_HEADINGS.morning[1]);

    const normalized = normalizeAppSettings({
      welcomeGreetingStyle: "neutral",
      welcomeDisplayName: "Ada",
      embeddingEngine: "hash128",
    });
    expect(DEFAULT_APP_SETTINGS.welcomeGreetingStyle).toBe("playful");
    expect(DEFAULT_APP_SETTINGS.embeddingEngine).toBe("neural");
    expect(normalized.welcomeGreetingStyle).toBe("neutral");
    expect(normalized.welcomeDisplayName).toBe("Ada");
    expect(normalized.embeddingEngine).toBe("hash128");
  });

  it("computes inline Chat Artifact diff pairs across versions, sibling artifacts, and active drafts", () => {
    const artifacts: ChatArtifact[] = [
      {
        id: "art-1",
        title: "Solver",
        docType: "markdown",
        language: "markdown",
        content: "# Initial\nLine 1",
        version: 1,
        sourceRole: "model",
      },
      {
        id: "art-2",
        title: "Solver",
        docType: "markdown",
        language: "markdown",
        content: "# Updated\nLine 1\nLine 2",
        version: 2,
        sourceRole: "model",
      },
    ];

    const vDiff = computeArtifactDiffPair(artifacts, "art-2", "# Updated\nLine 1\nLine 2", "draft");
    expect(vDiff.beforeLabel).toContain("v1");
    expect(vDiff.afterLabel).toContain("v2");
    expect(vDiff.originalContent).toBe("# Initial\nLine 1");
    expect(vDiff.modifiedContent).toBe("# Updated\nLine 1\nLine 2");

    const draftDiff = computeArtifactDiffPair([artifacts[0]], "art-1", "live content", "baseline draft");
    expect(draftDiff.beforeLabel).toBe("Workspace Draft");
    expect(draftDiff.originalContent).toBe("baseline draft");
    expect(draftDiff.modifiedContent).toBe("live content");
  });

  it("normalizes MathLive LaTeX syntax to clean SymPy scripts across symbolic operations", () => {
    expect(normalizeLatexToSympyInput("$$\\frac{x^2 - 1}{x - 1}$$")).toBe("((x**2 - 1)/(x - 1))");
    expect(normalizeLatexToSympyInput("\\sqrt[3]{x} + \\sin(\\theta) \\cdot \\pi")).toBe(
      "((x)**(1/(3))) + sin(theta) * pi"
    );
    expect(normalizeLatexToSympyInput("\\frac{d}{dx} x^3")).toBe("x**3");

    const solveScript = buildSymbolicMathScript("x^2 - 9 = 0", "solve", "x");
    expect(solveScript).toContain("import sympy as sp");
    expect(solveScript).toContain('"solve"');
    expect(solveScript).toContain("x**2 - 9 = 0");
  });

  it("normalizes stdio MCP configs, JSON-RPC frames, and dispatches stdio MCP tool calls cleanly", async () => {
    const parsed = normalizeMcpStdioConfig({
      id: "mcp_mem",
      command: "npx -y @modelcontextprotocol/server-memory",
    });
    expect(parsed.command).toBe("npx");
    expect(parsed.args).toEqual(["-y", "@modelcontextprotocol/server-memory"]);
    expect(parsed.serverId).toBe("mcp_mem");

    const rpc = buildJsonRpcRequest("tools/call", { name: "ping", arguments: {} }, 42);
    expect(rpc).toEqual({
      jsonrpc: "2.0",
      id: 42,
      method: "tools/call",
      params: { name: "ping", arguments: {} },
    });

    const stdioMock = vi.fn().mockResolvedValue({ ok: true, rows: 3 });
    const res = await executeSingleAgentToolCall(
      { name: "mcp_mem_query_graph", args: { q: "vector" } },
      {
        requestToolApproval: vi.fn().mockResolvedValue(true),
        sessions: [],
        knowledge: [],
        selfHealTracker: { attempts: 0 },
        appSettings: {
          mcpServers: [
            {
              id: "mcp_mem",
              name: "Local Memory",
              type: "stdio",
              url: "stdio://npx",
              command: "npx",
              args: ["-y", "@modelcontextprotocol/server-memory"],
              isEnabled: true,
              tools: [{ name: "query_graph" }],
            },
          ],
        },
        deps: { callMcpStdio: stdioMock },
      }
    );

    expect(stdioMock).toHaveBeenCalledTimes(1);
    expect(stdioMock).toHaveBeenCalledWith(
      expect.objectContaining({ command: "npx" }),
      "query_graph",
      { q: "vector" }
    );
    expect(res).toMatchObject({ ok: true, rows: 3 });
  });

  it("computes normalized 128D neural embeddings, WebGPU CPU-fallback parity, and engine switching", async () => {
    const v1 = generateNeuralProjectedVector("transformer attention mechanism matrix");
    const v2 = generateNeuralProjectedVector("transformer attention mechanism weights");
    const v3 = generateNeuralProjectedVector("sourdough fermentation baking bread");

    expect(v1.length).toBe(128);
    expect(computeCosineSimilarity(v1, v2)).toBeGreaterThan(computeCosineSimilarity(v1, v3));

    const cap = detectWebGpuCapability();
    expect(["webgpu", "cpu-simd"]).toContain(cap.backend);

    const batch = await scoreVectorsBatchWebGpu(v1, [v2, v3]);
    expect(batch.scores.length).toBe(2);
    expect(batch.scores[0]).toBeCloseTo(computeCosineSimilarity(v1, v2), 4);
    expect(batch.scores[1]).toBeCloseTo(computeCosineSimilarity(v1, v3), 4);

    const prevMode = vectorIndex.getEngineMode();
    vectorIndex.setEngineMode("hash128");
    expect(vectorIndex.getIndexingStats().engineMode).toBe("hash128");
    vectorIndex.setEngineMode(prevMode);
  });

  it("verifies Tier 3 Playwright smoke config, spec, and preview script are configured", () => {
    const root = process.cwd();
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    const pwConfig = fs.readFileSync(path.join(root, "playwright.config.mjs"), "utf8");
    const smokeSpec = fs.readFileSync(path.join(root, "tests/e2e/smoke.spec.mjs"), "utf8");

    expect(pkg.scripts.preview).toContain("4173");
    expect(pkg.scripts.test).toContain("tests/e2e/**");
    expect(pwConfig).toContain("tests/e2e");
    expect(pwConfig).toContain("4173");
    expect(smokeSpec).toContain("page.goto");
    expect(smokeSpec).toContain("#root");
  });

  it("keeps inline math toolbar anchored above cursor without typeable clutter or bold button glyphs", () => {
    const eqSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/EquationEditor.tsx"),
      "utf8"
    );
    expect(eqSrc).toContain("getCaretOrChipRect");
    expect(eqSrc).toContain("CORE_QUICK_INSERTS");
    expect(eqSrc).not.toContain('label: "a/b"');
    expect(eqSrc).not.toContain('<span>Eq</span>');
    expect(eqSrc).not.toContain("font-serif text-xs font-semibold");
  });

  it("strips trailing slash query on command click, prevents 1-char /a flood, avoids idle slash highlight, and keeps inline math left-aligned", () => {
    expect(stripTrailingSlashToken("/a")).toBe("");
    expect(stripTrailingSlashToken("Solve /ma")).toBe("Solve ");
    expect(stripTrailingSlashToken("No slash")).toBe("No slash");

    const singleCharA = filterSlashCommands(BASE_SLASH_COMMANDS, "/a");
    expect(singleCharA.length).toBeLessThanOrEqual(3);
    const singleCharM = filterSlashCommands(BASE_SLASH_COMMANDS, "/m");
    expect(singleCharM.map((c) => c.command).slice(0, 2)).toEqual(["/math", "/map"]);

    const root = process.cwd();
    const hookSrc = fs.readFileSync(path.join(root, "src/hooks/useSlashCommands.ts"), "utf8");
    const composerSrc = fs.readFileSync(path.join(root, "src/components/ChatComposer.tsx"), "utf8");
    const eqSrc = fs.readFileSync(path.join(root, "src/components/EquationEditor.tsx"), "utf8");

    expect(hookSrc).toContain("stripTrailingSlashToken");
    expect(composerSrc).toContain("slashKeyboardNav");
    expect(composerSrc).not.toContain("onMouseEnter={() => setSlashMenuIndex(idx)}");
    expect(eqSrc).toContain("size={1}");
    expect(eqSrc).toContain('useState<"$$" | "$">("$")');
  });

  it("uses /temporary with hidden /temp alias, clean single-column slash menu, and overlap-free empty DocBuilder", () => {
    const bareCommands = filterSlashCommands(BASE_SLASH_COMMANDS, "/");
    expect(bareCommands.some((c) => c.command === "/temporary")).toBe(true);
    expect(bareCommands.some((c) => c.label === "Ghost Chat")).toBe(false);

    const aliasMatch = filterSlashCommands(BASE_SLASH_COMMANDS, "/temp");
    expect(aliasMatch[0]?.command).toBe("/temporary");

    const root = process.cwd();
    const composerSrc = fs.readFileSync(path.join(root, "src/components/ChatComposer.tsx"), "utf8");
    const hookSrc = fs.readFileSync(path.join(root, "src/hooks/useSlashCommands.ts"), "utf8");
    const persistenceSrc = fs.readFileSync(path.join(root, "src/hooks/useWorkspacePersistence.ts"), "utf8");
    const docSrc = fs.readFileSync(path.join(root, "src/components/DocBuilder.tsx"), "utf8");

    expect(composerSrc).toContain("flex flex-col gap-0.5");
    expect(hookSrc).toContain('case "/temporary":');
    expect(hookSrc).toContain('case "/temp":');
    expect(persistenceSrc).toContain('setDraftContent("")');
    expect(docSrc).toContain("showDocWorkspace");
    expect(docSrc).not.toContain('currentSessionId || "default-doc"');
    expect(docSrc).toContain("No artifacts in this session yet");
    expect(docSrc).toContain("Open Scratchpad (/draft)");
  });

  it("hides Out tokens before model replies, fixes slash 1D navigation/Escape, removes screenshot/project mocks, and avoids leading @mention spaces", () => {
    expect(
      formatContextBudgetSummary(
        {
          totalContextInTokens: 0,
          generatedOutTokens: 0,
          modelTurnCount: 0,
          contextPct: "0.00",
        },
        "1M"
      )
    ).toEqual({ primaryText: "0", windowText: "/ 1M" });

    expect(
      formatContextBudgetSummary(
        {
          totalContextInTokens: 1,
          generatedOutTokens: 0,
          modelTurnCount: 0,
          contextPct: "0.00",
        },
        "1M"
      )
    ).toEqual({ primaryText: "In 1", windowText: "/ 1M (0.00%)" });

    expect(
      formatContextBudgetSummary(
        {
          totalContextInTokens: 120,
          generatedOutTokens: 45,
          modelTurnCount: 1,
          contextPct: "0.02",
        },
        "1M"
      )
    ).toEqual({ primaryText: "In 120 · Out 45", windowText: "/ 1M (0.02%)" });

    const root = process.cwd();
    const composerSrc = fs.readFileSync(path.join(root, "src/components/ChatComposer.tsx"), "utf8");
    const headerSrc = fs.readFileSync(path.join(root, "src/components/WorkspaceHeader.tsx"), "utf8");
    const semanticSrc = fs.readFileSync(path.join(root, "src/components/SemanticMap.tsx"), "utf8");

    expect(composerSrc).not.toContain("prev + 2");
    expect(composerSrc).not.toContain("prev - 2");
    expect(composerSrc).not.toContain('e.key === "ArrowRight"');
    expect(composerSrc).not.toContain("Simulating screenshot capture");
    expect(composerSrc).toContain("stripTrailingSlashToken(prev)");
    expect(composerSrc).toContain('"$1@draft "');
    expect(headerSrc).toContain("grid grid-cols-[1fr_auto_1fr]");
    expect(semanticSrc).not.toContain("bg-clip-text text-transparent bg-gradient-to-br");
    expect(fs.existsSync(path.join(root, "public/favicon.svg"))).toBe(true);
    expect(fs.existsSync(path.join(root, "public/mask-icon.svg"))).toBe(true);
  });

  it("decodes/updates plain-text attachments with Find & Replace and validates per-model thinking support", () => {
    const pasted = buildPastedTextAttachment("Alpha beta ALPHA — café π", "11/19/2026");
    expect(isTextAttachment(pasted)).toBe(true);
    expect(isTextAttachment({ mimeType: "image/png", name: "photo.png" })).toBe(false);
    expect(decodeTextAttachment(pasted.data)).toBe("Alpha beta ALPHA — café π");

    const insensitive = findTextMatchRanges("Alpha beta ALPHA", "alpha", false);
    expect(insensitive).toHaveLength(2);
    const sensitive = findTextMatchRanges("Alpha beta ALPHA", "Alpha", true);
    expect(sensitive).toHaveLength(1);

    const replaced = replaceAllTextMatches("Alpha beta ALPHA", "alpha", "Omega", false);
    expect(replaced).toEqual({ text: "Omega beta Omega", count: 2 });

    const updated = updateTextAttachment(pasted, replaced.text, "notes.txt");
    expect(updated.name).toBe("notes.txt");
    expect(decodeTextAttachment(updated.data)).toBe("Omega beta Omega");

    expect(getSupportedThinkingLevels("gemini-flash-lite-latest").map((o) => o.level)).toEqual([
      "none",
      "fast",
      "low",
      "medium",
      "high",
    ]);
    expect(getSupportedThinkingLevels("gemini-flash-latest").map((o) => o.level)).toEqual([
      "none",
      "low",
      "medium",
      "high",
    ]);
    expect(normalizeThinkingForModel("gemini-flash-latest", "fast")).toBe("low");
    expect(normalizeThinkingForModel("gpt-4o", "high")).toBe("none");
    expect(getThinkingLevelLabel("fast")).toBe("Minimal");
    expect(getThinkingLevelLabel("none")).toBe("Off");
  });

  it("removes mock visualizer tabs/widgets, fixes Params layout & SelectValue labels, and preloads RightControlPanel", () => {
    const root = process.cwd();
    const rightSrc = fs.readFileSync(path.join(root, "src/components/RightControlPanel.tsx"), "utf8");
    const presetsSrc = fs.readFileSync(path.join(root, "src/components/RightPanelPresets.tsx"), "utf8");
    const composerSrc = fs.readFileSync(path.join(root, "src/components/ChatComposer.tsx"), "utf8");
    const appSrc = fs.readFileSync(path.join(root, "src/App.tsx"), "utf8");

    expect(fs.existsSync(path.join(root, "src/components/TokenizerVisualizer.tsx"))).toBe(false);
    expect(fs.existsSync(path.join(root, "src/components/SamplerVisualizer.tsx"))).toBe(false);

    expect(rightSrc).not.toContain("TokenizerVisualizer");
    expect(rightSrc).not.toContain('sessionSubTab === "tokenizer"');
    expect(rightSrc).not.toContain("resize-y");
    expect(rightSrc).toContain("resize-none");
    expect(rightSrc).toContain("{getModelDisplayName(params.model)}");
    expect(rightSrc).toContain("{activeProviderName}");
    expect(rightSrc).toContain("{getThinkingLevelLabel(params.thinking)}");

    expect(presetsSrc).not.toContain("SamplerVisualizer");
    expect(presetsSrc).toContain("isLlamaCppProvider &&");

    expect(composerSrc).toContain("PlainTextAttachmentDialog");
    expect(composerSrc).toContain("insertAttachmentTextInline");
    expect(composerSrc).not.toContain("Context-Aware Promptions (Dynamic Parameter Tuning)");
    expect(composerSrc).not.toContain("Promptions Tuning");
    expect(appSrc).toContain("preloadRightControlPanel");
  });
});
