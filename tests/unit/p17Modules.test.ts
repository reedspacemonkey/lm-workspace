/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { beforeEach, describe, expect, it } from "vitest";
import { vectorIndex } from "../../src/lib/vectorRAG";
import {
  buildDocSandboxSrcdoc,
  buildLatexPackageFiles,
  detectDocTypeFromContent,
  parseDocElements,
  parseDocSlides,
  renderDocPrintHtml,
  wrapLatexDocumentSource,
} from "../../src/lib/docWorkstation";
import type { ChatSession, KnowledgeItem } from "../../src/lib/db";

describe("P17 VectorRAG Incremental Caching & DocWorkstation", () => {
  beforeEach(() => {
    vectorIndex.clear();
  });

  it("incrementally indexes knowledge items and reuses unchanged vectors", () => {
    const k1: KnowledgeItem = {
      id: "k1",
      subject: "Attention Sink",
      description: "KV cache sliding window paper",
      content: "Attention sinks stabilize streaming language model generation.",
      createdAt: 1000,
      tags: ["llm", "inference"],
    };
    const k2: KnowledgeItem = {
      id: "k2",
      subject: "Speculative Decoding",
      description: "Draft-verify lossless speedup",
      content: "Draft models propose tokens verified in parallel by target weights.",
      createdAt: 2000,
      tags: ["decoding"],
    };

    const first = vectorIndex.indexKnowledge([k1, k2]);
    expect(first).toEqual({ updated: 2, reused: 0, removed: 0 });
    expect(vectorIndex.getIndexingStats().trackedKnowledge).toBe(2);

    const repeat = vectorIndex.indexKnowledge([k1, k2]);
    expect(repeat).toEqual({ updated: 0, reused: 2, removed: 0 });

    const k2Updated: KnowledgeItem = {
      ...k2,
      content: "Medusa heads verify multiple candidate continuations per forward pass.",
    };
    const partial = vectorIndex.indexKnowledge([k1, k2Updated]);
    expect(partial).toEqual({ updated: 1, reused: 1, removed: 0 });

    const afterDelete = vectorIndex.indexKnowledge([k1]);
    expect(afterDelete).toEqual({ updated: 0, reused: 1, removed: 1 });
    expect(vectorIndex.getIndexingStats().trackedKnowledge).toBe(1);

    const hits = vectorIndex.search("streaming attention sinks", {
      filterSource: "knowledge",
      minScore: 0.2,
    });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].chunk.sourceId).toBe("k1");
  });

  it("incrementally indexes chat sessions and tracks additions, edits, and removals", () => {
    const baseParams = {
      model: "gemini-flash-latest",
      temperature: 0.7,
      topP: 0.95,
      topK: 40,
      maxOutputTokens: 2048,
      stopSequences: [],
      systemInstruction: "",
    };
    const s1: ChatSession = {
      id: "s1",
      title: "CUDA Graphs",
      params: baseParams,
      updatedAt: 200,
      messages: [
        { role: "user", content: "Why use CUDA graphs for decode?", timestamp: 110 },
        {
          role: "model",
          content: "They amortize kernel launch overhead during autoregressive decode.",
          timestamp: 120,
        },
      ],
    };
    const s2: ChatSession = {
      id: "s2",
      title: "RoPE Scaling",
      params: baseParams,
      updatedAt: 400,
      messages: [
        { role: "user", content: "Explain YaRN rotary embedding scaling", timestamp: 310 },
        {
          role: "model",
          content: "YaRN blends NTK interpolation across wavelength bands.",
          timestamp: 320,
        },
      ],
    };

    expect(vectorIndex.indexSessions([s1, s2])).toEqual({
      updated: 2,
      reused: 0,
      removed: 0,
    });
    expect(vectorIndex.indexSessions([s1, s2])).toEqual({
      updated: 0,
      reused: 2,
      removed: 0,
    });

    const s2Edited: ChatSession = {
      ...s2,
      updatedAt: 500,
      messages: [
        ...s2.messages,
        { role: "user", content: "Does it require fine-tuning?", timestamp: 450 },
        {
          role: "model",
          content: "Brief context extension fine-tuning improves perplexity stability.",
          timestamp: 480,
        },
      ],
    };
    expect(vectorIndex.indexSessions([s1, s2Edited])).toEqual({
      updated: 1,
      reused: 1,
      removed: 0,
    });
    expect(vectorIndex.indexSessions([s1])).toEqual({
      updated: 0,
      reused: 1,
      removed: 1,
    });
    expect(vectorIndex.getIndexingStats().trackedSessions).toBe(1);
  });

  it("detects document types and parses markdown, latex, html_jsx, and slide blocks", () => {
    expect(detectDocTypeFromContent("")).toBe("markdown");
    expect(detectDocTypeFromContent("\\documentclass{article}\n\\section{Intro}")).toBe("latex");
    expect(detectDocTypeFromContent("<section class='p-4'>Hi</section>")).toBe("html_jsx");
    expect(detectDocTypeFromContent("# Cover\n---\n## Slide 1")).toBe("slides");

    const mdElements = parseDocElements("# Title\n\n- Alpha\n- Beta\n\n$$E=mc^2$$", "markdown");
    expect(mdElements.map((e) => e.type)).toEqual(["heading", "list", "equation"]);

    const texElements = parseDocElements(
      "\\section{Method}\n\n\\begin{equation}\ny = x^2\n\\end{equation}\n\n\\begin{lstlisting}\ncode\n\\end{lstlisting}",
      "latex"
    );
    expect(texElements.map((e) => e.type)).toEqual(["heading", "equation", "code"]);
    expect(texElements[0].displayText).toBe("Method");

    expect(parseDocSlides("# A\n---\n## B\n---\n## C")).toHaveLength(3);
  });

  it("builds complete LaTeX packages and preserves existing preambles", () => {
    const wrapped = wrapLatexDocumentSource("\\section{Results}\nMetrics improved.");
    expect(wrapped).toContain("\\documentclass[11pt,a4paper]{article}");
    expect(wrapped).toContain("\\section{Results}");
    expect(wrapped).toContain("\\end{document}");

    const fullDoc = "\\documentclass{IEEEtran}\n\\begin{document}\nHi\n\\end{document}";
    expect(wrapLatexDocumentSource(fullDoc)).toBe(fullDoc);

    const files = buildLatexPackageFiles("\\section{Abstract}\nSummary.");
    expect(Object.keys(files).sort()).toEqual(["README.md", "compile.sh", "main.tex", "references.bib"]);
    expect(files["main.tex"]).toContain("\\section{Abstract}");
    expect(files["compile.sh"]).toContain("pdflatex -interaction=nonstopmode main.tex");
  });

  it("renders sandbox srcdoc and clean print HTML across markdown and slides modes", () => {
    const srcdoc = buildDocSandboxSrcdoc("<div>Hello Sandbox</div>");
    expect(srcdoc).not.toContain("cdn.tailwindcss.com");
    expect(srcdoc).toContain("window.tailwind");
    expect(srcdoc).toContain("<style>");
    expect(srcdoc).toContain("<div>Hello Sandbox</div>");

    const mdElements = parseDocElements("# Spec\n\nBody paragraph.", "markdown");
    const mdPrint = renderDocPrintHtml({
      docType: "markdown",
      docContent: "# Spec\n\nBody paragraph.",
      slides: [],
      parsedElements: mdElements,
      comments: { "md-0": ["Check citation"] },
      exportDate: "November 15, 2026",
    });
    expect(mdPrint).toContain("LM Workspace Document Export");
    expect(mdPrint).toContain("November 15, 2026");
    expect(mdPrint).toContain("Check citation");
    expect(mdPrint).not.toContain("LM WORKSPACE ACADEMIC EXPORT");

    const slidePrint = renderDocPrintHtml({
      docType: "slides",
      docContent: "# Deck\n---\n## Point 1",
      slides: ["# Deck", "## Point 1"],
      parsedElements: [],
      comments: {},
      exportDate: "November 15, 2026",
    });
    expect(slidePrint).toContain("Slide 1 / 2");
    expect(slidePrint).toContain("Slide 2 / 2");
  });
});
