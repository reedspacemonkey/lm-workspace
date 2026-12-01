/**
 * Pure Document & LaTeX Workstation Utilities
 * Framework-agnostic parsers, LaTeX packaging builders, sandbox HTML generators,
 * and academic print templates extracted from DocBuilder.tsx.
 */

export type DocType = "markdown" | "latex" | "html_jsx" | "slides";
export type DocStyle = "swiss" | "academic" | "cyber" | "slate";

export interface DocCheckpoint {
  id: string;
  label: string;
  timestamp: number;
  docType: DocType;
  content: string;
  charCount: number;
}

export interface DocElement {
  id: string;
  type: "heading" | "paragraph" | "equation" | "list" | "code" | "other";
  raw: string;
  displayText: string;
}

export interface ChatArtifact {
  id: string;
  title: string;
  docType: DocType;
  language: string;
  content: string;
  version: number;
  sourceMessageId?: string;
  sourceRole: "model" | "user" | "draft";
  timestamp?: number;
}

const CODE_ARTIFACT_LANGS = new Set([
  "html",
  "htm",
  "jsx",
  "tsx",
  "svg",
  "latex",
  "tex",
  "markdown",
  "md",
  "slides",
  "python",
  "py",
  "typescript",
  "ts",
  "javascript",
  "js",
  "css",
  "json",
  "sql",
  "mermaid",
  "bash",
  "sh",
  "yaml",
  "yml",
]);

function mapLanguageToDocType(lang: string, content: string): DocType {
  const l = lang.toLowerCase();
  if (l === "html" || l === "htm" || l === "jsx" || l === "tsx" || l === "svg") {
    return "html_jsx";
  }
  if (l === "latex" || l === "tex") {
    return "latex";
  }
  if (l === "slides") {
    return "slides";
  }
  if (l === "markdown" || l === "md") {
    return detectDocTypeFromContent(content);
  }
  return "markdown";
}

function inferArtifactTitle(content: string, lang: string, fallbackIndex: number): string {
  const headingMatch = content.match(/^#{1,3}\s+([^\n]+)/m);
  if (headingMatch?.[1]) {
    return headingMatch[1].replace(/[*_`]/g, "").trim().slice(0, 60);
  }
  const latexTitleMatch = content.match(/\\(?:title|section)\*?\{([^}]+)\}/);
  if (latexTitleMatch?.[1]) {
    return latexTitleMatch[1].trim().slice(0, 60);
  }
  const htmlTitleMatch = content.match(/<title>([^<]+)<\/title>/i) || content.match(/<h[1-3][^>]*>([^<]+)<\/h[1-3]>/i);
  if (htmlTitleMatch?.[1]) {
    return htmlTitleMatch[1].trim().slice(0, 60);
  }
  const firstCommentMatch = content.match(/^(?:\/\/|#)\s*(?:File:\s*)?([^\n]{3,55})/m);
  if (firstCommentMatch?.[1]) {
    return firstCommentMatch[1].trim().slice(0, 60);
  }
  const l = lang.toLowerCase();
  if (l === "html" || l === "htm" || l === "jsx" || l === "tsx") return `Interactive UI Canvas #${fallbackIndex}`;
  if (l === "svg") return `Vector Diagram #${fallbackIndex}`;
  if (l === "latex" || l === "tex") return `LaTeX Manuscript #${fallbackIndex}`;
  if (l === "python" || l === "py") return `Python Script #${fallbackIndex}`;
  if (l === "slides") return `Presentation Deck #${fallbackIndex}`;
  if (l === "typescript" || l === "ts" || l === "javascript" || l === "js") {
    return `Code Module (${l.toUpperCase()}) #${fallbackIndex}`;
  }
  return `Chat Document #${fallbackIndex}`;
}

import type { Message } from "./db";

/**
 * Extracts artifacts, interactive HTML/SVG canvases, LaTeX manuscripts,
 * code modules, and rich Markdown documents created inside the active chat session.
 */
export function extractChatArtifacts(
  messages: ReadonlyArray<Pick<Message, "id" | "role" | "content"> & { timestamp?: number }> = [],
  activeDraft?: string
): ChatArtifact[] {
  const artifacts: ChatArtifact[] = [];
  const versionMap = new Map<string, number>();

  const nextVersionFor = (title: string): number => {
    const key = title.trim().toLowerCase();
    const v = (versionMap.get(key) || 0) + 1;
    versionMap.set(key, v);
    return v;
  };

  let artifactCounter = 1;

  for (let mIdx = 0; mIdx < messages.length; mIdx++) {
    const msg = messages[mIdx];
    const text = (msg?.content || "").trim();
    if (!text) continue;
    const role = msg.role === "user" ? "user" : "model";

    // 1. Explicit <artifact ...>...</artifact> or <canvas ...>...</canvas> blocks
    const tagRegex = /<(?:artifact|canvas)\b([^>]*)>([\s\S]*?)<\/(?:artifact|canvas)>/gi;
    let foundExplicit = false;
    let tagMatch: RegExpExecArray | null;
    while ((tagMatch = tagRegex.exec(text)) !== null) {
      foundExplicit = true;
      const attrs = tagMatch[1] || "";
      const body = (tagMatch[2] || "").trim();
      if (!body) continue;
      const titleAttr = attrs.match(/title=["']([^"']+)["']/i)?.[1];
      const typeAttr = attrs.match(/(?:type|lang|language)=["']([^"']+)["']/i)?.[1] || "markdown";
      const docType = mapLanguageToDocType(typeAttr, body);
      const title = titleAttr || inferArtifactTitle(body, typeAttr, artifactCounter++);
      artifacts.push({
        id: `art-${msg.id || mIdx}-${artifacts.length}`,
        title,
        docType,
        language: typeAttr.toLowerCase(),
        content: body,
        version: nextVersionFor(title),
        sourceMessageId: msg.id,
        sourceRole: role,
        timestamp: msg.timestamp,
      });
    }

    if (role !== "model") continue;

    // 2. Substantial fenced code / document blocks from assistant replies
    const strippedForCode = foundExplicit
      ? text.replace(/<(?:artifact|canvas)\b[^>]*>[\s\S]*?<\/(?:artifact|canvas)>/gi, "")
      : text;

    const fenceRegex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
    let fenceMatch: RegExpExecArray | null;
    const extractedCodeRanges: string[] = [];

    while ((fenceMatch = fenceRegex.exec(strippedForCode)) !== null) {
      const lang = (fenceMatch[1] || "markdown").trim().toLowerCase();
      const body = (fenceMatch[2] || "").trim();
      if (!body) continue;

      const isVisualOrDoc =
        lang === "html" ||
        lang === "htm" ||
        lang === "jsx" ||
        lang === "tsx" ||
        lang === "svg" ||
        lang === "latex" ||
        lang === "tex" ||
        lang === "markdown" ||
        lang === "md" ||
        lang === "slides";

      const lineCount = body.split("\n").length;
      if (!isVisualOrDoc && (!CODE_ARTIFACT_LANGS.has(lang) || (lineCount < 3 && body.length < 80))) {
        continue;
      }
      if (isVisualOrDoc && body.length < 40) {
        continue;
      }

      extractedCodeRanges.push(fenceMatch[0]);
      const docType = mapLanguageToDocType(lang, body);
      const title = inferArtifactTitle(body, lang, artifactCounter++);
      const normalizedContent =
        !isVisualOrDoc && docType === "markdown"
          ? `# ${title}\n\n\`\`\`${lang}\n${body}\n\`\`\``
          : body;

      artifacts.push({
        id: `art-${msg.id || mIdx}-code-${artifacts.length}`,
        title,
        docType,
        language: lang || "text",
        content: normalizedContent,
        version: nextVersionFor(title),
        sourceMessageId: msg.id,
        sourceRole: "model",
        timestamp: msg.timestamp,
      });
    }

    // 3. Rich prose / structured Markdown document replies (headings, tables, math, or slides)
    let remainingProse = strippedForCode;
    for (const block of extractedCodeRanges) {
      remainingProse = remainingProse.replace(block, "").trim();
    }

    const hasDocumentStructure =
      /^#{1,3}\s+\S+/m.test(remainingProse) ||
      /\\(?:documentclass|section|begin\{equation\})/.test(remainingProse) ||
      /\n\|[\s:|-]+\|\n/.test(remainingProse) ||
      /\$\$[\s\S]+?\$\$/.test(remainingProse);

    if (remainingProse.length >= 160 && hasDocumentStructure) {
      const docType = detectDocTypeFromContent(remainingProse);
      const title = inferArtifactTitle(remainingProse, docType, artifactCounter++);
      artifacts.push({
        id: `art-${msg.id || mIdx}-doc-${artifacts.length}`,
        title,
        docType,
        language: docType,
        content: remainingProse,
        version: nextVersionFor(title),
        sourceMessageId: msg.id,
        sourceRole: "model",
        timestamp: msg.timestamp,
      });
    }
  }

  // Include active user draft if it contains real custom edits not already identical to an artifact
  const trimmedDraft = (activeDraft || "").trim();
  if (
    trimmedDraft &&
    trimmedDraft !== DOC_WORKSTATION_TEMPLATES.markdown.trim() &&
    !artifacts.some((a) => a.content.trim() === trimmedDraft)
  ) {
    const docType = detectDocTypeFromContent(trimmedDraft);
    const title = inferArtifactTitle(trimmedDraft, docType, artifactCounter);
    artifacts.push({
      id: "art-active-draft",
      title,
      docType,
      language: docType,
      content: activeDraft || "",
      version: 1,
      sourceRole: "draft",
      timestamp: Date.now(),
    });
  }

  return artifacts;
}

export const DOC_WORKSTATION_TEMPLATES: Record<DocType, string> = {
  markdown: `# Universal AI Workspace Platform Overview

## 1. Executive Summary
This document serves as the core documentation for the **Universal AI Workspace (UAW)**. Designed to support advanced multi-agent collaboration, scientific document building, and benchmarking analysis.

## 2. Platform Architecture Metrics
| Feature Layer | Technology | Primary State Source |
| :--- | :--- | :--- |
| **Persistence** | IndexedDB | Client-side uaw-full-backup.json |
| **Visual Core** | Tailwind CSS v4 | High-fidelity fluid typography |
| **Semantic Map** | D3 Force Directed | N-node live workspace graphing |

> [!TIP]
> Use \`@subject\` inside the main workspace textarea to immediately query or insert files, model insights, or research nodes from the Knowledge Hub!

$$ \\sigma(z) = \\frac{1}{1 + e^{-z}} $$`,

  latex: `\\documentclass{article}
\\usepackage{amsmath}
\\usepackage{amssymb}
\\usepackage{geometry}
\\usepackage{graphicx}
\\usepackage{listings}

\\begin{document}

\\section{Introduction}
Welcome to the Academic Workstation. Programmed with responsive KaTeX typesetting and standalone project compilation.

\\section{Mathematical Modelling}
We express the core intelligence state vector updating logic as:
\\begin{equation}
\\mathbf{\\theta}_{t+1} = \\mathbf{\\theta}_t + \\eta \\nabla_{\\mathbf{\\theta}} \\mathcal{L}(\\mathbf{\\theta}_t)
\\end{equation}

Where $\\eta$ represents the dynamic context accumulation learning rate.

\\section{Platform Algorithms}
\\begin{lstlisting}[language=TypeScript]
// Local persistence transaction loop
async function saveWorkspace() {
  const tx = db.transaction("workspace", "readwrite");
  await tx.store.put(activeWorkspace);
}
\\end{lstlisting}

\\end{document}`,

  html_jsx: `<div class="space-y-6 max-w-lg mx-auto p-4">
  <div class="bg-gradient-to-br from-indigo-500/10 to-teal-500/5 border border-indigo-500/25 rounded-2xl p-6 transition-all duration-200">
    <div class="flex items-center gap-2.5">
      <span class="text-xs font-mono font-semibold text-indigo-600 dark:text-indigo-400">Preview</span>
      <span aria-hidden="true" class="text-slate-400">·</span>
      <h3 class="text-base font-bold text-slate-800 dark:text-slate-100">Interactive Component View</h3>
    </div>

    <p class="text-xs text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
      This is a custom interactive mockup built instantly with Tailwind CSS. You can design dashboard grids, layout blocks, pricing tables, or live previews in this sandbox workspace.
    </p>

    <div class="grid grid-cols-2 gap-3 mt-4">
      <div class="p-4 bg-white/60 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-700/60 rounded-xl">
        <span class="text-[11px] text-slate-500 dark:text-slate-400 font-medium">API Invocations</span>
        <div class="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">99.8% OK</div>
      </div>
      <div class="p-4 bg-white/60 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-700/60 rounded-xl">
        <span class="text-[11px] text-slate-500 dark:text-slate-400 font-medium">TTFT Latency</span>
        <div class="text-lg font-bold text-indigo-600 dark:text-indigo-400 mt-1 tabular-nums">112ms</div>
      </div>
    </div>
  </div>
</div>`,

  slides: `# Welcome to Presentation Workspace
---
## Slide 1: Welcome to Slide Workstation
This deck is rendered dynamically inside our **Slide presentations engine**.
You can present this slide deck in full screen or navigate between slides in the viewer panel below!

- Use standard Markdown layout rules.
- Divide separate slides with a triple-dash (\`---\`) divider.
- Toggle between presentation slide styles (Swiss, Academic, Retro Code, Sleek Modern).
---
## Slide 2: Platform Objectives & Milestones
Let's highlight the primary progress metrics for this workspace iteration:

- **Phase 1**: Base Workspace Layout & Navigation (Completed)
- **Phase 2**: Document & IDE Parity Workstation (Completed)
- **Phase 3**: Autonomous Multi-Agent Workflows (Completed)
---
## Slide 3: Growth Metrics & Milestones
- RAG Documents Compiled: **1,240 documents**
- Local Cache Queries Executed: **94.2k queries**
- Dynamic Compilation Success rate: **100%**

*Collaborative real-time editing workspace provides perfect document compilation control.*`,
};

export function detectDocTypeFromContent(content: string): DocType {
  if (!content) return "markdown";
  if (content.includes("\\documentclass") || content.includes("\\section{")) {
    return "latex";
  }
  if (content.startsWith("<div") || content.startsWith("<section")) {
    return "html_jsx";
  }
  if (content.includes("\n---\n") || content.includes("\n---\r\n")) {
    return "slides";
  }
  return "markdown";
}

export function parseDocElements(docContent: string, docType: DocType): DocElement[] {
  if (!docContent) return [];

  if (docType === "markdown" || docType === "slides") {
    const blocks = docContent.split(/\n\n+/);
    return blocks.map((block, index) => {
      const trimmed = block.trim();
      let elemType: DocElement["type"] = "paragraph";
      if (trimmed.startsWith("#")) {
        elemType = "heading";
      } else if (trimmed.startsWith("```")) {
        elemType = "code";
      } else if (trimmed.startsWith("-") || trimmed.startsWith("*") || /^\d+\./.test(trimmed)) {
        elemType = "list";
      } else if (trimmed.startsWith("$$") || trimmed.includes("$")) {
        elemType = "equation";
      }
      return {
        id: `md-${index}`,
        type: elemType,
        raw: block,
        displayText: trimmed,
      };
    });
  }

  if (docType === "latex") {
    const lines = docContent.split("\n");
    const elements: DocElement[] = [];
    let currentBlock = "";
    let blockIndex = 0;

    const pushBlock = (blockStr: string) => {
      if (!blockStr.trim()) return;
      const trimmed = blockStr.trim();
      let type: DocElement["type"] = "paragraph";
      let displayText = trimmed;

      if (
        trimmed.startsWith("\\section") ||
        trimmed.startsWith("\\subsection") ||
        trimmed.startsWith("\\chapter")
      ) {
        type = "heading";
        const match = trimmed.match(/\\(?:section|subsection|chapter)\*?\{([^}]+)\}/);
        if (match) displayText = match[1];
      } else if (
        trimmed.includes("\\begin{equation}") ||
        trimmed.includes("\\begin{align}") ||
        trimmed.startsWith("$$")
      ) {
        type = "equation";
      } else if (trimmed.includes("\\item")) {
        type = "list";
        displayText = trimmed.replace(/\\item\s*/g, "");
      } else if (
        trimmed.includes("\\begin{lstlisting}") ||
        trimmed.includes("\\begin{verbatim}")
      ) {
        type = "code";
      }

      elements.push({
        id: `latex-${blockIndex++}`,
        type,
        raw: blockStr,
        displayText,
      });
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        if (currentBlock) {
          pushBlock(currentBlock);
          currentBlock = "";
        }
        continue;
      }
      if (
        trimmed.startsWith("\\begin{") ||
        trimmed.startsWith("\\documentclass") ||
        trimmed.startsWith("\\usepackage")
      ) {
        if (currentBlock) {
          pushBlock(currentBlock);
        }
        currentBlock = line;
        continue;
      }
      if (trimmed.startsWith("\\end{")) {
        currentBlock += "\n" + line;
        pushBlock(currentBlock);
        currentBlock = "";
        continue;
      }
      if (currentBlock) {
        currentBlock += "\n" + line;
      } else {
        currentBlock = line;
      }
    }
    if (currentBlock) {
      pushBlock(currentBlock);
    }
    return elements;
  }

  return [
    {
      id: "html-0",
      type: "code",
      raw: docContent,
      displayText: "Direct Compiled Web App Node",
    },
  ];
}

export function parseDocSlides(docContent: string): string[] {
  if (!docContent) return [];
  return docContent.split(/\n---\s*/);
}

export function wrapLatexDocumentSource(docContent: string): string {
  if (docContent.includes("\\documentclass")) {
    return docContent;
  }
  return `\\documentclass[11pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage{amsmath,amssymb,amsthm}
\\usepackage{geometry}
\\usepackage{graphicx}
\\usepackage{booktabs}
\\usepackage{microtype}
\\usepackage{hyperref}

\\geometry{margin=1in}
\\hypersetup{colorlinks=true, linkcolor=blue, citecolor=blue, urlcolor=blue}

\\title{Manuscript Document Draft}
\\author{Universal Agentic Workspace}
\\date{\\today}

\\begin{document}
\\maketitle

${docContent}

\\bibliographystyle{plain}
\\bibliography{references}

\\end{document}
`;
}

export function buildLatexPackageFiles(docContent: string): Record<string, string> {
  return {
    "main.tex": wrapLatexDocumentSource(docContent),
    "references.bib": `@article{workspace2026,
  author = {LM Workspace Research},
  title = {Interactive Local-First Agentic Workspaces},
  journal = {Journal of Intelligent Software Systems},
  year = {2026},
  volume = {10},
  number = {1},
  pages = {45--68}
}
`,
    "README.md": `# LaTeX Project Package
Exported from LM Workspace Document & LaTeX Workstation.

## Files
- \`main.tex\` - Master LaTeX manuscript.
- \`references.bib\` - BibTeX reference database.
- \`compile.sh\` - Standard build script.

## Compilation
\`\`\`bash
pdflatex main.tex
bibtex main
pdflatex main.tex
pdflatex main.tex
\`\`\`
`,
    "compile.sh": `#!/usr/bin/env bash
pdflatex -interaction=nonstopmode main.tex
bibtex main
pdflatex -interaction=nonstopmode main.tex
pdflatex -interaction=nonstopmode main.tex
echo "Compilation complete: main.pdf generated."
`,
  };
}

export function buildDocSandboxSrcdoc(docContent: string): string {
  return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <script src="https://cdn.tailwindcss.com"></script>
          <script>
            tailwind.config = {
              theme: {
                extend: {
                  colors: {
                    primary: '#059669',
                  }
                }
              }
            }
          </script>
          <style>
            body {
              font-family: system-ui, -apple-system, sans-serif;
              background-color: transparent;
              margin: 0;
              padding: 1.25rem;
            }
            * {
              transition: background-color 0.2s, border-color 0.2s;
            }
          </style>
        </head>
        <body class="text-slate-800 dark:text-zinc-100">
          ${docContent}
        </body>
      </html>
    `;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizePrintableHtmlFragment(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<script\b[^>]*\/?>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, "$1=$2#$2");
}

export function renderDocPrintHtml(params: {
  docType: DocType;
  docContent: string;
  slides: string[];
  parsedElements: DocElement[];
  comments: Record<string, string[]>;
  exportDate?: string;
}): string {
  const { docType, docContent, slides, parsedElements, comments } = params;
  const dateLabel =
    params.exportDate ||
    new Date().toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });

  let contentHTML = "";

  if (docType === "slides") {
    contentHTML = slides
      .map((slide, sIdx) => {
        return `
            <div class="slide-print" style="page-break-after: always; min-height: 540px; padding: 3rem; border: 1px solid #e2e8f0; border-radius: 12px; margin-bottom: 2rem; background: #fff; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
              <div style="font-size: 0.8rem; color: #64748b; font-family: sans-serif; float: right; font-weight: 600;">Slide ${sIdx + 1} / ${slides.length}</div>
              <div style="clear: both; padding-top: 1.5rem;">
                ${slide
                  .split("\n")
                  .map((line) => {
                    const l = line.trim();
                    if (l.startsWith("##")) {
                      return `<h2 style="font-family: 'Playfair Display', serif; font-size: 1.8rem; border-bottom: 1px solid #f1f5f9; padding-bottom: 0.5rem; margin-top: 0; color: #0f172a;">${escapeHtml(l.replace(/^##\s*/, ""))}</h2>`;
                    }
                    if (l.startsWith("#")) {
                      return `<h1 style="font-family: 'Playfair Display', serif; font-size: 2.22rem; color: #1e3a8a; text-align: center; padding-top: 4rem;">${escapeHtml(l.replace(/^#\s*/, ""))}</h1>`;
                    }
                    if (l.startsWith("-") || l.startsWith("*")) {
                      return `<li style="font-size: 1.05rem; margin-bottom: 0.5rem; color: #334155;">${escapeHtml(l.replace(/^[-*]\s*/, ""))}</li>`;
                    }
                    if (l.length === 0) return "";
                    return `<p style="font-size: 1.05rem; line-height: 1.6; color: #475569;">${escapeHtml(line)}</p>`;
                  })
                  .join("")}
              </div>
            </div>
          `;
      })
      .join("");
  } else if (docType === "html_jsx") {
    contentHTML = `<div style="background:#fff; padding: 2rem; border-radius: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">${sanitizePrintableHtmlFragment(docContent)}</div>`;
  } else {
    contentHTML = parsedElements
      .map((el) => {
        const hasElementComments = comments[el.id] && comments[el.id].length > 0;
        const elementCommentsHTML = hasElementComments
          ? `<div class="comment-bubble-print">
                <strong>Annotated Co-Author Comments:</strong>
                ${comments[el.id].map((c) => `<div class="comment-item-print">• ${escapeHtml(c)}</div>`).join("")}
               </div>`
          : "";

        if (docType === "markdown") {
          if (el.type === "heading") {
            const level = Math.min(Math.max(el.raw.match(/^#+/)?.[0].length || 1, 1), 6);
            return `<h${level}>${escapeHtml(el.displayText)}</h${level}>${elementCommentsHTML}`;
          }
          if (el.type === "code") {
            const cleanCode = el.raw.replace(/```[a-z]*\n?/gi, "").replace(/```$/g, "");
            return `<pre><code>${escapeHtml(cleanCode)}</code></pre>${elementCommentsHTML}`;
          }
          if (el.type === "equation") {
            const formula = el.raw.replace(/\$\$/g, "");
            return `<div class="latex-equation">[Equation]: ${escapeHtml(formula)}</div>${elementCommentsHTML}`;
          }
          if (el.type === "list") {
            const items = el.raw
              .split(/\n/)
              .map((li) => `<li>${escapeHtml(li.replace(/^[\s\-\*\d\.]+/, ""))}</li>`)
              .join("");
            return `<ul>${items}</ul>${elementCommentsHTML}`;
          }
          return `<p>${escapeHtml(el.displayText)}</p>${elementCommentsHTML}`;
        }

        if (el.type === "heading") {
          return `<h3 class="latex-section">${escapeHtml(el.displayText)}</h3>${elementCommentsHTML}`;
        }
        if (el.type === "equation") {
          return `<div class="latex-equation">${escapeHtml(el.displayText)}</div>${elementCommentsHTML}`;
        }
        if (el.type === "code") {
          return `<pre class="latex-code"><code>${escapeHtml(el.displayText)}</code></pre>${elementCommentsHTML}`;
        }
        if (el.type === "list") {
          return `<ul class="latex-list"><li>${escapeHtml(el.displayText)}</li></ul>${elementCommentsHTML}`;
        }
        if (
          el.raw.startsWith("\\documentclass") ||
          el.raw.startsWith("\\usepackage") ||
          el.raw.startsWith("\\begin{document}") ||
          el.raw.startsWith("\\end{document}")
        ) {
          return `<div class="latex-metadata">${escapeHtml(el.raw)}</div>`;
        }
        return `<p>${escapeHtml(el.displayText)}</p>${elementCommentsHTML}`;
      })
      .join("");
  }

  return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>LM Workspace Document Export</title>
          <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.css">
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,600;1,400&family=JetBrains+Mono:wght@400;500&display=swap');

            @page {
              size: A4 portrait;
              margin: 18mm 16mm;
            }

            body {
              font-family: "Lora", Georgia, Cambria, serif;
              line-height: 1.68;
              color: #111827;
              padding: 1.5rem;
              max-width: 820px;
              margin: 0 auto;
              background-color: #ffffff;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }

            h1, h2, h3, h4 {
              color: #0f172a;
              margin-top: 1.8em;
              margin-bottom: 0.6em;
              font-weight: 700;
              line-height: 1.3;
              page-break-after: avoid;
            }

            h1 { font-size: 1.85rem; border-bottom: 2px solid #e2e8f0; padding-bottom: 0.4rem; }
            h2 { font-size: 1.45rem; }
            h3 { font-size: 1.2rem; }

            pre, code {
              font-family: "JetBrains Mono", monospace;
              font-size: 0.88rem;
              background-color: #f8fafc;
              border-radius: 4px;
            }

            pre {
              padding: 0.85rem 1rem;
              border: 1px solid #e2e8f0;
              page-break-inside: avoid;
              overflow-x: auto;
            }

            .latex-section {
              font-size: 1.15rem;
              border-bottom: 1px solid #e2e8f0;
              padding-bottom: 0.35rem;
            }

            .latex-equation {
              padding: 0.75rem 0;
              margin: 0.75rem 0;
              text-align: center;
              page-break-inside: avoid;
            }

            .comment-bubble-print {
              background: rgba(245, 158, 11, 0.05);
              border: 1px solid rgba(245, 158, 11, 0.28);
              border-radius: 6px;
              padding: 0.6rem 1rem;
              margin: 0.8rem 0;
              font-family: sans-serif;
              font-size: 0.85rem;
              page-break-inside: avoid;
            }

            @media print {
              body {
                background: #ffffff !important;
                color: #000000 !important;
                padding: 0 !important;
              }
              .no-print {
                display: none !important;
              }
            }
          </style>
        </head>
        <body>
          <div style="font-family: sans-serif; font-size: 0.75rem; color: #64748b; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.5rem; margin-bottom: 2rem; display: flex; justify-content: space-between;">
            <span>LM Workspace Document Export</span>
            <span>${escapeHtml(dateLabel)}</span>
          </div>
          <div class="document-content">
            ${contentHTML}
          </div>
        </body>
      </html>
    `;
}

export interface ArtifactDiffPair {
  title: string;
  beforeLabel: string;
  afterLabel: string;
  originalContent: string;
  modifiedContent: string;
  hasPreviousVersion: boolean;
}

/**
 * Resolves the best baseline snapshot for comparing an active chat artifact or edited canvas:
 * prefers the previous version of the same artifact (`v(n-1)`), then previous chat artifact, then active draft.
 */
export function computeArtifactDiffPair(
  artifacts: ChatArtifact[],
  activeArtifactId?: string | null,
  currentContent?: string,
  activeDraft?: string
): ArtifactDiffPair {
  const activeIdx = activeArtifactId
    ? artifacts.findIndex((a) => a.id === activeArtifactId)
    : artifacts.length - 1;
  const active = activeIdx >= 0 ? artifacts[activeIdx] : undefined;
  const modifiedContent = currentContent !== undefined ? currentContent : active?.content || "";

  if (active && activeIdx > 0) {
    const normalizedTitle = active.title.trim().toLowerCase();
    for (let i = activeIdx - 1; i >= 0; i--) {
      if (artifacts[i].title.trim().toLowerCase() === normalizedTitle) {
        return {
          title: `${active.title} (v${artifacts[i].version} → v${active.version})`,
          beforeLabel: `v${artifacts[i].version} · ${artifacts[i].title}`,
          afterLabel:
            currentContent !== undefined && currentContent !== active.content
              ? `v${active.version} (Edited)`
              : `v${active.version} · ${active.title}`,
          originalContent: artifacts[i].content,
          modifiedContent,
          hasPreviousVersion: true,
        };
      }
    }

    const prevArt = artifacts[activeIdx - 1];
    return {
      title: `Compare ${prevArt.title} → ${active.title}`,
      beforeLabel: `${prevArt.title} (v${prevArt.version})`,
      afterLabel: `${active.title} (v${active.version})`,
      originalContent: prevArt.content,
      modifiedContent,
      hasPreviousVersion: true,
    };
  }

  return {
    title: active ? `${active.title} vs Workspace Draft` : "Canvas vs Workspace Draft",
    beforeLabel: "Workspace Draft",
    afterLabel: active ? `${active.title} (v${active.version})` : "Current Canvas",
    originalContent: activeDraft || "",
    modifiedContent,
    hasPreviousVersion: Boolean(activeDraft && activeDraft !== modifiedContent),
  };
}

const VALID_DOC_TYPES = new Set<DocType>(["markdown", "latex", "html_jsx", "slides"]);

export function parseDocCheckpoints(raw: string | null | undefined): DocCheckpoint[] {
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const safe: DocCheckpoint[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      if (typeof item.id !== "string" || typeof item.content !== "string") continue;
      const docType: DocType = VALID_DOC_TYPES.has(item.docType) ? item.docType : "markdown";
      safe.push({
        id: item.id,
        label: typeof item.label === "string" && item.label.trim() ? item.label : "Revision",
        timestamp: typeof item.timestamp === "number" && Number.isFinite(item.timestamp) ? item.timestamp : Date.now(),
        docType,
        content: item.content,
        charCount: typeof item.charCount === "number" && Number.isFinite(item.charCount) ? item.charCount : item.content.length,
      });
    }
    return safe;
  } catch {
    return [];
  }
}

