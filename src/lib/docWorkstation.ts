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
  identifier?: string;
  title: string;
  docType: DocType;
  language: string;
  content: string;
  version: number;
  sourceMessageId?: string;
  sourceRole: "model" | "user" | "draft";
  timestamp?: number;
  isStreaming?: boolean;
}

export interface SessionArtifactGroup {
  key: string;
  title: string;
  docType: DocType;
  language: string;
  latest: ChatArtifact;
  versions: ChatArtifact[];
}

const CODE_ARTIFACT_LANGS = new Set([
  "html",
  "htm",
  "jsx",
  "tsx",
  "react",
  "svg",
  "latex",
  "tex",
  "markdown",
  "md",
  "slides",
  "graph",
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
  "zsh",
  "shell",
  "node",
  "yaml",
  "yml",
]);

const CODE_MODULE_LANGS = new Set([
  "python",
  "py",
  "typescript",
  "ts",
  "javascript",
  "js",
  "css",
  "json",
  "sql",
  "bash",
  "sh",
  "zsh",
  "shell",
  "node",
  "yaml",
  "yml",
  "toml",
  "xml",
  "rust",
  "rs",
  "go",
  "java",
  "c",
  "cpp",
  "cs",
  "rb",
  "php",
  "swift",
  "kt",
]);

export function normalizeArtifactLanguage(rawType?: string): string {
  const lower = (rawType || "").trim().toLowerCase();
  if (!lower) return "markdown";
  if (lower === "application/vnd.ant.react") return "react";
  if (lower === "application/vnd.ant.mermaid") return "mermaid";
  if (lower === "application/vnd.ant.code") return "text";
  if (lower === "text/html") return "html";
  if (lower === "image/svg+xml") return "svg";
  return lower;
}

export function isCodeModuleLanguage(language?: string): boolean {
  const l = normalizeArtifactLanguage(language);
  return CODE_MODULE_LANGS.has(l);
}

export function getDefaultArtifactSurfaceView(
  artifact?: Pick<ChatArtifact, "docType" | "language"> | null
): "preview" | "source" {
  if (!artifact) return "preview";
  if (isCodeModuleLanguage(artifact.language)) {
    return "source";
  }
  return "preview";
}

export function getArtifactTypeDisplayLabel(
  docType: DocType,
  language?: string
): string {
  const l = normalizeArtifactLanguage(language);
  if (l === "graph") return "Math Graph";
  if (l === "mermaid") return "Mermaid Diagram";
  if (l === "svg") return "SVG Graphic";
  if (l === "react" || l === "jsx" || l === "tsx") return "React App";
  if (l === "html" || l === "htm") return "HTML App";
  if (l === "latex" || l === "tex") return "LaTeX";
  if (l === "slides") return "Slides";
  if (l === "python" || l === "py") return "Python";
  if (l === "typescript" || l === "ts") return "TypeScript";
  if (l === "javascript" || l === "js") return "JavaScript";
  if (l === "json") return "JSON";
  if (l === "sql") return "SQL";
  if (l === "css") return "CSS";
  if (l === "bash" || l === "sh" || l === "zsh" || l === "shell" || l === "node") {
    return "Shell / Node";
  }
  if (docType === "latex") return "LaTeX";
  if (docType === "slides") return "Slides";
  if (docType === "html_jsx") return "Interactive App";
  return "Document";
}

export function parseArtifactTagAttributes(attrs: string): {
  identifier?: string;
  title?: string;
  language: string;
} {
  const idAttr = attrs.match(/\b(?:id|identifier)=["']([^"']+)["']/i)?.[1]?.trim();
  const titleAttr = attrs.match(/\btitle=["']([^"']+)["']/i)?.[1]?.trim();
  const rawTypeAttr =
    attrs.match(/\b(?:type|lang|language)=["']([^"']+)["']/i)?.[1]?.trim() || "markdown";
  return {
    identifier: idAttr || undefined,
    title: titleAttr || undefined,
    language: normalizeArtifactLanguage(rawTypeAttr),
  };
}

export function mapArtifactLanguageToDocType(lang: string, content: string): DocType {
  const l = normalizeArtifactLanguage(lang);
  if (
    l === "html" ||
    l === "htm" ||
    l === "jsx" ||
    l === "tsx" ||
    l === "react" ||
    l === "svg" ||
    l === "mermaid" ||
    l === "graph"
  ) {
    return "html_jsx";
  }
  if (l === "latex" || l === "tex") {
    return "latex";
  }
  if (l === "slides") {
    return "slides";
  }
  if (l === "markdown" || l === "md" || l === "document" || l === "doc") {
    return detectDocTypeFromContent(content);
  }
  return "markdown";
}

export function inferArtifactTitle(content: string, lang: string, fallbackIndex: number): string {
  const l = normalizeArtifactLanguage(lang);
  if (l === "graph") {
    try {
      const parsed = JSON.parse(content);
      if (parsed && typeof parsed.title === "string" && parsed.title.trim()) {
        return parsed.title.trim().slice(0, 60);
      }
    } catch {}
    return `Interactive Graph #${fallbackIndex}`;
  }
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
  if (l === "html" || l === "htm" || l === "jsx" || l === "tsx" || l === "react") {
    return `Interactive UI Canvas #${fallbackIndex}`;
  }
  if (l === "svg") return `Vector Diagram #${fallbackIndex}`;
  if (l === "mermaid") return `Mermaid Diagram #${fallbackIndex}`;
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

  const nextVersionFor = (key: string): number => {
    const normalizedKey = key.trim().toLowerCase();
    const v = (versionMap.get(normalizedKey) || 0) + 1;
    versionMap.set(normalizedKey, v);
    return v;
  };

  let artifactCounter = 1;

  for (let mIdx = 0; mIdx < messages.length; mIdx++) {
    const msg = messages[mIdx];
    const text = (msg?.content || "").trim();
    if (!text) continue;
    const role = msg.role === "user" ? "user" : "model";

    // 1. Explicit <artifact ...>...</artifact> or <canvas ...>...</canvas> blocks (plus unclosed streaming tail)
    const closedTagRegex = /<(artifact|canvas)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    let foundExplicit = false;
    let lastClosedEnd = 0;
    let tagMatch: RegExpExecArray | null;
    while ((tagMatch = closedTagRegex.exec(text)) !== null) {
      foundExplicit = true;
      lastClosedEnd = tagMatch.index + tagMatch[0].length;
      const attrs = tagMatch[2] || "";
      const body = (tagMatch[3] || "").trim();
      if (!body) continue;
      const parsedAttrs = parseArtifactTagAttributes(attrs);
      const docType = mapArtifactLanguageToDocType(parsedAttrs.language, body);
      const title =
        parsedAttrs.title || inferArtifactTitle(body, parsedAttrs.language, artifactCounter++);
      const logicalKey = (parsedAttrs.identifier || title).trim().toLowerCase();
      artifacts.push({
        id: `art-${msg.id || mIdx}-${artifacts.length}`,
        identifier: parsedAttrs.identifier || title.trim().toLowerCase(),
        title,
        docType,
        language: parsedAttrs.language,
        content: body,
        version: nextVersionFor(logicalKey),
        sourceMessageId: msg.id,
        sourceRole: role,
        timestamp: msg.timestamp,
        isStreaming: false,
      });
    }

    // 1b. Handle in-progress unclosed <artifact ...> / <canvas ...> tag at message tail during streaming
    const trailingTail = text.slice(lastClosedEnd);
    const unclosedMatch = trailingTail.match(/<(artifact|canvas)\b([^>]*)>([\s\S]*)$/i);
    if (unclosedMatch) {
      foundExplicit = true;
      const attrs = unclosedMatch[2] || "";
      const body = (unclosedMatch[3] || "").trim();
      const parsedAttrs = parseArtifactTagAttributes(attrs);
      const docType = mapArtifactLanguageToDocType(parsedAttrs.language, body);
      const title =
        parsedAttrs.title || inferArtifactTitle(body, parsedAttrs.language, artifactCounter++);
      const logicalKey = (parsedAttrs.identifier || title).trim().toLowerCase();
      artifacts.push({
        id: `art-${msg.id || mIdx}-${artifacts.length}`,
        identifier: parsedAttrs.identifier || title.trim().toLowerCase(),
        title,
        docType,
        language: parsedAttrs.language,
        content: body,
        version: nextVersionFor(logicalKey),
        sourceMessageId: msg.id,
        sourceRole: role,
        timestamp: msg.timestamp,
        isStreaming: true,
      });
    }

    if (role !== "model") continue;

    // 2. Substantial fenced code / document blocks from assistant replies
    let strippedForCode = foundExplicit
      ? text.replace(/<(artifact|canvas)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
      : text;
    if (unclosedMatch) {
      strippedForCode = strippedForCode.replace(/<(artifact|canvas)\b[^>]*>[\s\S]*$/i, "");
    }

    const fenceRegex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
    let fenceMatch: RegExpExecArray | null;
    const extractedCodeRanges: string[] = [];

    while ((fenceMatch = fenceRegex.exec(strippedForCode)) !== null) {
      const lang = normalizeArtifactLanguage(fenceMatch[1] || "markdown");
      const body = (fenceMatch[2] || "").trim();
      if (!body) continue;

      const isVisualOrDoc =
        lang === "html" ||
        lang === "htm" ||
        lang === "jsx" ||
        lang === "tsx" ||
        lang === "react" ||
        lang === "svg" ||
        lang === "mermaid" ||
        lang === "graph" ||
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
      const docType = mapArtifactLanguageToDocType(lang, body);
      const title = inferArtifactTitle(body, lang, artifactCounter++);
      const normalizedContent =
        !isVisualOrDoc && docType === "markdown" && !isCodeModuleLanguage(lang)
          ? `# ${title}\n\n\`\`\`${lang}\n${body}\n\`\`\``
          : body;

      artifacts.push({
        id: `art-${msg.id || mIdx}-code-${artifacts.length}`,
        identifier: title.trim().toLowerCase(),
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
        identifier: title.trim().toLowerCase(),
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
      identifier: "active-workspace-draft",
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

export function groupSessionArtifacts(
  artifacts: ReadonlyArray<ChatArtifact>
): SessionArtifactGroup[] {
  const groups = new Map<string, SessionArtifactGroup>();
  for (const art of artifacts) {
    const key = (art.identifier || art.title || art.id).trim().toLowerCase();
    const existing = groups.get(key);
    if (existing) {
      existing.versions.push(art);
      existing.latest = art;
      existing.title = art.title;
      existing.docType = art.docType;
      existing.language = art.language;
    } else {
      groups.set(key, {
        key,
        title: art.title,
        docType: art.docType,
        language: art.language,
        latest: art,
        versions: [art],
      });
    }
  }
  return Array.from(groups.values());
}

export function stripArtifactTagsForPreview(raw: string): string {
  if (!raw) return "";
  let out = raw.replace(
    /<(artifact|canvas)\b([^>]*)>[\s\S]*?(?:<\/\1>|$)/gi,
    (_full, _tag, attrs: string) => {
      const parsed = parseArtifactTagAttributes(attrs || "");
      return parsed.title ? `[Artifact: ${parsed.title}]` : "[Artifact]";
    }
  );
  out = out.replace(/<(?:artifact|canvas)\b[^>]*$/i, "[Artifact]");
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

export function buildArtifactCommentsPrompt(params: {
  title: string;
  version?: number;
  language?: string;
  identifier?: string;
  parsedElements: ReadonlyArray<DocElement>;
  comments: Record<string, string[]>;
  generalComment?: string;
}): string {
  const versionSuffix = params.version ? ` (v${params.version})` : "";
  const idHint = params.identifier ? ` (id="${params.identifier}")` : "";
  const header = `Please revise the artifact **"${params.title}"**${versionSuffix}${idHint} based on these review comments:`;

  const sections: string[] = [];
  for (const el of params.parsedElements) {
    const elComments = params.comments[el.id];
    if (!elComments || elComments.length === 0) continue;
    const excerpt = (el.displayText || el.raw).replace(/\s+/g, " ").trim().slice(0, 120);
    const notes = elComments.map((c) => `  - ${c}`).join("\n");
    sections.push(`- Regarding \`${excerpt}\`:\n${notes}`);
  }

  const trimmedGeneral = (params.generalComment || "").trim();
  if (trimmedGeneral) {
    sections.push(`- Overall feedback:\n  - ${trimmedGeneral}`);
  }

  if (sections.length === 0) {
    return `${header}\n\nProvide the complete updated \`<artifact>\` block.`;
  }

  return `${header}\n\n${sections.join("\n")}\n\nKeep the same artifact \`id\` and emit the complete updated \`<artifact>\` block.`;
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
  if (/^<(?:!doctype|html|head|body|div|section|main|article|script|style|svg)\b/i.test(content.trim())) {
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

const MANAGED_LATEX_PACKAGES = [
  "amsmath",
  "amssymb",
  "geometry",
  "hyperref",
  "graphicx",
  "listings",
  "booktabs",
  "microtype",
] as const;

export function wrapLatexDocumentSource(
  docContent: string,
  enabledPackages?: ReadonlyArray<string>
): string {
  const normalizedPkgSet = enabledPackages
    ? new Set(enabledPackages.map((p) => p.trim()).filter(Boolean))
    : null;

  if (docContent.includes("\\documentclass")) {
    if (!normalizedPkgSet) {
      return docContent;
    }
    const beginMarker = "\\begin{document}";
    const beginIdx = docContent.indexOf(beginMarker);
    if (beginIdx === -1) {
      return docContent;
    }
    let preamble = docContent.slice(0, beginIdx);
    const body = docContent.slice(beginIdx);

    preamble = preamble.replace(
      /^[ \t]*\\usepackage(?:\[[^\]]*\])?\{([^}]+)\}[ \t]*(?:\r?\n)?/gm,
      (fullMatch, rawList: string) => {
        const pkgs = rawList
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const kept = pkgs.filter(
          (pkg) =>
            !MANAGED_LATEX_PACKAGES.includes(
              pkg as (typeof MANAGED_LATEX_PACKAGES)[number]
            ) || normalizedPkgSet.has(pkg)
        );
        if (kept.length === 0) return "";
        if (kept.length === pkgs.length) return fullMatch;
        return `\\usepackage{${kept.join(",")}}\n`;
      }
    );

    const missing = Array.from(normalizedPkgSet).filter(
      (pkg) => !new RegExp(`\\usepackage(?:\\[[^\\]]*\\])?\\{[^}]*\\b${pkg}\\b[^}]*\\}`).test(preamble)
    );
    if (missing.length > 0) {
      const additions = missing.map((pkg) => `\\usepackage{${pkg}}`).join("\n");
      preamble = `${preamble.trimEnd()}\n${additions}\n\n`;
    }
    return `${preamble}${body}`;
  }

  const usePkgLines: string[] = ["\\usepackage[utf8]{inputenc}"];
  if (!normalizedPkgSet) {
    usePkgLines.push(
      "\\usepackage{amsmath,amssymb,amsthm}",
      "\\usepackage{geometry}",
      "\\usepackage{graphicx}",
      "\\usepackage{booktabs}",
      "\\usepackage{microtype}",
      "\\usepackage{hyperref}"
    );
  } else {
    for (const pkg of normalizedPkgSet) {
      usePkgLines.push(`\\usepackage{${pkg}}`);
    }
  }

  const hasGeometry = !normalizedPkgSet || normalizedPkgSet.has("geometry");
  const hasHyperref = !normalizedPkgSet || normalizedPkgSet.has("hyperref");

  return `\\documentclass[11pt,a4paper]{article}
${usePkgLines.join("\n")}

${hasGeometry ? "\\geometry{margin=1in}\n" : ""}${hasHyperref ? "\\hypersetup{colorlinks=true, linkcolor=blue, citecolor=blue, urlcolor=blue}\n" : ""}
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

export function buildLatexPackageFiles(
  docContent: string,
  enabledPackages?: ReadonlyArray<string>
): Record<string, string> {
  return {
    "main.tex": wrapLatexDocumentSource(docContent, enabledPackages),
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

export const SELF_CONTAINED_SANDBOX_UTILITY_CSS = `
  *, *::before, *::after { box-sizing: border-box; }
  html { color-scheme: light dark; }
  body {
    font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background-color: transparent;
    color: #1e293b;
    margin: 0;
    padding: 1.25rem;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }
  @media (prefers-color-scheme: dark) {
    body { color: #f4f4f5; }
  }
  .space-y-2 > * + * { margin-top: 0.5rem; }
  .space-y-3 > * + * { margin-top: 0.75rem; }
  .space-y-4 > * + * { margin-top: 1rem; }
  .space-y-6 > * + * { margin-top: 1.5rem; }
  .max-w-sm { max-width: 24rem; }
  .max-w-md { max-width: 28rem; }
  .max-w-lg { max-width: 32rem; }
  .max-w-xl { max-width: 36rem; }
  .mx-auto { margin-left: auto; margin-right: auto; }
  .w-full { width: 100%; }
  .mt-1 { margin-top: 0.25rem; }
  .mt-2 { margin-top: 0.5rem; }
  .mt-3 { margin-top: 0.75rem; }
  .mt-4 { margin-top: 1rem; }
  .mb-2 { margin-bottom: 0.5rem; }
  .mb-4 { margin-bottom: 1rem; }
  .p-2 { padding: 0.5rem; }
  .p-3 { padding: 0.75rem; }
  .p-4 { padding: 1rem; }
  .p-5 { padding: 1.25rem; }
  .p-6 { padding: 1.5rem; }
  .px-3 { padding-left: 0.75rem; padding-right: 0.75rem; }
  .py-1\.5 { padding-top: 0.375rem; padding-bottom: 0.375rem; }
  .py-2 { padding-top: 0.5rem; padding-bottom: 0.5rem; }
  .flex { display: flex; }
  .inline-flex { display: inline-flex; }
  .flex-col { flex-direction: column; }
  .flex-wrap { flex-wrap: wrap; }
  .items-center { align-items: center; }
  .justify-between { justify-content: space-between; }
  .justify-center { justify-content: center; }
  .grid { display: grid; }
  .grid-cols-1 { grid-template-columns: repeat(1, minmax(0, 1fr)); }
  .grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .grid-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .gap-1\.5 { gap: 0.375rem; }
  .gap-2 { gap: 0.5rem; }
  .gap-2\.5 { gap: 0.625rem; }
  .gap-3 { gap: 0.75rem; }
  .gap-4 { gap: 1rem; }
  .rounded { border-radius: 0.25rem; }
  .rounded-md { border-radius: 0.375rem; }
  .rounded-lg { border-radius: 0.5rem; }
  .rounded-xl { border-radius: 0.75rem; }
  .rounded-2xl { border-radius: 1rem; }
  .rounded-full { border-radius: 9999px; }
  .border { border-width: 1px; border-style: solid; border-color: rgba(148, 163, 184, 0.35); }
  .border-slate-200 { border-color: #e2e8f0; }
  .border-slate-200\/70 { border-color: rgba(226, 232, 240, 0.7); }
  .border-indigo-500\/25 { border-color: rgba(99, 102, 241, 0.25); }
  .bg-white { background-color: #ffffff; }
  .bg-white\/60 { background-color: rgba(255, 255, 255, 0.6); }
  .bg-slate-50 { background-color: #f8fafc; }
  .bg-slate-100 { background-color: #f1f5f9; }
  .bg-slate-900 { background-color: #0f172a; }
  .bg-indigo-600 { background-color: #4f46e5; }
  .bg-emerald-600 { background-color: #059669; }
  .bg-gradient-to-br { background-image: linear-gradient(to bottom right, var(--tw-gradient-from, rgba(99, 102, 241, 0.1)), var(--tw-gradient-to, rgba(20, 184, 166, 0.05))); }
  .from-indigo-500\/10 { --tw-gradient-from: rgba(99, 102, 241, 0.1); }
  .to-teal-500\/5 { --tw-gradient-to: rgba(20, 184, 166, 0.05); }
  .font-sans { font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; }
  .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
  .text-\[11px\] { font-size: 11px; line-height: 1.4; }
  .text-xs { font-size: 0.75rem; line-height: 1rem; }
  .text-sm { font-size: 0.875rem; line-height: 1.25rem; }
  .text-base { font-size: 1rem; line-height: 1.5rem; }
  .text-lg { font-size: 1.125rem; line-height: 1.75rem; }
  .text-xl { font-size: 1.25rem; line-height: 1.75rem; }
  .font-medium { font-weight: 500; }
  .font-semibold { font-weight: 600; }
  .font-bold { font-weight: 700; }
  .leading-relaxed { line-height: 1.625; }
  .tabular-nums { font-variant-numeric: tabular-nums; }
  .text-white { color: #ffffff; }
  .text-slate-400 { color: #94a3b8; }
  .text-slate-500 { color: #64748b; }
  .text-slate-600 { color: #475569; }
  .text-slate-800 { color: #1e293b; }
  .text-slate-900 { color: #0f172a; }
  .text-indigo-600 { color: #4f46e5; }
  .text-emerald-600 { color: #059669; }
  .shadow-sm { box-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.05); }
  .transition-all { transition: all 0.2s ease; }
  button { font-family: inherit; cursor: pointer; }
  @media (prefers-color-scheme: dark) {
    .dark\:bg-slate-900\/50 { background-color: rgba(15, 23, 42, 0.5); }
    .dark\:border-slate-700\/60 { border-color: rgba(51, 65, 85, 0.6); }
    .dark\:text-slate-100 { color: #f1f5f9; }
    .dark\:text-slate-300 { color: #cbd5e1; }
    .dark\:text-slate-400 { color: #94a3b8; }
    .dark\:text-indigo-400 { color: #818cf8; }
    .dark\:text-emerald-400 { color: #34d399; }
    .dark\:text-zinc-100 { color: #f4f4f5; }
  }
`;

export function stripUnCorpCdnScripts(html: string): string {
  return html
    .replace(
      /<script\b[^>]*\bsrc=["']https?:\/\/cdn\.tailwindcss\.com[^"']*["'][^>]*>\s*<\/script>/gi,
      ""
    )
    .replace(
      /<script\b[^>]*\bsrc=["']https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net)[^"']*["'][^>]*>\s*<\/script>/gi,
      ""
    );
}

export function buildDocSandboxSrcdoc(docContent: string): string {
  const sanitizedContent = stripUnCorpCdnScripts(docContent);
  return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <script>
            window.tailwind = window.tailwind || { config: {} };
          </script>
          <style>
            ${SELF_CONTAINED_SANDBOX_UTILITY_CSS}
          </style>
        </head>
        <body class="text-slate-800 dark:text-zinc-100">
          ${sanitizedContent}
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
          <style>
            @page {
              size: A4 portrait;
              margin: 18mm 16mm;
            }

            body {
              font-family: Georgia, Cambria, "Times New Roman", serif;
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
    const normalizedId = active.identifier?.trim().toLowerCase();
    const normalizedTitle = active.title.trim().toLowerCase();
    for (let i = activeIdx - 1; i >= 0; i--) {
      const candidate = artifacts[i];
      const matchesById =
        Boolean(normalizedId) &&
        candidate.identifier?.trim().toLowerCase() === normalizedId;
      const matchesByTitle =
        candidate.title.trim().toLowerCase() === normalizedTitle;
      if (matchesById || matchesByTitle) {
        return {
          title: `${active.title} (v${candidate.version} → v${active.version})`,
          beforeLabel: `v${candidate.version} · ${candidate.title}`,
          afterLabel:
            currentContent !== undefined && currentContent !== active.content
              ? `v${active.version} (Edited)`
              : `v${active.version} · ${active.title}`,
          originalContent: candidate.content,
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

