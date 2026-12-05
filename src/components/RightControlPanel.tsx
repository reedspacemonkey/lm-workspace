/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, memo, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  Bookmark,
  Bot,
  Brain,
  Check,
  Cpu,
  ExternalLink,
  Globe,
  Info,
  LineChart,
  Maximize2,
  MessageSquare,
  Minimize2,
  MoreHorizontal,
  PanelRightClose,
  Plus,
  Save,
  Settings,
  Sliders,
  Sparkles,
  Star,
  Terminal,
  Trash2,
  User,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AgenticSandboxIcon,
  BespokeDocumentIcon,
  BespokeTOCIcon,
  GoogleGIcon,
  SandboxWorkspaceIcon,
} from "@/components/CustomIcons";
import {
  getModelById,
  getModelDisplayName,
  getModelDocUrl,
  getModelMaxOutputTokens,
  getModelsForProvider,
  getSupportedThinkingLevels,
  getThinkingLevelLabel,
  isThinkingSupportedForModel,
  PROVIDERS,
} from "@/constants/models";
import {
  DEFAULT_PARAMS,
  PRESET_PROFILES,
  SYSTEM_PRESETS,
} from "@/constants/presets";
import type { CustomApiAddon, GenerationParams, Message } from "@/services/geminiService";
import {
  resolveToolConflictPlan,
  sanitizeOpenApiResponseSchema,
} from "@/lib/serverSecurity";
import * as db from "@/lib/db";
import { buildGeminiSDKSnippet } from "@/lib/workspaceHelpers";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const preloadRightPanelOutline = () => import("./RightPanelOutline");
const preloadRightPanelPresets = () => import("./RightPanelPresets");

const DocBuilder = lazy(() =>
  import("./DocBuilder").then((m) => ({ default: m.DocBuilder }))
);
import type { RequestedArtifactTarget } from "./DocBuilder";
const WebContainerPanel = lazy(() =>
  import("./WebContainerPanel").then((m) => ({ default: m.WebContainerPanel }))
);
const WebBrowserPanel = lazy(() =>
  import("./WebBrowserPanel").then((m) => ({ default: m.WebBrowserPanel }))
);
const RightPanelOutline = lazy(() =>
  preloadRightPanelOutline().then((m) => ({ default: m.RightPanelOutline }))
);
const RightPanelPresets = lazy(() =>
  preloadRightPanelPresets().then((m) => ({ default: m.RightPanelPresets }))
);
const RightPanelBenchmarking = lazy(() =>
  import("./RightPanelBenchmarking").then((m) => ({
    default: m.RightPanelBenchmarking,
  }))
);
import { RightPanelSafetySection } from "./RightPanelSafetySection";
import { RightPanelLlamaSection } from "./RightPanelLlamaSection";

const GROUPED_PRESET_PROFILES = Object.entries(
  PRESET_PROFILES.reduce((acc, preset) => {
    if (!acc[preset.source]) acc[preset.source] = [];
    acc[preset.source].push(preset);
    return acc;
  }, {} as Record<string, typeof PRESET_PROFILES>)
);

const STEERING_PROMPT_PRESETS = [
  {
    label: "Concise",
    prompt: "Explain in extremely concise bullet-points only.",
  },
  {
    label: "Code-First",
    prompt:
      "Focus entirely on working, well-commented code blocks without introductory filler.",
  },
  {
    label: "ELI5",
    prompt: "Explain concepts in simple terms suitable for a 5-year old.",
  },
  {
    label: "Socratic",
    prompt: "Ask guiding questions to help me arrive at the answer myself.",
  },
] as const;

const STARTER_OPENAPI_SCHEMA = JSON.stringify(
  {
    type: "OBJECT",
    properties: {
      summary: {
        type: "STRING",
        description: "Concise one-paragraph executive summary.",
      },
      keyPoints: {
        type: "ARRAY",
        items: { type: "STRING" },
        description: "Bulleted key findings.",
      },
      confidence: {
        type: "NUMBER",
        nullable: true,
        description: "Optional confidence score between 0 and 1.",
      },
    },
    required: ["summary", "keyPoints"],
  },
  null,
  2
);

interface ClampedNumberInputProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  integer?: boolean;
  ariaLabel: string;
  className?: string;
  onCommit: (next: number) => void;
}

const ClampedNumberInput: React.FC<ClampedNumberInputProps> = ({
  value,
  min,
  max,
  step = 0.01,
  integer = false,
  ariaLabel,
  className,
  onCommit,
}) => {
  const [draft, setDraft] = useState<string>(() => String(value));
  const isFocusedRef = React.useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(String(value));
    }
  }, [value]);

  const clampValue = useCallback(
    (num: number) => {
      const normalized = integer ? Math.round(num) : Math.round(num * 10000) / 10000;
      return Math.max(min, Math.min(max, normalized));
    },
    [min, max, integer]
  );

  const commitDraft = useCallback(
    (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || trimmed === "-" || trimmed === "." || trimmed === "-.") {
        setDraft(String(clampValue(value)));
        return;
      }
      const parsed = integer ? parseInt(trimmed, 10) : Number(trimmed);
      if (!Number.isFinite(parsed)) {
        setDraft(String(clampValue(value)));
        return;
      }
      const clamped = clampValue(parsed);
      setDraft(String(clamped));
      if (clamped !== value) {
        onCommit(clamped);
      }
    },
    [clampValue, integer, onCommit, value]
  );

  return (
    <Input
      type="text"
      inputMode={integer ? "numeric" : "decimal"}
      aria-label={ariaLabel}
      value={draft}
      step={step}
      onFocus={() => {
        isFocusedRef.current = true;
        setDraft(String(value));
      }}
      onChange={(e) => {
        const nextRaw = e.target.value;
        setDraft(nextRaw);
        const trimmed = nextRaw.trim();
        if (
          !trimmed ||
          trimmed === "-" ||
          trimmed === "." ||
          trimmed === "-." ||
          trimmed.endsWith(".")
        ) {
          return;
        }
        const parsed = integer ? parseInt(trimmed, 10) : Number(trimmed);
        if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
          const normalized = integer ? Math.round(parsed) : Math.round(parsed * 10000) / 10000;
          if (normalized !== value) {
            onCommit(normalized);
          }
        }
      }}
      onBlur={() => {
        isFocusedRef.current = false;
        commitDraft(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
};

const LazyPanelFallback = ({ label = "Loading..." }: { label?: string }) => (
  <div className="flex-1 flex flex-col items-center justify-center p-8 text-xs text-muted-foreground gap-2 select-none min-h-[140px]">
    <div className="w-5 h-5 rounded-full border-2 border-primary/20 border-t-primary animate-spin" />
    <span className="font-sans text-[11px] tracking-tight">{label}</span>
  </div>
);

export interface RightControlPanelProps {
  rightSidebarOpen: boolean;
  rightSidebarWidth: number;
  isDraggingRightSidebar: boolean;
  startResizing: (e: React.MouseEvent) => void;
  toggleRightSidebar: () => void;
  isBenchmarking: boolean;
  setIsBenchmarking: React.Dispatch<React.SetStateAction<boolean>>;
  rightSidebarTab: "session" | "doc" | "lab";
  setRightSidebarTab: React.Dispatch<
    React.SetStateAction<"session" | "doc" | "lab">
  >;
  showArtifactsTab: boolean;
  showLabTab: boolean;
  onOpenWorkstation: (tab: "doc" | "lab") => void;
  onLabServerReady?: (url: string) => void;
  sessionSubTab: "params" | "presets" | "outline";
  setSessionSubTab: React.Dispatch<
    React.SetStateAction<"params" | "presets" | "outline">
  >;
  labSubTab: "sandbox" | "browser";
  setLabSubTab: React.Dispatch<React.SetStateAction<"sandbox" | "browser">>;
  benchmarkCompetitors: { id: string; params: GenerationParams }[];
  setBenchmarkCompetitors: React.Dispatch<
    React.SetStateAction<{ id: string; params: GenerationParams }[]>
  >;
  allThinkingLevel: string;
  setAllThinkingLevel: React.Dispatch<React.SetStateAction<string>>;
  allTemperature: number;
  setAllTemperature: React.Dispatch<React.SetStateAction<number>>;
  allMaxTokens: number;
  setAllMaxTokens: React.Dispatch<React.SetStateAction<number>>;
  allTopP: number;
  setAllTopP: React.Dispatch<React.SetStateAction<number>>;
  draftContent: string;
  handleDraftChange: (newContent: string) => void;
  sessions: db.ChatSession[];
  currentSessionId: string | null;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  handleImportWebPageContent: (
    title: string,
    url: string,
    content: string
  ) => void;
  messages: Message[];
  outlineSearchQuery: string;
  setOutlineSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  activeMessageId: string | null;
  isComparisonMode: boolean;
  setIsComparisonMode: React.Dispatch<React.SetStateAction<boolean>>;
  compareModelId: string;
  setCompareModelId: React.Dispatch<React.SetStateAction<string>>;
  params: GenerationParams;
  setParams: React.Dispatch<React.SetStateAction<GenerationParams>>;
  handleParamChange: (key: keyof GenerationParams, value: any) => void;
  isSaveProfileOpen: boolean;
  setIsSaveProfileOpen: React.Dispatch<React.SetStateAction<boolean>>;
  newProfileName: string;
  setNewProfileName: React.Dispatch<React.SetStateAction<string>>;
  saveProfile: () => void;
  loadProfile: (id: string) => void;
  starPreset: (
    preset: (typeof PRESET_PROFILES)[0],
    e: React.MouseEvent
  ) => void;
  activeProfileTab: "customized" | "presets";
  setActiveProfileTab: React.Dispatch<
    React.SetStateAction<"customized" | "presets">
  >;
  profiles: db.Profile[];
  setProfiles: React.Dispatch<React.SetStateAction<db.Profile[]>>;
  setIsPromptLibraryOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsModelHubOpen: React.Dispatch<React.SetStateAction<boolean>>;
  copyToClipboard: (text: string) => void;
  isCheckingLlamacpp: boolean;
  setIsCheckingLlamacpp: React.Dispatch<React.SetStateAction<boolean>>;
  llamacppStatus: "idle" | "connected" | "error";
  setLlamacppStatus: React.Dispatch<
    React.SetStateAction<"idle" | "connected" | "error">
  >;
  llamacppModelName: string;
  setLlamacppModelName: React.Dispatch<React.SetStateAction<string>>;
  llamacppError: string;
  setLlamacppError: React.Dispatch<React.SetStateAction<string>>;
  isAgenticMode: boolean;
  toggleAgenticMode: (enabled: boolean) => void;
  stopSequenceInput: string;
  setStopSequenceInput: React.Dispatch<React.SetStateAction<string>>;
  addStopSequence: () => void;
  removeStopSequence: (seq: string) => void;
  customApiAddons?: CustomApiAddon[];
  onOpenExecutableFunctions?: () => void;
  requestedArtifact?: RequestedArtifactTarget | null;
  onSendCommentsToChat?: (prompt: string) => void;
  isRightPanelExpanded?: boolean;
  expandedRightSidebarWidth?: number;
  onToggleRightPanelExpanded?: () => void;
}

export const RightControlPanel: React.FC<RightControlPanelProps> = memo(({
  rightSidebarOpen,
  rightSidebarWidth,
  isDraggingRightSidebar,
  startResizing,
  toggleRightSidebar,
  isBenchmarking,
  setIsBenchmarking,
  rightSidebarTab,
  setRightSidebarTab,
  showArtifactsTab,
  showLabTab,
  onOpenWorkstation,
  onLabServerReady,
  sessionSubTab,
  setSessionSubTab,
  labSubTab,
  setLabSubTab,
  benchmarkCompetitors,
  setBenchmarkCompetitors,
  allThinkingLevel,
  setAllThinkingLevel,
  allTemperature,
  setAllTemperature,
  allMaxTokens,
  setAllMaxTokens,
  allTopP,
  setAllTopP,
  draftContent,
  handleDraftChange,
  sessions,
  currentSessionId,
  setInput,
  textareaRef,
  handleImportWebPageContent,
  messages,
  outlineSearchQuery,
  setOutlineSearchQuery,
  activeMessageId,
  isComparisonMode,
  setIsComparisonMode,
  compareModelId,
  setCompareModelId,
  params,
  setParams,
  handleParamChange,
  isSaveProfileOpen,
  setIsSaveProfileOpen,
  newProfileName,
  setNewProfileName,
  saveProfile,
  loadProfile,
  starPreset,
  activeProfileTab,
  setActiveProfileTab,
  profiles,
  setProfiles,
  setIsPromptLibraryOpen,
  setIsModelHubOpen,
  copyToClipboard,
  isCheckingLlamacpp,
  setIsCheckingLlamacpp,
  llamacppStatus,
  setLlamacppStatus,
  llamacppModelName,
  setLlamacppModelName,
  llamacppError,
  setLlamacppError,
  isAgenticMode,
  toggleAgenticMode,
  stopSequenceInput,
  setStopSequenceInput,
  addStopSequence,
  removeStopSequence,
  customApiAddons = [],
  onOpenExecutableFunctions,
  requestedArtifact = null,
  onSendCommentsToChat,
  isRightPanelExpanded = false,
  expandedRightSidebarWidth = 640,
  onToggleRightPanelExpanded,
}) => {
  const draftFocusTimerRef = React.useRef<number | null>(null);
  const [hasOpenedDocTab, setHasOpenedDocTab] = useState(
    () =>
      showArtifactsTab &&
      rightSidebarOpen &&
      !isBenchmarking &&
      rightSidebarTab === "doc"
  );
  const [hasOpenedLabTab, setHasOpenedLabTab] = useState(
    () =>
      showLabTab &&
      rightSidebarOpen &&
      !isBenchmarking &&
      rightSidebarTab === "lab"
  );
  const [hasOpenedLabBrowser, setHasOpenedLabBrowser] = useState(
    () =>
      showLabTab &&
      rightSidebarOpen &&
      !isBenchmarking &&
      rightSidebarTab === "lab" &&
      labSubTab === "browser"
  );
  const [pendingBrowserRequest, setPendingBrowserRequest] = useState<{
    url: string;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    if (!showArtifactsTab) {
      setHasOpenedDocTab(false);
    }
  }, [showArtifactsTab]);

  useEffect(() => {
    if (!showLabTab) {
      setHasOpenedLabTab(false);
      setHasOpenedLabBrowser(false);
    }
  }, [showLabTab]);

  useEffect(() => {
    if (!rightSidebarOpen || isBenchmarking) return;
    if (rightSidebarTab === "doc" && showArtifactsTab) {
      setHasOpenedDocTab(true);
    } else if (rightSidebarTab === "lab" && showLabTab) {
      setHasOpenedLabTab(true);
      if (labSubTab === "browser") {
        setHasOpenedLabBrowser(true);
      }
    }
  }, [
    rightSidebarOpen,
    isBenchmarking,
    rightSidebarTab,
    labSubTab,
    showArtifactsTab,
    showLabTab,
  ]);

  const handleOpenLabPreview = useCallback(
    (previewUrl: string) => {
      if (!previewUrl) return;
      setHasOpenedLabTab(true);
      setHasOpenedLabBrowser(true);
      setRightSidebarTab("lab");
      setLabSubTab("browser");
      setPendingBrowserRequest({ url: previewUrl, nonce: Date.now() });
    },
    [setRightSidebarTab, setLabSubTab]
  );

  useEffect(() => {
    return () => {
      if (draftFocusTimerRef.current) {
        window.clearTimeout(draftFocusTimerRef.current);
      }
    };
  }, []);

  const activeProvider = useMemo(
    () => getModelById(params.model)?.provider || "google",
    [params.model]
  );

  const filteredModels = useMemo(
    () => getModelsForProvider(activeProvider),
    [activeProvider]
  );

  const activeProfileLabel = useMemo(() => {
    const custom = profiles.find(
      (p) => p.params.systemInstruction === params.systemInstruction
    );
    if (custom) return custom.name;
    const preset = PRESET_PROFILES.find(
      (p) => p.systemInstruction === params.systemInstruction
    );
    if (preset) return preset.name;
    return "Load a profile...";
  }, [profiles, params.systemInstruction]);

  const selectedSystemPresetValue = useMemo(() => {
    const matched = SYSTEM_PRESETS.find(
      (p) => p.prompt === params.systemInstruction
    );
    if (matched) return matched.name;
    if (!params.systemInstruction) return "new";
    return "custom";
  }, [params.systemInstruction]);

  const activeProviderName = useMemo(
    () => PROVIDERS.find((p) => p.id === activeProvider)?.name || activeProvider,
    [activeProvider]
  );

  const thinkingSupported = useMemo(
    () => isThinkingSupportedForModel(params.model),
    [params.model]
  );

  const supportedThinkingLevels = useMemo(
    () => getSupportedThinkingLevels(params.model),
    [params.model]
  );

  const selectedSystemPresetLabel = useMemo(() => {
    if (selectedSystemPresetValue === "new") return "Default (Blank)";
    if (selectedSystemPresetValue === "custom") return "Custom";
    return selectedSystemPresetValue;
  }, [selectedSystemPresetValue]);

  const handleSafetySettingsChange = useCallback(
    (newSettings: NonNullable<GenerationParams["safetySettings"]>) => {
      handleParamChange("safetySettings", newSettings);
    },
    [handleParamChange]
  );

  const starredProfileNames = useMemo(
    () => new Set(profiles.map((p) => p.name)),
    [profiles]
  );

  const modelMaxOutputTokensLimit = useMemo(
    () => getModelMaxOutputTokens(params.model),
    [params.model]
  );

  const structuredSchemaValidation = useMemo(() => {
    if (!params.structuredOutputEnabled) return null;
    return sanitizeOpenApiResponseSchema(params.responseSchemaJson || "");
  }, [params.structuredOutputEnabled, params.responseSchemaJson]);

  const enabledCustomAddonsCount = useMemo(
    () => customApiAddons.filter((a) => a.isEnabled).length,
    [customApiAddons]
  );

  const toolConflictNotice = useMemo(() => {
    const hasTools =
      params.enablePython === true ||
      params.enableWorkspace === true ||
      params.enableUrlReader === true ||
      params.enableGraphing !== false ||
      params.crossChatContext === true ||
      enabledCustomAddonsCount > 0 ||
      Boolean(params.toolsJson?.trim());
    return resolveToolConflictPlan({
      structuredOutputActive: Boolean(params.structuredOutputEnabled && structuredSchemaValidation?.valid),
      googleSearchRequested: Boolean(params.googleSearch),
      functionDeclarations: hasTools ? [{}] : [],
    }).notice;
  }, [
    params.structuredOutputEnabled,
    structuredSchemaValidation?.valid,
    params.googleSearch,
    params.enablePython,
    params.enableWorkspace,
    params.enableUrlReader,
    params.enableGraphing,
    params.crossChatContext,
    params.toolsJson,
    enabledCustomAddonsCount,
  ]);

  const activePanelWidth =
    !isBenchmarking &&
    (rightSidebarTab === "doc" || rightSidebarTab === "lab") &&
    isRightPanelExpanded
      ? Math.max(rightSidebarWidth, expandedRightSidebarWidth)
      : rightSidebarWidth;

  return (
    <div className="relative z-30 flex h-full print:hidden">
      {rightSidebarOpen && (
        <div
          onMouseDown={startResizing}
          className={cn(
            "absolute left-[-3px] top-0 bottom-0 w-2 cursor-col-resize z-50 transition-all group",
            isDraggingRightSidebar
              ? "bg-primary/60 border-l border-primary/40"
              : "hover:bg-primary/25 border-l border-transparent"
          )}
          title="Drag to adjust width"
        />
      )}
      <motion.div
        initial={false}
        animate={{ width: rightSidebarOpen ? `${activePanelWidth}px` : "0px" }}
        transition={
          isDraggingRightSidebar
            ? { duration: 0 }
            : { type: "spring", stiffness: 300, damping: 30 }
        }
        className={cn(
          "bg-background flex flex-col h-full overflow-hidden shrink-0 min-w-0",
          rightSidebarOpen
            ? "border-l border-border/50"
            : "pointer-events-none"
        )}
      >
        <div
          className="flex flex-col h-full"
          style={{ width: `${activePanelWidth}px` }}
        >
          <div className="px-4 border-b flex items-center justify-between h-14 shrink-0 overflow-hidden whitespace-nowrap">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label="Collapse Sidebar"
                      onClick={toggleRightSidebar}
                      className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors cursor-pointer"
                    >
                      <PanelRightClose className="w-4 h-4" />
                    </button>
                  }
                />
                <TooltipContent>Collapse Sidebar</TooltipContent>
              </Tooltip>

              {isBenchmarking ? (
                <h2 className="font-semibold text-sm flex items-center gap-2 truncate pr-2">
                  <Settings className="w-4 h-4 shrink-0" />{" "}
                  <span className="truncate">Benchmarking</span>
                </h2>
              ) : (
                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                  {!showArtifactsTab && !showLabTab ? (
                    <div className="flex items-center gap-1.5 min-w-0 flex-1 ml-1">
                      <Sliders className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span className="font-semibold text-sm tracking-tight truncate">
                        Session
                      </span>
                    </div>
                  ) : (
                    <div
                      className={cn(
                        "grid bg-muted/80 p-0.5 rounded-lg flex-1 min-w-0 ml-1",
                        showArtifactsTab && showLabTab ? "grid-cols-3" : "grid-cols-2"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setRightSidebarTab("session")}
                        className={cn(
                          "flex items-center justify-center rounded-md transition-all h-7 cursor-pointer focus:outline-none",
                          rightSidebarTab === "session"
                            ? "bg-background text-foreground shadow-xs font-semibold"
                            : "hover:text-foreground text-muted-foreground/85 hover:bg-background/20"
                        )}
                      >
                        <Sliders className="w-3.5 h-3.5 mr-1 shrink-0" />
                        <span className="text-[11px] tracking-tight whitespace-nowrap">
                          Session
                        </span>
                      </button>

                      {showArtifactsTab && (
                        <button
                          type="button"
                          onClick={() => setRightSidebarTab("doc")}
                          className={cn(
                            "flex items-center justify-center rounded-md transition-all h-7 cursor-pointer focus:outline-none",
                            rightSidebarTab === "doc"
                              ? "bg-background text-foreground shadow-xs font-semibold"
                              : "hover:text-foreground text-muted-foreground/85 hover:bg-background/20"
                          )}
                        >
                          <BespokeDocumentIcon className="w-3.5 h-3.5 mr-1 shrink-0" />
                          <span className="text-[11px] tracking-tight whitespace-nowrap">
                            Artifacts
                          </span>
                        </button>
                      )}

                      {showLabTab && (
                        <button
                          type="button"
                          onClick={() => setRightSidebarTab("lab")}
                          className={cn(
                            "flex items-center justify-center rounded-md transition-all h-7 cursor-pointer focus:outline-none",
                            rightSidebarTab === "lab"
                              ? "bg-background text-foreground shadow-xs font-semibold"
                              : "hover:text-foreground text-muted-foreground/85 hover:bg-background/20"
                          )}
                        >
                          <SandboxWorkspaceIcon className="w-3.5 h-3.5 mr-1 shrink-0" />
                          <span className="text-[11px] tracking-tight whitespace-nowrap">
                            Lab
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <button
                          type="button"
                          aria-label="Workstations menu"
                          title="Workstations"
                          className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors cursor-pointer"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                      }
                    />
                    <DropdownMenuContent align="end" className="w-48">
                      <DropdownMenuGroup>
                        <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
                          Workstations
                        </DropdownMenuLabel>
                        <DropdownMenuItem
                          onClick={() => onOpenWorkstation("doc")}
                          className="text-xs cursor-pointer justify-between"
                        >
                          <span className="flex items-center gap-2">
                            <BespokeDocumentIcon className="w-3.5 h-3.5 text-primary" />
                            <span>Open Artifacts</span>
                          </span>
                          {showArtifactsTab && rightSidebarTab === "doc" && (
                            <Check className="w-3.5 h-3.5 text-primary" />
                          )}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => onOpenWorkstation("lab")}
                          className="text-xs cursor-pointer justify-between"
                        >
                          <span className="flex items-center gap-2">
                            <SandboxWorkspaceIcon className="w-3.5 h-3.5 text-primary" />
                            <span>Open Lab</span>
                          </span>
                          {showLabTab && rightSidebarTab === "lab" && (
                            <Check className="w-3.5 h-3.5 text-primary" />
                          )}
                        </DropdownMenuItem>
                      </DropdownMenuGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )}
            </div>
          </div>

          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {isBenchmarking && (
                <div className="flex-1 min-h-0 overflow-y-auto p-6 scrollbar-custom">
                  <Suspense
                    fallback={
                      <LazyPanelFallback label="Loading Benchmarking Configurator..." />
                    }
                  >
                    <RightPanelBenchmarking
                      benchmarkCompetitors={benchmarkCompetitors}
                      setBenchmarkCompetitors={setBenchmarkCompetitors}
                      allThinkingLevel={allThinkingLevel}
                      setAllThinkingLevel={setAllThinkingLevel}
                      allTemperature={allTemperature}
                      setAllTemperature={setAllTemperature}
                      allMaxTokens={allMaxTokens}
                      setAllMaxTokens={setAllMaxTokens}
                      allTopP={allTopP}
                      setAllTopP={setAllTopP}
                      safetySettings={params.safetySettings}
                      activeParams={params}
                      setIsBenchmarking={setIsBenchmarking}
                    />
                  </Suspense>
                </div>
              )}

              {showArtifactsTab && hasOpenedDocTab && (
                <div
                  className={cn(
                    "h-full flex-1 flex-col p-2 min-h-0",
                    !isBenchmarking && rightSidebarTab === "doc"
                      ? "flex"
                      : "hidden"
                  )}
                  aria-hidden={isBenchmarking || rightSidebarTab !== "doc"}
                >
                  <Suspense
                    fallback={
                      <LazyPanelFallback label="Loading Chat Artifacts..." />
                    }
                  >
                    <DocBuilder
                      activeDraft={draftContent}
                      onUpdateDraft={handleDraftChange}
                      onInsertDraftMention={() => {
                        setInput((prev) => {
                          if (prev.includes("@draft")) return prev;
                          const trimmed = prev.trimEnd();
                          return trimmed ? `${trimmed} @draft ` : "@draft ";
                        });
                        if (draftFocusTimerRef.current) {
                          window.clearTimeout(draftFocusTimerRef.current);
                        }
                        draftFocusTimerRef.current = window.setTimeout(() => {
                          draftFocusTimerRef.current = null;
                          textareaRef.current?.focus();
                        }, 30);
                      }}
                      sessions={sessions}
                      messages={messages}
                      currentSessionId={currentSessionId}
                      requestedArtifact={requestedArtifact}
                      onSendCommentsToChat={onSendCommentsToChat}
                      isPanelExpanded={isRightPanelExpanded}
                      onTogglePanelExpanded={onToggleRightPanelExpanded}
                    />
                  </Suspense>
                </div>
              )}

              {showLabTab && hasOpenedLabTab && (
                <div
                  className={cn(
                    "flex-col h-full flex-1 min-h-0",
                    !isBenchmarking && rightSidebarTab === "lab"
                      ? "flex"
                      : "hidden"
                  )}
                  aria-hidden={isBenchmarking || rightSidebarTab !== "lab"}
                >
                  <div className="pt-2 px-2 mb-3 shrink-0 flex items-center gap-1.5">
                    <div className="grid grid-cols-2 bg-muted/60 p-0.5 rounded-lg flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => setLabSubTab("sandbox")}
                        className={cn(
                          "flex items-center justify-center rounded-md py-1 text-xs transition-all cursor-pointer font-medium focus:outline-none whitespace-nowrap",
                          labSubTab === "sandbox"
                            ? "bg-background text-foreground shadow-xs font-semibold"
                            : "hover:text-foreground text-muted-foreground hover:bg-background/10"
                        )}
                      >
                        <Terminal className="w-3.5 h-3.5 mr-1.5 text-primary shrink-0" />
                        Shell
                      </button>
                      <button
                        type="button"
                        onClick={() => setLabSubTab("browser")}
                        className={cn(
                          "flex items-center justify-center rounded-md py-1 text-xs transition-all cursor-pointer font-medium focus:outline-none whitespace-nowrap",
                          labSubTab === "browser"
                            ? "bg-background text-foreground shadow-xs font-semibold"
                            : "hover:text-foreground text-muted-foreground hover:bg-background/10"
                        )}
                      >
                        <Globe className="w-3.5 h-3.5 mr-1.5 text-primary shrink-0" />
                        Web Reader
                      </button>
                    </div>

                    {onToggleRightPanelExpanded && (
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button
                              type="button"
                              aria-label={isRightPanelExpanded ? "Compact Lab drawer" : "Expand Lab drawer"}
                              onClick={onToggleRightPanelExpanded}
                              className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-lg border border-border/40 bg-background/70 text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
                            >
                              {isRightPanelExpanded ? (
                                <Minimize2 className="w-3.5 h-3.5" />
                              ) : (
                                <Maximize2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          }
                        />
                        <TooltipContent side="bottom">
                          {isRightPanelExpanded ? "Compact Drawer" : "Expand Drawer"}
                        </TooltipContent>
                      </Tooltip>
                    )}
                  </div>

                  <div
                    className={cn(
                      "h-full min-h-0 flex-col p-1 overflow-hidden flex-1",
                      labSubTab === "sandbox" ? "flex" : "hidden"
                    )}
                    aria-hidden={
                      isBenchmarking ||
                      rightSidebarTab !== "lab" ||
                      labSubTab !== "sandbox"
                    }
                  >
                    <Suspense
                      fallback={<LazyPanelFallback label="Loading Shell..." />}
                    >
                      <WebContainerPanel
                        isVisible={
                          rightSidebarOpen &&
                          !isBenchmarking &&
                          rightSidebarTab === "lab" &&
                          labSubTab === "sandbox"
                        }
                        onOpenPreview={handleOpenLabPreview}
                        onServerReady={onLabServerReady}
                        onSendToChat={(text) => {
                          setInput(text);
                          textareaRef.current?.focus();
                          toast.success(
                            "Diagnostic logs inserted into chat prompt"
                          );
                        }}
                      />
                    </Suspense>
                  </div>

                  {hasOpenedLabBrowser && (
                    <div
                      className={cn(
                        "h-full flex-col p-1 flex-1 min-h-0 overflow-y-auto scrollbar-custom",
                        labSubTab === "browser" ? "flex" : "hidden"
                      )}
                      aria-hidden={
                        isBenchmarking ||
                        rightSidebarTab !== "lab" ||
                        labSubTab !== "browser"
                      }
                    >
                      <Suspense
                        fallback={
                          <LazyPanelFallback label="Loading Web Reader..." />
                        }
                      >
                        <WebBrowserPanel
                          pendingNavigation={pendingBrowserRequest}
                          onImportContent={handleImportWebPageContent}
                          onInsertToPrompt={(text) =>
                            setInput((p) => (p ? p + "\n" + text : text))
                          }
                        />
                      </Suspense>
                    </div>
                  )}
                </div>
              )}

              <div
                className={cn(
                  "flex-col h-full flex-1 min-h-0 font-sans",
                  !isBenchmarking && rightSidebarTab === "session"
                    ? "flex"
                    : "hidden"
                )}
                aria-hidden={isBenchmarking || rightSidebarTab !== "session"}
              >
                <div className="pt-2 px-4 mb-4 shrink-0">
                  <div className="grid grid-cols-3 bg-muted/65 p-0.5 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setSessionSubTab("params")}
                      className={cn(
                        "flex items-center justify-center rounded-md py-1.5 text-[11px] transition-all cursor-pointer font-medium focus:outline-none whitespace-nowrap",
                        sessionSubTab === "params"
                          ? "bg-background text-foreground shadow-xs font-semibold"
                          : "hover:text-foreground text-muted-foreground hover:bg-background/10"
                      )}
                    >
                      <Settings className="w-3 h-3 mr-1 text-primary shrink-0" />
                      <span className="truncate">Params</span>
                    </button>
                    <button
                      type="button"
                      onMouseEnter={preloadRightPanelPresets}
                      onFocus={preloadRightPanelPresets}
                      onClick={() => setSessionSubTab("presets")}
                      className={cn(
                        "flex items-center justify-center rounded-md py-1.5 text-[11px] transition-all cursor-pointer font-medium focus:outline-none whitespace-nowrap",
                        sessionSubTab === "presets"
                          ? "bg-background text-foreground shadow-xs font-semibold"
                          : "hover:text-foreground text-muted-foreground hover:bg-background/10"
                      )}
                    >
                      <Sliders className="w-3 h-3 mr-1 text-primary shrink-0" />
                      <span className="truncate">Presets</span>
                    </button>
                    <button
                      type="button"
                      onMouseEnter={preloadRightPanelOutline}
                      onFocus={preloadRightPanelOutline}
                      onClick={() => setSessionSubTab("outline")}
                      className={cn(
                        "flex items-center justify-center rounded-md py-1.5 text-[11px] transition-all cursor-pointer font-medium focus:outline-none whitespace-nowrap",
                        sessionSubTab === "outline"
                          ? "bg-background text-foreground shadow-xs font-semibold"
                          : "hover:text-foreground text-muted-foreground hover:bg-background/10"
                      )}
                    >
                      <BespokeTOCIcon className="w-3 h-3 mr-1 text-primary shrink-0" />
                      <span className="truncate">Outline</span>
                    </button>
                  </div>
                </div>

                  {sessionSubTab === "outline" ? (
                    <Suspense fallback={<LazyPanelFallback label="Loading Outline..." />}>
                      <RightPanelOutline
                        messages={messages}
                        outlineSearchQuery={outlineSearchQuery}
                        setOutlineSearchQuery={setOutlineSearchQuery}
                        activeMessageId={activeMessageId}
                      />
                    </Suspense>
                  ) : sessionSubTab === "presets" ? (
                    <Suspense fallback={<LazyPanelFallback label="Loading Presets..." />}>
                      <RightPanelPresets
                        isComparisonMode={isComparisonMode}
                        setIsComparisonMode={setIsComparisonMode}
                        compareModelId={compareModelId}
                        setCompareModelId={setCompareModelId}
                        params={params}
                        setParams={setParams}
                        handleParamChange={handleParamChange}
                      />
                    </Suspense>
                  ) : (
                    <div className="space-y-8 pb-6 flex-1 overflow-y-auto px-4 scrollbar-custom">
                      {/* Profiles */}
                      <div className="space-y-3 bg-muted/20 p-4 rounded-xl border border-border/50 overflow-hidden">
                        <div className="flex items-center justify-between gap-2 overflow-hidden">
                          <Label className="text-xs font-semibold text-foreground whitespace-nowrap">
                            Profile
                          </Label>
                          <div className="flex items-center gap-1">
                            <Dialog
                              open={isSaveProfileOpen}
                              onOpenChange={setIsSaveProfileOpen}
                            >
                              <DialogTrigger
                                render={
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-6 text-[11px] px-2 gap-1 shrink-0 whitespace-nowrap"
                                  >
                                    <Save className="w-3 h-3" /> Save As
                                  </Button>
                                }
                              />
                              <DialogContent className="sm:max-w-[425px]">
                                <DialogHeader>
                                  <DialogTitle>
                                    Save Configuration Profile
                                  </DialogTitle>
                                </DialogHeader>
                                <div className="grid gap-4 py-4">
                                  <div className="grid gap-2">
                                    <Label htmlFor="profile-name-input">
                                      Profile Name
                                    </Label>
                                    <Input
                                      id="profile-name-input"
                                      value={newProfileName}
                                      onChange={(e) =>
                                        setNewProfileName(e.target.value)
                                      }
                                      placeholder="e.g., Creative Writing, Code Assistant"
                                      className="focus-visible:ring-0 focus-visible:border-primary/50"
                                    />
                                  </div>
                                </div>
                                <DialogFooter>
                                  <Button type="button" onClick={saveProfile}>
                                    Save Profile
                                  </Button>
                                </DialogFooter>
                              </DialogContent>
                            </Dialog>
                          </div>
                        </div>
                        <Popover>
                          <PopoverTrigger
                            render={
                              <Button
                                type="button"
                                variant="outline"
                                className="w-full justify-between h-8 text-xs bg-background font-normal"
                              >
                                {activeProfileLabel}
                              </Button>
                            }
                          />
                          <PopoverContent
                            className="w-[350px] p-0 bg-popover text-popover-foreground border border-border rounded-xl overflow-hidden shadow-lg z-50"
                            align="start"
                          >
                            <div className="w-full flex flex-col">
                              <div className="w-full grid grid-cols-2 border-b border-border/60 bg-muted/40 h-11">
                                <button
                                  type="button"
                                  className={cn(
                                    "text-xs font-semibold transition-all flex items-center justify-center gap-1.5 border-b-2 outline-none focus:outline-none focus-visible:ring-0 cursor-pointer",
                                    activeProfileTab === "customized"
                                      ? "border-primary text-foreground bg-background/60"
                                      : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
                                  )}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveProfileTab("customized");
                                  }}
                                >
                                  <User className="w-3.5 h-3.5" />
                                  Customized
                                </button>
                                <button
                                  type="button"
                                  className={cn(
                                    "text-xs font-semibold transition-all flex items-center justify-center gap-1.5 border-b-2 outline-none focus:outline-none focus-visible:ring-0 cursor-pointer",
                                    activeProfileTab === "presets"
                                      ? "border-primary text-foreground bg-background/60"
                                      : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
                                  )}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveProfileTab("presets");
                                  }}
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  Presets
                                </button>
                              </div>

                              <div className="p-2.5 max-h-[350px] overflow-y-auto scrollbar-custom bg-popover">
                                {activeProfileTab === "customized" && (
                                  <div className="space-y-1.5">
                                    {profiles.length === 0 ? (
                                      <div className="text-xs text-muted-foreground text-center py-8 font-sans flex flex-col items-center justify-center gap-2">
                                        <User className="w-8 h-8 opacity-20" />
                                        <span>
                                          No customized profiles saved yet.
                                        </span>
                                      </div>
                                    ) : (
                                      profiles.map((p) => (
                                        <div
                                          key={p.id}
                                          className="flex items-center justify-between p-2.5 rounded-xl bg-muted/20 hover:bg-muted/60 transition-all border border-transparent hover:border-border/60 cursor-pointer group"
                                          onClick={() => loadProfile(p.id)}
                                        >
                                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                            <div className="w-7 h-7 rounded-lg bg-muted flex items-center justify-center text-muted-foreground shrink-0">
                                              <User className="w-3.5 h-3.5" />
                                            </div>
                                            <div className="flex flex-col min-w-0">
                                              <span className="text-xs font-semibold text-foreground truncate">
                                                {p.name}
                                              </span>
                                              <span className="text-[11px] text-muted-foreground truncate">
                                                Custom steering model profile
                                              </span>
                                            </div>
                                          </div>
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            aria-label={`Delete profile ${p.name}`}
                                            className="h-7 w-7 text-destructive opacity-0 hover:bg-destructive/10 group-hover:opacity-100 transition-opacity shrink-0"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              db.deleteProfile(p.id).then(() =>
                                                setProfiles(
                                                  profiles.filter(
                                                    (x) => x.id !== p.id
                                                  )
                                                )
                                              );
                                            }}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </Button>
                                        </div>
                                      ))
                                    )}
                                  </div>
                                )}
                                {activeProfileTab === "presets" && (
                                  <div className="space-y-4">
                                    {GROUPED_PRESET_PROFILES.map(([source, sourcePresets]) => (
                                      <div key={source} className="space-y-1.5">
                                        <div className="text-[11px] font-medium text-muted-foreground px-2 py-1 bg-muted/60 backdrop-blur-xs sticky top-0 rounded-md">
                                          {source}
                                        </div>
                                        {sourcePresets.map((preset) => {
                                          const isStarred = starredProfileNames.has(
                                            preset.name
                                          );
                                          return (
                                            <div
                                              key={preset.id}
                                              className="flex items-center justify-between p-2.5 rounded-xl bg-muted/15 hover:bg-muted/60 transition-all border border-transparent hover:border-border/60 cursor-pointer group"
                                              onClick={() =>
                                                loadProfile(preset.id)
                                              }
                                            >
                                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                <div className="w-7 h-7 rounded-lg bg-muted flex items-center justify-center text-muted-foreground shrink-0">
                                                  <Cpu className="w-3.5 h-3.5" />
                                                </div>
                                                <div className="flex flex-col min-w-0 pr-2">
                                                  <span className="text-xs font-semibold leading-tight text-foreground">
                                                    {preset.name}
                                                  </span>
                                                  <span
                                                    className="text-[11px] text-muted-foreground truncate"
                                                    title={
                                                      preset.systemInstruction
                                                    }
                                                  >
                                                    {preset.systemInstruction}
                                                  </span>
                                                </div>
                                              </div>
                                              <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                aria-label={
                                                  isStarred
                                                    ? `Unstar preset ${preset.name}`
                                                    : `Star preset ${preset.name}`
                                                }
                                                className={cn(
                                                  "h-7 w-7 shrink-0 transition-opacity",
                                                  isStarred
                                                    ? "text-yellow-500 opacity-100 dark:text-yellow-400"
                                                    : "opacity-0 group-hover:opacity-100 text-muted-foreground"
                                                )}
                                                onClick={(e) =>
                                                  starPreset(preset, e)
                                                }
                                              >
                                                <Star
                                                  className={cn(
                                                    "w-3.5 h-3.5",
                                                    isStarred && "fill-current"
                                                  )}
                                                />
                                              </Button>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </PopoverContent>
                        </Popover>
                      </div>

                      {/* System Prompts & Guidance Section */}
                      <div className="space-y-4 bg-muted/20 p-4 rounded-xl border border-border/50">
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5 whitespace-nowrap min-w-0">
                              <span className="truncate">System Instructions</span>
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <button
                                      type="button"
                                      aria-label="About System Instructions"
                                      className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity shrink-0"
                                    >
                                      <Info className="w-3 h-3" />
                                    </button>
                                  }
                                />
                                <TooltipContent className="max-w-xs">
                                  Set the behavior and constraints for the
                                  model.
                                </TooltipContent>
                              </Tooltip>
                            </Label>
                            <button
                              type="button"
                              onClick={() => setIsPromptLibraryOpen(true)}
                              className="text-[11px] font-medium text-primary hover:text-primary/95 flex items-center gap-1 bg-primary/10 border border-primary/25 px-2 py-0.5 rounded-md hover:bg-primary/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <Bookmark className="w-3 h-3 shrink-0" />
                              <span>Prompt Library</span>
                            </button>
                          </div>
                          <Select
                            value={selectedSystemPresetValue}
                            onValueChange={(val) => {
                              if (val === "new") {
                                handleParamChange("systemInstruction", "");
                              } else {
                                const found = SYSTEM_PRESETS.find(
                                  (p) => p.name === val
                                );
                                if (found) {
                                  handleParamChange(
                                    "systemInstruction",
                                    found.prompt
                                  );
                                }
                              }
                            }}
                          >
                            <SelectTrigger className="w-full bg-background border border-border/50 hover:border-border transition-colors text-xs h-8 rounded-lg focus-visible:ring-0 focus-visible:border-primary/50">
                              <SelectValue placeholder="Select preset...">
                                {selectedSystemPresetLabel}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent
                              className="max-h-[250px] overflow-y-auto scrollbar-custom"
                              side="bottom"
                              alignItemWithTrigger={false}
                            >
                              {SYSTEM_PRESETS.map((preset) => (
                                <SelectItem
                                  key={preset.name}
                                  value={preset.name}
                                  className="text-xs"
                                >
                                  {preset.name}
                                </SelectItem>
                              ))}
                              {params.systemInstruction &&
                                !SYSTEM_PRESETS.some(
                                  (p) => p.prompt === params.systemInstruction
                                ) && (
                                  <SelectItem
                                    value="custom"
                                    className="text-xs italic text-muted-foreground"
                                    disabled
                                  >
                                    Custom
                                  </SelectItem>
                                )}
                              <SelectItem
                                value="new"
                                className="text-xs font-medium text-primary border-t border-muted/50 mt-1 pt-1.5 cursor-pointer"
                              >
                                Default (Blank)
                              </SelectItem>
                            </SelectContent>
                          </Select>
                          <Textarea
                            placeholder="Enter system instructions to guide the model's behavior..."
                            className="min-h-[120px] bg-background/50 resize-none border-border/50 focus-visible:ring-0 focus-visible:border-primary/50 text-xs rounded-lg scrollbar-custom"
                            value={params.systemInstruction}
                            onChange={(e) =>
                              handleParamChange(
                                "systemInstruction",
                                e.target.value
                              )
                            }
                          />
                        </div>

                        <div className="border-t border-border/40 pt-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-semibold text-foreground flex items-center gap-2">
                              Steering Prompt
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <button
                                      type="button"
                                      aria-label="About Steering Prompt"
                                      className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                                    >
                                      <Info className="w-3 h-3" />
                                    </button>
                                  }
                                />
                                <TooltipContent className="max-w-xs">
                                  Persistent stylistic or outcome guidance
                                  appended sequentially to each turn.
                                </TooltipContent>
                              </Tooltip>
                            </Label>
                          </div>
                          <Input
                            placeholder="e.g. Always respond in Spanish..."
                            className="h-8 text-xs bg-background/50 border-border/50 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                            value={params.steeringPrompt || ""}
                            onChange={(e) =>
                              handleParamChange(
                                "steeringPrompt",
                                e.target.value
                              )
                            }
                          />
                          <div className="flex flex-wrap gap-1.5 pt-1.5">
                            {STEERING_PROMPT_PRESETS.map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                className={cn(
                                  "text-[11px] px-2 py-1 rounded bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer border border-border/40",
                                  params.steeringPrompt === preset.prompt &&
                                    "bg-primary/10 border-primary/30 text-primary hover:text-primary hover:bg-primary/15"
                                )}
                                onClick={() => {
                                  const newVal =
                                    params.steeringPrompt === preset.prompt
                                      ? ""
                                      : preset.prompt;
                                  handleParamChange("steeringPrompt", newVal);
                                  toast.info(
                                    newVal
                                      ? `Applied "${preset.label}" steering prompt.`
                                      : "Cleared steering prompt."
                                  );
                                }}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <Separator />

                      {/* Provider & Model Selection */}
                      <div className="space-y-4 bg-muted/20 p-4 rounded-xl border border-border/50">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold text-foreground">
                            AI Provider
                          </Label>
                          <Select
                            value={activeProvider}
                            onValueChange={(p) => {
                              const providerModel = p ? getModelsForProvider(p)[0] : undefined;
                              if (providerModel) {
                                handleParamChange("model", providerModel.id);
                              }
                            }}
                          >
                            <SelectTrigger className="w-full bg-background border-border/50 hover:border-primary/50 transition-colors text-xs">
                              <SelectValue placeholder="Select Provider">
                                {activeProviderName}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent side="bottom">
                              {PROVIDERS.map((prov) => (
                                <SelectItem
                                  key={prov.id}
                                  value={prov.id}
                                  className="text-xs"
                                >
                                  {prov.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-semibold text-foreground">
                              Model Selection
                            </Label>
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <button
                                    type="button"
                                    aria-label="Open Model Deep-Dive Hub"
                                    onClick={() => setIsModelHubOpen(true)}
                                    className="inline-flex cursor-pointer border-0 p-0 bg-transparent text-muted-foreground hover:text-foreground transition-colors"
                                  >
                                    <Info className="w-3 h-3" />
                                  </button>
                                }
                              />
                              <TooltipContent>
                                Open Model Deep-Dive Hub.
                              </TooltipContent>
                            </Tooltip>
                          </div>
                          <Select
                            value={params.model}
                            onValueChange={(v) => handleParamChange("model", v)}
                          >
                            <SelectTrigger className="w-full bg-background border-muted hover:border-primary/50 transition-colors text-xs">
                              <SelectValue placeholder="Select Model">
                                {getModelDisplayName(params.model)}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent
                              side="bottom"
                              alignItemWithTrigger={false}
                            >
                              {filteredModels.map((m) => (
                                <SelectItem
                                  key={m.id}
                                  value={m.id}
                                  className="text-xs pr-16 relative group/model"
                                >
                                  <span className="mr-8">{m.name}</span>
                                  <div className="absolute right-7 top-1/2 -translate-y-1/2 flex items-center gap-1.5 opacity-0 group-hover/model:opacity-100 transition-opacity">
                                    <button
                                      type="button"
                                      aria-label={`Copy SDK snippet for ${m.name}`}
                                      className="focus:outline-none"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        copyToClipboard(
                                          buildGeminiSDKSnippet(m.id, params)
                                        );
                                      }}
                                      title="Copy SDK snippet"
                                    >
                                      <Terminal className="w-3.5 h-3.5 text-muted-foreground hover:text-primary transition-colors" />
                                    </button>
                                    <a
                                      href={getModelDocUrl(m.id, m.provider)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={`Official documentation for ${m.name}`}
                                      onClick={(e) => e.stopPropagation()}
                                      className="focus:outline-none inline-flex items-center p-0.5 rounded hover:bg-muted/80 transition-colors"
                                      title={`Official documentation for ${m.name}`}
                                    >
                                      <ExternalLink className="w-3.5 h-3.5 text-muted-foreground hover:text-primary transition-colors" />
                                    </a>
                                  </div>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        {/* Thinking Level (only for models supporting configurable thinking budgets) */}
                        {thinkingSupported && (
                          <div className="space-y-1.5 pt-2 border-t border-border/40">
                            <div className="flex items-center justify-between">
                              <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                                <Brain className="w-3.5 h-3.5 text-primary" />
                                Thinking Level
                              </Label>
                            </div>
                            <Select
                              value={String(params.thinking || "none")}
                              onValueChange={(v) =>
                                handleParamChange("thinking", v)
                              }
                            >
                              <SelectTrigger className="w-full bg-background border-muted hover:border-primary/50 transition-colors text-xs">
                                <SelectValue placeholder="Thinking Level">
                                  {getThinkingLevelLabel(params.thinking)}
                                </SelectValue>
                              </SelectTrigger>
                              <SelectContent
                                side="bottom"
                                alignItemWithTrigger={false}
                              >
                                {supportedThinkingLevels.map((opt) => (
                                  <SelectItem
                                    key={opt.level}
                                    value={opt.level}
                                    className="text-xs"
                                  >
                                    {opt.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                      </div>

                      {/* Llama.cpp Local Configuration Tool */}
                      {(params.model === "llamacpp-local" ||
                        activeProvider === "llamacpp") && (
                        <RightPanelLlamaSection
                          llamacppEndpoint={params.llamacppEndpoint}
                          handleParamChange={handleParamChange}
                          isCheckingLlamacpp={isCheckingLlamacpp}
                          setIsCheckingLlamacpp={setIsCheckingLlamacpp}
                          llamacppStatus={llamacppStatus}
                          setLlamacppStatus={setLlamacppStatus}
                          llamacppModelName={llamacppModelName}
                          setLlamacppModelName={setLlamacppModelName}
                          llamacppError={llamacppError}
                          setLlamacppError={setLlamacppError}
                        />
                      )}

                      <div className="space-y-4 bg-muted/20 p-4 rounded-xl border border-border/50">
                        <div className="flex items-center justify-between pb-2 border-b border-border/40">
                          <div className="flex items-center gap-2">
                            <Bot className="w-4 h-4 text-primary" />
                            <Label className="text-xs font-semibold text-foreground">
                              Capabilities &amp; Add-ons
                            </Label>
                          </div>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              className="text-[11px] h-6 px-2 rounded-md font-medium text-muted-foreground hover:text-foreground cursor-pointer whitespace-nowrap"
                              onClick={() => {
                                handleParamChange("googleSearch", false);
                                handleParamChange("enablePython", false);
                                handleParamChange("enableWorkspace", false);
                                handleParamChange("enableUrlReader", false);
                                handleParamChange("enableGraphing", false);
                                handleParamChange("enableHtmlWidget", false);
                                handleParamChange("enableWorkspaceDocs", false);
                                toggleAgenticMode(false);
                                toast.info(
                                  "All external add-ons disabled (Plain LLM Mode)."
                                );
                              }}
                            >
                              Plain LLM
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              className="text-[11px] h-6 px-2 rounded-md font-medium text-muted-foreground hover:text-foreground cursor-pointer whitespace-nowrap"
                              onClick={() => {
                                handleParamChange("googleSearch", true);
                                handleParamChange("enablePython", true);
                                handleParamChange("enableWorkspace", true);
                                handleParamChange("enableUrlReader", true);
                                handleParamChange("enableGraphing", true);
                                toggleAgenticMode(true);
                                toast.success(
                                  "All workspace capabilities and add-ons enabled!"
                                );
                              }}
                            >
                              Enable All
                            </Button>
                          </div>
                        </div>

                        <div className="space-y-4">
                          {/* SECTION 1: Core Reasoning */}
                          <div className="space-y-3 pt-1">
                            <div className="text-[11px] font-medium text-muted-foreground pb-1">
                              Core Capabilities
                            </div>

                            <div className="flex items-center justify-between pl-1">
                              <div className="flex flex-col gap-0.5 pr-4">
                                <div className="flex items-center gap-2">
                                  <MessageSquare className="w-4 h-4 text-muted-foreground" />
                                  <Label className="text-xs font-medium">
                                    Cross-Chat Context
                                  </Label>
                                </div>
                                <span className="text-[11px] text-muted-foreground leading-tight">
                                  Reference past sessions dynamically
                                </span>
                              </div>
                              <Switch
                                aria-label="Toggle Cross-Chat Context"
                                checked={params.crossChatContext || false}
                                onCheckedChange={(v) =>
                                  handleParamChange("crossChatContext", v)
                                }
                              />
                            </div>
                          </div>

                          <Separator className="opacity-30 my-1" />

                          {/* SECTION 2: External Add-ons */}
                          <div className="space-y-3">
                            <div className="flex items-center justify-between pb-1">
                              <div className="text-[11px] font-medium text-muted-foreground">
                                External Add-ons
                              </div>
                            </div>

                            <div className="flex items-center justify-between pl-1">
                              <div className="flex flex-col gap-0.5 pr-4">
                                <div className="flex items-center gap-2">
                                  <GoogleGIcon className="w-4 h-4 text-muted-foreground" />
                                  <Label className="text-xs font-medium">
                                    Google Search
                                  </Label>
                                </div>
                                <span className="text-[11px] text-muted-foreground leading-tight">
                                  Ground output with live search
                                </span>
                              </div>
                              <Switch
                                aria-label="Toggle Google Search"
                                checked={params.googleSearch}
                                onCheckedChange={(v) =>
                                  handleParamChange("googleSearch", v)
                                }
                              />
                            </div>

                            <div className="flex items-center justify-between pl-1">
                              <div className="flex flex-col gap-0.5 pr-4">
                                <div className="flex items-center gap-2">
                                  <AgenticSandboxIcon className="w-4 h-4 text-violet-500 shrink-0" />
                                  <Label className="text-xs font-medium">
                                    Agentic Code Interpreter
                                  </Label>
                                </div>
                                <span className="text-[11px] text-muted-foreground leading-tight">
                                  Multi-step self-correcting loops
                                </span>
                              </div>
                              <Switch
                                aria-label="Toggle Agentic Code Interpreter"
                                checked={isAgenticMode}
                                onCheckedChange={(v) => toggleAgenticMode(v)}
                              />
                            </div>

                            <div className="flex items-center justify-between pl-1">
                              <div className="flex flex-col gap-0.5 pr-4">
                                <div className="flex items-center gap-2">
                                  <Terminal className="w-4 h-4 text-muted-foreground" />
                                  <Label className="text-xs font-medium">
                                    Python Sandbox
                                  </Label>
                                </div>
                                <span className="text-[11px] text-muted-foreground leading-tight">
                                  Run client-side Python locally
                                </span>
                              </div>
                              <Switch
                                aria-label="Toggle Python Sandbox"
                                checked={params.enablePython === true}
                                onCheckedChange={(v) =>
                                  handleParamChange("enablePython", v)
                                }
                              />
                            </div>

                            <div className="flex items-center justify-between pl-1">
                              <div className="flex flex-col gap-0.5 pr-4">
                                <div className="flex items-center gap-2">
                                  <SandboxWorkspaceIcon className="w-4 h-4 text-muted-foreground" />
                                  <Label className="text-xs font-medium">
                                    Sandbox Workspace
                                  </Label>
                                </div>
                                <span className="text-[11px] text-muted-foreground leading-tight">
                                  Browser shell &amp; files (wasmsh / WebContainers)
                                </span>
                              </div>
                              <Switch
                                aria-label="Toggle Sandbox Workspace"
                                checked={params.enableWorkspace === true}
                                onCheckedChange={(v) =>
                                  handleParamChange("enableWorkspace", v)
                                }
                              />
                            </div>

                            <div className="flex items-center justify-between pl-1">
                              <div className="flex flex-col gap-0.5 pr-4">
                                <div className="flex items-center gap-2">
                                  <Globe className="w-4 h-4 text-muted-foreground" />
                                  <Label className="text-xs font-medium">
                                    Web Reader &amp; Crawler
                                  </Label>
                                </div>
                                <span className="text-[11px] text-muted-foreground leading-tight">
                                  Directly scrape text from URLs
                                </span>
                              </div>
                              <Switch
                                aria-label="Toggle Web Reader and Crawler"
                                checked={params.enableUrlReader === true}
                                onCheckedChange={(v) =>
                                  handleParamChange("enableUrlReader", v)
                                }
                              />
                            </div>

                            <div className="flex items-center justify-between pl-1">
                              <div className="flex flex-col gap-0.5 pr-4">
                                <div className="flex items-center gap-2">
                                  <LineChart className="w-4 h-4 text-muted-foreground" />
                                  <Label className="text-xs font-medium">
                                    Interactive Graphing
                                  </Label>
                                </div>
                                <span className="text-[11px] text-muted-foreground leading-tight">
                                  Plot equations in Mafs &amp; GeoGebra
                                </span>
                              </div>
                              <Switch
                                aria-label="Toggle Interactive Graphing"
                                checked={params.enableGraphing !== false}
                                onCheckedChange={(v) =>
                                  handleParamChange("enableGraphing", v)
                                }
                              />
                            </div>
                          </div>
                        </div>

                        {/* Structured Output (OpenAPI 3.0.3 Schema) */}
                        <div className="border-t border-border/40 pt-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Label className="text-xs font-semibold text-foreground">
                                Structured Output
                              </Label>
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <button
                                      type="button"
                                      aria-label="About Structured Output"
                                      className="inline-flex cursor-help border-0 p-0 bg-transparent text-muted-foreground hover:text-foreground transition-colors shrink-0"
                                    >
                                      <Info className="w-3.5 h-3.5" />
                                    </button>
                                  }
                                />
                                <TooltipContent className="max-w-xs">
                                  Enforces JSON output matching an OpenAPI 3.0.3 schema (type, properties, required, items, enum, description, nullable, format).
                                </TooltipContent>
                              </Tooltip>
                            </div>
                            <Switch
                              aria-label="Toggle Structured Output"
                              checked={Boolean(params.structuredOutputEnabled)}
                              onCheckedChange={(v) =>
                                handleParamChange("structuredOutputEnabled", v)
                              }
                            />
                          </div>

                          {params.structuredOutputEnabled && (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] text-muted-foreground">
                                  OpenAPI 3.0.3 JSON Schema
                                </span>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  className="h-6 px-2 text-[11px] rounded-md cursor-pointer"
                                  onClick={() =>
                                    handleParamChange("responseSchemaJson", STARTER_OPENAPI_SCHEMA)
                                  }
                                >
                                  Starter Template
                                </Button>
                              </div>
                              <Textarea
                                aria-label="Structured Output Schema JSON"
                                placeholder='{"type": "OBJECT", "properties": {"answer": {"type": "STRING"}}, "required": ["answer"]}'
                                className="min-h-[120px] max-h-[260px] bg-background/50 resize-none border-border/40 focus-visible:ring-0 focus-visible:border-primary/50 text-[11px] font-mono rounded-lg scrollbar-custom"
                                value={params.responseSchemaJson || ""}
                                onChange={(e) =>
                                  handleParamChange("responseSchemaJson", e.target.value)
                                }
                              />
                              {structuredSchemaValidation && (
                                <div
                                  className={cn(
                                    "text-[11px] px-2.5 py-1.5 rounded-md border leading-snug",
                                    structuredSchemaValidation.valid
                                      ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300"
                                      : "bg-destructive/10 border-destructive/25 text-destructive"
                                  )}
                                >
                                  {structuredSchemaValidation.valid
                                    ? "Valid OpenAPI 3.0.3 responseSchema ready."
                                    : structuredSchemaValidation.error}
                                </div>
                              )}
                            </div>
                          )}

                          {toolConflictNotice && (
                            <p className="text-[11px] text-amber-600 dark:text-amber-400 leading-snug">
                              {toolConflictNotice}
                            </p>
                          )}
                        </div>

                        <div className="border-t border-border/40 pt-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <Label className="text-xs font-semibold text-foreground">
                                Function Calling (JSON)
                              </Label>
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <button
                                      type="button"
                                      aria-label="About Function Calling JSON"
                                      className="inline-flex cursor-help border-0 p-0 bg-transparent text-muted-foreground hover:text-foreground transition-colors"
                                    >
                                      <Info className="w-3.5 h-3.5" />
                                    </button>
                                  }
                                />
                                <TooltipContent>
                                  Provide a JSON array of function declarations.
                                </TooltipContent>
                              </Tooltip>
                            </div>
                          </div>
                          {onOpenExecutableFunctions && (
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={onOpenExecutableFunctions}
                              className="w-full justify-between h-7 px-2.5 text-[11px] rounded-md cursor-pointer font-medium"
                            >
                              <span>Manage Executable Functions</span>
                              <span className="font-mono text-muted-foreground">
                                {enabledCustomAddonsCount > 0 ? `${enabledCustomAddonsCount} active` : "Configure"}
                              </span>
                            </Button>
                          )}
                          <Textarea
                            placeholder='[{"name": "get_weather", "description": "Get weather", "parameters": {...}}]'
                            className="min-h-[100px] bg-background/50 resize-none border-border/40 focus-visible:ring-0 focus-visible:border-primary/50 text-[11px] font-mono rounded-lg scrollbar-custom"
                            value={params.toolsJson}
                            onChange={(e) =>
                              handleParamChange("toolsJson", e.target.value)
                            }
                          />
                        </div>
                      </div>

                      <Separator />

                      {/* Model Tuning & Hyperparameters Section */}
                      <div className="space-y-4 bg-muted/20 p-4 rounded-xl border border-border/50">
                        <div className="flex items-center gap-2 pb-2 border-b border-border/40">
                          <Sliders className="w-4 h-4 text-primary" />
                          <Label className="text-xs font-semibold text-foreground">
                            Hyperparameters
                          </Label>
                        </div>

                        {/* Temperature */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium text-muted-foreground flex items-center gap-2">
                              Temperature
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <button
                                      type="button"
                                      aria-label="About Temperature"
                                      className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                                    >
                                      <Info className="w-3.5 h-3.5" />
                                    </button>
                                  }
                                />
                                <TooltipContent className="max-w-xs">
                                  Controls randomness. Higher values (e.g., 1.5)
                                  make output more creative, lower values (e.g.,
                                  0.2) make it more deterministic.
                                  <br />
                                  <br />
                                  <code className="text-[11px]">
                                    P(x) = exp(logits/T) / Σ exp(logits/T)
                                  </code>
                                </TooltipContent>
                              </Tooltip>
                            </Label>
                            <span className="text-[11px] font-mono text-muted-foreground">
                              {params.temperature > 1.2
                                ? "Creative"
                                : params.temperature < 0.4
                                  ? "Precise"
                                  : "Balanced"}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <Slider
                              aria-label="Temperature"
                              value={[params.temperature ?? 1]}
                              min={0}
                              max={2}
                              step={0.01}
                              onValueChange={(v) =>
                                handleParamChange("temperature", v[0])
                              }
                              className="flex-1"
                            />
                            <ClampedNumberInput
                              ariaLabel="Temperature value"
                              value={params.temperature ?? 1}
                              onCommit={(val) => handleParamChange("temperature", val)}
                              className="w-16 h-8 text-xs font-mono tabular-nums px-2 bg-background/50 border-border/50 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                              step={0.01}
                              min={0}
                              max={2}
                            />
                          </div>
                        </div>

                        {/* Top P */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium text-muted-foreground flex items-center gap-2">
                              Top P
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <button
                                      type="button"
                                      aria-label="About Top P"
                                      className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                                    >
                                      <Info className="w-3.5 h-3.5" />
                                    </button>
                                  }
                                />
                                <TooltipContent className="max-w-xs">
                                  Nucleus sampling: only considers tokens with
                                  cumulative probability P.
                                </TooltipContent>
                              </Tooltip>
                            </Label>
                          </div>
                          <div className="flex items-center gap-3">
                            <Slider
                              aria-label="Top P"
                              value={[params.topP ?? 0.95]}
                              min={0}
                              max={1}
                              step={0.01}
                              onValueChange={(v) =>
                                handleParamChange("topP", v[0])
                              }
                              className="flex-1"
                            />
                            <ClampedNumberInput
                              ariaLabel="Top P value"
                              value={params.topP ?? 0.95}
                              onCommit={(val) => handleParamChange("topP", val)}
                              className="w-16 h-8 text-xs font-mono tabular-nums px-2 bg-background/50 border-border/40 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                              step={0.01}
                              min={0}
                              max={1}
                            />
                          </div>
                        </div>

                        {/* Top K */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium text-muted-foreground flex items-center gap-2">
                              Top K
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <button
                                      type="button"
                                      aria-label="About Top K"
                                      className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                                    >
                                      <Info className="w-3.5 h-3.5" />
                                    </button>
                                  }
                                />
                                <TooltipContent className="max-w-xs">
                                  Limits the vocabulary to the top K most likely
                                  tokens.
                                </TooltipContent>
                              </Tooltip>
                            </Label>
                          </div>
                          <div className="flex items-center gap-3">
                            <Slider
                              aria-label="Top K"
                              value={[params.topK ?? 64]}
                              min={1}
                              max={500}
                              step={1}
                              onValueChange={(v) =>
                                handleParamChange("topK", v[0])
                              }
                              className="flex-1"
                            />
                            <ClampedNumberInput
                              ariaLabel="Top K value"
                              integer
                              value={params.topK ?? 64}
                              onCommit={(val) => handleParamChange("topK", val)}
                              className="w-16 h-8 text-xs font-mono tabular-nums px-2 bg-background/50 border-border/40 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                              step={1}
                              min={1}
                              max={500}
                            />
                          </div>
                        </div>

                        {/* Frequency Penalty */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium text-muted-foreground flex items-center gap-2">
                              Frequency Penalty
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <button
                                      type="button"
                                      aria-label="About Frequency Penalty"
                                      className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                                    >
                                      <Info className="w-3.5 h-3.5" />
                                    </button>
                                  }
                                />
                                <TooltipContent className="max-w-xs">
                                  Decreases the likelihood of repeating the same
                                  line of text.
                                </TooltipContent>
                              </Tooltip>
                            </Label>
                          </div>
                          <div className="flex items-center gap-3">
                            <Slider
                              aria-label="Frequency Penalty"
                              value={[params.frequencyPenalty ?? 0]}
                              min={-2}
                              max={2}
                              step={0.01}
                              onValueChange={(v) =>
                                handleParamChange("frequencyPenalty", v[0])
                              }
                              className="flex-1"
                            />
                            <ClampedNumberInput
                              ariaLabel="Frequency Penalty value"
                              value={params.frequencyPenalty ?? 0}
                              onCommit={(val) => handleParamChange("frequencyPenalty", val)}
                              className="w-16 h-8 text-xs font-mono tabular-nums px-2 bg-background/50 border-border/40 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                              step={0.01}
                              min={-2}
                              max={2}
                            />
                          </div>
                        </div>

                        {/* Presence Penalty */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium text-muted-foreground flex items-center gap-2">
                              Presence Penalty
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <button
                                      type="button"
                                      aria-label="About Presence Penalty"
                                      className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                                    >
                                      <Info className="w-3.5 h-3.5" />
                                    </button>
                                  }
                                />
                                <TooltipContent className="max-w-xs">
                                  Increases the likelihood of talking about new
                                  topics.
                                </TooltipContent>
                              </Tooltip>
                            </Label>
                          </div>
                          <div className="flex items-center gap-3">
                            <Slider
                              aria-label="Presence Penalty"
                              value={[params.presencePenalty ?? 0]}
                              min={-2}
                              max={2}
                              step={0.01}
                              onValueChange={(v) =>
                                handleParamChange("presencePenalty", v[0])
                              }
                              className="flex-1"
                            />
                            <ClampedNumberInput
                              ariaLabel="Presence Penalty value"
                              value={params.presencePenalty ?? 0}
                              onCommit={(val) => handleParamChange("presencePenalty", val)}
                              className="w-16 h-8 text-xs font-mono tabular-nums px-2 bg-background/50 border-border/40 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                              step={0.01}
                              min={-2}
                              max={2}
                            />
                          </div>
                        </div>

                        {/* Max Output Tokens */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium text-muted-foreground flex items-center gap-2">
                              Max Output Tokens
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <button
                                      type="button"
                                      aria-label="About Max Output Tokens"
                                      className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                                    >
                                      <Info className="w-3.5 h-3.5" />
                                    </button>
                                  }
                                />
                                <TooltipContent className="max-w-xs">
                                  The maximum number of tokens to generate in
                                  the response (max {modelMaxOutputTokensLimit.toLocaleString()} for this model).
                                </TooltipContent>
                              </Tooltip>
                            </Label>
                            <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                              max {modelMaxOutputTokensLimit.toLocaleString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <Slider
                              aria-label="Max Output Tokens"
                              value={[Math.min(modelMaxOutputTokensLimit, params.maxOutputTokens ?? 65536)]}
                              min={1}
                              max={modelMaxOutputTokensLimit}
                              step={1}
                              onValueChange={(v) =>
                                handleParamChange("maxOutputTokens", v[0])
                              }
                              className="flex-1"
                            />
                            <ClampedNumberInput
                              ariaLabel="Max Output Tokens value"
                              integer
                              value={Math.min(modelMaxOutputTokensLimit, params.maxOutputTokens ?? 65536)}
                              onCommit={(val) => handleParamChange("maxOutputTokens", val)}
                              className="w-20 h-8 text-xs font-mono tabular-nums px-2 bg-background/50 border-border/40 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                              step={1}
                              min={1}
                              max={modelMaxOutputTokensLimit}
                            />
                          </div>
                        </div>

                        {/* Seed */}
                        <div className="space-y-2">
                          <Label className="text-xs font-medium text-muted-foreground flex items-center gap-2">
                            Seed
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <button
                                    type="button"
                                    aria-label="About Seed"
                                    className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                                  >
                                    <Info className="w-3.5 h-3.5" />
                                  </button>
                                }
                              />
                              <TooltipContent className="max-w-xs">
                                If specified, the system will make a best effort
                                to sample deterministically.
                              </TooltipContent>
                            </Tooltip>
                          </Label>
                          <div className="flex items-center gap-1.5">
                            <Input
                              type="number"
                              aria-label="Seed integer"
                              placeholder="Deterministic seed integer (optional)"
                              className="h-8 text-xs font-mono tabular-nums bg-background/50 border-border/40 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                              value={params.seed ?? ""}
                              onChange={(e) => {
                                const trimmed = e.target.value.trim();
                                if (!trimmed) {
                                  handleParamChange("seed", undefined);
                                  return;
                                }
                                const val = parseInt(trimmed, 10);
                                handleParamChange(
                                  "seed",
                                  Number.isFinite(val) ? val : undefined
                                );
                              }}
                            />
                            {params.seed !== undefined && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="Clear seed"
                                className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                                onClick={() => handleParamChange("seed", undefined)}
                              >
                                <X className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                        </div>

                        {/* Stop Sequences */}
                        <div className="space-y-2">
                          <Label className="text-xs font-medium text-muted-foreground">
                            Stop Sequences
                          </Label>
                          <div className="flex gap-2">
                            <Input
                              placeholder="Add stop sequence..."
                              className="h-8 text-xs bg-background/50 border-border/40 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                              value={stopSequenceInput}
                              onChange={(e) =>
                                setStopSequenceInput(e.target.value)
                              }
                              onKeyDown={(e) =>
                                e.key === "Enter" && addStopSequence()
                              }
                            />
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              aria-label="Add stop sequence"
                              className="h-8 px-2 rounded-lg"
                              onClick={addStopSequence}
                            >
                              <Plus className="w-3 h-3" />
                            </Button>
                          </div>
                          {(() => {
                            const safeStopSequences = Array.isArray(params?.stopSequences)
                              ? params.stopSequences
                              : [];
                            return safeStopSequences.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {safeStopSequences.map((seq) => (
                                  <div
                                    key={seq}
                                    className="flex items-center gap-1 bg-primary/10 text-primary px-2 py-0.5 rounded-md text-[11px] font-medium font-mono"
                                  >
                                    {seq}
                                    <button
                                      type="button"
                                      aria-label={`Remove stop sequence ${seq}`}
                                      onClick={() => removeStopSequence(seq)}
                                      className="cursor-pointer"
                                    >
                                      <X className="w-2.5 h-2.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            ) : null;
                          })()}
                        </div>

                        <div className="pt-2 border-t border-border/40">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="w-full text-[11px] h-7 gap-2 font-medium rounded-lg"
                            onClick={() =>
                              setParams((prev) => ({
                                ...prev,
                                ...DEFAULT_PARAMS,
                              }))
                            }
                          >
                            Reset to Defaults
                          </Button>
                        </div>
                      </div>

                      {/* Safety Moderation Section */}
                      <RightPanelSafetySection
                        safetySettings={params.safetySettings}
                        onSafetySettingsChange={handleSafetySettingsChange}
                      />
                    </div>
                  )}
                </div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
});
RightControlPanel.displayName = "RightControlPanel";
