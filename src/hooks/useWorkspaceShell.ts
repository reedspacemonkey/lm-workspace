/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { GenerationParams, Message } from "../services/geminiService";
import type { AppSettings } from "../constants/settings";
import {
  DEFAULT_GENERATION_PARAMS,
  getModelMaxOutputTokens,
  normalizeThinkingForModel,
} from "../constants/models";
import { normalizeGenerationParams, normalizeLegacyModelId } from "../constants/settings";
import { PRESET_PROFILES } from "../constants/presets";
import * as db from "../lib/db";
import { vectorIndex } from "../lib/vectorRAG";
import { ensurePersistentStorage } from "../lib/storageManager";
import {
  buildPastedTextAttachment,
  buildSessionTranscriptAttachment,
  decodeBase64ToUint8Array,
  triggerBlobDownload,
} from "../lib/workspaceArchive";
import { collectUniqueUserPrompts } from "../lib/workspaceHelpers";
import { stripArtifactTagsForPreview } from "../lib/docWorkstation";
import { copyToClipboard as copyTextToClipboard } from "../lib/utils";
import {
  resolveExclusiveSidebarsPreferenceChange,
  resolveOpenRightPanel,
  resolveEnterBenchmarkMode,
  resolveSetLeftSidebarOpen,
  resolveSetRightSidebarOpen,
  type DrawerLayoutState,
  type LabSubTab,
  type RightSidebarTab,
} from "../lib/rightDrawerState";

export interface TickPosition {
  id: string;
  top: number;
  isUser: boolean;
  preview: string;
}

export interface UseWorkspaceShellOptions {
  sessions: db.ChatSession[];
  setSessions: React.Dispatch<React.SetStateAction<db.ChatSession[]>>;
  currentSessionId: string | null;
  currentSessionIdRef: React.MutableRefObject<string | null>;
  isNearBottomRef: React.MutableRefObject<boolean>;
  messages: Message[];
  params: GenerationParams;
  setParams: React.Dispatch<React.SetStateAction<GenerationParams>>;
  profiles: db.Profile[];
  setProfiles: React.Dispatch<React.SetStateAction<db.Profile[]>>;
  newProfileName: string;
  setNewProfileName: React.Dispatch<React.SetStateAction<string>>;
  setIsSaveProfileOpen: React.Dispatch<React.SetStateAction<boolean>>;
  stopSequenceInput: string;
  setStopSequenceInput: React.Dispatch<React.SetStateAction<string>>;
  appSettings: AppSettings;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  setAttachedFiles: React.Dispatch<
    React.SetStateAction<{ mimeType: string; data: string; name: string }[]>
  >;
  setPendingPasteText: React.Dispatch<React.SetStateAction<string | null>>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  draftContentRef: React.MutableRefObject<string>;
  titleInput: string;
  setTitleInput: React.Dispatch<React.SetStateAction<string>>;
  setIsEditingTitle: React.Dispatch<React.SetStateAction<boolean>>;
  onOpenArtifactInDrawer?: (target: {
    code: string;
    language: string;
    title?: string;
    identifier?: string;
  }) => void;
  setDiffReviewState: React.Dispatch<
    React.SetStateAction<{
      isOpen: boolean;
      oldCode: string;
      newCode: string;
      title: string;
    }>
  >;
  setOpenCommand: React.Dispatch<React.SetStateAction<boolean>>;
  setIsSemanticMapOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsKnowledgeHubOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsBenchmarking: React.Dispatch<React.SetStateAction<boolean>>;
  isBenchmarking?: boolean;
  rightSidebarTab?: RightSidebarTab;
  setRightSidebarTab?: React.Dispatch<React.SetStateAction<RightSidebarTab>>;
  labSubTab?: LabSubTab;
  setLabSubTab?: React.Dispatch<React.SetStateAction<LabSubTab>>;
  onUnlockArtifacts?: () => void;
  onUnlockLab?: () => void;
  setIsMathModeOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  setMathModeInitialExpr?: React.Dispatch<React.SetStateAction<string | null>>;
}

export function useWorkspaceShell(opts: UseWorkspaceShellOptions) {
  const {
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
    onOpenArtifactInDrawer,
    setDiffReviewState,
    setOpenCommand,
    setIsSemanticMapOpen,
    setIsKnowledgeHubOpen,
    setIsBenchmarking,
    isBenchmarking = false,
    rightSidebarTab = "session",
    setRightSidebarTab,
    labSubTab = "sandbox",
    setLabSubTab,
    onUnlockArtifacts,
    onUnlockLab,
    setIsMathModeOpen,
    setMathModeInitialExpr,
  } = opts;

  const [rightSidebarWidth, setRightSidebarWidth] = useState(350);
  const [isRightPanelExpanded, setIsRightPanelExpanded] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : 1280
  );
  const [isDraggingRightSidebar, setIsDraggingRightSidebar] = useState(false);
  const [leftSidebarWidth, setLeftSidebarWidth] = useState(280);
  const [isDraggingLeftSidebar, setIsDraggingLeftSidebar] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const expandedRightSidebarWidth = Math.max(
    460,
    Math.min(Math.round(viewportWidth * 0.54), 720)
  );

  const toggleRightPanelExpanded = useCallback(() => {
    setIsRightPanelExpanded((prev) => !prev);
  }, []);

  const [leftSidebarOpen, setLeftSidebarOpenState] = useState(true);
  const [rightSidebarOpen, setRightSidebarOpenState] = useState(
    () => !appSettings.exclusiveSidebars
  );
  const [hasOpenedRightPanel, setHasOpenedRightPanel] = useState(
    () => !appSettings.exclusiveSidebars
  );

  const leftSidebarOpenRef = useRef(leftSidebarOpen);
  leftSidebarOpenRef.current = leftSidebarOpen;
  const rightSidebarOpenRef = useRef(rightSidebarOpen);
  rightSidebarOpenRef.current = rightSidebarOpen;
  const hasOpenedRightPanelRef = useRef(hasOpenedRightPanel);
  hasOpenedRightPanelRef.current = hasOpenedRightPanel;
  const rightSidebarTabRef = useRef<RightSidebarTab>(rightSidebarTab);
  rightSidebarTabRef.current = rightSidebarTab;
  const labSubTabRef = useRef<LabSubTab>(labSubTab);
  labSubTabRef.current = labSubTab;
  const isBenchmarkingRef = useRef<boolean>(isBenchmarking);
  isBenchmarkingRef.current = isBenchmarking;

  const getDrawerLayoutSnapshot = useCallback(
    (): DrawerLayoutState => ({
      leftSidebarOpen: leftSidebarOpenRef.current,
      rightSidebarOpen: rightSidebarOpenRef.current,
      hasOpenedRightPanel: hasOpenedRightPanelRef.current,
      rightSidebarTab: rightSidebarTabRef.current,
      labSubTab: labSubTabRef.current,
      isBenchmarking: isBenchmarkingRef.current,
    }),
    []
  );

  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [tickPositions, setTickPositions] = useState<TickPosition[]>([]);

  const lastSearchToggleRef = useRef<number>(0);
  const lastSemanticMapToggleRef = useRef<number>(0);
  const lastKnowledgeHubToggleRef = useRef<number>(0);

  const scrollRef = useRef<HTMLDivElement>(null);
  const customThumbRef = useRef<HTMLDivElement>(null);
  const thumbDragRef = useRef<{
    isDragging: boolean;
    startY: number;
    startScrollTop: number;
  } | null>(null);
  const sessionListRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const debouncedParamUpdates = useRef<Record<string, any>>({});
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pasteFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      if (pasteFocusTimerRef.current) clearTimeout(pasteFocusTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (rightSidebarOpen) {
      setHasOpenedRightPanel(true);
    }
  }, [rightSidebarOpen]);

  const prevExclusiveRef = useRef(appSettings.exclusiveSidebars);
  useEffect(() => {
    const prevExclusive = prevExclusiveRef.current;
    prevExclusiveRef.current = appSettings.exclusiveSidebars;
    const next = resolveExclusiveSidebarsPreferenceChange(
      getDrawerLayoutSnapshot(),
      prevExclusive,
      appSettings.exclusiveSidebars
    );
    if (next.rightSidebarOpen !== rightSidebarOpenRef.current) {
      rightSidebarOpenRef.current = next.rightSidebarOpen;
      setRightSidebarOpenState(next.rightSidebarOpen);
    }
  }, [appSettings.exclusiveSidebars, getDrawerLayoutSnapshot]);

  const setLeftSidebarOpen = useCallback<
    React.Dispatch<React.SetStateAction<boolean>>
  >(
    (valueOrUpdater) => {
      const prev = leftSidebarOpenRef.current;
      const nextOpen =
        typeof valueOrUpdater === "function"
          ? valueOrUpdater(prev)
          : valueOrUpdater;
      const resolved = resolveSetLeftSidebarOpen(
        getDrawerLayoutSnapshot(),
        nextOpen,
        appSettings.exclusiveSidebars
      );
      leftSidebarOpenRef.current = resolved.leftSidebarOpen;
      setLeftSidebarOpenState(resolved.leftSidebarOpen);
      if (resolved.rightSidebarOpen !== rightSidebarOpenRef.current) {
        rightSidebarOpenRef.current = resolved.rightSidebarOpen;
        setRightSidebarOpenState(resolved.rightSidebarOpen);
      }
    },
    [appSettings.exclusiveSidebars, getDrawerLayoutSnapshot]
  );

  const setRightSidebarOpen = useCallback<
    React.Dispatch<React.SetStateAction<boolean>>
  >(
    (valueOrUpdater) => {
      const prev = rightSidebarOpenRef.current;
      const nextOpen =
        typeof valueOrUpdater === "function"
          ? valueOrUpdater(prev)
          : valueOrUpdater;
      const resolved = resolveSetRightSidebarOpen(
        getDrawerLayoutSnapshot(),
        nextOpen,
        appSettings.exclusiveSidebars
      );
      rightSidebarOpenRef.current = resolved.rightSidebarOpen;
      setRightSidebarOpenState(resolved.rightSidebarOpen);
      if (resolved.hasOpenedRightPanel && !hasOpenedRightPanelRef.current) {
        hasOpenedRightPanelRef.current = true;
        setHasOpenedRightPanel(true);
      }
      if (resolved.leftSidebarOpen !== leftSidebarOpenRef.current) {
        leftSidebarOpenRef.current = resolved.leftSidebarOpen;
        setLeftSidebarOpenState(resolved.leftSidebarOpen);
      }
    },
    [appSettings.exclusiveSidebars, getDrawerLayoutSnapshot]
  );

  const openLeftDrawer = useCallback(() => {
    setLeftSidebarOpen(true);
  }, [setLeftSidebarOpen]);

  const toggleLeftSidebar = useCallback(() => {
    setLeftSidebarOpen((prev) => !prev);
  }, [setLeftSidebarOpen]);

  const toggleRightSidebar = useCallback(() => {
    setRightSidebarOpen((prev) => !prev);
  }, [setRightSidebarOpen]);

  const openRightPanel = useCallback(
    (tab?: RightSidebarTab, nextLabSubTab?: LabSubTab) => {
      const resolved = resolveOpenRightPanel(
        getDrawerLayoutSnapshot(),
        appSettings.exclusiveSidebars,
        { tab, labSubTab: nextLabSubTab }
      );
      rightSidebarOpenRef.current = resolved.rightSidebarOpen;
      setRightSidebarOpenState(resolved.rightSidebarOpen);
      if (resolved.hasOpenedRightPanel && !hasOpenedRightPanelRef.current) {
        hasOpenedRightPanelRef.current = true;
        setHasOpenedRightPanel(true);
      }
      if (resolved.leftSidebarOpen !== leftSidebarOpenRef.current) {
        leftSidebarOpenRef.current = resolved.leftSidebarOpen;
        setLeftSidebarOpenState(resolved.leftSidebarOpen);
      }
      if (tab === "doc") {
        onUnlockArtifacts?.();
      } else if (tab === "lab") {
        onUnlockLab?.();
      }
      if (resolved.rightSidebarTab !== rightSidebarTabRef.current) {
        rightSidebarTabRef.current = resolved.rightSidebarTab;
        setRightSidebarTab?.(resolved.rightSidebarTab);
      }
      if (resolved.labSubTab !== labSubTabRef.current) {
        labSubTabRef.current = resolved.labSubTab;
        setLabSubTab?.(resolved.labSubTab);
      }
      if (resolved.isBenchmarking !== isBenchmarkingRef.current) {
        isBenchmarkingRef.current = resolved.isBenchmarking;
        setIsBenchmarking(resolved.isBenchmarking);
      }
    },
    [
      appSettings.exclusiveSidebars,
      getDrawerLayoutSnapshot,
      onUnlockArtifacts,
      onUnlockLab,
      setIsBenchmarking,
      setLabSubTab,
      setRightSidebarTab,
    ]
  );

  const enterBenchmarkMode = useCallback(() => {
    const resolved = resolveEnterBenchmarkMode(
      getDrawerLayoutSnapshot(),
      appSettings.exclusiveSidebars
    );
    isBenchmarkingRef.current = resolved.isBenchmarking;
    setIsBenchmarking(resolved.isBenchmarking);
    rightSidebarTabRef.current = resolved.rightSidebarTab;
    setRightSidebarTab?.(resolved.rightSidebarTab);
    rightSidebarOpenRef.current = resolved.rightSidebarOpen;
    setRightSidebarOpenState(resolved.rightSidebarOpen);
    if (resolved.hasOpenedRightPanel && !hasOpenedRightPanelRef.current) {
      hasOpenedRightPanelRef.current = true;
      setHasOpenedRightPanel(true);
    }
    if (resolved.leftSidebarOpen !== leftSidebarOpenRef.current) {
      leftSidebarOpenRef.current = resolved.leftSidebarOpen;
      setLeftSidebarOpenState(resolved.leftSidebarOpen);
    }
  }, [
    appSettings.exclusiveSidebars,
    getDrawerLayoutSnapshot,
    setIsBenchmarking,
    setRightSidebarTab,
  ]);

  const exitBenchmarkMode = useCallback(() => {
    isBenchmarkingRef.current = false;
    setIsBenchmarking(false);
  }, [setIsBenchmarking]);

  const activeDragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;
    };
  }, []);

  const startResizingLeft = useCallback((mouseDownEvent: React.MouseEvent) => {
    mouseDownEvent.preventDefault();
    activeDragCleanupRef.current?.();
    setIsDraggingLeftSidebar(true);

    const handleMouseMove = (mouseMoveEvent: MouseEvent) => {
      const railWidth = 84;
      const newWidth = mouseMoveEvent.clientX - railWidth;
      if (newWidth >= 220 && newWidth <= 600) {
        setLeftSidebarWidth(newWidth);
      }
    };

    const cleanupDrag = () => {
      setIsDraggingLeftSidebar(false);
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", cleanupDrag);
      if (activeDragCleanupRef.current === cleanupDrag) {
        activeDragCleanupRef.current = null;
      }
    };

    activeDragCleanupRef.current = cleanupDrag;
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", cleanupDrag);
  }, []);

  const startResizing = useCallback((mouseDownEvent: React.MouseEvent) => {
    mouseDownEvent.preventDefault();
    activeDragCleanupRef.current?.();
    setIsDraggingRightSidebar(true);

    const handleMouseMove = (mouseMoveEvent: MouseEvent) => {
      const newWidth = window.innerWidth - mouseMoveEvent.clientX;
      if (newWidth >= 280 && newWidth <= 800) {
        setRightSidebarWidth(newWidth);
      }
    };

    const cleanupDrag = () => {
      setIsDraggingRightSidebar(false);
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", cleanupDrag);
      if (activeDragCleanupRef.current === cleanupDrag) {
        activeDragCleanupRef.current = null;
      }
    };

    activeDragCleanupRef.current = cleanupDrag;
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", cleanupDrag);
  }, []);

  const toggleSemanticMap = useCallback(
    (e?: React.MouseEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      const now = Date.now();
      if (now - lastSemanticMapToggleRef.current < 250) return;
      lastSemanticMapToggleRef.current = now;
      setIsSemanticMapOpen((prev) => {
        const nextState = !prev;
        if (nextState) {
          setIsKnowledgeHubOpen(false);
          setOpenCommand(false);
          setIsBenchmarking(false);
          setIsMathModeOpen?.(false);
        }
        return nextState;
      });
    },
    [setIsSemanticMapOpen, setIsKnowledgeHubOpen, setOpenCommand, setIsBenchmarking, setIsMathModeOpen]
  );

  const toggleKnowledgeHub = useCallback(
    (e?: React.MouseEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      const now = Date.now();
      if (now - lastKnowledgeHubToggleRef.current < 250) return;
      lastKnowledgeHubToggleRef.current = now;
      setIsKnowledgeHubOpen((prev) => {
        const nextState = !prev;
        if (nextState) {
          setIsSemanticMapOpen(false);
          setOpenCommand(false);
          setIsBenchmarking(false);
          setIsMathModeOpen?.(false);
        }
        return nextState;
      });
    },
    [setIsKnowledgeHubOpen, setIsSemanticMapOpen, setOpenCommand, setIsBenchmarking, setIsMathModeOpen]
  );

  const toggleMathMode = useCallback(
    (e?: React.MouseEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      setIsMathModeOpen?.((prev) => {
        const nextState = !prev;
        if (nextState) {
          setIsSemanticMapOpen(false);
          setIsKnowledgeHubOpen(false);
          setOpenCommand(false);
          setIsBenchmarking(false);
        }
        return nextState;
      });
    },
    [setIsMathModeOpen, setIsSemanticMapOpen, setIsKnowledgeHubOpen, setOpenCommand, setIsBenchmarking]
  );

  const toggleCommandSearch = useCallback(
    (e?: React.MouseEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      const now = Date.now();
      if (now - lastSearchToggleRef.current < 250) return;
      lastSearchToggleRef.current = now;
      setOpenCommand((prev) => {
        const nextState = !prev;
        if (nextState) {
          setIsKnowledgeHubOpen(false);
          setIsSemanticMapOpen(false);
        }
        return nextState;
      });
    },
    [setOpenCommand, setIsKnowledgeHubOpen, setIsSemanticMapOpen]
  );

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        lastSearchToggleRef.current = Date.now();
        setOpenCommand((open) => !open);
      }
      if (e.key === "Escape") {
        lastSemanticMapToggleRef.current = Date.now();
        setIsSemanticMapOpen(false);
      }
    };
    const handleOpenArtifactEvent = (e: any) => {
      if (e.detail?.code && e.detail?.language) {
        openRightPanel("doc");
        onOpenArtifactInDrawer?.({
          code: e.detail.code,
          language: e.detail.language,
          title: e.detail.title,
          identifier: e.detail.identifier,
        });
      }
    };
    const handleOpenDiffEvent = (e: any) => {
      if (e.detail?.code) {
        setDiffReviewState({
          isOpen: true,
          oldCode: draftContentRef.current || "// Empty active workspace draft\n",
          newCode: e.detail.code,
          title: `Review ${e.detail.language ? e.detail.language.toUpperCase() + " " : ""}Changes against Draft`,
        });
      }
    };
    const handleInjectPromptEvent = (e: any) => {
      if (e.detail?.prompt) {
        setInput(e.detail.prompt);
        textareaRef.current?.focus();
        toast.info("Injected diagnostic reflection prompt into composer.");
      }
    };
    const handleOpenMathModeEvent = (e: any) => {
      if (typeof e.detail?.latex === "string" && e.detail.latex.trim()) {
        setMathModeInitialExpr?.(e.detail.latex.trim());
      }
      setIsSemanticMapOpen(false);
      setIsKnowledgeHubOpen(false);
      setOpenCommand(false);
      setIsBenchmarking(false);
      setIsMathModeOpen?.(true);
    };

    document.addEventListener("keydown", down);
    window.addEventListener("open-artifact", handleOpenArtifactEvent);
    window.addEventListener("open-diff", handleOpenDiffEvent);
    window.addEventListener("inject-prompt", handleInjectPromptEvent);
    window.addEventListener("uaw-open-math-mode", handleOpenMathModeEvent);
    ensurePersistentStorage();
    return () => {
      document.removeEventListener("keydown", down);
      window.removeEventListener("open-artifact", handleOpenArtifactEvent);
      window.removeEventListener("open-diff", handleOpenDiffEvent);
      window.removeEventListener("inject-prompt", handleInjectPromptEvent);
      window.removeEventListener("uaw-open-math-mode", handleOpenMathModeEvent);
    };
  }, [
    draftContentRef,
    onOpenArtifactInDrawer,
    openRightPanel,
    setDiffReviewState,
    setInput,
    setIsBenchmarking,
    setIsKnowledgeHubOpen,
    setIsMathModeOpen,
    setIsSemanticMapOpen,
    setMathModeInitialExpr,
    setOpenCommand,
    textareaRef,
  ]);

  const getUniquePromptsHistory = useCallback(() => {
    return collectUniqueUserPrompts(sessions, messages);
  }, [sessions, messages]);

  const handleChatScroll = useCallback(() => {
    if (!scrollRef.current) return;
    const scrollContainer = scrollRef.current;

    const scrollTop = scrollContainer.scrollTop;
    const scrollHeight = scrollContainer.scrollHeight;
    const clientHeight = scrollContainer.clientHeight;
    const maxScroll = scrollHeight - clientHeight;
    isNearBottomRef.current = maxScroll - scrollTop < 140;

    if (customThumbRef.current) {
      if (maxScroll > 0) {
        const scrollRatio = scrollTop / maxScroll;
        const trackHeight = clientHeight;
        const thumbHeight = Math.max(32, (clientHeight / scrollHeight) * trackHeight);
        const maxThumbTravel = trackHeight - thumbHeight;
        const thumbTop = scrollRatio * maxThumbTravel;

        customThumbRef.current.style.height = `${thumbHeight}px`;
        customThumbRef.current.style.transform = `translateY(${thumbTop}px)`;
        customThumbRef.current.style.opacity = "1";
      } else {
        customThumbRef.current.style.height = "0px";
        customThumbRef.current.style.opacity = "0";
      }
    }

    const bubbles = scrollContainer.querySelectorAll('[id^="msg-"]');
    let currentActiveId: string | null = null;
    const containerBounds = scrollContainer.getBoundingClientRect();
    const midPoint = containerBounds.top + containerBounds.height / 3;

    for (let i = 0; i < bubbles.length; i++) {
      const bubble = bubbles[i];
      const bounds = bubble.getBoundingClientRect();
      if (bounds.top <= midPoint && bounds.bottom >= midPoint) {
        currentActiveId = bubble.id.replace("msg-", "");
        break;
      }
    }

    setActiveMessageId((prev) =>
      currentActiveId && currentActiveId !== prev ? currentActiveId : prev
    );
  }, []);

  const handleThumbPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrollRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    activeDragCleanupRef.current?.();

    const startY = e.clientY;
    const startScrollTop = scrollRef.current.scrollTop;

    thumbDragRef.current = {
      isDragging: true,
      startY,
      startScrollTop,
    };

    const onPointerMove = (moveEvent: PointerEvent) => {
      if (!thumbDragRef.current || !scrollRef.current) return;
      const drag = thumbDragRef.current;
      const deltaY = moveEvent.clientY - drag.startY;
      const container = scrollRef.current;
      const scrollHeight = container.scrollHeight;
      const clientHeight = container.clientHeight;
      const maxScroll = scrollHeight - clientHeight;
      if (maxScroll <= 0) return;

      const trackHeight = clientHeight;
      const thumbHeight = Math.max(32, (clientHeight / scrollHeight) * trackHeight);
      const maxThumbTravel = trackHeight - thumbHeight;

      if (maxThumbTravel > 0) {
        const scrollDelta = (deltaY / maxThumbTravel) * maxScroll;
        container.scrollTop = drag.startScrollTop + scrollDelta;
      }
    };

    const cleanupThumbDrag = () => {
      thumbDragRef.current = null;
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", cleanupThumbDrag);
      document.body.classList.remove("select-none");
      customThumbRef.current?.classList.remove("bg-foreground/50", "dark:bg-foreground/50");
      if (activeDragCleanupRef.current === cleanupThumbDrag) {
        activeDragCleanupRef.current = null;
      }
    };

    activeDragCleanupRef.current = cleanupThumbDrag;
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", cleanupThumbDrag);
    document.body.classList.add("select-none");
    customThumbRef.current?.classList.add("bg-foreground/50", "dark:bg-foreground/50");
  }, []);

  const handleTrackClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!scrollRef.current || e.target === customThumbRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickY = e.clientY - rect.top;
    const trackHeight = rect.height;
    const container = scrollRef.current;
    const scrollHeight = container.scrollHeight;
    const clientHeight = container.clientHeight;

    const thumbHeight = Math.max(32, (clientHeight / scrollHeight) * trackHeight);
    const maxThumbTravel = trackHeight - thumbHeight;
    const maxScroll = scrollHeight - clientHeight;
    if (maxThumbTravel <= 0 || maxScroll <= 0) return;

    const targetThumbTop = clickY - thumbHeight / 2;
    const targetScrollProgress = Math.max(0, Math.min(1, targetThumbTop / maxThumbTravel));

    container.scrollTo({
      top: targetScrollProgress * maxScroll,
      behavior: "smooth",
    });
  }, []);

  const updateTickPositions = useCallback(() => {
    if (!scrollRef.current) return;
    const container = scrollRef.current;
    const scrollHeight = container.scrollHeight;
    const clientHeight = container.clientHeight;
    if (!scrollHeight) return;

    if (scrollHeight <= clientHeight + 4) {
      setTickPositions((prev) => (prev.length > 0 ? [] : prev));
      return;
    }

    const newPositions = messages
      .map((m, idx) => {
        const id = m.id || String(idx);
        const el = document.getElementById(`msg-${id}`);
        if (el) {
          const relativeTop = (el.offsetTop / scrollHeight) * 100;
          const cleanPreview = stripArtifactTagsForPreview(m.content || "");
          return {
            id,
            top: relativeTop,
            isUser: m.role === "user",
            preview: cleanPreview
              ? cleanPreview.slice(0, 240).replace(/\n+/g, " ").trim() +
                (cleanPreview.length > 240 ? "..." : "")
              : "Empty message",
          };
        }
        return null;
      })
      .filter(
        (pos): pos is { id: string; top: number; isUser: boolean; preview: string } =>
          pos !== null
      );

    setTickPositions((prev) => {
      if (
        prev.length === newPositions.length &&
        prev.every(
          (p, i) =>
            p.id === newPositions[i].id &&
            p.isUser === newPositions[i].isUser &&
            Math.abs(p.top - newPositions[i].top) < 0.05 &&
            p.preview === newPositions[i].preview
        )
      ) {
        return prev;
      }
      return newPositions;
    });
  }, [messages]);

  useEffect(() => {
    const timer = setTimeout(() => {
      updateTickPositions();
      handleChatScroll();
    }, 150);
    return () => clearTimeout(timer);
  }, [messages, currentSessionId, updateTickPositions, handleChatScroll]);

  useEffect(() => {
    if (!scrollRef.current) return;
    const container = scrollRef.current;
    const handleObservedResize = () => {
      handleChatScroll();
      updateTickPositions();
    };
    const observer = new ResizeObserver(handleObservedResize);
    observer.observe(container);
    window.addEventListener("resize", handleObservedResize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", handleObservedResize);
    };
  }, [updateTickPositions, handleChatScroll]);

  useEffect(() => {
    if (scrollRef.current && isNearBottomRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleParamChange = useCallback(
    (key: keyof GenerationParams, value: any) => {
      let loadedModelSpecificParams: Partial<GenerationParams> = {};

      setParams((prev) => {
        let updated = { ...prev, [key]: value };

        if (key === "model") {
          const resolvedModel = normalizeLegacyModelId(value);
          updated.model = resolvedModel;
          const normalizedThinking = normalizeThinkingForModel(resolvedModel, prev.thinking);
          if (normalizedThinking !== prev.thinking) {
            updated.thinking = normalizedThinking;
            loadedModelSpecificParams.thinking = normalizedThinking;
          }

          const currentModel = prev.model;
          if (currentModel) {
            const currentModelParams = {
              temperature: prev.temperature,
              topP: prev.topP,
              topK: prev.topK,
              maxOutputTokens: prev.maxOutputTokens,
              frequencyPenalty: prev.frequencyPenalty,
              presencePenalty: prev.presencePenalty,
            };
            try {
              localStorage.setItem(
                `uaw-model-params-${currentModel}`,
                JSON.stringify(currentModelParams)
              );
            } catch {}
          }

          const newModel = resolvedModel;
          const modelMaxCap = getModelMaxOutputTokens(newModel);
          let stored: string | null = null;
          try {
            stored = localStorage.getItem(`uaw-model-params-${newModel}`);
          } catch {}
          if (stored) {
            try {
              const parsed = JSON.parse(stored);
              if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                const numOr = (val: unknown, fallback: number) =>
                  typeof val === "number" && Number.isFinite(val) ? val : fallback;
                const storedMax = numOr(parsed.maxOutputTokens, updated.maxOutputTokens);
                loadedModelSpecificParams = {
                  temperature: numOr(parsed.temperature, updated.temperature),
                  topP: numOr(parsed.topP, updated.topP),
                  topK: numOr(parsed.topK, updated.topK),
                  maxOutputTokens: Math.max(1, Math.min(modelMaxCap, storedMax)),
                  frequencyPenalty: numOr(parsed.frequencyPenalty, updated.frequencyPenalty),
                  presencePenalty: numOr(parsed.presencePenalty, updated.presencePenalty),
                };
                updated = { ...updated, ...loadedModelSpecificParams };
              }
            } catch (e) {
              console.error("Error loading model-specific parameters", e);
            }
          } else {
            const currentMax =
              typeof updated.maxOutputTokens === "number" && Number.isFinite(updated.maxOutputTokens)
                ? updated.maxOutputTokens
                : Math.min(DEFAULT_GENERATION_PARAMS.maxOutputTokens, modelMaxCap);
            const clampedMax = Math.max(1, Math.min(modelMaxCap, currentMax));
            if (clampedMax !== updated.maxOutputTokens) {
              updated.maxOutputTokens = clampedMax;
              loadedModelSpecificParams = {
                ...loadedModelSpecificParams,
                maxOutputTokens: clampedMax,
              };
            }
          }
        } else if (
          ["temperature", "topP", "topK", "maxOutputTokens", "frequencyPenalty", "presencePenalty"].includes(
            key
          )
        ) {
          const currentModel = prev.model;
          if (currentModel) {
            const currentModelParams = {
              temperature: key === "temperature" ? value : prev.temperature,
              topP: key === "topP" ? value : prev.topP,
              topK: key === "topK" ? value : prev.topK,
              maxOutputTokens: key === "maxOutputTokens" ? value : prev.maxOutputTokens,
              frequencyPenalty: key === "frequencyPenalty" ? value : prev.frequencyPenalty,
              presencePenalty: key === "presencePenalty" ? value : prev.presencePenalty,
            };
            try {
              localStorage.setItem(
                `uaw-model-params-${currentModel}`,
                JSON.stringify(currentModelParams)
              );
            } catch {}
          }
        }

        return updated;
      });

      if (currentSessionId) {
        debouncedParamUpdates.current[key] = value;
        Object.entries(loadedModelSpecificParams).forEach(([k, v]) => {
          debouncedParamUpdates.current[k as keyof GenerationParams] = v;
        });

        if (debounceTimer.current) clearTimeout(debounceTimer.current);
        debounceTimer.current = setTimeout(() => {
          const updatesSnapshot = { ...debouncedParamUpdates.current };
          debouncedParamUpdates.current = {};

          setSessions((prev) => {
            const index = prev.findIndex((s) => s.id === currentSessionId);
            if (index !== -1) {
              const updated = [...prev];
              updated[index] = {
                ...updated[index],
                params: { ...updated[index].params, ...updatesSnapshot },
                updatedAt: Date.now(),
              };
              db.saveSession(updated[index]);
              return updated;
            }
            return prev;
          });
        }, 80);
      }
    },
    [currentSessionId, setParams, setSessions]
  );

  const saveProfile = useCallback(async () => {
    if (!newProfileName.trim()) return;
    const newProfile: db.Profile = {
      id: crypto.randomUUID(),
      name: newProfileName.trim(),
      params: { ...params },
    };
    setProfiles((prev) => [...prev, newProfile]);
    await db.saveProfile(newProfile);
    setNewProfileName("");
    setIsSaveProfileOpen(false);
  }, [newProfileName, params, setProfiles, setNewProfileName, setIsSaveProfileOpen]);

  const loadProfile = useCallback(
    (id: string) => {
      const profile = profiles.find((p) => p.id === id);
      const applySelectedParams = (selectedParams: GenerationParams) => {
        setParams(selectedParams);
        if (currentSessionId) {
          setSessions((prev) => {
            const index = prev.findIndex((s) => s.id === currentSessionId);
            if (index !== -1) {
              const updated = [...prev];
              updated[index] = {
                ...updated[index],
                params: selectedParams,
                updatedAt: Date.now(),
              };
              db.saveSession(updated[index]);
              return updated;
            }
            return prev;
          });
        }
      };

      if (profile) {
        applySelectedParams(normalizeGenerationParams(profile.params));
        return;
      }
      const preset = PRESET_PROFILES.find((p) => p.id === id);
      if (preset) {
        applySelectedParams({
          ...DEFAULT_GENERATION_PARAMS,
          systemInstruction: preset.systemInstruction,
        });
      }
    },
    [profiles, currentSessionId, setParams, setSessions]
  );

  const starPreset = useCallback(
    async (preset: (typeof PRESET_PROFILES)[0], e?: React.MouseEvent) => {
      e?.stopPropagation();
      const existing = profiles.find((p) => p.name === preset.name);
      if (existing) {
        await db.deleteProfile(existing.id);
        setProfiles((prev) => prev.filter((p) => p.id !== existing.id));
        toast.success(`Removed ${preset.name} from customized profiles.`);
        return;
      }
      const newProfile: db.Profile = {
        id: crypto.randomUUID(),
        name: preset.name,
        params: {
          ...DEFAULT_GENERATION_PARAMS,
          systemInstruction: preset.systemInstruction,
        },
      };
      setProfiles((prev) => [...prev, newProfile]);
      await db.saveProfile(newProfile);
      toast.success(`Added ${preset.name} to customized profiles.`);
    },
    [profiles, setProfiles]
  );

  const handleFileUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (!files) return;

      const MAX_FILE_SIZE = 5 * 1024 * 1024;
      const validTypes = new Set([
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "image/svg+xml",
        "image/heic",
        "image/heif",
        "text/plain",
        "text/csv",
        "text/markdown",
        "application/json",
        "application/pdf",
      ]);
      const validTextExtensions = /\.(txt|csv|md|markdown|json|py|ts|tsx|js|jsx|tex|yml|yaml|sql|sh|css|html|xml)$/i;

      Array.from(files).forEach((file) => {
        if (file.size > MAX_FILE_SIZE) {
          toast.error(`File "${file.name}" exceeds the 5MB size limit.`);
          return;
        }
        const isTextExt = validTextExtensions.test(file.name);
        const isAllowedType =
          validTypes.has(file.type) ||
          file.type.startsWith("text/") ||
          isTextExt;

        if (!isAllowedType) {
          toast.error(
            `File "${file.name}" format is not supported for inline context attachment.`
          );
          return;
        }

        const resolvedMime =
          file.type || (isTextExt ? "text/plain" : "application/octet-stream");
        const reader = new FileReader();
        reader.onload = (event) => {
          const base64String = (event.target?.result as string).split(",")[1];
          setAttachedFiles((prev) => [
            ...prev,
            { mimeType: resolvedMime, data: base64String, name: file.name },
          ]);
        };
        reader.readAsDataURL(file);
      });

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    },
    [setAttachedFiles]
  );

  const removeAttachedFile = useCallback(
    (index: number) => {
      setAttachedFiles((prev) => prev.filter((_, i) => i !== index));
    },
    [setAttachedFiles]
  );

  const handleAttachSession = useCallback(
    (session: db.ChatSession) => {
      try {
        const attachment = buildSessionTranscriptAttachment(session);
        setAttachedFiles((prev) => [...prev, attachment]);
        toast.success(`Attached "${session.title || "Untitled Chat"}" conversation!`);
      } catch (err) {
        console.error(err);
        toast.error("Failed to attach conversation as file.");
      }
    },
    [setAttachedFiles]
  );

  const addPastedContentAsAttachment = useCallback(
    (rawText: string) => {
      try {
        const attachment = buildPastedTextAttachment(rawText);
        setAttachedFiles((prev) => [...prev, attachment]);
        toast.success("Clipboard content packaged as a text file attachment.");
      } catch (err) {
        console.error(err);
        toast.error("Failed to convert pasted text into attachment, inserting raw instead.");
        setInput((prev) => prev + rawText);
      }
    },
    [setAttachedFiles, setInput]
  );

  const handlePasteRaw = useCallback(
    (textToPaste: string) => {
      if (textareaRef.current) {
        const start = textareaRef.current.selectionStart;
        const end = textareaRef.current.selectionEnd;
        const currentVal = textareaRef.current.value;
        const newVal = currentVal.substring(0, start) + textToPaste + currentVal.substring(end);
        setInput(newVal);
        if (pasteFocusTimerRef.current) clearTimeout(pasteFocusTimerRef.current);
        pasteFocusTimerRef.current = setTimeout(() => {
          pasteFocusTimerRef.current = null;
          if (textareaRef.current) {
            textareaRef.current.focus();
            textareaRef.current.selectionStart = textareaRef.current.selectionEnd =
              start + textToPaste.length;
          }
        }, 10);
      } else {
        setInput((prev) => prev + textToPaste);
      }
    },
    [setInput, textareaRef]
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const items = e.clipboardData?.items;
      if (items && items.length > 0) {
        const imageFiles: File[] = [];
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.kind === "file" && item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (file) imageFiles.push(file);
          }
        }
        if (imageFiles.length > 0) {
          e.preventDefault();
          const MAX_FILE_SIZE = 5 * 1024 * 1024;
          imageFiles.forEach((imgFile, idx) => {
            if (imgFile.size > MAX_FILE_SIZE) {
              toast.error(`Pasted image exceeds the 5MB size limit.`);
              return;
            }
            const ext = imgFile.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
            const fileName =
              imgFile.name && imgFile.name !== "image.png"
                ? imgFile.name
                : `pasted-image-${Date.now()}${imageFiles.length > 1 ? `-${idx + 1}` : ""}.${ext}`;
            const reader = new FileReader();
            reader.onload = (ev) => {
              const base64String = (ev.target?.result as string)?.split(",")[1];
              if (base64String) {
                setAttachedFiles((prev) => [
                  ...prev,
                  { mimeType: imgFile.type, data: base64String, name: fileName },
                ]);
                toast.success(`Attached pasted image: ${fileName}`);
              }
            };
            reader.readAsDataURL(imgFile);
          });
          return;
        }
      }

      const text = e.clipboardData.getData("text");
      if (!text) return;

      const formatMode = appSettings.pasteFormatMode || "attachment";
      const minLength = appSettings.pasteAttachmentMinLength ?? 300;

      if (text.length >= minLength) {
        if (formatMode === "attachment") {
          e.preventDefault();
          addPastedContentAsAttachment(text);
        } else if (formatMode === "ask") {
          e.preventDefault();
          setPendingPasteText(text);
        }
      }
    },
    [
      appSettings.pasteFormatMode,
      appSettings.pasteAttachmentMinLength,
      addPastedContentAsAttachment,
      setAttachedFiles,
      setPendingPasteText,
    ]
  );

  const downloadAttachment = useCallback(
    (file: { mimeType: string; data: string; name: string }) => {
      try {
        const bytes = decodeBase64ToUint8Array(file.data);
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: file.mimeType });
        triggerBlobDownload(blob, file.name);
        toast.success(`Downloaded asset: ${file.name}`);
      } catch (err) {
        console.error(err);
        toast.error("Failed to parse and download the attachment.");
      }
    },
    []
  );

  const copyToClipboard = useCallback(async (text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      toast.success("Copied to clipboard!");
    } else {
      toast.error("Clipboard access denied by browser.");
    }
  }, []);

  const startEditingTitle = useCallback(() => {
    const currentSession = sessions.find((s) => s.id === currentSessionIdRef.current);
    if (currentSession) {
      setTitleInput(currentSession.title);
      setIsEditingTitle(true);
    }
  }, [sessions, currentSessionIdRef, setTitleInput, setIsEditingTitle]);

  const saveTitleEdit = useCallback(async () => {
    if (!titleInput.trim()) {
      toast.error("Chat title cannot be empty.");
      return;
    }
    const cleanTitle = titleInput.trim();
    const targetId = currentSessionIdRef.current;
    setSessions((prev) => {
      const updated = [...prev];
      const idx = updated.findIndex((s) => s.id === targetId);
      if (idx !== -1) {
        updated[idx] = { ...updated[idx], title: cleanTitle, updatedAt: Date.now() };
        db.saveSession(updated[idx]);
      }
      return updated;
    });
    setIsEditingTitle(false);
    toast.success("Chat renamed successfully!");
  }, [titleInput, currentSessionIdRef, setSessions, setIsEditingTitle]);

  const addStopSequence = useCallback(() => {
    const trimmed = stopSequenceInput.trim();
    const existingStops = Array.isArray(params?.stopSequences) ? params.stopSequences : [];
    if (trimmed && !existingStops.includes(trimmed)) {
      setParams((prev) => ({
        ...prev,
        stopSequences: [
          ...(Array.isArray(prev?.stopSequences) ? prev.stopSequences : []),
          trimmed,
        ],
      }));
      setStopSequenceInput("");
    }
  }, [stopSequenceInput, params?.stopSequences, setParams, setStopSequenceInput]);

  const removeStopSequence = useCallback(
    (seq: string) => {
      setParams((prev) => ({
        ...prev,
        stopSequences: (Array.isArray(prev?.stopSequences) ? prev.stopSequences : []).filter(
          (s) => s !== seq
        ),
      }));
    },
    [setParams]
  );

  const getVectorCount = useCallback(() => vectorIndex.getCount(), []);

  return {
    leftSidebarOpen,
    setLeftSidebarOpen,
    rightSidebarOpen,
    setRightSidebarOpen,
    hasOpenedRightPanel,
    leftSidebarWidth,
    rightSidebarWidth,
    expandedRightSidebarWidth,
    isRightPanelExpanded,
    toggleRightPanelExpanded,
    isDraggingLeftSidebar,
    isDraggingRightSidebar,
    openLeftDrawer,
    toggleLeftSidebar,
    toggleRightSidebar,
    openRightPanel,
    enterBenchmarkMode,
    exitBenchmarkMode,
    startResizingLeft,
    startResizing,
    lastSearchToggleRef,
    lastSemanticMapToggleRef,
    lastKnowledgeHubToggleRef,
    toggleSemanticMap,
    toggleKnowledgeHub,
    toggleMathMode,
    toggleCommandSearch,
    scrollRef,
    customThumbRef,
    sessionListRef,
    isNearBottomRef,
    fileInputRef,
    activeMessageId,
    tickPositions,
    handleChatScroll,
    handleThumbPointerDown,
    handleTrackClick,
    updateTickPositions,
    getUniquePromptsHistory,
    handleParamChange,
    saveProfile,
    loadProfile,
    starPreset,
    handleFileUpload,
    removeAttachedFile,
    handleAttachSession,
    addPastedContentAsAttachment,
    handlePasteRaw,
    handlePaste,
    downloadAttachment,
    copyToClipboard,
    startEditingTitle,
    saveTitleEdit,
    addStopSequence,
    removeStopSequence,
    getVectorCount,
  };
}
