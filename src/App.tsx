/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  useState,
  useRef,
  useEffect,
  useMemo,
  useCallback,
  lazy,
  Suspense,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  GitFork,
  GitMerge,
  GitBranch,
  EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { motion } from "motion/react";

import type { Message, GenerationParams } from "./services/geminiService";
import { cn } from "@/lib/utils";
import * as db from "./lib/db";
import { vectorIndex } from "./lib/vectorRAG";
import { setPeerName } from "./lib/collabSync";
import type { RequestedArtifactTarget } from "./components/DocBuilder";
import { MessageBubble } from "./components/MessageBubble";
import { WorkspaceSidebar } from "./components/WorkspaceSidebar";
import { WorkspaceHeader } from "./components/WorkspaceHeader";
import { ChatComposer } from "./components/ChatComposer";
import { WorkspaceOverlays, LazyPanelFallback } from "./components/WorkspaceOverlays";
import { WorkspaceWelcomeSurface } from "./components/WorkspaceWelcomeSurface";
import { WorkspaceScrollTrack } from "./components/WorkspaceScrollTrack";
import { classifyPromptDomain } from "./lib/workspaceHelpers";
import { extractChatArtifacts } from "./lib/docWorkstation";
import {
  computeRightPanelTabVisibility,
  resolveVisibleRightTab,
} from "./lib/rightDrawerState";
import { getWasmShell } from "./lib/webcontainer";
import {
  getModelDisplayName,
  DEFAULT_GENERATION_PARAMS,
  applyModelSpecificParams,
} from "./constants/models";
import {
  extractLegacyApiKeySecrets,
  loadNormalizedAppSettings,
  type AppSettings,
} from "./constants/settings";
import { useWorkspaceCrud } from "./hooks/useWorkspaceCrud";
import { useWorkspacePersistence } from "./hooks/useWorkspacePersistence";
import { useWorkspaceShell } from "./hooks/useWorkspaceShell";
import { useChatStream } from "./hooks/useChatStream";
import { useSlashCommands } from "./hooks/useSlashCommands";
import type { PendingToolApproval, ToolOriginCategory } from "./components/McpPermissionDialog";

const preloadRightControlPanel = () => import("./components/RightControlPanel");

// Lazy-loaded inline workspace panels
const RightControlPanel = lazy(() =>
  preloadRightControlPanel().then((m) => ({ default: m.RightControlPanel }))
);
const BenchmarkLabView = lazy(() =>
  import("./components/BenchmarkLabView").then((m) => ({ default: m.BenchmarkLabView }))
);
const MathModeView = lazy(() =>
  import("./components/MathModeView").then((m) => ({ default: m.MathModeView }))
);

export default function App() {
  // Core conversation, draft, and persisted workspace data
  const [messages, setMessages] = useState<Message[]>([]);
  const [draftContent, setDraftContent] = useState("");
  const draftContentRef = useRef(draftContent);
  draftContentRef.current = draftContent;

  const [sessions, setSessions] = useState<db.ChatSession[]>([]);
  const [folders, setFolders] = useState<db.Folder[]>([]);
  const [projects, setProjects] = useState<db.Project[]>([]);
  const [knowledge, setKnowledge] = useState<db.KnowledgeItem[]>([]);
  const [profiles, setProfiles] = useState<db.Profile[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const currentSessionIdRef = useRef<string | null>(null);
  currentSessionIdRef.current = currentSessionId;

  useEffect(() => {
    activeSessionIdRef.current = currentSessionId;
  }, [currentSessionId]);

  // Composer, attachments, and queue state
  const [input, setInput] = useState("");
  const [attachedFiles, setAttachedFiles] = useState<
    { mimeType: string; data: string; name: string }[]
  >([]);
  const [pendingPasteText, setPendingPasteText] = useState<string | null>(null);
  const [promptQueue, setPromptQueue] = useState<{ content: string; files: any[] }[]>([]);
  const [mentionSearch, setMentionSearch] = useState<string | null>(null);
  const [mathComposerOpen, setMathComposerOpen] = useState(false);
  const [promptionsOpen, setPromptionsOpen] = useState(false);
  const [slashMenuIndex, setSlashMenuIndex] = useState<number>(0);
  const [historyNavIndex, setHistoryNavIndex] = useState<number>(-1);
  const [unsentDraft, setUnsentDraft] = useState<string>("");
  const [unsentDraftFiles, setUnsentDraftFiles] = useState<
    { mimeType: string; data: string; name: string }[]
  >([]);
  const [attachChatSearchQuery, setAttachChatSearchQuery] = useState("");
  const promptDomain = useMemo(() => classifyPromptDomain(input), [input]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const projectImportInputRef = useRef<HTMLInputElement>(null);
  const isNearBottomRef = useRef<boolean>(true);

  // App preferences & model generation parameters
  const legacyApiSecretsRef = useRef<ReturnType<typeof extractLegacyApiKeySecrets> | null>(null);
  if (legacyApiSecretsRef.current === null && typeof localStorage !== "undefined") {
    try {
      legacyApiSecretsRef.current = extractLegacyApiKeySecrets(
        localStorage.getItem("uaw-settings")
      );
    } catch {
      legacyApiSecretsRef.current = [];
    }
  }
  const [appSettings, setAppSettings] = useState<AppSettings>(loadNormalizedAppSettings);
  useEffect(() => {
    try {
      localStorage.setItem("uaw-settings", JSON.stringify(appSettings));
    } catch {}
  }, [appSettings]);

  useEffect(() => {
    let cancelled = false;
    const pendingSecrets = legacyApiSecretsRef.current || [];
    legacyApiSecretsRef.current = [];

    const syncToolSecrets = async () => {
      for (const item of pendingSecrets) {
        try {
          const res = await fetch("/api/tools/secrets", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
              ? AbortSignal.timeout(5000)
              : undefined,
            body: JSON.stringify(item),
          });
          await res.body?.cancel?.().catch(() => {});
        } catch {
          // Ignore if offline/test environment does not run Express backend
        }
      }

      try {
        const statusRes = await fetch("/api/tools/secrets/status", {
          signal: typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
            ? AbortSignal.timeout(5000)
            : undefined,
        });
        if (!statusRes.ok) {
          await statusRes.body?.cancel?.().catch(() => {});
          return;
        }
        const statusData = await statusRes.json().catch(() => null);
        const statuses: Record<string, { configured?: boolean; hint?: string }> =
          statusData && typeof statusData === "object" && !Array.isArray(statusData) && statusData.secrets
            ? statusData.secrets
            : {};
        if (cancelled) return;
        setAppSettings((prev) => {
          const currentAddons = prev.customApiAddons || [];
          if (currentAddons.length === 0) return prev;
          let changed = false;
          const nextAddons = currentAddons.map((addon) => {
            const st = statuses[addon.id];
            const configured = Boolean(st?.configured);
            const hint = st?.hint || "";
            if (Boolean(addon.secretConfigured) !== configured || (addon.secretHint || "") !== hint) {
              changed = true;
              return {
                ...addon,
                secretConfigured: configured || undefined,
                secretHint: hint || undefined,
              };
            }
            return addon;
          });
          return changed ? { ...prev, customApiAddons: nextAddons } : prev;
        });
      } catch {
        // Ignore network errors when running static build/tests
      }
    };

    void syncToolSecrets();
    return () => {
      cancelled = true;
    };
  }, []);

  const [params, setParams] = useState<GenerationParams>(() =>
    applyModelSpecificParams({
      ...DEFAULT_GENERATION_PARAMS,
      safetySettings: [
        { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
        { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
        { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
        { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_MEDIUM_AND_ABOVE" },
      ],
    })
  );

  useEffect(() => {
    (window as any).enableHtmlWidget = params.enableHtmlWidget;
  }, [params.enableHtmlWidget]);

  useEffect(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === "function") {
      const id = win.requestIdleCallback(() => {
        void preloadRightControlPanel();
      }, { timeout: 1200 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => {
      void preloadRightControlPanel();
    }, 500);
    return () => window.clearTimeout(timer);
  }, []);

  // Execution, mode, and benchmark state
  const composerFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (composerFocusTimerRef.current) clearTimeout(composerFocusTimerRef.current);
    };
  }, []);
  const [isGenerating, setIsGenerating] = useState(false);
  const isGeneratingRef = useRef<boolean>(isGenerating);
  isGeneratingRef.current = isGenerating;
  const [isRefactoring, setIsRefactoring] = useState(false);
  const [forceReasoning, setForceReasoning] = useState(false);
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [isAgenticMode, setIsAgenticMode] = useState(false);
  const [isComparisonMode, setIsComparisonMode] = useState<boolean>(false);
  const [compareModelId, setCompareModelId] = useState<string>("gemini-pro-latest");
  const [benchmarkCompetitors, setBenchmarkCompetitors] = useState<
    { id: string; params: GenerationParams }[]
  >([
    { id: "1", params: { ...DEFAULT_GENERATION_PARAMS, model: "gemini-flash-latest", thinking: "none" } },
    { id: "2", params: { ...DEFAULT_GENERATION_PARAMS, model: "gemini-flash-lite-latest", thinking: "none" } },
    { id: "3", params: { ...DEFAULT_GENERATION_PARAMS, model: "gemini-pro-latest", thinking: "none" } },
  ]);
  const [allThinkingLevel, setAllThinkingLevel] = useState<string>("none");
  const [allTemperature, setAllTemperature] = useState<number>(1);
  const [allMaxTokens, setAllMaxTokens] = useState<number>(65536);
  const [allTopP, setAllTopP] = useState<number>(0.95);
  const [benchmarkResults, setBenchmarkResults] = useState<
    Record<string, { content: string; timing?: { ttft: number; total: number; tokens?: number } }>
  >({});

  // Modal, inspector, sidebar tab, and editing UI state
  const [welcomeSeed, setWelcomeSeed] = useState<number>(() => Math.floor(Math.random() * 12));
  const [openCommand, setOpenCommand] = useState(false);
  const [isSemanticMapOpen, setIsSemanticMapOpen] = useState(false);
  const [isKnowledgeHubOpen, setIsKnowledgeHubOpen] = useState(false);
  const [isMathModeOpen, setIsMathModeOpen] = useState(false);
  const [mathModeInitialExpr, setMathModeInitialExpr] = useState<string | null>(null);
  const [isBranchTreeOpen, setIsBranchTreeOpen] = useState(false);
  const [isOpenSourceInterfacesOpen, setIsOpenSourceInterfacesOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsInitialSection, setSettingsInitialSection] = useState<string | null>(null);
  const [isModelHubOpen, setIsModelHubOpen] = useState(false);
  const [modelHubActiveProvider, setModelHubActiveProvider] = useState<string>("all");
  const [isPromptLibraryOpen, setIsPromptLibraryOpen] = useState(false);
  const [isProjectDialogOpen, setIsProjectDialogOpen] = useState(false);
  const [isSaveProfileOpen, setIsSaveProfileOpen] = useState(false);
  const [isRegenerateDialogOpen, setIsRegenerateDialogOpen] = useState(false);
  const [regeneratePopupIndex, setRegeneratePopupIndex] = useState<number | null>(null);
  const [regenSelectedStyle, setRegenSelectedStyle] = useState<"truncate" | "branch">("truncate");
  const [selectedTraceMessage, setSelectedTraceMessage] = useState<Message | null>(null);
  const [selectedTraceTurn, setSelectedTraceTurn] = useState<number | null>(null);
  const [requestedArtifact, setRequestedArtifact] = useState<RequestedArtifactTarget | null>(null);
  const [compareSessionTarget, setCompareSessionTarget] = useState<db.ChatSession | null>(null);
  const [expandedBenchmark, setExpandedBenchmark] = useState<{ title: string; output: string } | null>(null);
  const [diffReviewState, setDiffReviewState] = useState<{
    isOpen: boolean;
    oldCode: string;
    newCode: string;
    title: string;
  }>({ isOpen: false, oldCode: "", newCode: "", title: "Review Changes" });

  // Form / sidebar / settings drawer state
  const [rightSidebarTab, setRightSidebarTab] = useState<"session" | "doc" | "lab">("session");
  const [explicitArtifactsUnlocked, setExplicitArtifactsUnlocked] = useState(false);
  const [explicitLabUnlocked, setExplicitLabUnlocked] = useState(false);
  const [hasWorkspaceFiles, setHasWorkspaceFiles] = useState(false);
  const [hasActiveServerUrl, setHasActiveServerUrl] = useState(false);
  const [sessionSubTab, setSessionSubTab] = useState<"params" | "presets" | "outline">("params");
  const [labSubTab, setLabSubTab] = useState<"sandbox" | "browser">("sandbox");
  const [outlineSearchQuery, setOutlineSearchQuery] = useState("");
  const [activeProfileTab, setActiveProfileTab] = useState<"customized" | "presets">("customized");
  const [newProfileName, setNewProfileName] = useState("");
  const [stopSequenceInput, setStopSequenceInput] = useState("");
  const [newSlashCommand, setNewSlashCommand] = useState("");
  const [newSlashLabel, setNewSlashLabel] = useState("");
  const [newSlashDescription, setNewSlashDescription] = useState("");
  const [newSlashPrompt, setNewSlashPrompt] = useState("");
  const [editingProject, setEditingProject] = useState<db.Project | null>(null);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [projectColor, setProjectColor] = useState("#8b5cf6");
  const [projectSystemPrompt, setProjectSystemPrompt] = useState("");
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleInput, setTitleInput] = useState("");
  const [selectedKnowledgeId, setSelectedKnowledgeId] = useState<string | null>(null);
  const [searchKnowledgeQuery, setSearchKnowledgeQuery] = useState("");
  const [khSearchMode, setKhSearchMode] = useState<"keyword" | "vector">("vector");
  const [khSubject, setKhSubject] = useState("");
  const [khDescription, setKhDescription] = useState("");
  const [khContent, setKhContent] = useState("");
  const [khTags, setKhTags] = useState("");
  const [showExportMore, setShowExportMore] = useState(false);
  const [isBulkSelectMode, setIsBulkSelectMode] = useState(false);
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const [settingsSearchQuery, setSettingsSearchQuery] = useState("");
  const [testTitlingPrompt, setTestTitlingPrompt] = useState(
    "Can you please help me write a compelling cover letter for a Senior Software Engineer role?"
  );
  const [showArchived, setShowArchived] = useState(false);
  const [sidebarSearchQuery, setSidebarSearchQuery] = useState("");
  const [activeDropdownId, setActiveDropdownId] = useState<string | null>(null);
  const [folderRenameId, setFolderRenameId] = useState<string | null>(null);
  const [folderRenameInput, setFolderRenameInput] = useState("");
  const [sessionRenameId, setSessionRenameId] = useState<string | null>(null);
  const [sessionRenameInput, setSessionRenameInput] = useState("");
  const [isEditingPeerName, setIsEditingPeerName] = useState(false);
  const [collabNameInput, setCollabNameInput] = useState("");
  const [searchPadding, setSearchPadding] = useState<"comfortable" | "compact">(() => {
    try {
      return (localStorage.getItem("searchPadding") as "comfortable" | "compact") || "comfortable";
    } catch {
      return "comfortable";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("searchPadding", searchPadding);
    } catch (e) {
      console.warn("localStorage setItem failed:", e);
    }
  }, [searchPadding]);

  // Llama.cpp Local Server Diagnostic States
  const [isCheckingLlamacpp, setIsCheckingLlamacpp] = useState(false);
  const [llamacppStatus, setLlamacppStatus] = useState<"idle" | "connected" | "error">("idle");
  const [llamacppModelName, setLlamacppModelName] = useState<string>("");
  const [llamacppError, setLlamacppError] = useState<string>("");

  // Sync Knowledge Editor form fields only when selectedKnowledgeId changes
  const prevSelectedKnowledgeIdRef = useRef<string | null>(selectedKnowledgeId);
  useEffect(() => {
    const selectionChanged = prevSelectedKnowledgeIdRef.current !== selectedKnowledgeId;
    prevSelectedKnowledgeIdRef.current = selectedKnowledgeId;
    if (!selectionChanged) {
      return;
    }

    if (selectedKnowledgeId && selectedKnowledgeId !== "new") {
      const item = knowledge.find((k) => k.id === selectedKnowledgeId);
      if (item) {
        setKhSubject(item.subject);
        setKhDescription(item.description);
        setKhContent(item.content);
        setKhTags(item.tags?.join(", ") || "");
        return;
      }
    }
    setKhSubject("");
    setKhDescription("");
    setKhContent("");
    setKhTags("");
  }, [selectedKnowledgeId, knowledge]);

  // HITL Tool Approval Gate
  const [pendingToolApproval, setPendingToolApproval] = useState<PendingToolApproval | null>(null);
  const toolApprovalResolverRef = useRef<((decision: "once" | "session" | "deny") => void) | null>(null);
  const sessionApprovedToolsRef = useRef<boolean>(false);

  const requestToolApproval = useCallback(
    async (
      toolName: string,
      origin: ToolOriginCategory,
      riskLevel: "elevated" | "high",
      description: string,
      args: Record<string, any>
    ): Promise<boolean> => {
      if (appSettings.requireToolApproval === false || sessionApprovedToolsRef.current) {
        return true;
      }
      return new Promise<boolean>((resolve) => {
        toolApprovalResolverRef.current = (decision) => {
          setPendingToolApproval(null);
          toolApprovalResolverRef.current = null;
          if (decision === "session") {
            sessionApprovedToolsRef.current = true;
            resolve(true);
          } else if (decision === "once") {
            resolve(true);
          } else {
            resolve(false);
          }
        };
        setPendingToolApproval({
          id: `tool-auth-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          toolName,
          origin,
          riskLevel,
          description,
          args,
        });
      });
    },
    [appSettings.requireToolApproval]
  );

  // Derived sidebar lists + virtualizer
  const searchSessionResults = useMemo(() => {
    if (!sidebarSearchQuery.trim()) return [];
    const lowerQuery = sidebarSearchQuery.toLowerCase();
    return sessions
      .filter((s) => {
        if (activeProjectId && s.projectId !== activeProjectId) return false;
        if (Boolean(s.isArchived) !== showArchived) return false;
        if (s.title.toLowerCase().includes(lowerQuery)) return true;
        if (s.tags?.some((tag) => tag.toLowerCase().includes(lowerQuery))) return true;
        const firstUserMsg = s.messages.find((m) => m.role === "user");
        return Boolean(firstUserMsg?.content.toLowerCase().includes(lowerQuery));
      })
      .sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
  }, [sessions, sidebarSearchQuery, showArchived, activeProjectId]);

  const uncategorizedSessions = useMemo(() => {
    return sessions
      .filter(
        (s) =>
          (!s.folderId || folders.length === 0) &&
          !!s.isArchived === showArchived &&
          (!activeProjectId || s.projectId === activeProjectId)
      )
      .sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
  }, [sessions, folders.length, showArchived, activeProjectId]);

  const unlockArtifacts = useCallback(() => {
    setExplicitArtifactsUnlocked(true);
  }, []);

  const unlockLab = useCallback(() => {
    setExplicitLabUnlocked(true);
  }, []);

  const handleSessionReset = useCallback(() => {
    setExplicitArtifactsUnlocked(false);
    setExplicitLabUnlocked(false);
    setHasWorkspaceFiles(false);
    setHasActiveServerUrl(false);
    setRequestedArtifact(null);
    setRightSidebarTab("session");
  }, []);

  const handleOpenExecutableFunctions = useCallback(() => {
    setSettingsSearchQuery("");
    setSettingsInitialSection("integrations");
    setIsSettingsOpen(true);
    window.dispatchEvent(
      new CustomEvent("workspace-scroll-settings-section", {
        detail: { sectionId: "integrations" },
      })
    );
  }, []);

  useEffect(() => {
    const handleWorkspaceFilesUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ action?: string }>).detail;
      if (detail?.action === "write" || detail?.action === "import") {
        setHasWorkspaceFiles(true);
      } else if (detail?.action === "delete" || detail?.action === "mkdir") {
        setHasWorkspaceFiles(getWasmShell().hasCustomFiles());
      }
    };
    window.addEventListener("workspace-files-updated", handleWorkspaceFilesUpdated);
    return () =>
      window.removeEventListener("workspace-files-updated", handleWorkspaceFilesUpdated);
  }, []);

  // Shell Hook (scroll tracking, sidebars, debounced params, attachments, hotkeys)
  const shell = useWorkspaceShell({
    sessions,
    setSessions,
    currentSessionId,
    currentSessionIdRef,
    isNearBottomRef,
    messages,
    params,
    setParams,
    profiles,
    setProfiles,
    newProfileName,
    setNewProfileName,
    setIsSaveProfileOpen,
    stopSequenceInput,
    setStopSequenceInput,
    appSettings,
    setInput,
    setAttachedFiles,
    setPendingPasteText,
    textareaRef,
    draftContentRef,
    titleInput,
    setTitleInput,
    setIsEditingTitle,
    onOpenArtifactInDrawer: (target) =>
      setRequestedArtifact({
        code: target.code,
        language: target.language,
        title: target.title,
        identifier: target.identifier,
        nonce: Date.now() + Math.random(),
      }),
    setDiffReviewState,
    setOpenCommand,
    setIsSemanticMapOpen,
    setIsKnowledgeHubOpen,
    setIsBenchmarking,
    isBenchmarking,
    rightSidebarTab,
    setRightSidebarTab,
    labSubTab,
    setLabSubTab,
    onUnlockArtifacts: unlockArtifacts,
    onUnlockLab: unlockLab,
    setIsMathModeOpen,
    setMathModeInitialExpr,
  });

  const sessionVirtualizer = useVirtualizer({
    count: uncategorizedSessions.length,
    getScrollElement: () => shell.sessionListRef.current,
    estimateSize: () => 40,
    overscan: 5,
  });

  // Persistence, Sync & Collab Presence Hook
  const persistence = useWorkspacePersistence({
    sessions,
    setSessions,
    setFolders,
    projects,
    setProjects,
    knowledge,
    setKnowledge,
    profiles,
    setProfiles,
    activeProjectId,
    currentSessionId,
    setCurrentSessionId,
    activeSessionIdRef,
    currentSessionIdRef,
    isNearBottomRef,
    isGenerating,
    isGeneratingRef,
    messages,
    setMessages,
    draftContent,
    setDraftContent,
    params,
    setParams,
    appSettings,
    isBenchmarking,
    setIsBenchmarking,
    isAgenticMode,
    setIsAgenticMode,
    benchmarkCompetitors,
    setBenchmarkCompetitors,
    benchmarkResults,
    setBenchmarkResults,
    setIsEditingTitle,
    onSessionReset: handleSessionReset,
  });

  // Domain CRUD Hook
  const {
    customSlashCommands,
    addCustomSlashCommand,
    removeCustomSlashCommand,
    branchFromBenchmark,
    branchAllFromBenchmark,
    generateChatTitle,
    retitleSession,
    deleteSession,
    toggleArchiveSession,
    togglePinSession,
    mergeSessionToParent,
    toggleSessionTag,
    openCreateProjectModal,
    openEditProjectModal,
    handleSaveProject,
    handleDeleteProject,
    handleExportProject,
    handleImportProject,
    exportKnowledgeBase,
    saveKnowledgeItem,
    handleImportKnowledge,
    forkSession,
    captureKnowledge,
    handleImportWebPageContent,
    createFolder,
    downloadFolder,
    downloadFolderAsZip,
    handleBulkExport,
    renameFolder,
    renameSession,
    deleteFolder,
    moveSessionToFolder,
    handleDragStart,
    handleDragOver,
    handleDropOnFolder,
    toggleSessionSelection,
  } = useWorkspaceCrud({
    sessions,
    setSessions,
    folders,
    setFolders,
    projects,
    setProjects,
    knowledge,
    setKnowledge,
    currentSessionId,
    setCurrentSessionId,
    activeSessionIdRef,
    activeProjectId,
    setActiveProjectId,
    messages,
    setMessages,
    params,
    setParams,
    appSettings,
    showArchived,
    setIsBenchmarking,
    loadSession: persistence.loadSession,
    createNewSession: persistence.createNewSession,
    broadcastSyncSignal: persistence.broadcastSyncSignal,
    editingProject,
    setEditingProject,
    projectName,
    setProjectName,
    projectDescription,
    setProjectDescription,
    projectColor,
    setProjectColor,
    projectSystemPrompt,
    setProjectSystemPrompt,
    setIsProjectDialogOpen,
    selectedKnowledgeId,
    setSelectedKnowledgeId,
    khSubject,
    khDescription,
    khContent,
    khTags,
    selectedSessionIds,
    setSelectedSessionIds,
    setIsBulkSelectMode,
    setSessionRenameId,
    setFolderRenameId,
  });

  const handleLoadSession = useCallback(
    (session: db.ChatSession) => {
      setIsMathModeOpen(false);
      persistence.loadSession(session);
    },
    [persistence.loadSession]
  );

  const handleStartNewChat = useCallback(() => {
    setIsMathModeOpen(false);
    persistence.createNewSession();
    setWelcomeSeed((prev) => prev + 1);
  }, [persistence.createNewSession]);

  const saveCurrentSession = useCallback(
    (
      newMessages: Message[],
      extBenchmarkResults?: Record<string, any>,
      extDraftContent?: string
    ) =>
      persistence.persistSessionSnapshot(
        newMessages,
        generateChatTitle,
        extBenchmarkResults,
        extDraftContent
      ),
    [persistence.persistSessionSnapshot, generateChatTitle]
  );

  // Ref bridge between useChatStream and useSlashCommands
  const handleSlashCommandRef = useRef<(cmdText: string) => boolean>(() => false);

  const chatStream = useChatStream({
    messages,
    setMessages,
    input,
    setInput,
    attachedFiles,
    setAttachedFiles,
    promptQueue,
    setPromptQueue,
    isGenerating,
    setIsGenerating,
    isRefactoring,
    setIsRefactoring,
    setDraftContent,
    draftContent,
    params,
    isComparisonMode,
    compareModelId,
    isAgenticMode,
    isBenchmarking,
    benchmarkCompetitors,
    setBenchmarkResults,
    knowledge,
    setKnowledge,
    projects,
    activeProjectId,
    sessions,
    setSessions,
    currentSessionId,
    setCurrentSessionId,
    activeSessionIdRef,
    isNearBottomRef,
    forceReasoning,
    appSettings,
    setRegeneratePopupIndex,
    setIsRegenerateDialogOpen,
    requestToolApproval,
    saveCurrentSession,
    broadcastActivity: persistence.broadcastActivity,
    handleSlashCommandRef,
  });

  const slash = useSlashCommands({
    input,
    setInput,
    setAttachedFiles,
    setSlashMenuIndex,
    textareaRef,
    customSlashCommands,
    appSettings,
    setAppSettings,
    messages,
    setMessages,
    params,
    sessions,
    setSessions,
    currentSessionId,
    setCurrentSessionId,
    activeSessionIdRef,
    projects,
    activeProjectId,
    setActiveProjectId,
    draftContent,
    projectImportInputRef,
    saveCurrentSession,
    handleGenerateDraft: chatStream.handleGenerateDraft,
    handleCompactContext: chatStream.handleCompactContext,
    generateResponse: chatStream.generateResponse,
    retitleSession,
    createNewSession: handleStartNewChat,
    openCreateProjectModal,
    handleExportProject,
    openRightPanel: shell.openRightPanel,
    enterBenchmarkMode: shell.enterBenchmarkMode,
    exitBenchmarkMode: shell.exitBenchmarkMode,
    unlockArtifacts,
    unlockLab,
    isBenchmarking,
    setMathComposerOpen,
    setIsSemanticMapOpen,
    setIsKnowledgeHubOpen,
    setOpenCommand,
    setIsSettingsOpen,
    setIsBranchTreeOpen,
    setIsOpenSourceInterfacesOpen,
    setDiffReviewState,
    setSelectedTraceMessage,
    setSelectedTraceTurn,
  });

  handleSlashCommandRef.current = slash.handleSlashCommand;

  // Draft & inline note callbacks
  const handleDraftChange = useCallback(
    (newContent: string) => {
      setDraftContent(newContent);
      saveCurrentSession(messages, undefined, newContent);
    },
    [messages, saveCurrentSession]
  );

  const handleAddNote = useCallback(
    (index: number, text: string) => {
      setMessages((prev) => {
        const newMessages = [...prev];
        const note = { id: crypto.randomUUID(), text, createdAt: Date.now() };
        newMessages[index] = {
          ...newMessages[index],
          notes: [...(newMessages[index].notes || []), note],
        };
        saveCurrentSession(newMessages);
        return newMessages;
      });
    },
    [saveCurrentSession]
  );

  const handleDeleteNote = useCallback(
    (index: number, noteId: string) => {
      setMessages((prev) => {
        const newMessages = [...prev];
        if (newMessages[index].notes) {
          newMessages[index] = {
            ...newMessages[index],
            notes: newMessages[index].notes!.filter((n) => n.id !== noteId),
          };
          saveCurrentSession(newMessages);
        }
        return newMessages;
      });
    },
    [saveCurrentSession]
  );

  // Stable action refs for memoized MessageBubble rows
  const messageActionsRef = useRef({
    handleRerun: chatStream.handleRerun,
    forkSession,
    captureKnowledge,
    handleEditSubmit: chatStream.handleEditSubmit,
    handleAddNote,
    handleDeleteNote,
    downloadAttachment: shell.downloadAttachment,
    draftContent,
  });
  messageActionsRef.current = {
    handleRerun: chatStream.handleRerun,
    forkSession,
    captureKnowledge,
    handleEditSubmit: chatStream.handleEditSubmit,
    handleAddNote,
    handleDeleteNote,
    downloadAttachment: shell.downloadAttachment,
    draftContent,
  };

  const stableHandleRerun = useCallback((index: number) => {
    messageActionsRef.current.handleRerun(index);
  }, []);
  const stableForkSession = useCallback((index: number) => {
    messageActionsRef.current.forkSession(index);
  }, []);
  const stableCaptureKnowledge = useCallback((index: number) => {
    messageActionsRef.current.captureKnowledge(index);
  }, []);
  const stableHandleEditSubmit = useCallback(
    (index: number, newContent: string, isCheckboxToggle?: boolean) => {
      messageActionsRef.current.handleEditSubmit(index, newContent, isCheckboxToggle);
    },
    []
  );
  const stableHandleAddNote = useCallback((index: number, text: string) => {
    messageActionsRef.current.handleAddNote(index, text);
  }, []);
  const stableHandleDeleteNote = useCallback((index: number, noteId: string) => {
    messageActionsRef.current.handleDeleteNote(index, noteId);
  }, []);
  const stableDownloadAttachment = useCallback(
    (file: { mimeType: string; data: string; name: string }) => {
      messageActionsRef.current.downloadAttachment(file);
    },
    []
  );

  const handleOpenArtifact = useCallback(
    (code: string, language: string, meta?: { title?: string; identifier?: string }) => {
      shell.openRightPanel("doc");
      setRequestedArtifact({
        code,
        language,
        title: meta?.title,
        identifier: meta?.identifier,
        nonce: Date.now() + Math.random(),
      });
    },
    [shell.openRightPanel]
  );

  const handleSendArtifactCommentsToChat = useCallback((prompt: string) => {
    setInput(prompt);
    toast.success("Artifact review comments loaded into chat composer");
    if (composerFocusTimerRef.current) clearTimeout(composerFocusTimerRef.current);
    composerFocusTimerRef.current = setTimeout(() => {
      composerFocusTimerRef.current = null;
      textareaRef.current?.focus();
    }, 50);
  }, []);

  const handleInsertRawText = useCallback((text: string) => {
    setInput((prev) => (prev ? prev + "\n" + text : text));
    toast.success("Inserted content as raw text in composer!");
    if (composerFocusTimerRef.current) clearTimeout(composerFocusTimerRef.current);
    composerFocusTimerRef.current = setTimeout(() => {
      composerFocusTimerRef.current = null;
      textareaRef.current?.focus();
    }, 50);
  }, []);

  const handleSynthesizeBeam = useCallback((compareMsg: Message) => {
    const cleanA = compareMsg.content.replace(/<think>[\s\S]*?(?:<\/think>|$)/, "").trim();
    const cleanB = (compareMsg.contentCompare || "").replace(/<think>[\s\S]*?(?:<\/think>|$)/, "").trim();
    const modelAName = getModelDisplayName(compareMsg.modelMetadata?.model, "Model A");
    const modelBName = getModelDisplayName(compareMsg.compareModel, "Model B");

    const synthPrompt = `Synthesize the following 2 independent model responses for our previous query into an optimal, production-grade output that reconciles discrepancies, resolves omissions, and blends the strongest insights of both models:\n\n### Response A (${modelAName}):\n${cleanA}\n\n### Response B (${modelBName}):\n${cleanB}\n\nProvide the unified consensus output:`;

    setInput(synthPrompt);
    if (composerFocusTimerRef.current) clearTimeout(composerFocusTimerRef.current);
    composerFocusTimerRef.current = setTimeout(() => {
      composerFocusTimerRef.current = null;
      textareaRef.current?.focus();
    }, 50);
    toast.success("Loaded Multi-Model Beam Consensus prompt into composer!");
  }, []);

  const handleOpenTrace = useCallback((m: Message, turn: number) => {
    setSelectedTraceMessage(m);
    setSelectedTraceTurn(turn);
  }, []);

  const handleOpenDiff = useCallback((code: string, language?: string) => {
    setDiffReviewState({
      isOpen: true,
      oldCode: messageActionsRef.current.draftContent || "// Empty active document draft\n",
      newCode: code,
      title: `Review ${language ? language.toUpperCase() + " " : ""}Changes against Draft`,
    });
  }, []);

  const handleSelectStarter = useCallback((starterPrompt: string) => {
    setInput(starterPrompt);
    if (composerFocusTimerRef.current) clearTimeout(composerFocusTimerRef.current);
    composerFocusTimerRef.current = setTimeout(() => {
      composerFocusTimerRef.current = null;
      textareaRef.current?.focus();
    }, 0);
  }, []);

  const handleSendToTutorChat = useCallback(
    (prompt: string) => {
      const trimmed = prompt.trim();
      if (!trimmed) return;
      setIsMathModeOpen(false);
      setIsBenchmarking(false);
      if (isGeneratingRef.current) {
        setPromptQueue((prev) => [...prev, { content: trimmed, files: [] }]);
        toast.info("Queued math tutor prompt behind the active response.");
        return;
      }
      persistence.createNewSession();
      const userMessage: Message = {
        id: crypto.randomUUID(),
        role: "user",
        content: trimmed,
        timestamp: Date.now(),
      };
      const nextMessages = [userMessage];
      setMessages(nextMessages);
      void saveCurrentSession(nextMessages);
      void chatStream.generateResponse(nextMessages);
    },
    [persistence.createNewSession, saveCurrentSession, chatStream.generateResponse]
  );

  const chatComposerSharedProps = useMemo(
    () => ({
      isGenerating,
      messages,
      input,
      setInput,
      pendingPasteText,
      setPendingPasteText,
      attachedFiles,
      setAttachedFiles,
      removeAttachedFile: shell.removeAttachedFile,
      fileInputRef: shell.fileInputRef,
      textareaRef,
      handleFileUpload: shell.handleFileUpload,
      handlePaste: shell.handlePaste,
      handlePasteRaw: shell.handlePasteRaw,
      addPastedContentAsAttachment: shell.addPastedContentAsAttachment,
      handleAttachSession: shell.handleAttachSession,
      attachChatSearchQuery,
      setAttachChatSearchQuery,
      mentionSearch,
      setMentionSearch,
      knowledge,
      draftContent,
      projects,
      activeProjectId,
      sessions,
      currentSessionId,
      filteredCommands: slash.filteredCommands,
      slashMenuIndex,
      setSlashMenuIndex,
      selectSlashCommand: slash.selectSlashCommand,
      mathComposerOpen,
      setMathComposerOpen,
      promptionsOpen,
      setPromptionsOpen,
      promptDomain,
      params,
      handleParamChange: shell.handleParamChange,
      appSettings,
      broadcastActivity: persistence.broadcastActivity,
      historyNavIndex,
      setHistoryNavIndex,
      unsentDraft,
      setUnsentDraft,
      unsentDraftFiles,
      setUnsentDraftFiles,
      getUniquePromptsHistory: shell.getUniquePromptsHistory,
      handleSend: chatStream.handleSend,
      stopGeneration: chatStream.stopGeneration,
      isCompactingContext: chatStream.isCompactingContext,
      handleCompactContext: chatStream.handleCompactContext,
      indexedChunkCount: vectorIndex.getCount(),
      promptQueue,
      setPromptQueue,
      onOpenKnowledgeHub: () => setIsKnowledgeHubOpen(true),
    }),
    [
      isGenerating,
      messages,
      input,
      pendingPasteText,
      attachedFiles,
      shell.removeAttachedFile,
      shell.fileInputRef,
      shell.handleFileUpload,
      shell.handlePaste,
      shell.handlePasteRaw,
      shell.addPastedContentAsAttachment,
      shell.handleAttachSession,
      attachChatSearchQuery,
      mentionSearch,
      knowledge,
      draftContent,
      projects,
      activeProjectId,
      sessions,
      currentSessionId,
      slash.filteredCommands,
      slashMenuIndex,
      slash.selectSlashCommand,
      mathComposerOpen,
      promptionsOpen,
      promptDomain,
      params,
      shell.handleParamChange,
      appSettings,
      persistence.broadcastActivity,
      historyNavIndex,
      unsentDraft,
      unsentDraftFiles,
      shell.getUniquePromptsHistory,
      chatStream.handleSend,
      chatStream.stopGeneration,
      chatStream.isCompactingContext,
      chatStream.handleCompactContext,
      knowledge.length,
      sessions.length,
      promptQueue,
    ]
  );

  // Derived active session metadata for banners & progressive right-drawer disclosure
  const activeSession = useMemo(
    () => (currentSessionId ? sessions.find((s) => s.id === currentSessionId) : undefined),
    [currentSessionId, sessions]
  );
  const extractedArtifactCount = useMemo(
    () => extractChatArtifacts(messages, draftContent).length,
    [messages, draftContent]
  );
  const tabVisibility = useMemo(
    () =>
      computeRightPanelTabVisibility({
        extractedArtifactCount,
        draftContent,
        explicitArtifactsUnlocked,
        isAgenticMode,
        sessionIsAgentic: activeSession?.isAgentic,
        messages,
        hasWorkspaceFiles,
        hasActiveServerUrl,
        explicitLabUnlocked,
      }),
    [
      extractedArtifactCount,
      draftContent,
      explicitArtifactsUnlocked,
      isAgenticMode,
      activeSession?.isAgentic,
      messages,
      hasWorkspaceFiles,
      hasActiveServerUrl,
      explicitLabUnlocked,
    ]
  );

  useEffect(() => {
    const safeTab = resolveVisibleRightTab(rightSidebarTab, tabVisibility);
    if (safeTab !== rightSidebarTab) {
      setRightSidebarTab(safeTab);
    }
  }, [rightSidebarTab, tabVisibility]);

  const childBranchCount = useMemo(() => {
    if (!currentSessionId || activeSession?.forkOrigin) return 0;
    return sessions.filter((s) => s.forkOrigin?.parentId === currentSessionId).length;
  }, [currentSessionId, activeSession?.forkOrigin, sessions]);

  return (
    <div className="flex h-screen w-screen bg-background overflow-hidden font-sans text-foreground relative print:h-auto print:w-auto print:overflow-visible">
      <TooltipProvider>
        <div
          id="app-layout"
          className="flex w-full h-full overflow-hidden print:h-auto print:overflow-visible"
        >
          {/* Left Navigation Container */}
          <WorkspaceSidebar
            leftSidebarOpen={shell.leftSidebarOpen}
            leftSidebarWidth={shell.leftSidebarWidth}
            isDraggingLeftSidebar={shell.isDraggingLeftSidebar}
            toggleLeftSidebar={shell.toggleLeftSidebar}
            startResizingLeft={shell.startResizingLeft}
            isBenchmarking={isBenchmarking}
            isMathModeOpen={isMathModeOpen}
            isSemanticMapOpen={isSemanticMapOpen}
            isKnowledgeHubOpen={isKnowledgeHubOpen}
            openCommand={openCommand}
            setIsBenchmarking={setIsBenchmarking}
            setIsMathModeOpen={setIsMathModeOpen}
            setIsAgenticMode={setIsAgenticMode}
            setIsSemanticMapOpen={setIsSemanticMapOpen}
            setIsKnowledgeHubOpen={setIsKnowledgeHubOpen}
            setOpenCommand={setOpenCommand}
            toggleCommandSearch={shell.toggleCommandSearch}
            toggleSemanticMap={shell.toggleSemanticMap}
            toggleKnowledgeHub={shell.toggleKnowledgeHub}
            toggleMathMode={shell.toggleMathMode}
            enterBenchmarkMode={shell.enterBenchmarkMode}
            exitBenchmarkMode={shell.exitBenchmarkMode}
            setIsSettingsOpen={setIsSettingsOpen}
            setIsBranchTreeOpen={setIsBranchTreeOpen}
            sessions={sessions}
            setSessions={setSessions}
            folders={folders}
            projects={projects}
            activeProjectId={activeProjectId}
            setActiveProjectId={setActiveProjectId}
            currentSessionId={currentSessionId}
            setCurrentSessionId={setCurrentSessionId}
            activeSessionIdRef={activeSessionIdRef}
            setMessages={setMessages}
            showArchived={showArchived}
            setShowArchived={setShowArchived}
            sidebarSearchQuery={sidebarSearchQuery}
            setSidebarSearchQuery={setSidebarSearchQuery}
            isBulkSelectMode={isBulkSelectMode}
            setIsBulkSelectMode={setIsBulkSelectMode}
            selectedSessionIds={selectedSessionIds}
            setSelectedSessionIds={setSelectedSessionIds}
            toggleSessionSelection={toggleSessionSelection}
            activeDropdownId={activeDropdownId}
            setActiveDropdownId={setActiveDropdownId}
            sessionRenameId={sessionRenameId}
            setSessionRenameId={setSessionRenameId}
            sessionRenameInput={sessionRenameInput}
            setSessionRenameInput={setSessionRenameInput}
            folderRenameId={folderRenameId}
            setFolderRenameId={setFolderRenameId}
            folderRenameInput={folderRenameInput}
            setFolderRenameInput={setFolderRenameInput}
            searchSessionResults={searchSessionResults}
            uncategorizedSessions={uncategorizedSessions}
            sessionVirtualizer={sessionVirtualizer}
            sessionListRef={shell.sessionListRef}
            projectImportInputRef={projectImportInputRef}
            createNewSession={handleStartNewChat}
            loadSession={handleLoadSession}
            openCreateProjectModal={openCreateProjectModal}
            openEditProjectModal={openEditProjectModal}
            handleExportProject={handleExportProject}
            handleImportProject={handleImportProject}
            handleBulkExport={handleBulkExport}
            handleDragStart={handleDragStart}
            handleDragOver={handleDragOver}
            handleDropOnFolder={handleDropOnFolder}
            togglePinSession={togglePinSession}
            renameSession={renameSession}
            retitleSession={retitleSession}
            toggleArchiveSession={toggleArchiveSession}
            mergeSessionToParent={mergeSessionToParent}
            toggleSessionTag={toggleSessionTag}
            branchAllFromBenchmark={branchAllFromBenchmark}
            deleteSession={deleteSession}
            createFolder={createFolder}
            renameFolder={renameFolder}
            downloadFolderAsZip={downloadFolderAsZip}
            downloadFolder={downloadFolder}
            deleteFolder={deleteFolder}
          />

          {/* Main Content Area */}
          <div className="flex-1 flex flex-col h-full min-w-0 relative z-10">
            <div className="flex w-full h-full">
              {isMathModeOpen ? (
                <Suspense fallback={<LazyPanelFallback label="Loading Math Workbench..." />}>
                  <MathModeView
                    appSettings={appSettings}
                    setAppSettings={setAppSettings}
                    onExitToChat={() => setIsMathModeOpen(false)}
                    onSendToTutorChat={handleSendToTutorChat}
                    initialExpression={mathModeInitialExpr}
                    onConsumeInitialExpression={() => setMathModeInitialExpr(null)}
                  />
                </Suspense>
              ) : (
                <div className="flex-1 flex flex-col h-full relative min-w-0 bg-background">
                  {/* Header */}
                  <WorkspaceHeader
                    isBenchmarking={isBenchmarking}
                    setIsBenchmarking={setIsBenchmarking}
                    sessions={sessions}
                    loadSession={handleLoadSession}
                    createNewSession={handleStartNewChat}
                  currentSessionId={currentSessionId}
                  isEditingTitle={isEditingTitle}
                  setIsEditingTitle={setIsEditingTitle}
                  titleInput={titleInput}
                  setTitleInput={setTitleInput}
                  saveTitleEdit={shell.saveTitleEdit}
                  startEditingTitle={shell.startEditingTitle}
                  messages={messages}
                  params={params}
                  handleParamChange={shell.handleParamChange}
                  retitleSession={retitleSession}
                  setIsSettingsOpen={setIsSettingsOpen}
                  showExportMore={showExportMore}
                  setShowExportMore={setShowExportMore}
                  copyToClipboard={shell.copyToClipboard}
                  appSettings={appSettings}
                  isCollabConnected={persistence.isCollabConnected}
                  collabPeers={persistence.collabPeers}
                  collabIdentity={persistence.collabIdentity}
                  activeProjectId={activeProjectId}
                  projects={projects}
                  peerCollabActivity={persistence.peerCollabActivity}
                  isEditingPeerName={isEditingPeerName}
                  setIsEditingPeerName={setIsEditingPeerName}
                  collabNameInput={collabNameInput}
                  setCollabNameInput={setCollabNameInput}
                  onUpdatePeerName={setPeerName}
                  rightSidebarOpen={shell.rightSidebarOpen}
                  toggleRightSidebar={shell.toggleRightSidebar}
                  onPreloadRightPanel={preloadRightControlPanel}
                />

                {/* Chat Area Wrapper */}
                <div className="flex-1 flex flex-col min-h-0 relative">
                  <div
                    className={cn(
                      "flex-1 overflow-y-auto pl-4 pr-2 sm:pl-6 sm:pr-4 lg:pl-8 lg:pr-6 bg-background relative print:h-auto print:overflow-visible print:px-0 scrollbar-custom",
                      messages.length === 0 ? "flex flex-col items-center p-0" : "mr-[32px] sm:mr-[36px]"
                    )}
                    ref={shell.scrollRef}
                    onScroll={shell.handleChatScroll}
                  >
                    <div
                      className={cn(
                        "w-full max-w-4xl mx-auto",
                        messages.length > 0 ? "pt-5 pb-16 sm:pt-6 lg:pt-8" : "flex-1 flex flex-col min-h-full"
                      )}
                    >
                      {activeSession?.isTemporary && (
                        <div className="mb-5 px-3.5 py-2.5 rounded-xl bg-amber-500/5 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs flex items-center justify-between gap-4 animate-in slide-in-from-top duration-200">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <EyeOff className="w-4 h-4 text-amber-500 shrink-0" />
                            <div className="text-left font-sans truncate">
                              <span className="font-semibold">Temporary Chat: </span>
                              <span className="text-muted-foreground">
                                Not persisted in workspace history unless saved.
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={persistence.handleSaveTemporarySession}
                            className="shrink-0 bg-amber-500 hover:bg-amber-600 text-white dark:bg-amber-500/20 dark:hover:bg-amber-500/30 dark:text-amber-300 font-semibold py-1 px-2.5 rounded-lg transition-colors cursor-pointer text-[11px]"
                          >
                            Save Chat
                          </button>
                        </div>
                      )}

                      {activeSession?.forkOrigin && (
                        <div className="mb-5 px-3.5 py-2 bg-muted/20 border border-border/50 rounded-xl flex items-center justify-between gap-3 text-xs text-muted-foreground select-none">
                          <div className="flex items-center gap-2 min-w-0">
                            <GitFork className="w-3.5 h-3.5 text-primary shrink-0" />
                            <span className="truncate">
                              Branched from{" "}
                              <span className="font-semibold text-foreground">
                                {activeSession.forkOrigin.parentTitle}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] text-primary ml-1.5">
                                · Turn #{(activeSession.forkOrigin.turnIndex ?? 0) + 1}
                              </span>
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              className="h-6 text-[11px] gap-1 text-primary hover:bg-primary/10 font-medium cursor-pointer"
                              onClick={() => setIsBranchTreeOpen(true)}
                              title="Open visual conversation branching tree"
                            >
                              <GitBranch className="w-3.5 h-3.5" />
                              Branch Tree
                            </Button>
                            {sessions.some((s) => s.id === activeSession.forkOrigin?.parentId) && (
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                className="h-6 text-[11px] gap-1 text-purple-600 dark:text-purple-400 border-purple-500/25 hover:bg-purple-500/10 font-medium cursor-pointer"
                                onClick={() => currentSessionId && mergeSessionToParent(currentSessionId)}
                                title="Merge new messages back into parent conversation timeline"
                              >
                                <GitMerge className="w-3.5 h-3.5" />
                                Merge Back
                              </Button>
                            )}
                          </div>
                        </div>
                      )}

                      {childBranchCount > 0 && (
                        <div className="mb-5 px-3.5 py-2 bg-muted/20 border border-border/50 rounded-xl flex items-center justify-between gap-3 text-xs text-muted-foreground select-none">
                          <div className="flex items-center gap-2 min-w-0">
                            <GitBranch className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <span className="truncate tabular-nums">
                              This conversation has{" "}
                              <span className="font-semibold text-foreground">{childBranchCount}</span>{" "}
                              divergent branch{childBranchCount === 1 ? "" : "es"}.
                            </span>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            className="h-6 text-[11px] gap-1 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 font-medium cursor-pointer shrink-0"
                            onClick={() => setIsBranchTreeOpen(true)}
                          >
                            <GitBranch className="w-3.5 h-3.5" />
                            Explore Branches
                          </Button>
                        </div>
                      )}

                      {messages.length === 0 && (
                        <WorkspaceWelcomeSurface
                          isBenchmarking={isBenchmarking}
                          simpleMode={!!appSettings.simplePlugAndPlayMode}
                          welcomeSeed={welcomeSeed}
                          greetingStyle={appSettings.welcomeGreetingStyle}
                          displayName={appSettings.welcomeDisplayName}
                          hideStarters={
                            input.trim().length > 0 ||
                            attachedFiles.length > 0 ||
                            mathComposerOpen
                          }
                          activeProjectName={
                            activeProjectId
                              ? projects.find((p) => p.id === activeProjectId)?.name
                              : undefined
                          }
                          activeModelName={getModelDisplayName(params.model)}
                          indexedChunkCount={vectorIndex.getCount()}
                          onSelectStarter={handleSelectStarter}
                          composerSlot={<ChatComposer isCentered={true} {...chatComposerSharedProps} />}
                        />
                      )}

                      <div className="w-full">
                        {messages.map((msg, idx) => {
                          const isStreamingLast = isGenerating && idx === messages.length - 1;
                          return (
                            <div
                              key={msg.id || idx}
                              id={`msg-${msg.id || idx}`}
                              className={cn(
                                "scroll-mt-16 transition-colors duration-200 rounded-2xl",
                                !isStreamingLast && "msg-settled-visibility"
                              )}
                            >
                              <MessageBubble
                                msg={msg}
                                idx={idx}
                                isGenerating={isGenerating}
                                copyToClipboard={shell.copyToClipboard}
                                handleRerun={stableHandleRerun}
                                setForceReasoning={setForceReasoning}
                                onFork={stableForkSession}
                                onCapture={stableCaptureKnowledge}
                                onEditSubmit={stableHandleEditSubmit}
                                onOpenArtifact={handleOpenArtifact}
                                onAddNote={stableHandleAddNote}
                                onDeleteNote={stableHandleDeleteNote}
                                showNotes={appSettings.enableInlineNotes}
                                attachmentStyle={appSettings.attachmentStyle || "card"}
                                downloadAttachment={stableDownloadAttachment}
                                onInsertRawText={handleInsertRawText}
                                onSynthesizeBeam={handleSynthesizeBeam}
                                onOpenTrace={handleOpenTrace}
                                onOpenDiff={handleOpenDiff}
                              />
                            </div>
                          );
                        })}
                      </div>

                      {messages.length > 0 &&
                        isBenchmarking &&
                        Object.keys(benchmarkResults).length > 0 && (
                          <Suspense fallback={<LazyPanelFallback label="Loading Benchmark Matrix..." />}>
                            <BenchmarkLabView
                              competitors={benchmarkCompetitors}
                              results={benchmarkResults}
                              isGenerating={isGenerating}
                              onExpandOutput={(title, output) =>
                                setExpandedBenchmark({ title, output })
                              }
                              onBranchToChat={branchFromBenchmark}
                              onCopyOutput={shell.copyToClipboard}
                            />
                          </Suspense>
                        )}
                    </div>
                  </div>

                  {messages.length > 0 && (
                    <WorkspaceScrollTrack
                      customThumbRef={shell.customThumbRef}
                      tickPositions={shell.tickPositions}
                      activeMessageId={shell.activeMessageId}
                      onTrackClick={shell.handleTrackClick}
                      onThumbPointerDown={shell.handleThumbPointerDown}
                    />
                  )}
                </div>

                {/* Docked Composer */}
                {messages.length > 0 && (
                  <div className="p-3 sm:p-4 border-t bg-background/95 backdrop-blur shrink-0 relative z-[99] shadow-[0_-1px_4px_rgba(0,0,0,0.03)] dark:shadow-[0_-1px_4px_rgba(0,0,0,0.2)] print:hidden">
                    <div className="max-w-4xl mx-auto">
                      <ChatComposer isCentered={false} {...chatComposerSharedProps} />
                    </div>
                  </div>
                )}
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar - Controls (Lazy loaded once opened) */}
          {shell.hasOpenedRightPanel && (
            <Suspense
              fallback={
                shell.rightSidebarOpen ? (
                  <div
                    style={{
                      width: `${
                        !isBenchmarking &&
                        rightSidebarTab === "doc" &&
                        shell.isRightPanelExpanded
                          ? Math.max(shell.rightSidebarWidth, shell.expandedRightSidebarWidth)
                          : shell.rightSidebarWidth
                      }px`,
                    }}
                    className="h-full border-l border-border/50 bg-background shrink-0 flex items-center justify-center print:hidden"
                  >
                    <LazyPanelFallback label="Loading Controls..." />
                  </div>
                ) : null
              }
            >
              <RightControlPanel
                rightSidebarOpen={shell.rightSidebarOpen}
                rightSidebarWidth={shell.rightSidebarWidth}
                isDraggingRightSidebar={shell.isDraggingRightSidebar}
                startResizing={shell.startResizing}
                toggleRightSidebar={shell.toggleRightSidebar}
                isBenchmarking={isBenchmarking}
                setIsBenchmarking={setIsBenchmarking}
                rightSidebarTab={rightSidebarTab}
                setRightSidebarTab={setRightSidebarTab}
                showArtifactsTab={tabVisibility.showArtifacts}
                showLabTab={tabVisibility.showLab}
                onOpenWorkstation={(tab) => {
                  shell.openRightPanel(tab, tab === "lab" ? labSubTab : undefined);
                }}
                onLabServerReady={() => setHasActiveServerUrl(true)}
                sessionSubTab={sessionSubTab}
                setSessionSubTab={setSessionSubTab}
                labSubTab={labSubTab}
                setLabSubTab={setLabSubTab}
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
                draftContent={draftContent}
                handleDraftChange={handleDraftChange}
                sessions={sessions}
                currentSessionId={currentSessionId}
                setInput={setInput}
                textareaRef={textareaRef}
                handleImportWebPageContent={handleImportWebPageContent}
                messages={messages}
                outlineSearchQuery={outlineSearchQuery}
                setOutlineSearchQuery={setOutlineSearchQuery}
                activeMessageId={shell.activeMessageId}
                isComparisonMode={isComparisonMode}
                setIsComparisonMode={setIsComparisonMode}
                compareModelId={compareModelId}
                setCompareModelId={setCompareModelId}
                params={params}
                setParams={setParams}
                handleParamChange={shell.handleParamChange}
                isSaveProfileOpen={isSaveProfileOpen}
                setIsSaveProfileOpen={setIsSaveProfileOpen}
                newProfileName={newProfileName}
                setNewProfileName={setNewProfileName}
                saveProfile={shell.saveProfile}
                loadProfile={shell.loadProfile}
                starPreset={shell.starPreset}
                activeProfileTab={activeProfileTab}
                setActiveProfileTab={setActiveProfileTab}
                profiles={profiles}
                setProfiles={setProfiles}
                setIsPromptLibraryOpen={setIsPromptLibraryOpen}
                setIsModelHubOpen={setIsModelHubOpen}
                copyToClipboard={shell.copyToClipboard}
                isCheckingLlamacpp={isCheckingLlamacpp}
                setIsCheckingLlamacpp={setIsCheckingLlamacpp}
                llamacppStatus={llamacppStatus}
                setLlamacppStatus={setLlamacppStatus}
                llamacppModelName={llamacppModelName}
                setLlamacppModelName={setLlamacppModelName}
                llamacppError={llamacppError}
                setLlamacppError={setLlamacppError}
                isAgenticMode={isAgenticMode}
                toggleAgenticMode={persistence.toggleAgenticMode}
                stopSequenceInput={stopSequenceInput}
                setStopSequenceInput={setStopSequenceInput}
                addStopSequence={shell.addStopSequence}
                removeStopSequence={shell.removeStopSequence}
                customApiAddons={appSettings.customApiAddons}
                onOpenExecutableFunctions={handleOpenExecutableFunctions}
                requestedArtifact={requestedArtifact}
                onSendCommentsToChat={handleSendArtifactCommentsToChat}
                isRightPanelExpanded={shell.isRightPanelExpanded}
                expandedRightSidebarWidth={shell.expandedRightSidebarWidth}
                onToggleRightPanelExpanded={shell.toggleRightPanelExpanded}
              />
            </Suspense>
          )}
        </div>

        <WorkspaceOverlays
          isRegenerateDialogOpen={isRegenerateDialogOpen}
          setIsRegenerateDialogOpen={setIsRegenerateDialogOpen}
          regenSelectedStyle={regenSelectedStyle}
          setRegenSelectedStyle={setRegenSelectedStyle}
          regeneratePopupIndex={regeneratePopupIndex}
          executeRerunWithStyle={chatStream.executeRerunWithStyle}
          isSettingsOpen={isSettingsOpen}
          setIsSettingsOpen={(open) => {
            setIsSettingsOpen(open);
            if (!open) setSettingsInitialSection(null);
          }}
          settingsInitialSection={settingsInitialSection}
          onSettingsInitialSectionHandled={() => setSettingsInitialSection(null)}
          appSettings={appSettings}
          setAppSettings={setAppSettings}
          settingsSearchQuery={settingsSearchQuery}
          setSettingsSearchQuery={setSettingsSearchQuery}
          profiles={profiles}
          setProfiles={setProfiles}
          testTitlingPrompt={testTitlingPrompt}
          setTestTitlingPrompt={setTestTitlingPrompt}
          customSlashCommands={customSlashCommands}
          newSlashCommand={newSlashCommand}
          setNewSlashCommand={setNewSlashCommand}
          newSlashLabel={newSlashLabel}
          setNewSlashLabel={setNewSlashLabel}
          newSlashDescription={newSlashDescription}
          setNewSlashDescription={setNewSlashDescription}
          newSlashPrompt={newSlashPrompt}
          setNewSlashPrompt={setNewSlashPrompt}
          addCustomSlashCommand={addCustomSlashCommand}
          removeCustomSlashCommand={removeCustomSlashCommand}
          params={params}
          handleParamChange={shell.handleParamChange}
          isAgenticMode={isAgenticMode}
          toggleAgenticMode={persistence.toggleAgenticMode}
          sessions={sessions}
          setSessions={setSessions}
          folders={folders}
          setFolders={setFolders}
          knowledge={knowledge}
          setKnowledge={setKnowledge}
          downloadFolderAsZip={downloadFolderAsZip}
          onResetSessionToolApprovals={() => {
            sessionApprovedToolsRef.current = false;
          }}
          pendingToolApproval={pendingToolApproval}
          onToolApprovalDecision={(decision) => {
            toolApprovalResolverRef.current?.(decision);
          }}
          compareSessionTarget={compareSessionTarget}
          setCompareSessionTarget={setCompareSessionTarget}
          draftContent={draftContent}
          messages={messages}
          isKnowledgeHubOpen={isKnowledgeHubOpen}
          setIsKnowledgeHubOpen={setIsKnowledgeHubOpen}
          lastKnowledgeHubToggleRef={shell.lastKnowledgeHubToggleRef}
          selectedKnowledgeId={selectedKnowledgeId}
          setSelectedKnowledgeId={setSelectedKnowledgeId}
          khSubject={khSubject}
          setKhSubject={setKhSubject}
          khDescription={khDescription}
          setKhDescription={setKhDescription}
          khContent={khContent}
          setKhContent={setKhContent}
          khTags={khTags}
          setKhTags={setKhTags}
          searchKnowledgeQuery={searchKnowledgeQuery}
          setSearchKnowledgeQuery={setSearchKnowledgeQuery}
          khSearchMode={khSearchMode}
          setKhSearchMode={setKhSearchMode}
          saveKnowledgeItem={saveKnowledgeItem}
          exportKnowledgeBase={exportKnowledgeBase}
          handleImportKnowledge={handleImportKnowledge}
          openCommand={openCommand}
          setOpenCommand={setOpenCommand}
          lastSearchToggleRef={shell.lastSearchToggleRef}
          searchPadding={searchPadding}
          setSearchPadding={setSearchPadding}
          allSlashCommands={slash.allSlashCommands}
          projects={projects}
          activeProjectId={activeProjectId}
          setActiveProjectId={setActiveProjectId}
          createNewSession={handleStartNewChat}
          setIsSemanticMapOpen={setIsSemanticMapOpen}
          setIsBranchTreeOpen={setIsBranchTreeOpen}
          enterBenchmarkMode={shell.enterBenchmarkMode}
          setIsOpenSourceInterfacesOpen={setIsOpenSourceInterfacesOpen}
          setDiffReviewState={setDiffReviewState}
          handleCompactContext={chatStream.handleCompactContext}
          setSelectedTraceMessage={setSelectedTraceMessage}
          setSelectedTraceTurn={setSelectedTraceTurn}
          openRightPanel={shell.openRightPanel}
          unlockArtifacts={unlockArtifacts}
          unlockLab={unlockLab}
          selectSlashCommand={slash.selectSlashCommand}
          openCreateProjectModal={openCreateProjectModal}
          projectImportInputRef={projectImportInputRef}
          loadSession={handleLoadSession}
          selectedTraceMessage={selectedTraceMessage}
          selectedTraceTurn={selectedTraceTurn}
          diffReviewState={diffReviewState}
          handleDraftChange={handleDraftChange}
          isSemanticMapOpen={isSemanticMapOpen}
          lastSemanticMapToggleRef={shell.lastSemanticMapToggleRef}
          isModelHubOpen={isModelHubOpen}
          setIsModelHubOpen={setIsModelHubOpen}
          modelHubActiveProvider={modelHubActiveProvider}
          setModelHubActiveProvider={setModelHubActiveProvider}
          copyToClipboard={shell.copyToClipboard}
          expandedBenchmark={expandedBenchmark}
          setExpandedBenchmark={setExpandedBenchmark}
          isPromptLibraryOpen={isPromptLibraryOpen}
          setIsPromptLibraryOpen={setIsPromptLibraryOpen}
          setInput={setInput}
          isBranchTreeOpen={isBranchTreeOpen}
          currentSessionId={currentSessionId}
          mergeSessionToParent={mergeSessionToParent}
          isOpenSourceInterfacesOpen={isOpenSourceInterfacesOpen}
          isProjectDialogOpen={isProjectDialogOpen}
          setIsProjectDialogOpen={setIsProjectDialogOpen}
          editingProject={editingProject}
          projectName={projectName}
          setProjectName={setProjectName}
          projectDescription={projectDescription}
          setProjectDescription={setProjectDescription}
          projectColor={projectColor}
          setProjectColor={setProjectColor}
          projectSystemPrompt={projectSystemPrompt}
          setProjectSystemPrompt={setProjectSystemPrompt}
          handleSaveProject={handleSaveProject}
          handleDeleteProject={handleDeleteProject}
          handleExportProject={handleExportProject}
        />
      </TooltipProvider>
    </div>
  );
}
