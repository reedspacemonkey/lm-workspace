/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  CasingOption,
  ChatTitlingMode,
  DateFormatOption,
  DatePlacementOrder,
  DateSeparatorOption,
} from "../lib/chatTitle";
import type { CustomApiAddon, McpServer } from "../services/geminiService";

export interface AppSettings {
  autonomousSelfHealMode: boolean;
  requireToolApproval: boolean;
  simplePlugAndPlayMode: boolean;
  showFocusRing: boolean;
  autoRefactorAgent: boolean;
  autoCaptureKnowledge: boolean;
  sidebarExpandWidth: number;
  exclusiveSidebars: boolean;
  _migratedExclusiveTrue: boolean;
  includeExportMetadata: boolean;
  showPdfAndPrint: boolean;
  hideMoreExportUtility: boolean;
  enableInlineNotes: boolean;
  showSlashDescriptionBar: boolean;
  enterSendsMessage: boolean;
  pasteFormatMode: "ask" | "attachment" | "inline";
  pasteAttachmentMinLength: number;
  attachmentStyle: "card" | "inline" | "compact";
  promptHistoryNavEnabled: boolean;
  promptHistoryNavLimitType: "empty" | "always" | "never" | "count";
  promptHistoryNavLimitVal: number;
  mathMacShortcutsEnabled: boolean;
  showMathMacShortcutBar: boolean;
  preferredRegenerateStyle: "ask" | "truncate" | "branch";
  snoozeRegeneratePopupUntil: number;
  snoozeDefaultStyle: "truncate" | "branch";
  regeneratePopupCooldownDays: number;
  permissionGoogleSearch: boolean;
  permissionSearchSessions: boolean;
  permissionAutonomousRefactor: boolean;
  permissionPyodidePython: boolean;
  permissionWebContainerSandbox: boolean;
  permissionFetchWebsiteCORS: boolean;
  defaultNewChatProfileId: string;
  customApiAddons: CustomApiAddon[];
  mcpServers: McpServer[];
  chatTitlingMode: ChatTitlingMode;
  chatTitlingDateFormat: DateFormatOption;
  chatTitlingDateSeparator: DateSeparatorOption;
  chatTitlingMaxWords: number;
  chatTitlingMaxChars: number;
  chatTitlingIncludeTime: boolean;
  chatTitlingCasing: CasingOption;
  chatTitlingDateOrder: DatePlacementOrder;
  chatTitlingLlmPromptTemplate: string;
  // Granular System Instruction & Dynamic Context Element Toggles
  sysIncludeBaseInstruction: boolean;
  sysIncludeSteeringPrompt: boolean;
  sysIncludeWorkspaceDocs: boolean;
  sysIncludeAgenticDirective: boolean;
  sysIncludeKnowledgeMentions: boolean;
  sysIncludeDraftContext: boolean;
  sysIncludeProjectContext: boolean;
  sysIncludeSessionMentions: boolean;
  sysIncludeSemanticRag: boolean;
  // Welcome Greeting & Vector RAG Engine Preferences
  welcomeGreetingStyle: "playful" | "neutral" | "off";
  welcomeDisplayName: string;
  embeddingEngine: "neural" | "hash128";
  // Math Mode & Graphing Preferences
  mathLearningMode: boolean;
  mathSubject: "auto" | "basic" | "prealgebra" | "algebra" | "trigonometry" | "precalculus" | "calculus";
  permissionGraphingCanvas: boolean;
  enableGraphingTool: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  autonomousSelfHealMode: true,
  requireToolApproval: true,
  simplePlugAndPlayMode: false,
  showFocusRing: false,
  autoRefactorAgent: false,
  autoCaptureKnowledge: false,
  sidebarExpandWidth: 11,
  exclusiveSidebars: true,
  _migratedExclusiveTrue: true,
  includeExportMetadata: true,
  showPdfAndPrint: true,
  hideMoreExportUtility: false,
  enableInlineNotes: false,
  showSlashDescriptionBar: false,
  enterSendsMessage: true,
  pasteFormatMode: "attachment",
  pasteAttachmentMinLength: 300,
  attachmentStyle: "card",
  promptHistoryNavEnabled: true,
  promptHistoryNavLimitType: "empty",
  promptHistoryNavLimitVal: 10,
  mathMacShortcutsEnabled:
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPod|iPad/.test(navigator.userAgent || navigator.platform || ""),
  showMathMacShortcutBar: false,
  preferredRegenerateStyle: "ask",
  snoozeRegeneratePopupUntil: 0,
  snoozeDefaultStyle: "truncate",
  regeneratePopupCooldownDays: 7,
  permissionGoogleSearch: true,
  permissionSearchSessions: true,
  permissionAutonomousRefactor: true,
  permissionPyodidePython: true,
  permissionWebContainerSandbox: true,
  permissionFetchWebsiteCORS: true,
  defaultNewChatProfileId: "default",
  customApiAddons: [],
  mcpServers: [],
  chatTitlingMode: "script",
  chatTitlingDateFormat: "YYYY-MM-DD",
  chatTitlingDateSeparator: " · ",
  chatTitlingMaxWords: 6,
  chatTitlingMaxChars: 60,
  chatTitlingIncludeTime: false,
  chatTitlingCasing: "title",
  chatTitlingDateOrder: "date_first",
  chatTitlingLlmPromptTemplate:
    'Summarize the intent of the following text in a concise title of 2 to 4 words. The text is:\n"{{prompt}}"',
  sysIncludeBaseInstruction: true,
  sysIncludeSteeringPrompt: true,
  sysIncludeWorkspaceDocs: true,
  sysIncludeAgenticDirective: true,
  sysIncludeKnowledgeMentions: true,
  sysIncludeDraftContext: true,
  sysIncludeProjectContext: true,
  sysIncludeSessionMentions: true,
  sysIncludeSemanticRag: true,
  welcomeGreetingStyle: "playful",
  welcomeDisplayName: "",
  embeddingEngine: "neural",
  mathLearningMode: true,
  mathSubject: "auto",
  permissionGraphingCanvas: true,
  enableGraphingTool: true,
};

export function normalizeAppSettings(raw?: Partial<AppSettings> | null): AppSettings {
  const parsed = raw && typeof raw === "object" && !Array.isArray(raw) ? { ...raw } : {};
  const merged: AppSettings = {
    ...DEFAULT_APP_SETTINGS,
    ...parsed,
    customApiAddons: Array.isArray(parsed.customApiAddons) ? parsed.customApiAddons : [],
    mcpServers: Array.isArray(parsed.mcpServers) ? parsed.mcpServers : [],
  };

  if (
    merged.welcomeGreetingStyle !== "playful" &&
    merged.welcomeGreetingStyle !== "neutral" &&
    merged.welcomeGreetingStyle !== "off"
  ) {
    merged.welcomeGreetingStyle = "playful";
  }

  if (typeof merged.welcomeDisplayName !== "string") {
    merged.welcomeDisplayName = "";
  }

  if (merged.embeddingEngine !== "neural" && merged.embeddingEngine !== "hash128") {
    merged.embeddingEngine = "neural";
  }

  if (typeof merged.mathLearningMode !== "boolean") {
    merged.mathLearningMode = true;
  }

  if (
    merged.mathSubject !== "auto" &&
    merged.mathSubject !== "basic" &&
    merged.mathSubject !== "prealgebra" &&
    merged.mathSubject !== "algebra" &&
    merged.mathSubject !== "trigonometry" &&
    merged.mathSubject !== "precalculus" &&
    merged.mathSubject !== "calculus"
  ) {
    merged.mathSubject = "auto";
  }

  if (typeof merged.permissionGraphingCanvas !== "boolean") {
    merged.permissionGraphingCanvas = true;
  }

  if (typeof merged.enableGraphingTool !== "boolean") {
    merged.enableGraphingTool = true;
  }

  // Legacy sidebar width normalization
  if (
    merged.sidebarExpandWidth === undefined ||
    merged.sidebarExpandWidth === 20 ||
    merged.sidebarExpandWidth === 15
  ) {
    merged.sidebarExpandWidth = 11;
  }

  // One-time migration forcing exclusive sidebars default to true
  if (parsed.exclusiveSidebars === undefined || parsed._migratedExclusiveTrue === undefined) {
    merged.exclusiveSidebars = true;
    merged._migratedExclusiveTrue = true;
  }

  return merged;
}

export function loadNormalizedAppSettings(): AppSettings {
  try {
    const stored = localStorage.getItem("uaw-settings");
    if (stored) {
      return normalizeAppSettings(JSON.parse(stored));
    }
  } catch {
    // Fallback cleanly to defaults on corrupt storage
  }
  return { ...DEFAULT_APP_SETTINGS };
}

const LEGACY_MODEL_ALIASES: Record<string, string> = {
  "gemini-2.0-flash-lite": "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite-preview": "gemini-flash-lite-latest",
  "gemini-1.5-flash-8b": "gemini-flash-lite-latest",
  "gemini-2.0-flash": "gemini-flash-latest",
  "gemini-2.5-flash": "gemini-flash-latest",
  "gemini-3.5-flash": "gemini-flash-latest",
  "gemini-3-flash-preview": "gemini-flash-latest",
  "gemini-1.5-flash": "gemini-flash-latest",
  "gemini-3.1-pro-preview": "gemini-pro-latest",
  "gemini-1.5-pro": "gemini-pro-latest",
};

export function normalizeLegacyModelId(modelId?: string): string {
  if (!modelId) return "gemini-flash-latest";
  return LEGACY_MODEL_ALIASES[modelId] || modelId;
}
