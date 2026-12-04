/**
 * Pure Context Assembly & Deterministic Token Budget Pruner
 * Extracted from App.tsx for modular testability and zero-coupling RAG resolution.
 */

import type { ChatSession, KnowledgeItem, Project } from "./db";
import type { Message } from "../services/geminiService";

export const DEFAULT_MAX_CONTEXT_CHARS = 300_000;

function escapeXmlAttr(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export const AGENTIC_SYSTEM_DIRECTIVE = `### AUTONOMOUS AGENTIC CODE INTERPRETER MODE ###
You are currently executing inside a fully autonomous Agentic Workspace. You have direct access to a high-speed client-side Python sandbox (Pyodide) and a WebContainer sandbox filesystem.
- For all analytical, scripting, scientific, data processing, file manipulation, or mathematical instructions, write complete, executable Python code and run it immediately using the "execute_python_code" tool.
- If your execution results in errors or warnings, analyze them, fix your code, and run it again.
- Continue iterating and calling tools as needed. Your environment is equipped with recursive auto-execution loops, meaning you can loop and run code multiple times continuously to complete complex multi-step tasks.`;

export const ARTIFACT_SYSTEM_DIRECTIVE = `### ARTIFACTS ###
Only when producing a substantial standalone deliverable (interactive HTML/React UI, SVG/Mermaid diagram, math graph JSON, LaTeX manuscript, slide deck, or complete script — never for casual replies or brief snippets), wrap it cleanly in:
<artifact id="kebab-case-id" type="react|html|svg|mermaid|graph|markdown|latex|slides|python|typescript" title="Concise Title">...</artifact>
When revising a prior artifact, reuse the same \`id\` and emit the complete updated content.`;

export interface VectorSearchHit {
  chunk: {
    sourceId: string;
    sourceTitle: string;
    text: string;
  };
  score: number;
}

export interface SystemInstructionElementFlags {
  includeBaseInstruction: boolean;
  includeAgenticDirective: boolean;
  includeArtifactDirective: boolean;
  includeKnowledgeMentions: boolean;
  includeDraftContext: boolean;
  includeProjectContext: boolean;
  includeSessionMentions: boolean;
  includeSemanticRag: boolean;
}

export interface AssemblePromptContextInput {
  baseSystemInstruction?: string;
  isAgenticMode: boolean;
  lastUserContent: string;
  knowledge: KnowledgeItem[];
  draftContent: string;
  projects: Project[];
  activeProjectId: string | null;
  sessions: ChatSession[];
  vectorSearch?: (query: string) => VectorSearchHit[];
  elements?: Partial<SystemInstructionElementFlags>;
}

/**
 * Resolves @mentions (@knowledge, @draft/@document, @project, @session:"...")
 * and appends deduplicated semantic vector RAG matches inside explicit XML tags,
 * honoring per-element user toggles from Settings.
 */
export function assemblePromptContext({
  baseSystemInstruction = "",
  isAgenticMode,
  lastUserContent,
  knowledge,
  draftContent,
  projects,
  activeProjectId,
  sessions,
  vectorSearch,
  elements,
}: AssemblePromptContextInput): string {
  const includeBase = elements?.includeBaseInstruction !== false;
  const includeAgentic = elements?.includeAgenticDirective !== false;
  const includeArtifacts = elements?.includeArtifactDirective === true;
  const includeKnowledge = elements?.includeKnowledgeMentions !== false;
  const includeDraft = elements?.includeDraftContext !== false;
  const includeProject = elements?.includeProjectContext !== false;
  const includeSession = elements?.includeSessionMentions !== false;
  const includeSemanticRag = elements?.includeSemanticRag !== false;

  let resolvedSystemInstruction = includeBase ? baseSystemInstruction : "";

  if (isAgenticMode && includeAgentic) {
    resolvedSystemInstruction += `\n\n${AGENTIC_SYSTEM_DIRECTIVE}`;
  }

  if (includeArtifacts) {
    resolvedSystemInstruction += `\n\n${ARTIFACT_SYSTEM_DIRECTIVE}`;
  }

  const lowerContent = lastUserContent.toLowerCase();

  const activatedKnowledge = includeKnowledge
    ? knowledge.filter(
        (k) =>
          lowerContent.includes(`@${k.subject.toLowerCase()}`) ||
          (lowerContent.includes(k.subject.toLowerCase()) && k.subject.length > 3)
      )
    : [];

  const explicitlyMentionedIds = new Set(activatedKnowledge.map((k) => k.id));
  const semanticMatches =
    includeSemanticRag && vectorSearch
      ? vectorSearch(lastUserContent).filter(
          (res) => !explicitlyMentionedIds.has(res.chunk.sourceId)
        )
      : [];

  if (activatedKnowledge.length > 0) {
    resolvedSystemInstruction += `\n\n<retrieved_knowledge_base>\n${activatedKnowledge
      .map(
        (k) =>
          `  <knowledge_artifact subject="${escapeXmlAttr(k.subject)}">\n${k.content}\n  </knowledge_artifact>`
      )
      .join("\n")}\n</retrieved_knowledge_base>`;
  }

  // Universal Mention Resolution: @draft / @document
  if (
    includeDraft &&
    (lowerContent.includes("@draft") || lowerContent.includes("@document"))
  ) {
    if (draftContent.trim()) {
      resolvedSystemInstruction += `\n\n<active_workspace_draft trigger="@draft">\n${draftContent}\n</active_workspace_draft>\n`;
    }
  }

  // Universal Mention Resolution: @project
  if (includeProject && lowerContent.includes("@project") && activeProjectId) {
    const curProject = projects.find((p) => p.id === activeProjectId);
    if (curProject) {
      resolvedSystemInstruction += `\n\n<active_project_container trigger="@project" name="${escapeXmlAttr(curProject.name)}">\n${
        curProject.description
          ? `  <project_description>${curProject.description}</project_description>\n`
          : ""
      }${
        curProject.systemPrompt
          ? `  <project_directives>\n${curProject.systemPrompt}\n  </project_directives>\n`
          : ""
      }</active_project_container>\n`;
    }
  }

  // Universal Mention Resolution: @session:"Title"
  const sessionMentionMatch = includeSession
    ? lastUserContent.match(/@session:"([^"]+)"/)
    : null;
  if (sessionMentionMatch) {
    const matchedTitle = sessionMentionMatch[1];
    const targetSession = sessions.find((s) =>
      s.title.toLowerCase().includes(matchedTitle.toLowerCase())
    );
    if (targetSession && targetSession.messages && targetSession.messages.length > 0) {
      const recentExcerpts = targetSession.messages
        .slice(-4)
        .map(
          (m) =>
            `  <message role="${escapeXmlAttr(m.role)}">${(m.content || "").slice(0, 300)}</message>`
        )
        .join("\n");
      resolvedSystemInstruction += `\n\n<referenced_session trigger="@session" title="${escapeXmlAttr(targetSession.title)}">\n${recentExcerpts}\n</referenced_session>\n`;
    }
  }

  if (semanticMatches.length > 0) {
    resolvedSystemInstruction += `\n\n<semantically_retrieved_rag_context>\n${semanticMatches
      .map(
        (m) =>
          `  <vector_match source="${escapeXmlAttr(m.chunk.sourceTitle)}" similarity="${Math.round(
            m.score * 100
          )}%">\n${m.chunk.text}\n  </vector_match>`
      )
      .join("\n")}\n</semantically_retrieved_rag_context>`;
  }

  return resolvedSystemInstruction.trim();
}

/**
 * Deterministic Token Budget Pruner:
 * 1) Filters out earlier ephemeral isBtw turns (retaining only trailing active one if present).
 * 2) When total characters exceed maxContextChars (~75k tokens at 300k chars) and length > 6,
 *    preserves turn 0 and the latest turn while keeping newest intermediate turns within budget.
 */
export function pruneHistoryToTokenBudget(
  history: Message[],
  maxContextChars: number = DEFAULT_MAX_CONTEXT_CHARS
): Message[] {
  let currentHistory = history.filter(
    (m, idx) => !m.isBtw || idx === history.length - 1
  );

  const totalContextChars = currentHistory.reduce(
    (acc, m) => acc + (m.content?.length || 0),
    0
  );

  if (totalContextChars > maxContextChars && currentHistory.length > 6) {
    const firstTurn = currentHistory[0];
    const lastTurn = currentHistory[currentHistory.length - 1];
    const middleMessages = currentHistory.slice(1, -1);
    const keptMiddle: Message[] = [];
    let accumulatedChars =
      (firstTurn.content?.length || 0) + (lastTurn.content?.length || 0);

    for (let i = middleMessages.length - 1; i >= 0; i--) {
      const msg = middleMessages[i];
      const msgLen = (msg.content?.length || 0) + (msg.toolCalls ? 400 : 0);
      if (accumulatedChars + msgLen < maxContextChars) {
        keptMiddle.unshift(msg);
        accumulatedChars += msgLen;
      } else {
        break;
      }
    }

    const prunedCount = middleMessages.length - keptMiddle.length;
    if (prunedCount > 0) {
      const syntheticSummary: Message = {
        role: "user",
        content: `[System Context Notice: To maintain optimal latency and prompt cache alignment, ${prunedCount} earlier conversational turns have been compacted from active memory. Initial instructions, active draft, and recent context are fully preserved.]`,
        timestamp: Date.now(),
      };
      currentHistory = [firstTurn, syntheticSummary, ...keptMiddle, lastTurn];
    }
  }

  return currentHistory;
}
