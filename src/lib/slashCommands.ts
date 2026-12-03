/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Message } from "../services/geminiService";
import type { ChatTitlingMode } from "./chatTitle";

export interface ParsedSlashInput {
  command: string;
  args: string[];
  rawArgs: string;
}

export function parseSlashInput(input: string): ParsedSlashInput | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith("/")) return null;
  const firstSpace = trimmed.search(/\s/);
  if (firstSpace === -1) {
    return {
      command: trimmed.toLowerCase(),
      args: [],
      rawArgs: "",
    };
  }
  const command = trimmed.slice(0, firstSpace).toLowerCase();
  const rawArgs = trimmed.slice(firstSpace + 1).trim();
  const args = rawArgs ? rawArgs.split(/\s+/) : [];
  return { command, args, rawArgs };
}

export function extractLatestCodeBlock(messages: Message[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg.role === "model" && msg.content) {
      const codeMatch = msg.content.match(/```(?:[a-zA-Z0-9_-]+)?\n([\s\S]*?)```/);
      if (codeMatch && codeMatch[1]) {
        return codeMatch[1];
      }
    }
  }
  return "";
}

export function findLatestTraceMessage(
  messages: Message[]
): { message: Message; turnIndex: number } | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (
      m.role === "model" &&
      (m.timing || m.toolCalls?.length || m.toolResponses?.length)
    ) {
      return { message: m, turnIndex: i };
    }
  }
  return null;
}

export function resolveTitleSubcommandMode(
  subcommand: string | undefined,
  defaultMode: ChatTitlingMode = "script"
): ChatTitlingMode | "settings" {
  const sub = (subcommand || "").toLowerCase();
  switch (sub) {
    case "llm":
    case "ai":
      return "llm";
    case "script":
    case "nlp":
      return "script";
    case "date":
    case "date_script":
      return "date_script";
    case "date_prompt":
      return "date_prompt";
    case "date_llm":
      return "date_llm";
    case "prompt":
    case "prompt_start":
      return "prompt_start";
    case "settings":
    case "config":
      return "settings";
    default:
      return defaultMode;
  }
}

export const SLASH_HELP_MARKDOWN = `### Workspace Slash Commands

Here are the interactive commands you can run directly inside the composer:

*   **/help** — Show this command reference.
*   **/map** — Open the 2D Semantic Workspace Map connecting sessions, projects, and knowledge nodes.
*   **/knowledge** — Open the Knowledge Hub for reference notes and vector RAG context.
*   **/benchmark** — Toggle the Multi-Model Benchmarking Lab.
*   **/browse <url_or_query>** — Open the Unified Web Reader to inspect or fetch documentation.
*   **/artifacts** — Open the Chat Artifacts, Canvas, LaTeX & Git workstation.
*   **/lab** — Open the Sandbox Terminal, Workspace Files & Unified Web Reader.
*   **/summarize** or **/draft** — Compile a structured Markdown digest into the Document Workstation.
*   **/compact** — Condense intermediate conversation turns into a high-density memory checkpoint.
*   **/diff** — Compare the latest model code block against your active draft.
*   **/trace** — Open the OpenInference Execution Waterfall inspector.
*   **/git** — Open In-Browser Git VCS checkpoints in the Document Workstation.
*   **/loop** — Toggle Autonomous Self-Healing reflection recovery.
*   **/clear**, **/new**, or **/reset** — Start a fresh new chat session.
*   **/temporary** (or **/temp**) — Start an unsaved temporary chat session.
*   **/title [mode]** — Re-title the active chat (\`llm\`, \`script\`, \`date\`, \`prompt\`).
*   **/btw <question>** — Spawn a temporary side branch of the current thread.
*   **/math** — Open the inline mathematical equation editor.
*   **/tree** — Open the Conversation Branching Tree.
*   **/project [name|all|new|export|import]** — Manage or switch isolated project scopes.
*   **/settings** — Open workspace preferences.

*Tip: Type \`@\` inside the prompt box to bind Knowledge Hub items, drafts, or sessions.*`;

export interface CompactionPlan {
  canCompact: boolean;
  reason?: string;
  rootTurn?: Message;
  middleTurns?: Message[];
  recentTurns?: Message[];
  estimatedOriginalTokens?: number;
  distillationPrompt?: string;
}

export function buildContextCompactionPlan(messages: Message[]): CompactionPlan {
  if (messages.length <= 2) {
    return {
      canCompact: false,
      reason: "Conversation history is already compact (2 or fewer messages).",
    };
  }
  const rootTurn = messages[0];
  const middleTurns = messages.slice(1, -2);
  const recentTurns = messages.slice(-2);

  if (middleTurns.length === 0) {
    return {
      canCompact: false,
      reason: "Context is already minimal.",
    };
  }

  const originalCharCount = middleTurns.reduce(
    (acc, m) => acc + (m.content?.length || 0),
    0
  );
  const estimatedOriginalTokens = Math.round(originalCharCount / 4);
  const middleHistoryText = middleTurns
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join("\n\n");

  const distillationPrompt = `You are a Principal Context Distillation Agent.
Condense and synthesize the following middle conversation history into an ultra-dense, comprehensive Markdown memory checkpoint.
Preserve all key technical decisions, architectural specifications, file paths, code milestones, active variables, schema designs, and user preferences.
Eliminate pleasantries, repeated code blocks, and conversational filler.
Format your output cleanly within <compacted_context>...</compacted_context> XML tags with concise bullet points and bold section headers.

MIDDLE HISTORY:
${middleHistoryText}`;

  return {
    canCompact: true,
    rootTurn,
    middleTurns,
    recentTurns,
    estimatedOriginalTokens,
    distillationPrompt,
  };
}

export interface CustomSlashCommand {
  command: string;
  label: string;
  description: string;
  promptText: string;
}

export const CUSTOM_SLASH_COMMANDS_STORAGE_KEY = "uaw-custom-slash-commands";

export function loadCustomSlashCommands(): CustomSlashCommand[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const stored = localStorage.getItem(CUSTOM_SLASH_COMMANDS_STORAGE_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const validated: CustomSlashCommand[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      if (typeof item.command !== "string" || typeof item.promptText !== "string") continue;
      let cleanCmd = item.command.trim();
      if (!cleanCmd) continue;
      if (!cleanCmd.startsWith("/")) {
        cleanCmd = `/${cleanCmd}`;
      }
      if (seen.has(cleanCmd)) continue;
      seen.add(cleanCmd);
      validated.push({
        command: cleanCmd,
        label:
          typeof item.label === "string" && item.label.trim()
            ? item.label.trim()
            : cleanCmd.substring(1),
        description: typeof item.description === "string" ? item.description.trim() : "",
        promptText: item.promptText,
      });
    }
    return validated;
  } catch {
    return [];
  }
}

export function upsertCustomSlashCommand(
  existing: CustomSlashCommand[],
  input: { command: string; label: string; description: string; promptText: string }
): { next: CustomSlashCommand[]; added: CustomSlashCommand } | null {
  let cleanCmd = input.command.trim();
  if (!cleanCmd) return null;
  if (!cleanCmd.startsWith("/")) {
    cleanCmd = "/" + cleanCmd;
  }
  const added: CustomSlashCommand = {
    command: cleanCmd,
    label: input.label.trim() || cleanCmd.substring(1),
    description: input.description.trim(),
    promptText: input.promptText,
  };
  return {
    next: [...existing.filter((c) => c.command !== cleanCmd), added],
    added,
  };
}

export function removeCustomSlashCommandEntry(
  existing: CustomSlashCommand[],
  command: string
): CustomSlashCommand[] {
  return existing.filter((c) => c.command !== command);
}

export interface SlashCommandEntry {
  command: string;
  label: string;
  description: string;
  aliases?: string[];
  isSystem?: boolean;
  isPrimary?: boolean;
  icon?: any;
}

export function stripTrailingSlashToken(input: string): string {
  return input.replace(/(?:^|\s)\/\w*$/, (match) =>
    match.startsWith(" ") ? " " : ""
  );
}

export function filterSlashCommands<T extends SlashCommandEntry>(
  allCommands: T[],
  input: string,
  simplePlugAndPlayMode = false
): T[] {
  if (simplePlugAndPlayMode) return [];
  const matchSlash = input.match(/(?:^|\s)\/(\w*)$/);
  if (!matchSlash) return [];
  const slashQuery = matchSlash[1].toLowerCase();
  if (!slashQuery) {
    return allCommands.filter((cmd) => cmd.isPrimary !== false);
  }
  const scored: { cmd: T; rank: number }[] = [];
  for (const cmd of allCommands) {
    const cmdName = cmd.command.replace(/^\//, "").toLowerCase();
    const aliases = (cmd.aliases || []).map((a) =>
      a.replace(/^\//, "").toLowerCase()
    );
    if (cmdName === slashQuery) {
      scored.push({ cmd, rank: 0 });
    } else if (cmdName.startsWith(slashQuery)) {
      scored.push({ cmd, rank: 1 });
    } else if (aliases.some((a) => a === slashQuery)) {
      scored.push({ cmd, rank: 2 });
    } else if (aliases.some((a) => a.startsWith(slashQuery))) {
      scored.push({ cmd, rank: 3 });
    } else if (slashQuery.length >= 2 && cmdName.includes(slashQuery)) {
      scored.push({ cmd, rank: 4 });
    } else if (
      slashQuery.length >= 2 &&
      aliases.some((a) => a.includes(slashQuery))
    ) {
      scored.push({ cmd, rank: 5 });
    } else if (
      slashQuery.length >= 3 &&
      cmd.label
        ?.toLowerCase()
        .split(/[\s\-/&]+/)
        .some((word) => word.startsWith(slashQuery))
    ) {
      scored.push({ cmd, rank: 6 });
    }
  }
  scored.sort((a, b) => a.rank - b.rank);
  return scored.map((entry) => entry.cmd);
}

export function findMatchingProject<T extends { id: string; name: string }>(
  projects: T[],
  query: string
): T | undefined {
  const lower = query.trim().toLowerCase();
  if (!lower) return undefined;
  return (
    projects.find((p) => p.id.toLowerCase() === lower || p.name.toLowerCase() === lower) ||
    projects.find((p) => p.name.toLowerCase().includes(lower))
  );
}

