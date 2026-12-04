import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { splitMarkdownIntoBlocks } from "@/components/FastMarkdownView";
import {
  buildArtifactCommentsPrompt,
  extractChatArtifacts,
  getArtifactTypeDisplayLabel,
  getDefaultArtifactSurfaceView,
  groupSessionArtifacts,
  parseDocElements,
} from "@/lib/docWorkstation";
import {
  ARTIFACT_SYSTEM_DIRECTIVE,
  assemblePromptContext,
} from "@/lib/promptContext";
import { DEFAULT_APP_SETTINGS, normalizeAppSettings } from "@/constants/settings";

const ROOT = process.cwd();

describe("P55 Unified Claude-Style Session Artifacts Workflow", () => {
  it("1. splitMarkdownIntoBlocks parses closed and streaming <artifact> cards without leaking raw HTML or breaking code fences", () => {
    const md = [
      "Here is your interactive dashboard:",
      "",
      '<artifact id="sales-kpi" title="Sales KPI Card" type="html">',
      '<div class="card"><h2>$42,000</h2></div>',
      "</artifact>",
      "",
      "```xml",
      '<artifact title="Example Tag" type="html"><p>inside fence</p></artifact>',
      "```",
      "",
      '<artifact id="live-script" title="Data Analyzer" type="python">',
      "import math",
      "def compute(x):",
    ].join("\n");

    const blocks = splitMarkdownIntoBlocks(md);
    const artifactBlocks = blocks.filter((b) => b.artifactBlock);
    expect(artifactBlocks).toHaveLength(2);

    expect(artifactBlocks[0].artifactBlock).toMatchObject({
      tag: "artifact",
      identifier: "sales-kpi",
      title: "Sales KPI Card",
      language: "html",
      docType: "html_jsx",
      isStreaming: false,
      version: 1,
    });
    expect(artifactBlocks[0].artifactBlock?.content).toContain("$42,000");

    // Streaming unclosed block at tail
    expect(artifactBlocks[1].artifactBlock).toMatchObject({
      tag: "artifact",
      identifier: "live-script",
      title: "Data Analyzer",
      language: "python",
      docType: "markdown",
      isStreaming: true,
    });
    expect(artifactBlocks[1].artifactBlock?.content).toContain("def compute(x):");

    // Fenced XML block stays a normal markdown block rather than turning into an artifact card
    const xmlFenceBlock = blocks.find((b) => b.raw.includes("```xml"));
    expect(xmlFenceBlock).toBeDefined();
    expect(xmlFenceBlock?.artifactBlock).toBeUndefined();
  });

  it("2. extractChatArtifacts & groupSessionArtifacts track versions by id and choose Claude-style Preview vs Code defaults", () => {
    const messages = [
      {
        id: "m1",
        role: "model" as const,
        timestamp: 1000,
        content:
          '<artifact id="chart-ui" title="Revenue Chart" type="react">export default function App(){return <div/>}</artifact>',
      },
      {
        id: "m2",
        role: "model" as const,
        timestamp: 2000,
        content:
          '<artifact id="chart-ui" title="Revenue Chart" type="react">export default function App(){return <main>v2</main>}</artifact>',
      },
      {
        id: "m3",
        role: "model" as const,
        timestamp: 3000,
        content:
          '<artifact id="etl-py" title="ETL Script" type="python">def run():\n    return 42</artifact>',
      },
    ];

    const artifacts = extractChatArtifacts(messages, "");
    expect(artifacts).toHaveLength(3);
    expect(artifacts[0].version).toBe(1);
    expect(artifacts[1].version).toBe(2);
    expect(artifacts[2].version).toBe(1);

    const groups = groupSessionArtifacts(artifacts);
    expect(groups).toHaveLength(2);
    expect(groups[0].title).toBe("Revenue Chart");
    expect(groups[0].versions).toHaveLength(2);
    expect(groups[0].latest.version).toBe(2);

    expect(getDefaultArtifactSurfaceView({ docType: "html_jsx", language: "react" })).toBe("preview");
    expect(getDefaultArtifactSurfaceView({ docType: "html_jsx", language: "graph" })).toBe("preview");
    expect(getDefaultArtifactSurfaceView({ docType: "latex", language: "latex" })).toBe("preview");
    expect(getDefaultArtifactSurfaceView({ docType: "markdown", language: "python" })).toBe("source");
    expect(getDefaultArtifactSurfaceView({ docType: "markdown", language: "typescript" })).toBe("source");
    expect(getDefaultArtifactSurfaceView({ docType: "markdown", language: "sql" })).toBe("source");
    expect(getArtifactTypeDisplayLabel("html_jsx", "react")).toBe("React App");
    expect(getArtifactTypeDisplayLabel("html_jsx", "graph")).toBe("Math Graph");
  });

  it("3. buildArtifactCommentsPrompt builds clean composer prompt from section notes and general feedback", () => {
    const content = "# Architecture\n\nInitial draft paragraph.";
    const parsedElements = parseDocElements(content, "markdown");
    const prompt = buildArtifactCommentsPrompt({
      title: "Architecture Spec",
      version: 2,
      identifier: "arch-spec",
      parsedElements,
      comments: {
        [parsedElements[1].id]: ["Add latency targets", "Include retry diagram"],
      },
      generalComment: "Keep API names consistent.",
    });

    expect(prompt).toContain('**"Architecture Spec"** (v2) (id="arch-spec")');
    expect(prompt).toContain("Add latency targets");
    expect(prompt).toContain("Include retry diagram");
    expect(prompt).toContain("Overall feedback");
    expect(prompt).toContain("Keep API names consistent.");
  });

  it("4. ARTIFACT_SYSTEM_DIRECTIVE is gated cleanly in settings and promptContext", () => {
    expect(DEFAULT_APP_SETTINGS.sysIncludeArtifactDirective).toBe(true);
    expect(normalizeAppSettings({ sysIncludeArtifactDirective: false }).sysIncludeArtifactDirective).toBe(
      false
    );

    const baseContextInput = {
      baseSystemInstruction: "BASE",
      isAgenticMode: false,
      lastUserContent: "Hi",
      knowledge: [],
      draftContent: "",
      projects: [],
      activeProjectId: null,
      sessions: [],
    };

    const withoutFlag = assemblePromptContext(baseContextInput);
    expect(withoutFlag).not.toContain(ARTIFACT_SYSTEM_DIRECTIVE);

    const withFlag = assemblePromptContext({
      ...baseContextInput,
      elements: { includeArtifactDirective: true },
    });
    expect(withFlag).toContain(ARTIFACT_SYSTEM_DIRECTIVE);

    const runnerSrc = fs.readFileSync(path.join(ROOT, "src/lib/chatStreamRunner.ts"), "utf8");
    expect(runnerSrc).toMatch(
      /includeArtifactDirective:\s*appSettings\.sysIncludeArtifactDirective\s*!==\s*false\s*&&\s*!params\.structuredOutputEnabled/
    );
  });

  it("5. Unifies MessageBubble -> App -> RightControlPanel -> DocBuilder without competing center-split overlay", () => {
    const bubbleSrc = fs.readFileSync(path.join(ROOT, "src/components/MessageBubble.tsx"), "utf8");
    expect(bubbleSrc).toContain("onOpenArtifact,");
    expect(bubbleSrc).toContain("onOpenArtifact={onOpenArtifact}");

    const appSrc = fs.readFileSync(path.join(ROOT, "src/App.tsx"), "utf8");
    expect(appSrc).not.toContain("<ArtifactRenderer");
    expect(appSrc).not.toContain("currentArtifact");
    expect(appSrc).toContain('shell.openRightPanel("doc")');
    expect(appSrc).toContain("handleSendArtifactCommentsToChat");

    const docSrc = fs.readFileSync(path.join(ROOT, "src/components/DocBuilder.tsx"), "utf8");
    expect(docSrc).toContain("isEditMode");
    expect(docSrc).toContain("Send Comments to Chat");
    expect(docSrc).toContain("Expand Artifacts panel");
    expect(docSrc).toContain("Compact Artifacts panel");
    expect(docSrc).toContain("No artifacts in this session yet");
    expect(docSrc).not.toContain("PanelResizeHandle");

    const rcpSrc = fs.readFileSync(path.join(ROOT, "src/components/RightControlPanel.tsx"), "utf8");
    expect(rcpSrc).toContain("expandedRightSidebarWidth");
    expect(rcpSrc).toContain("onToggleRightPanelExpanded");
  });

  it("6. stripArtifactTagsForPreview prevents raw <artifact> XML leaks in tick previews, outline, and Suspense fallbacks", async () => {
    const { stripArtifactTagsForPreview } = await import("@/lib/docWorkstation");
    const closed = 'Here is v1:\n\n<artifact identifier="kpi" type="text/html" title="Revenue KPI">\n<div>KPI</div>\n</artifact>\n\nDone.';
    const strippedClosed = stripArtifactTagsForPreview(closed);
    expect(strippedClosed).toContain("[Artifact: Revenue KPI]");
    expect(strippedClosed).not.toContain("<artifact");
    expect(strippedClosed).not.toContain("<div>KPI</div>");

    const streaming = 'Starting:\n<artifact title="Live App" type="react">\nexport default function';
    const strippedStreaming = stripArtifactTagsForPreview(streaming);
    expect(strippedStreaming).toBe("Starting:\n[Artifact: Live App]");
    expect(strippedStreaming).not.toContain("<artifact");

    const outlineSrc = fs.readFileSync(path.join(ROOT, "src/components/RightPanelOutline.tsx"), "utf8");
    expect(outlineSrc).toContain("stripArtifactTagsForPreview");
    const bubbleSrc = fs.readFileSync(path.join(ROOT, "src/components/MessageBubble.tsx"), "utf8");
    expect(bubbleSrc).toContain("stripArtifactTagsForPreview");
    const shellSrc = fs.readFileSync(path.join(ROOT, "src/hooks/useWorkspaceShell.ts"), "utf8");
    expect(shellSrc).toContain("stripArtifactTagsForPreview");
  });
});
