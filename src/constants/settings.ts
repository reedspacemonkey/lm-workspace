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
import type { CustomApiAddon, GenerationParams, McpServer } from "../services/geminiService";
import {
  DEFAULT_GENERATION_PARAMS,
  getModelMaxOutputTokens,
  isConfiguredModelId,
  normalizeThinkingForModel,
} from "./models";
import { stripSecretsFromCustomAddons } from "../lib/serverSecurity";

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
  pasteFormatMode: "ask" | "attachment" | "text";
  pasteAttachmentMinLength: number;
  attachmentStyle: "card" | "badge" | "minimal";
  promptHistoryNavEnabled: boolean;
  promptHistoryNavLimitType: "empty" | "chars" | "words";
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
  sysIncludeArtifactDirective: boolean;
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
  sysIncludeArtifactDirective: true,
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
    customApiAddons: stripSecretsFromCustomAddons<CustomApiAddon>(parsed.customApiAddons),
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

  if (typeof merged.sysIncludeArtifactDirective !== "boolean") {
    merged.sysIncludeArtifactDirective = true;
  }

  // Align & migrate legacy input/attachment/history enum values
  const rawPasteMode = parsed.pasteFormatMode as string | undefined;
  if (rawPasteMode === "inline") {
    merged.pasteFormatMode = "text";
  } else if (rawPasteMode !== "ask" && rawPasteMode !== "attachment" && rawPasteMode !== "text") {
    merged.pasteFormatMode = "attachment";
  }

  if (typeof merged.pasteAttachmentMinLength !== "number" || !Number.isFinite(merged.pasteAttachmentMinLength)) {
    merged.pasteAttachmentMinLength = DEFAULT_APP_SETTINGS.pasteAttachmentMinLength;
  } else {
    merged.pasteAttachmentMinLength = Math.max(100, Math.min(10000, Math.round(merged.pasteAttachmentMinLength)));
  }

  const rawAttachmentStyle = parsed.attachmentStyle as string | undefined;
  if (rawAttachmentStyle === "inline") {
    merged.attachmentStyle = "minimal";
  } else if (rawAttachmentStyle === "compact") {
    merged.attachmentStyle = "badge";
  } else if (rawAttachmentStyle !== "card" && rawAttachmentStyle !== "badge" && rawAttachmentStyle !== "minimal") {
    merged.attachmentStyle = "card";
  }

  const rawNavLimitType = parsed.promptHistoryNavLimitType as string | undefined;
  if (rawNavLimitType === "count") {
    merged.promptHistoryNavLimitType = "words";
  } else if (rawNavLimitType === "always") {
    merged.promptHistoryNavLimitType = "chars";
  } else if (rawNavLimitType === "never") {
    merged.promptHistoryNavLimitType = "empty";
  } else if (rawNavLimitType !== "empty" && rawNavLimitType !== "chars" && rawNavLimitType !== "words") {
    merged.promptHistoryNavLimitType = "empty";
  }

  if (typeof merged.promptHistoryNavLimitVal !== "number" || !Number.isFinite(merged.promptHistoryNavLimitVal)) {
    merged.promptHistoryNavLimitVal = DEFAULT_APP_SETTINGS.promptHistoryNavLimitVal;
  } else {
    merged.promptHistoryNavLimitVal = Math.max(1, Math.min(200, Math.round(merged.promptHistoryNavLimitVal)));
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

export interface LegacyCustomApiSecretMigrationItem {
  toolId: string;
  headerName: string;
  queryParamName?: string;
  secretValue: string;
}

export function extractLegacyApiKeySecrets(rawJson: string | null): LegacyCustomApiSecretMigrationItem[] {
  if (!rawJson || typeof rawJson !== "string") return [];
  try {
    const parsed = JSON.parse(rawJson);
    const addons = Array.isArray(parsed?.customApiAddons) ? parsed.customApiAddons : [];
    const results: LegacyCustomApiSecretMigrationItem[] = [];
    for (const addon of addons) {
      if (!addon || typeof addon !== "object") continue;
      const toolId = typeof addon.id === "string" ? addon.id.trim() : "";
      const secretValue = typeof addon.apiKeyValue === "string" ? addon.apiKeyValue : "";
      const keyLocation = addon.apiKeyLocation === "query" ? "query" : addon.apiKeyLocation === "header" ? "header" : "none";
      const headerOrParam = typeof addon.apiKeyHeaderName === "string" ? addon.apiKeyHeaderName.trim() : "";
      if (!toolId || !secretValue || keyLocation === "none") continue;
      if (keyLocation === "query") {
        if (!headerOrParam) continue;
        results.push({
          toolId,
          headerName: "",
          queryParamName: headerOrParam,
          secretValue,
        });
      } else {
        results.push({
          toolId,
          headerName: headerOrParam || "Authorization",
          secretValue,
        });
      }
    }
    return results;
  } catch {
    return [];
  }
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
  const trimmed = typeof modelId === "string" ? modelId.trim() : "";
  if (!trimmed) return DEFAULT_GENERATION_PARAMS.model;
  const resolved = LEGACY_MODEL_ALIASES[trimmed] || trimmed;
  if (!isConfiguredModelId(resolved)) {
    return DEFAULT_GENERATION_PARAMS.model;
  }
  return resolved;
}

export function normalizeGenerationParams(
  raw?: Partial<GenerationParams> | null
): GenerationParams {
  const src =
    raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const requestedModel = typeof src.model === "string" ? src.model.trim() : undefined;
  const model = normalizeLegacyModelId(requestedModel);
  const numOr = (val: unknown, fallback: number): number =>
    typeof val === "number" && Number.isFinite(val) ? val : fallback;
  const optNum = (val: unknown): number | undefined =>
    typeof val === "number" && Number.isFinite(val) ? val : undefined;

  return {
    ...DEFAULT_GENERATION_PARAMS,
    ...src,
    model,
    thinking: normalizeThinkingForModel(
      model,
      typeof src.thinking === "string"
        ? src.thinking
        : DEFAULT_GENERATION_PARAMS.thinking
    ),
    systemInstruction:
      typeof src.systemInstruction === "string"
        ? src.systemInstruction
        : DEFAULT_GENERATION_PARAMS.systemInstruction,
    toolsJson:
      typeof src.toolsJson === "string"
        ? src.toolsJson
        : DEFAULT_GENERATION_PARAMS.toolsJson,
    structuredOutputEnabled: Boolean(src.structuredOutputEnabled),
    responseSchemaJson:
      typeof src.responseSchemaJson === "string"
        ? src.responseSchemaJson
        : DEFAULT_GENERATION_PARAMS.responseSchemaJson || "",
    temperature: numOr(src.temperature, DEFAULT_GENERATION_PARAMS.temperature),
    topP: numOr(src.topP, DEFAULT_GENERATION_PARAMS.topP),
    topK: numOr(src.topK, DEFAULT_GENERATION_PARAMS.topK),
    maxOutputTokens: Math.max(
      1,
      Math.min(
        getModelMaxOutputTokens(model),
        numOr(src.maxOutputTokens, Math.min(DEFAULT_GENERATION_PARAMS.maxOutputTokens, getModelMaxOutputTokens(model)))
      )
    ),
    frequencyPenalty: numOr(
      src.frequencyPenalty,
      DEFAULT_GENERATION_PARAMS.frequencyPenalty ?? 0
    ),
    presencePenalty: numOr(
      src.presencePenalty,
      DEFAULT_GENERATION_PARAMS.presencePenalty ?? 0
    ),
    seed: optNum(src.seed),
    stopSequences: Array.isArray(src.stopSequences)
      ? src.stopSequences.filter(
          (s): s is string => typeof s === "string" && s.length > 0
        )
      : [],
    safetySettings: Array.isArray(src.safetySettings)
      ? src.safetySettings
      : DEFAULT_GENERATION_PARAMS.safetySettings,
    customApiAddons: Array.isArray(src.customApiAddons)
      ? stripSecretsFromCustomAddons<CustomApiAddon>(src.customApiAddons)
      : undefined,
    mcpServers: Array.isArray(src.mcpServers) ? src.mcpServers : undefined,
    llamacppEndpoint:
      typeof src.llamacppEndpoint === "string" && src.llamacppEndpoint.trim()
        ? src.llamacppEndpoint
        : DEFAULT_GENERATION_PARAMS.llamacppEndpoint,
    minP: numOr(src.minP, DEFAULT_GENERATION_PARAMS.minP ?? 0.05),
    tfsZ: numOr(src.tfsZ, DEFAULT_GENERATION_PARAMS.tfsZ ?? 1.0),
    typicalP: numOr(src.typicalP, DEFAULT_GENERATION_PARAMS.typicalP ?? 1.0),
    mirostatMode: numOr(
      src.mirostatMode,
      DEFAULT_GENERATION_PARAMS.mirostatMode ?? 0
    ),
    mirostatTau: numOr(
      src.mirostatTau,
      DEFAULT_GENERATION_PARAMS.mirostatTau ?? 5.0
    ),
    mirostatEta: numOr(
      src.mirostatEta,
      DEFAULT_GENERATION_PARAMS.mirostatEta ?? 0.1
    ),
    repeatPenalty: numOr(
      src.repeatPenalty,
      DEFAULT_GENERATION_PARAMS.repeatPenalty ?? 1.1
    ),
  };
}
