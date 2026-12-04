/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { GenerationParams, Message } from "../services/geminiService";
import { sanitizeVirtualFsSnapshot, type VirtualFsNode } from "./wasmShell";
import { parseValidGitRepoState, type GitRepoState } from "./gitEngine";
import welcomeGreetingsData from "@/constants/welcomeGreetings.json";

export type PromptDomain = "code" | "math" | "writing" | "analysis" | "general";

export interface PromptionPreset {
  label: string;
  prompt: string;
}

export const PROMPTIONS_PRESETS: Record<PromptDomain, PromptionPreset[]> = {
  code: [
    {
      label: "Concise",
      prompt:
        "Deliver clean, production-grade code directly with minimal conversational filler. Prioritize idiomatic syntax, type safety, and efficient algorithms.",
    },
    {
      label: "Documented",
      prompt:
        "Provide well-commented code with docstrings, type annotations, and explanation of key architectural decisions.",
    },
    {
      label: "Edge Cases",
      prompt:
        "Provide complete implementation with edge-case handling, input validation, and performance considerations.",
    },
    {
      label: "With Tests",
      prompt:
        "Include comprehensive unit test suites verifying happy path, boundary values, and error states.",
    },
  ],
  math: [
    {
      label: "Step-by-Step",
      prompt:
        "Provide rigorous step-by-step mathematical reasoning. State all assumptions, theorems, and definitions clearly using formal notation.",
    },
    {
      label: "Intuitive",
      prompt:
        "Explain mathematical concepts intuitively with geometric intuition, high-level analogies, and clear plain-language summaries.",
    },
    {
      label: "Formal",
      prompt:
        "Deliver an axiomatic, publication-grade formal mathematical breakdown with numbered equations and exact lemma citations.",
    },
    {
      label: "Worked",
      prompt:
        "Compute explicit numerical calculations and provide concrete worked-out examples testing edge bounds.",
    },
  ],
  writing: [
    {
      label: "Direct",
      prompt:
        "Be concise, punchy, and direct. Use scannable bullet points and lead with key insights.",
    },
    {
      label: "Academic",
      prompt:
        "Adopt a scholarly, publication-ready academic tone with precise terminology and structured logic.",
    },
    {
      label: "Engaging",
      prompt:
        "Write in an engaging, lively, conversational style with memorable turns of phrase and compelling rhythm.",
    },
    {
      label: "Summary",
      prompt:
        "Format the output as a high-level executive briefing with background, findings, and strategic action items.",
    },
  ],
  analysis: [
    {
      label: "Deep Dive",
      prompt:
        "Conduct a thorough multi-perspective technical analysis. Compare trade-offs, edge cases, root causes, and long-term implications.",
    },
    {
      label: "Trade-offs",
      prompt:
        "Structure the evaluation as a comparative matrix detailing pros, cons, failure modes, and implementation costs.",
    },
    {
      label: "Root Cause",
      prompt:
        "Focus on diagnostic root-cause determination, isolating underlying failure modes and preventive measures.",
    },
    {
      label: "Takeaways",
      prompt:
        "Summarize core findings concisely into high-level executive takeaways and actionable recommendations.",
    },
  ],
  general: [
    {
      label: "Direct",
      prompt:
        "Answer the user query directly and clearly without unneeded preamble or conversational filler.",
    },
    {
      label: "Action Plan",
      prompt:
        "Structure the output into a clear, numbered step-by-step action plan with deliverables.",
    },
    {
      label: "Socratic",
      prompt:
        "Act as an interactive guide. Explain key principles and pose insightful follow-up considerations.",
    },
    {
      label: "Simple",
      prompt:
        "Explain in simple, accessible terms using intuitive analogies and avoiding complex technical jargon.",
    },
  ],
};

export const PROMPT_DOMAIN_LABELS: Record<PromptDomain, string> = {
  code: "Code",
  math: "Math",
  writing: "Writing",
  analysis: "Analysis",
  general: "General",
};

export function classifyPromptDomain(input: string): PromptDomain {
  const lower = (input || "").toLowerCase();
  if (
    lower.includes("code") ||
    lower.includes("function") ||
    lower.includes("typescript") ||
    lower.includes("react") ||
    lower.includes("python") ||
    lower.includes("def ") ||
    lower.includes("const ") ||
    lower.includes("class ") ||
    lower.includes("bug") ||
    lower.includes("error") ||
    lower.includes("sql") ||
    lower.includes("api") ||
    lower.includes("npm")
  ) {
    return "code";
  }
  if (
    lower.includes("math") ||
    lower.includes("theorem") ||
    lower.includes("equation") ||
    lower.includes("calculate") ||
    lower.includes("integral") ||
    lower.includes("latex") ||
    lower.includes("proof") ||
    lower.includes("physics") ||
    lower.includes("matrix") ||
    lower.includes("$$") ||
    lower.includes("\\sigma")
  ) {
    return "math";
  }
  if (
    lower.includes("write") ||
    lower.includes("essay") ||
    lower.includes("draft") ||
    lower.includes("story") ||
    lower.includes("article") ||
    lower.includes("rewrite") ||
    lower.includes("blog") ||
    lower.includes("email") ||
    lower.includes("poem")
  ) {
    return "writing";
  }
  if (
    lower.includes("analyze") ||
    lower.includes("explain") ||
    lower.includes("why") ||
    lower.includes("compare") ||
    lower.includes("pros") ||
    lower.includes("cons") ||
    lower.includes("evaluate") ||
    lower.includes("summary") ||
    lower.includes("critique")
  ) {
    return "analysis";
  }
  return "general";
}

export function estimateTextTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

export interface ContextBudgetBreakdown {
  composerPromptTokens: number;
  historyTokens: number;
  systemPromptTokens: number;
  totalEstimatedContextTokens: number;
  modelWindowLimit: number;
  contextPct: string;
  isCacheEligible: boolean;
}

export function estimateAttachmentTokens(attachedFiles: { data?: string }[]): number {
  let total = 0;
  for (const f of attachedFiles) {
    total += f.data ? Math.round(f.data.length / 10) : 258;
  }
  return total;
}

export function estimateHistoryTokens(messages: Message[]): number {
  let total = 0;
  for (const m of messages) {
    total += m.timing?.tokens || Math.round((m.content || "").length / 4);
  }
  return total;
}

export function formatContextBudget(
  composerPromptTokens: number,
  historyTokens: number,
  systemPromptTokens: number,
  modelWindowLimit = 1048576
): ContextBudgetBreakdown {
  const totalEstimatedContextTokens = composerPromptTokens + historyTokens + systemPromptTokens;
  const contextPct = ((totalEstimatedContextTokens / modelWindowLimit) * 100).toFixed(2);

  return {
    composerPromptTokens,
    historyTokens,
    systemPromptTokens,
    totalEstimatedContextTokens,
    modelWindowLimit,
    contextPct,
    isCacheEligible: totalEstimatedContextTokens >= 32768,
  };
}

export function calculateContextBudget(
  input: string,
  attachedFiles: { data?: string }[],
  messages: Message[],
  systemInstruction: string,
  modelWindowLimit = 1048576
): ContextBudgetBreakdown {
  const composerPromptTokens =
    Math.round((input || "").length / 4) + estimateAttachmentTokens(attachedFiles);
  const historyTokens = estimateHistoryTokens(messages);
  const systemPromptTokens = Math.round((systemInstruction || "").length / 4);

  return formatContextBudget(
    composerPromptTokens,
    historyTokens,
    systemPromptTokens,
    modelWindowLimit
  );
}

export interface AttachedContextFileLike {
  mimeType?: string;
  data?: string;
  name?: string;
}

export interface ContextBudgetSystemElementFlags {
  includeBaseInstruction?: boolean;
  includeSteeringPrompt?: boolean;
  includeKnowledgeMentions?: boolean;
  includeDraftContext?: boolean;
  includeProjectContext?: boolean;
  includeSessionMentions?: boolean;
}

export interface DetailedContextBudgetInput {
  input: string;
  attachedFiles: AttachedContextFileLike[];
  messages: Message[];
  systemInstruction?: string;
  steeringPrompt?: string;
  knowledge?: { subject: string; content: string }[];
  draftContent?: string;
  activeProject?: { name?: string; description?: string; systemPrompt?: string } | null;
  sessions?: { title?: string; messages?: Message[] }[];
  indexedChunkCount?: number;
  maxOutputTokens?: number;
  modelWindowLimit?: number;
  systemElements?: ContextBudgetSystemElementFlags;
}

export interface DetailedContextBudget {
  draftTextTokens: number;
  attachmentDocsTokens: number;
  attachmentDocsCount: number;
  mediaTokens: number;
  mediaCount: number;
  knowledgeBaseTokens: number;
  knowledgeBaseRefsCount: number;
  indexedChunkCount: number;
  historyInTokens: number;
  userTurnCount: number;
  systemPromptTokens: number;
  totalContextInTokens: number;
  generatedOutTokens: number;
  modelTurnCount: number;
  maxOutputTokensLimit: number;
  totalContextTokens: number;
  modelWindowLimit: number;
  contextPct: string;
  isCacheEligible: boolean;
}

function isMediaMimeType(mimeType?: string): boolean {
  if (!mimeType) return false;
  const lower = mimeType.toLowerCase();
  return (
    lower.startsWith("image/") ||
    lower.startsWith("audio/") ||
    lower.startsWith("video/")
  );
}

function estimateSingleFileTokens(file: AttachedContextFileLike): number {
  return file.data ? Math.round(file.data.length / 10) : 258;
}

export function formatCompactTokenCount(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return "0";
  if (tokens >= 1_000_000) {
    const tenthsM = Math.round(tokens / 100_000) / 10;
    return `${tenthsM >= 10 ? Math.round(tenthsM) : tenthsM.toFixed(1)}M`;
  }
  if (tokens >= 1_000) {
    const tenthsK = Math.round(tokens / 100) / 10;
    return `${tenthsK >= 100 ? Math.round(tenthsK) : tenthsK.toFixed(1)}k`;
  }
  return String(Math.round(tokens));
}

export function formatContextBudgetSummary(
  budget: Pick<
    DetailedContextBudget,
    "totalContextInTokens" | "generatedOutTokens" | "modelTurnCount" | "contextPct"
  >,
  modelWindowBadge: string
): { primaryText: string; windowText: string } {
  const hasOutput = budget.generatedOutTokens > 0 || budget.modelTurnCount > 0;
  if (!hasOutput) {
    if (budget.totalContextInTokens <= 0) {
      return {
        primaryText: "0",
        windowText: `/ ${modelWindowBadge}`,
      };
    }
    return {
      primaryText: `In ${formatCompactTokenCount(budget.totalContextInTokens)}`,
      windowText: `/ ${modelWindowBadge} (${budget.contextPct}%)`,
    };
  }
  return {
    primaryText: `In ${formatCompactTokenCount(budget.totalContextInTokens)} · Out ${formatCompactTokenCount(budget.generatedOutTokens)}`,
    windowText: `/ ${modelWindowBadge} (${budget.contextPct}%)`,
  };
}

export function calculateDetailedContextBudget({
  input,
  attachedFiles,
  messages,
  systemInstruction = "",
  steeringPrompt = "",
  knowledge = [],
  draftContent = "",
  activeProject = null,
  sessions = [],
  indexedChunkCount = 0,
  maxOutputTokens = 65536,
  modelWindowLimit = 1048576,
  systemElements,
}: DetailedContextBudgetInput): DetailedContextBudget {
  const safeInput = input || "";
  const draftTextTokens = safeInput.trim().length > 0 ? Math.ceil(safeInput.length / 4) : 0;

  let attachmentDocsTokens = 0;
  let attachmentDocsCount = 0;
  let mediaTokens = 0;
  let mediaCount = 0;

  const accumulateFiles = (files?: AttachedContextFileLike[]) => {
    if (!files || files.length === 0) return;
    for (const f of files) {
      const tok = estimateSingleFileTokens(f);
      if (isMediaMimeType(f.mimeType)) {
        mediaTokens += tok;
        mediaCount += 1;
      } else {
        attachmentDocsTokens += tok;
        attachmentDocsCount += 1;
      }
    }
  };

  accumulateFiles(attachedFiles);

  let historyInTokens = 0;
  let userTurnCount = 0;
  let generatedOutTokens = 0;
  let modelTurnCount = 0;

  for (const m of messages) {
    if (m.files && m.files.length > 0) {
      accumulateFiles(m.files);
    }
    if (m.role === "user") {
      userTurnCount += 1;
      historyInTokens += m.timing?.tokens || Math.ceil((m.content || "").length / 4);
    } else if (m.role === "model") {
      modelTurnCount += 1;
      generatedOutTokens += m.timing?.tokens || Math.ceil((m.content || "").length / 4);
    }
  }

  // Estimate active @mention Knowledge Base / Workspace Draft / Project / Session context injected into input
  const lowerInput = safeInput.toLowerCase();
  let knowledgeBaseTokens = 0;
  let knowledgeBaseRefsCount = 0;

  const includeBase = systemElements?.includeBaseInstruction !== false;
  const includeSteering = systemElements?.includeSteeringPrompt !== false;
  const includeKnowledge = systemElements?.includeKnowledgeMentions !== false;
  const includeDraft = systemElements?.includeDraftContext !== false;
  const includeProject = systemElements?.includeProjectContext !== false;
  const includeSession = systemElements?.includeSessionMentions !== false;

  if (safeInput.trim()) {
    if (includeKnowledge) {
      for (const k of knowledge) {
        const subj = k.subject.toLowerCase();
        if (lowerInput.includes(`@${subj}`) || (subj.length > 3 && lowerInput.includes(subj))) {
          knowledgeBaseTokens += Math.ceil((k.content || "").length / 4);
          knowledgeBaseRefsCount += 1;
        }
      }
    }

    if (includeDraft && (lowerInput.includes("@draft") || lowerInput.includes("@document")) && draftContent.trim()) {
      knowledgeBaseTokens += Math.ceil(draftContent.length / 4);
      knowledgeBaseRefsCount += 1;
    }

    if (includeProject && lowerInput.includes("@project") && activeProject) {
      const projectText = `${activeProject.description || ""}\n${activeProject.systemPrompt || ""}`.trim();
      if (projectText) {
        knowledgeBaseTokens += Math.ceil(projectText.length / 4);
        knowledgeBaseRefsCount += 1;
      }
    }

    if (includeSession) {
      const sessionMentionMatches = safeInput.matchAll(/@session:"([^"]+)"/g);
      for (const match of sessionMentionMatches) {
        const q = match[1].toLowerCase();
        const matched = sessions.find((s) => (s.title || "").toLowerCase().includes(q));
        if (matched?.messages?.length) {
          const excerptChars = matched.messages
            .slice(-4)
            .reduce((acc, m) => acc + Math.min((m.content || "").length, 300), 0);
          knowledgeBaseTokens += Math.ceil(excerptChars / 4);
          knowledgeBaseRefsCount += 1;
        }
      }
    }
  }

  const combinedSystem = [
    includeBase ? systemInstruction : "",
    includeSteering ? steeringPrompt : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const systemPromptTokens = combinedSystem.length > 0 ? Math.ceil(combinedSystem.length / 4) : 0;

  const totalContextInTokens =
    draftTextTokens +
    attachmentDocsTokens +
    mediaTokens +
    knowledgeBaseTokens +
    historyInTokens +
    systemPromptTokens;

  const totalContextTokens = totalContextInTokens + generatedOutTokens;
  const safeLimit = modelWindowLimit > 0 ? modelWindowLimit : 1048576;
  const contextPct = ((totalContextTokens / safeLimit) * 100).toFixed(2);

  return {
    draftTextTokens,
    attachmentDocsTokens,
    attachmentDocsCount,
    mediaTokens,
    mediaCount,
    knowledgeBaseTokens,
    knowledgeBaseRefsCount,
    indexedChunkCount,
    historyInTokens,
    userTurnCount,
    systemPromptTokens,
    totalContextInTokens,
    generatedOutTokens,
    modelTurnCount,
    maxOutputTokensLimit: maxOutputTokens > 0 ? maxOutputTokens : 65536,
    totalContextTokens,
    modelWindowLimit: safeLimit,
    contextPct,
    isCacheEligible: totalContextInTokens >= 32768,
  };
}

export interface SessionHeaderMetrics {
  totalMsgs: number;
  totalUserMsgs: number;
  totalAssistantMsgs: number;
  totalTokens: number;
  totalFilesCount: number;
}

export function computeSessionHeaderMetrics(messages: Message[]): SessionHeaderMetrics {
  let totalUserMsgs = 0;
  let totalAssistantMsgs = 0;
  let totalChars = 0;
  let totalFilesCount = 0;

  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.role === "user") totalUserMsgs += 1;
    else if (m.role === "model") totalAssistantMsgs += 1;
    if (m.content) totalChars += m.content.length;
    if (m.files) totalFilesCount += m.files.length;
  }
  // Account for newline separators joined between messages to preserve estimateTextTokens parity
  if (messages.length > 1) {
    totalChars += messages.length - 1;
  }

  return {
    totalMsgs: messages.length,
    totalUserMsgs,
    totalAssistantMsgs,
    totalTokens: totalChars > 0 ? Math.ceil(totalChars / 4) : 0,
    totalFilesCount,
  };
}

export function buildGeminiSDKSnippet(modelId: string, params: GenerationParams): string {
  const safeStops = Array.isArray(params?.stopSequences) ? params.stopSequences : [];
  const optionalLines = [
    params.systemInstruction ? `    systemInstruction: ${JSON.stringify(params.systemInstruction)},` : "",
    safeStops.length > 0 ? `    stopSequences: ${JSON.stringify(safeStops)},` : "",
    params.toolsJson ? `    tools: [{ functionDeclarations: ${params.toolsJson} }],` : "",
  ].filter(Boolean);

  return `import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const response = await ai.models.generateContent({
  model: "${modelId}",
  contents: "Your prompt here",
  config: {
    temperature: ${params.temperature},
    topP: ${params.topP},
    topK: ${params.topK},
    maxOutputTokens: ${params.maxOutputTokens},${optionalLines.length > 0 ? "\n" + optionalLines.join("\n") : ""}
  }
});

console.log(response.text);`;
}

export function formatWorkspaceExportFilename(
  sessionTitle: string,
  extension: string,
  date: Date = new Date()
): string {
  const safeTitle = (sessionTitle || "untitled_chat")
    .toLowerCase()
    .replace(/[^a-z0-9_\-\s]/g, "")
    .trim()
    .replace(/\s+/g, "_");

  const pad = (n: number) => String(n).padStart(2, "0");
  const timestamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;

  return `lm_workspace_${safeTitle || "untitled_chat"}_${timestamp}.${extension}`;
}

export interface KnowledgeCaptureCandidate {
  subject: string;
  description: string;
  content: string;
  tags: string[];
}

export function extractKnowledgeCandidate(
  assistantContent: string,
  userPrompt: string,
  existing: { subject: string; content: string }[],
  now = Date.now()
): KnowledgeCaptureCandidate | null {
  if (!assistantContent || assistantContent.length < 120) return null;

  const codeBlockMatch = assistantContent.match(/```([a-zA-Z0-9_-]+)?\n([\s\S]{80,}?)```/);
  const mathBlockMatch = assistantContent.match(/(\$\$[\s\S]{50,}?\$\$|\\begin\{[a-z*]+\}[\s\S]{50,}?\\end\{[a-z*]+\})/);
  const structuredSectionMatch = assistantContent.match(/(?:^|\n)##\s+([^\n]{3,60})\n([\s\S]{160,}?)(?=\n##|\n---|$)/);

  let extractedTitle = "";
  let extractedBody = "";
  let categoryTag = "general";

  if (codeBlockMatch) {
    const lang = (codeBlockMatch[1] || "code").toLowerCase();
    extractedBody = codeBlockMatch[0].trim();
    categoryTag = lang;
    const commentMatch = codeBlockMatch[2].match(/(?:\/\/|#|\/\*)\s*([A-Za-z0-9 _-]{3,40})/);
    extractedTitle = commentMatch ? commentMatch[1].trim() : `${lang}-implementation`;
  } else if (mathBlockMatch) {
    extractedBody = mathBlockMatch[0].trim();
    categoryTag = "math";
    extractedTitle = "math-proof";
  } else if (structuredSectionMatch) {
    extractedTitle = structuredSectionMatch[1].trim();
    extractedBody = structuredSectionMatch[2].trim();
    categoryTag = "guide";
  }

  if (!extractedBody || extractedBody.length < 80) return null;

  let baseSlug = (extractedTitle || userPrompt.slice(0, 25))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);

  if (!baseSlug || baseSlug.length < 3) {
    baseSlug = `snippet-${now.toString(36).slice(-4)}`;
  }

  const isDuplicate = existing.some(
    (k) => k.subject.toLowerCase() === baseSlug || k.content.trim() === extractedBody
  );
  if (isDuplicate) return null;

  return {
    subject: baseSlug,
    description: `Auto-captured from: "${userPrompt.slice(0, 70)}"`,
    content: extractedBody,
    tags: ["auto-capture", categoryTag],
  };
}

export interface PromptHistoryEntry {
  content: string;
  files: { mimeType: string; data: string; name: string }[];
}

export function collectUniqueUserPrompts(
  sessions: { updatedAt?: number; messages: Message[] }[],
  activeMessages: Message[],
  now = Date.now()
): PromptHistoryEntry[] {
  const allUserPrompts: {
    content: string;
    files: { mimeType: string; data: string; name: string }[];
    ts: number;
  }[] = [];

  for (const s of sessions) {
    for (const m of s.messages) {
      if (m.role === "user" && m.content && m.content.trim()) {
        allUserPrompts.push({
          content: m.content.trim(),
          files: m.files || [],
          ts: m.timestamp || s.updatedAt || 0,
        });
      }
    }
  }

  for (const m of activeMessages) {
    if (m.role === "user" && m.content && m.content.trim()) {
      allUserPrompts.push({
        content: m.content.trim(),
        files: m.files || [],
        ts: m.timestamp || now,
      });
    }
  }

  allUserPrompts.sort((a, b) => b.ts - a.ts);

  const seen = new Set<string>();
  const unique: PromptHistoryEntry[] = [];
  for (const p of allUserPrompts) {
    if (!seen.has(p.content)) {
      seen.add(p.content);
      unique.push({ content: p.content, files: p.files || [] });
    }
  }

  return unique;
}

export interface BenchmarkMetricRow {
  id: string;
  index: number;
  modelId: string;
  modelName: string;
  thinking: string;
  ttft: number;
  totalTime: number;
  tps: number;
  tokens: number;
}

export interface BenchmarkMetricsSummary {
  metrics: BenchmarkMetricRow[];
  byId: Record<string, BenchmarkMetricRow>;
  fastestCompId: string | null;
  highestTpsCompId: string | null;
  maxTps: number;
  maxTtft: number;
}

export function computeBenchmarkMetrics(
  competitors: { id: string; params: Pick<GenerationParams, "model" | "thinking"> }[],
  results: Record<
    string,
    { content: string; timing?: { ttft: number; total: number; tokens?: number } } | undefined
  >,
  resolveModelName: (modelId: string) => string = (id) => id
): BenchmarkMetricsSummary {
  const byId: Record<string, BenchmarkMetricRow> = {};
  const metrics: BenchmarkMetricRow[] = [];
  let fastestCompId: string | null = null;
  let highestTpsCompId: string | null = null;
  let minTtft = Infinity;
  let maxTps = -1;
  let maxTtft = 0.1;

  for (const comp of competitors) {
    const result = results[comp.id];
    if (!result) continue;

    const tokens = result.timing?.tokens || result.content.length / 4;
    const totalTime = result.timing?.total ? result.timing.total / 1000 : 0;
    const tps = totalTime > 0 ? tokens / totalTime : 0;
    const ttft = result.timing?.ttft ? result.timing.ttft / 1000 : 0;
    const modelName = resolveModelName(comp.params.model) || comp.params.model;

    if (ttft > 0 && ttft < minTtft) {
      minTtft = ttft;
      fastestCompId = comp.id;
    }
    if (tps > maxTps) {
      maxTps = tps;
      highestTpsCompId = comp.id;
    }
    if (ttft > maxTtft) {
      maxTtft = ttft;
    }

    const row: BenchmarkMetricRow = {
      id: comp.id,
      index: metrics.length,
      modelId: comp.params.model,
      modelName,
      thinking: String(comp.params.thinking || "none"),
      ttft,
      totalTime,
      tps,
      tokens,
    };

    metrics.push(row);
    byId[comp.id] = row;
  }

  return {
    metrics,
    byId,
    fastestCompId,
    highestTpsCompId,
    maxTps,
    maxTtft,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildBenchmarkCsv(metrics: BenchmarkMetricRow[]): string {
  const header = "Competitor,Model,Thinking,TTFT (s),Total Time (s),TPS,Tokens";
  const rows = metrics.map((m, idx) =>
    [
      `Competitor ${idx + 1}`,
      escapeCsvCell(m.modelName),
      escapeCsvCell(m.thinking || "none"),
      m.ttft.toFixed(2),
      m.totalTime.toFixed(2),
      m.tps.toFixed(2),
      Math.round(m.tokens),
    ].join(",")
  );
  return `${header}\n${rows.join("\n")}${rows.length > 0 ? "\n" : ""}`;
}

export interface ProjectSessionCountSummary {
  totalUnarchived: number;
  byProjectId: Record<string, number>;
}

export function computeProjectSessionCounts(
  sessions: { projectId?: string; isArchived?: boolean }[]
): ProjectSessionCountSummary {
  const byProjectId: Record<string, number> = {};
  let totalUnarchived = 0;

  for (const s of sessions) {
    if (s.isArchived) continue;
    totalUnarchived += 1;
    if (s.projectId) {
      byProjectId[s.projectId] = (byProjectId[s.projectId] || 0) + 1;
    }
  }

  return { totalUnarchived, byProjectId };
}

export interface ParsedWorkspaceBackup {
  sessions?: any[];
  folders?: any[];
  knowledge?: any[];
  profiles?: any[];
  workspaceFiles?: Record<string, VirtualFsNode>;
  gitRepos?: GitRepoState[];
}

function filterPlainRecords(items: unknown[]): any[] {
  return items.filter((item) => Boolean(item && typeof item === "object" && !Array.isArray(item)));
}

export function parseWorkspaceBackupJson(rawJson: string): ParsedWorkspaceBackup | null {
  try {
    const parsed = JSON.parse(rawJson);
    if (Array.isArray(parsed)) {
      return { sessions: filterPlainRecords(parsed) };
    }
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const result: ParsedWorkspaceBackup = {};
    if (Array.isArray(parsed.sessions)) result.sessions = filterPlainRecords(parsed.sessions);
    if (Array.isArray(parsed.folders)) result.folders = filterPlainRecords(parsed.folders);
    if (Array.isArray(parsed.knowledge)) result.knowledge = filterPlainRecords(parsed.knowledge);
    if (Array.isArray(parsed.profiles)) result.profiles = filterPlainRecords(parsed.profiles);
    if (
      parsed.workspaceFiles &&
      typeof parsed.workspaceFiles === "object" &&
      !Array.isArray(parsed.workspaceFiles)
    ) {
      const sanitizedVfs = sanitizeVirtualFsSnapshot(parsed.workspaceFiles);
      if (Object.keys(sanitizedVfs).length > 0) {
        result.workspaceFiles = sanitizedVfs;
      }
    }
    if (Array.isArray(parsed.gitRepos)) {
      result.gitRepos = parsed.gitRepos
        .map((repo: unknown) => parseValidGitRepoState(repo))
        .filter((repo: GitRepoState | null): repo is GitRepoState => repo !== null);
    }

    if (
      !result.sessions &&
      !result.folders &&
      !result.knowledge &&
      !result.profiles &&
      !result.workspaceFiles &&
      !result.gitRepos
    ) {
      return null;
    }
    return result;
  } catch {
    return null;
  }
}

interface DelimitedMathSpan {
  start: number;
  end: number;
  inner: string;
  delimiter: "$$" | "$";
}

function findLastDelimitedMathSpan(promptText: string): DelimitedMathSpan | null {
  if (!promptText) return null;

  const blockRegex = /\$\$([\s\S]*?)\$\$/g;
  let lastBlock: RegExpExecArray | null = null;
  let m: RegExpExecArray | null;
  while ((m = blockRegex.exec(promptText)) !== null) {
    lastBlock = m;
  }

  const unclosedBlockStart = promptText.lastIndexOf("$$");
  if (
    unclosedBlockStart !== -1 &&
    (!lastBlock || unclosedBlockStart >= lastBlock.index + lastBlock[0].length)
  ) {
    return {
      start: unclosedBlockStart,
      end: promptText.length,
      inner: promptText.slice(unclosedBlockStart + 2),
      delimiter: "$$",
    };
  }

  if (lastBlock) {
    return {
      start: lastBlock.index,
      end: lastBlock.index + lastBlock[0].length,
      inner: lastBlock[1],
      delimiter: "$$",
    };
  }

  const inlineRegex = /(^|[^\\])\$([^$\n]+?)(?<!\\)\$/g;
  let lastInline: { start: number; end: number; inner: string } | null = null;
  while ((m = inlineRegex.exec(promptText)) !== null) {
    const prefixLen = m[1].length;
    lastInline = {
      start: m.index + prefixLen,
      end: m.index + m[0].length,
      inner: m[2],
    };
  }

  if (lastInline) {
    return {
      start: lastInline.start,
      end: lastInline.end,
      inner: lastInline.inner,
      delimiter: "$",
    };
  }

  return null;
}

function isLikelyRawLatex(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.includes("$")) return false;
  return /\\[a-zA-Z]+|[_\^]\{/.test(trimmed);
}

export function sanitizeMathLatexForPrompt(rawLatex: string): string {
  if (!rawLatex) return "";
  let out = rawLatex;
  // Iteratively unwrap any MathLive \placeholder[...]{...} or \placeholder{} atoms
  for (let i = 0; i < 4; i++) {
    const next = out.replace(/\\placeholder(?:\[[^\]]*\])?\{([^{}]*)\}/g, "$1");
    if (next === out) break;
    out = next;
  }
  out = out.replace(/\\placeholder\b(?:\[[^\]]*\])?/g, "").trim();
  return out;
}

export function detectPromptMathDelimiter(promptText: string): "$$" | "$" | null {
  const span = findLastDelimitedMathSpan(promptText || "");
  return span ? span.delimiter : null;
}

export function extractEditableLatex(promptText: string): string {
  if (!promptText) return "";
  const span = findLastDelimitedMathSpan(promptText);
  if (span) {
    return sanitizeMathLatexForPrompt(span.inner);
  }
  if (isLikelyRawLatex(promptText)) {
    return sanitizeMathLatexForPrompt(promptText);
  }
  return "";
}

export function syncEditableLatexIntoPrompt(
  promptText: string,
  nextLatex: string,
  delimiterMode: "auto" | "$$" | "$" = "auto"
): string {
  const cleaned = sanitizeMathLatexForPrompt(nextLatex || "");
  const span = findLastDelimitedMathSpan(promptText || "");

  const wrapMath = (expr: string, fallbackDelimiter: "$$" | "$"): string => {
    if (expr.includes("\n")) return `$$${expr}$$`;
    const chosen = delimiterMode === "auto" ? fallbackDelimiter : delimiterMode;
    return chosen === "$" ? `$${expr}$` : `$$${expr}$$`;
  };

  if (span) {
    const before = promptText.slice(0, span.start);
    const after = promptText.slice(span.end);

    if (!cleaned) {
      if (!before.trim() && !after.trim()) return "";
      if (!before.trim()) return after.replace(/^\s+/, "");
      if (!after.trim()) return before.replace(/\s+$/, "");
      return `${before.replace(/[ \t]+$/, "")} ${after.replace(/^[ \t]+/, "")}`;
    }

    const wrapped = wrapMath(cleaned, span.delimiter);
    return `${before}${wrapped}${after}`;
  }

  if (isLikelyRawLatex(promptText || "")) {
    return cleaned ? wrapMath(cleaned, "$$") : "";
  }

  if (!cleaned) {
    return promptText || "";
  }

  const wrappedNew = wrapMath(cleaned, "$$");

  if (!promptText || !promptText.trim()) {
    return wrappedNew;
  }

  if (promptText.endsWith("\n") || promptText.endsWith(" ")) {
    return `${promptText}${wrappedNew}`;
  }
  return `${promptText} ${wrappedNew}`;
}

export interface PromptTextSegment {
  id: string;
  type: "text";
  text: string;
}

export interface PromptMathSegment {
  id: string;
  type: "math";
  latex: string;
  delimiter: "$$" | "$";
}

export type PromptSegment = PromptTextSegment | PromptMathSegment;

function isEscapedAt(source: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && source[i] === "\\"; i--) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function defaultSegmentIdFactory(indexRef: { current: number }): string {
  indexRef.current += 1;
  return `seg-${indexRef.current}`;
}

export function parsePromptMathSegments(
  promptText: string,
  createId?: () => string
): PromptSegment[] {
  const idCounter = { current: 0 };
  const nextId = createId || (() => defaultSegmentIdFactory(idCounter));
  if (!promptText) return [];

  if (isLikelyRawLatex(promptText)) {
    return [
      {
        id: nextId(),
        type: "math",
        latex: sanitizeMathLatexForPrompt(promptText),
        delimiter: "$$",
      },
    ];
  }

  const segments: PromptSegment[] = [];
  let cursor = 0;
  let textStart = 0;
  const len = promptText.length;

  const flushText = (endIdx: number) => {
    if (endIdx > textStart) {
      segments.push({
        id: nextId(),
        type: "text",
        text: promptText.slice(textStart, endIdx),
      });
    }
  };

  while (cursor < len) {
    if (promptText[cursor] === "$" && !isEscapedAt(promptText, cursor)) {
      if (promptText[cursor + 1] === "$") {
        // Display math $$...$$
        let closeIdx = -1;
        let searchIdx = cursor + 2;
        while (searchIdx < len - 1) {
          if (
            promptText[searchIdx] === "$" &&
            promptText[searchIdx + 1] === "$" &&
            !isEscapedAt(promptText, searchIdx)
          ) {
            closeIdx = searchIdx;
            break;
          }
          searchIdx += 1;
        }
        flushText(cursor);
        if (closeIdx !== -1) {
          const inner = promptText.slice(cursor + 2, closeIdx);
          segments.push({
            id: nextId(),
            type: "math",
            latex: sanitizeMathLatexForPrompt(inner),
            delimiter: "$$",
          });
          cursor = closeIdx + 2;
          textStart = cursor;
        } else {
          // Unclosed trailing $$...
          const inner = promptText.slice(cursor + 2);
          segments.push({
            id: nextId(),
            type: "math",
            latex: sanitizeMathLatexForPrompt(inner),
            delimiter: "$$",
          });
          cursor = len;
          textStart = len;
        }
        continue;
      } else {
        // Inline math $...$ (single line, closing unescaped single $)
        let closeIdx = -1;
        let searchIdx = cursor + 1;
        while (searchIdx < len) {
          const ch = promptText[searchIdx];
          if (ch === "\n") break;
          if (ch === "$" && !isEscapedAt(promptText, searchIdx)) {
            if (promptText[searchIdx + 1] === "$") {
              // Avoid treating $$ as single closing $
              break;
            }
            closeIdx = searchIdx;
            break;
          }
          searchIdx += 1;
        }
        if (closeIdx !== -1 && closeIdx > cursor + 1) {
          flushText(cursor);
          const inner = promptText.slice(cursor + 1, closeIdx);
          segments.push({
            id: nextId(),
            type: "math",
            latex: sanitizeMathLatexForPrompt(inner),
            delimiter: "$",
          });
          cursor = closeIdx + 1;
          textStart = cursor;
          continue;
        }
      }
    }
    cursor += 1;
  }

  flushText(len);
  return segments;
}

export function serializePromptMathSegments(segments: PromptSegment[]): string {
  if (!segments || segments.length === 0) return "";
  let out = "";
  for (const seg of segments) {
    if (seg.type === "text") {
      out += seg.text;
    } else {
      const cleaned = sanitizeMathLatexForPrompt(seg.latex);
      if (!cleaned) continue;
      if (cleaned.includes("\n") || seg.delimiter === "$$") {
        out += `$$${cleaned}$$`;
      } else {
        out += `$${cleaned}$`;
      }
    }
  }
  return out;
}

export function hasPromptMathSegments(promptText: string): boolean {
  if (!promptText) return false;
  return parsePromptMathSegments(promptText).some((s) => s.type === "math");
}

export function stripMathFromPrompt(promptText: string): string {
  if (!promptText) return "";
  if (isLikelyRawLatex(promptText) && /^[\s\\a-zA-Z0-9_{}^+\-*/=().,<>|!]+$/.test(promptText)) {
    return "";
  }
  const stripped = promptText
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/\$\$[\s\S]*$/g, " ")
    .replace(/(^|[^\\])\$[^$\n]+?(?<!\\)\$/g, "$1 ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return stripped;
}

export const WELCOME_GREETINGS_FILE_PATH = "src/constants/welcomeGreetings.json";

export type WelcomeTimeBucketKey = "morning" | "afternoon" | "evening" | "night";
export type WelcomeGreetingStyle = "playful" | "neutral" | "off";

export interface WelcomeGreetingsBuckets {
  readonly morning: readonly string[];
  readonly afternoon: readonly string[];
  readonly evening: readonly string[];
  readonly night: readonly string[];
}

export const WELCOME_HEADINGS: WelcomeGreetingsBuckets = {
  morning: welcomeGreetingsData.morning,
  afternoon: welcomeGreetingsData.afternoon,
  evening: welcomeGreetingsData.evening,
  night: welcomeGreetingsData.night,
};

const NEUTRAL_WELCOME_HEADINGS = [
  "What can I help with?",
  "Ready when you are.",
  "Where should we begin?",
  "What’s on the agenda today?",
] as const;

export function getWelcomeTimeBucket(hour?: number): WelcomeTimeBucketKey {
  const h =
    typeof hour === "number" && Number.isFinite(hour)
      ? ((Math.floor(hour) % 24) + 24) % 24
      : new Date().getHours();
  if (h >= 5 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 22) return "evening";
  return "night";
}

export function getAllUniqueWelcomeHeadings(): string[] {
  const unique = new Set<string>([
    ...WELCOME_HEADINGS.morning,
    ...WELCOME_HEADINGS.afternoon,
    ...WELCOME_HEADINGS.evening,
    ...WELCOME_HEADINGS.night,
  ]);
  return Array.from(unique);
}

export function formatWelcomeHeading(template: string, displayName?: string): string {
  if (!template) return "";
  const cleanName = (displayName || "").replace(/[\[\]{}]/g, "").trim();
  const hasPlaceholder = /\{name\}|\[name\]/i.test(template);
  if (hasPlaceholder) {
    return template
      .replace(/\s*,\s*(?:\{name\}|\[name\])/gi, cleanName ? `, ${cleanName}` : "")
      .replace(/(?:\{name\}|\[name\])/gi, cleanName)
      .replace(/\s{2,}/g, " ")
      .replace(/\s+([,?.!—])/g, "$1")
      .trim();
  }
  return template.trim();
}

export function getWelcomeHeading(seed = 0, hour?: number): string {
  const bucketKey = getWelcomeTimeBucket(hour);
  const bucket = WELCOME_HEADINGS[bucketKey];
  const idx = Math.abs(Math.floor(seed)) % bucket.length;
  return bucket[idx];
}

const WELCOME_STORAGE_PREFIX = "uaw_last_welcome_heading_";

export function pickWelcomeHeading(options?: {
  seed?: number;
  hour?: number;
  style?: WelcomeGreetingStyle;
  displayName?: string;
  previousHeading?: string | null;
  persistLast?: boolean;
}): string {
  const style = options?.style ?? "playful";
  if (style === "off") return "";

  const seed = Math.abs(Math.floor(options?.seed ?? 0));
  if (style === "neutral") {
    const rawNeutral = NEUTRAL_WELCOME_HEADINGS[seed % NEUTRAL_WELCOME_HEADINGS.length];
    return formatWelcomeHeading(rawNeutral, options?.displayName);
  }

  const bucketKey = getWelcomeTimeBucket(options?.hour);
  const bucket = WELCOME_HEADINGS[bucketKey];
  if (bucket.length === 0) return "Ready when you are.";

  const storageKey = `${WELCOME_STORAGE_PREFIX}${bucketKey}`;
  let lastShown = options?.previousHeading ?? null;
  if (lastShown === null && typeof sessionStorage !== "undefined") {
    try {
      lastShown = sessionStorage.getItem(storageKey);
    } catch {
      lastShown = null;
    }
  }

  let idx = seed % bucket.length;
  let candidate = bucket[idx];
  if (bucket.length > 1 && lastShown && candidate === lastShown) {
    idx = (idx + 1) % bucket.length;
    candidate = bucket[idx];
  }

  if (options?.persistLast !== false && typeof sessionStorage !== "undefined") {
    try {
      sessionStorage.setItem(storageKey, candidate);
    } catch {
      // ignore storage quota / privacy mode errors
    }
  }

  return formatWelcomeHeading(candidate, options?.displayName);
}

export interface MentionKnowledgeItemLike {
  id: string;
  subject: string;
  description?: string;
}

export interface MentionSessionItemLike {
  id: string;
  title: string;
  messages: unknown[];
}

export interface MentionProjectLike {
  name: string;
  description?: string;
  systemPrompt?: string;
}

export interface MentionSuggestionsResult<
  K extends MentionKnowledgeItemLike = MentionKnowledgeItemLike,
  S extends MentionSessionItemLike = MentionSessionItemLike,
> {
  filteredKnowledge: K[];
  matchDraft: boolean;
  matchProject: boolean;
  filteredSessions: S[];
  hasAny: boolean;
}

export function computeMentionSuggestions<
  K extends MentionKnowledgeItemLike,
  S extends MentionSessionItemLike,
>({
  mentionSearch,
  knowledge,
  draftContent,
  activeProjectObj,
  otherSessions,
}: {
  mentionSearch: string | null;
  knowledge: K[];
  draftContent: string;
  activeProjectObj?: MentionProjectLike | null;
  otherSessions: S[];
}): MentionSuggestionsResult<K, S> | null {
  if (mentionSearch === null) return null;
  const query = mentionSearch.toLowerCase();

  const filteredKnowledge = knowledge
    .filter((k) => k.subject.toLowerCase().includes(query))
    .slice(0, 4);

  const matchDraft =
    ("draft".includes(query) || "document".includes(query)) &&
    draftContent.trim().length > 0;

  const matchProject = Boolean(
    activeProjectObj &&
      ("project".includes(query) ||
        activeProjectObj.name.toLowerCase().includes(query))
  );

  const filteredSessions = otherSessions
    .filter((s) => s.title.toLowerCase().includes(query))
    .slice(0, 3);

  const hasAny =
    filteredKnowledge.length > 0 ||
    matchDraft ||
    matchProject ||
    filteredSessions.length > 0;

  return {
    filteredKnowledge,
    matchDraft,
    matchProject,
    filteredSessions,
    hasAny,
  };
}
