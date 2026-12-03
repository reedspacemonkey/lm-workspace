/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import type { Message, GenerationParams } from "../services/geminiService";
import * as db from "../lib/db";
import { migrateAllLegacyGitRepos } from "../lib/gitEngine";
import { getWasmShell } from "../lib/webcontainer";
import { vectorIndex } from "../lib/vectorRAG";
import { useCollabPresence } from "../lib/collabSync";
import {
  DEFAULT_GENERATION_PARAMS,
  applyModelSpecificParams,
  getModelDisplayName,
} from "../constants/models";
import { normalizeGenerationParams, type AppSettings } from "../constants/settings";
import { PRESET_PROFILES } from "../constants/presets";
import { generateTitleWithFormat, type ChatTitlingMode } from "../lib/chatTitle";

export interface UseWorkspacePersistenceParams {
  sessions: db.ChatSession[];
  setSessions: React.Dispatch<React.SetStateAction<db.ChatSession[]>>;
  setFolders: React.Dispatch<React.SetStateAction<db.Folder[]>>;
  projects: db.Project[];
  setProjects: React.Dispatch<React.SetStateAction<db.Project[]>>;
  knowledge: db.KnowledgeItem[];
  setKnowledge: React.Dispatch<React.SetStateAction<db.KnowledgeItem[]>>;
  profiles: db.Profile[];
  setProfiles: React.Dispatch<React.SetStateAction<db.Profile[]>>;
  activeProjectId: string | null;
  currentSessionId: string | null;
  setCurrentSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  activeSessionIdRef: React.MutableRefObject<string | null>;
  currentSessionIdRef: React.MutableRefObject<string | null>;
  isNearBottomRef: React.MutableRefObject<boolean>;
  isGenerating: boolean;
  isGeneratingRef: React.MutableRefObject<boolean>;
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  draftContent: string;
  setDraftContent: React.Dispatch<React.SetStateAction<string>>;
  params: GenerationParams;
  setParams: React.Dispatch<React.SetStateAction<GenerationParams>>;
  appSettings: AppSettings;
  isBenchmarking: boolean;
  setIsBenchmarking: React.Dispatch<React.SetStateAction<boolean>>;
  isAgenticMode: boolean;
  setIsAgenticMode: React.Dispatch<React.SetStateAction<boolean>>;
  benchmarkCompetitors: { id: string; params: GenerationParams }[];
  setBenchmarkCompetitors: React.Dispatch<
    React.SetStateAction<{ id: string; params: GenerationParams }[]>
  >;
  benchmarkResults: Record<
    string,
    { content: string; timing?: { ttft: number; total: number; tokens?: number } }
  >;
  setBenchmarkResults: React.Dispatch<
    React.SetStateAction<
      Record<string, { content: string; timing?: { ttft: number; total: number; tokens?: number } }>
    >
  >;
  setIsEditingTitle: React.Dispatch<React.SetStateAction<boolean>>;
  onSessionReset?: () => void;
}

export function useWorkspacePersistence(p: UseWorkspacePersistenceParams) {
  const {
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
    onSessionReset,
  } = p;

  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;

  const loadSession = useCallback(
    (session: db.ChatSession) => {
      onSessionReset?.();
      isNearBottomRef.current = true;
      setCurrentSessionId(session.id);
      setIsEditingTitle(false);
      // Preserve historical msg.modelMetadata on existing messages untouched
      setMessages(session.messages);
      setDraftContent(session.draftContent || "");
      const rawModel =
        typeof session.params?.model === "string" ? session.params.model.trim() : "";
      const normalizedParams = normalizeGenerationParams(session.params);
      setParams(normalizedParams);
      if (rawModel && rawModel !== normalizedParams.model) {
        toast.info(
          `Model "${rawModel}" is unavailable; switched active session to ${getModelDisplayName(
            normalizedParams.model
          )}.`,
          { id: `model-fallback-${session.id}` }
        );
      }
      setIsAgenticMode(!!session.isAgentic);
      if (session.isBenchmarkRun) {
        setIsBenchmarking(true);
        if (session.benchmarkCompetitors) {
          setBenchmarkCompetitors(
            session.benchmarkCompetitors.map((comp) => ({
              ...comp,
              params: normalizeGenerationParams(comp.params),
            }))
          );
        }
        if (session.benchmarkResults) setBenchmarkResults(session.benchmarkResults);
      } else {
        setIsBenchmarking(false);
        setBenchmarkResults({});
      }
    },
    [
      isNearBottomRef,
      setCurrentSessionId,
      setIsEditingTitle,
      setMessages,
      setDraftContent,
      setParams,
      setIsAgenticMode,
      setIsBenchmarking,
      setBenchmarkCompetitors,
      setBenchmarkResults,
      onSessionReset,
    ]
  );

  // IndexedDB cold boot
  useEffect(() => {
    const initDB = async () => {
      const savedProfiles = await db.getProfiles();
      if (savedProfiles.length > 0) setProfiles(savedProfiles);

      const savedSessions = await db.getSessions();
      if (savedSessions.length > 0) {
        setSessions(savedSessions);
        const lastSession = savedSessions[savedSessions.length - 1];
        if (lastSession && lastSession.messages.length > 0) {
          loadSession(lastSession);
        }
      }

      setFolders(await db.getFolders());
      setProjects(await db.getProjects());
      setKnowledge(await db.getKnowledge());
      db.ensurePersistentStorage().catch(() => {});
      getWasmShell().ensureHydrated().catch(() => {});
      migrateAllLegacyGitRepos().catch(() => {});
    };
    initDB();
  }, [loadSession, setProfiles, setSessions, setFolders, setProjects, setKnowledge]);

  const applyStoreSyncEvent = useCallback(
    async (store: string, id?: string) => {
      if (store === "sessions") {
        const allSessions = await db.getSessions();
        setSessions(allSessions);
        if (!isGeneratingRef.current && id && currentSessionIdRef.current === id) {
          const updatedActive = allSessions.find((s) => s.id === id);
          if (updatedActive) {
            setMessages(updatedActive.messages);
            setParams(normalizeGenerationParams(updatedActive.params));
          }
        }
      } else if (store === "folders") {
        setFolders(await db.getFolders());
      } else if (store === "projects") {
        setProjects(await db.getProjects());
      } else if (store === "knowledge") {
        setKnowledge(await db.getKnowledge());
      } else if (store === "profiles") {
        setProfiles(await db.getProfiles());
      }
    },
    [
      isGeneratingRef,
      currentSessionIdRef,
      setSessions,
      setMessages,
      setParams,
      setFolders,
      setProjects,
      setKnowledge,
      setProfiles,
    ]
  );

  useEffect(() => {
    const channel = db.getSyncChannel();
    if (!channel) return;
    const handleSyncMessage = (e: MessageEvent) => {
      if (e.data?.type === "SYNC") {
        void applyStoreSyncEvent(e.data.store, e.data.id);
      }
    };
    channel.addEventListener("message", handleSyncMessage);
    return () => channel.removeEventListener("message", handleSyncMessage);
  }, [applyStoreSyncEvent]);

  const handleRemoteCollabSync = useCallback(
    async (signal: any) => {
      await applyStoreSyncEvent(signal.store, signal.id);
    },
    [applyStoreSyncEvent]
  );

  const {
    isConnected: isCollabConnected,
    peers: collabPeers,
    myIdentity: collabIdentity,
    activeActivity: peerCollabActivity,
    broadcastSyncSignal,
    broadcastActivity,
  } = useCollabPresence(activeProjectId || "global", handleRemoteCollabSync);

  // Debounced background vector RAG indexing
  useEffect(() => {
    vectorIndex.setEngineMode(p.appSettings.embeddingEngine || "neural");
  }, [p.appSettings.embeddingEngine]);

  useEffect(() => {
    if (knowledge.length === 0) return;
    const timer = setTimeout(() => {
      vectorIndex.setEngineMode(p.appSettings.embeddingEngine || "neural");
      vectorIndex.indexKnowledge(knowledge);
    }, 250);
    return () => clearTimeout(timer);
  }, [knowledge, p.appSettings.embeddingEngine]);

  useEffect(() => {
    if (sessions.length === 0 || isGenerating) return;
    const timer = setTimeout(() => {
      vectorIndex.setEngineMode(p.appSettings.embeddingEngine || "neural");
      vectorIndex.indexSessions(sessions);
    }, 500);
    return () => clearTimeout(timer);
  }, [sessions, isGenerating, p.appSettings.embeddingEngine]);

  const createNewSession = useCallback(() => {
    onSessionReset?.();
    isNearBottomRef.current = true;
    setCurrentSessionId(null);
    activeSessionIdRef.current = null;
    setMessages([]);
    setDraftContent("");
    setBenchmarkResults({});
    setIsAgenticMode(false);
    setIsBenchmarking(false);

    if (activeProjectId) {
      const activeProj = projects.find((p) => p.id === activeProjectId);
      if (activeProj?.systemPrompt) {
        setParams({
          ...applyModelSpecificParams(DEFAULT_GENERATION_PARAMS),
          systemInstruction: activeProj.systemPrompt,
        });
        return;
      }
    }

    const profileId = appSettings.defaultNewChatProfileId;
    if (profileId && profileId !== "default") {
      const custom = profiles.find((p) => p.id === profileId);
      if (custom) {
        setParams(normalizeGenerationParams(custom.params));
        return;
      }
      const preset = PRESET_PROFILES.find((p) => p.id === profileId);
      if (preset) {
        setParams({
          ...DEFAULT_GENERATION_PARAMS,
          systemInstruction: preset.systemInstruction,
        });
        return;
      }
    }
    setParams(applyModelSpecificParams(DEFAULT_GENERATION_PARAMS));
  }, [
    isNearBottomRef,
    setCurrentSessionId,
    activeSessionIdRef,
    setMessages,
    setDraftContent,
    setBenchmarkResults,
    setIsAgenticMode,
    setIsBenchmarking,
    activeProjectId,
    projects,
    setParams,
    appSettings.defaultNewChatProfileId,
    profiles,
    onSessionReset,
  ]);

  const toggleAgenticMode = useCallback(
    async (enabled: boolean) => {
      setIsAgenticMode(enabled);
      if (currentSessionId) {
        setSessions((prev) => {
          const idx = prev.findIndex((s) => s.id === currentSessionId);
          if (idx !== -1) {
            const updated = [...prev];
            updated[idx] = { ...updated[idx], isAgentic: enabled };
            db.saveSession(updated[idx]);
            return updated;
          }
          return prev;
        });
        if (enabled) {
          toast.success("Agentic Code Interpreter enabled for this chat.");
        } else {
          toast.info("Agentic Code Interpreter disabled.");
        }
      }
    },
    [currentSessionId, setIsAgenticMode, setSessions]
  );

  const persistSessionSnapshot = useCallback(
    async (
      newMessages: Message[],
      generateChatTitle: (sessionId: string, firstPrompt: string, mode: ChatTitlingMode) => void,
      extBenchmarkResults?: Record<string, any>,
      extDraftContent?: string
    ) => {
      const currentSessions = sessionsRef.current;
      let sessionId = activeSessionIdRef.current;
      let shouldGenerateTitle = false;

      if (!sessionId) {
        sessionId = crypto.randomUUID();
        activeSessionIdRef.current = sessionId;
        setCurrentSessionId(sessionId);
        shouldGenerateTitle = true;
      } else {
        const currentSess = currentSessions.find((s) => s.id === sessionId);
        if (
          currentSess &&
          !currentSess.isTemporary &&
          (currentSess.title === "Temporary Chat" ||
            currentSess.title === "Temporary Ghost Chat" ||
            currentSess.title === "New Chat" ||
            currentSess.title.startsWith("Temporary Chat")) &&
          newMessages.length === 1
        ) {
          shouldGenerateTitle = true;
        }
      }

      const resultsToSave = extBenchmarkResults
        ? extBenchmarkResults
        : isBenchmarking
          ? benchmarkResults
          : undefined;
      const draftToSave = extDraftContent !== undefined ? extDraftContent : draftContent;

      const titlingMode: ChatTitlingMode = appSettings.chatTitlingMode || "script";
      const initialTitle = generateTitleWithFormat(
        newMessages[0]?.content || "New Chat",
        titlingMode === "llm" || titlingMode === "date_llm" ? "script" : titlingMode,
        {
          dateFormat: appSettings.chatTitlingDateFormat,
          separator: appSettings.chatTitlingDateSeparator,
          maxWords: appSettings.chatTitlingMaxWords,
          maxChars: appSettings.chatTitlingMaxChars,
          includeTime: appSettings.chatTitlingIncludeTime,
          casing: appSettings.chatTitlingCasing,
          dateOrder: appSettings.chatTitlingDateOrder,
        }
      );

      const existingSession = currentSessions.find((s) => s.id === sessionId);
      const sessionToSave: db.ChatSession = !existingSession
        ? {
            id: sessionId,
            title: initialTitle || "New Chat",
            messages: newMessages,
            params: { ...params },
            projectId: activeProjectId || undefined,
            updatedAt: Date.now(),
            isBenchmarkRun: isBenchmarking,
            isAgentic: isAgenticMode,
            benchmarkCompetitors: isBenchmarking ? benchmarkCompetitors : undefined,
            benchmarkResults: resultsToSave,
            draftContent: draftToSave,
          }
        : {
            ...existingSession,
            title:
              shouldGenerateTitle && initialTitle
                ? initialTitle
                : existingSession.title,
            messages: newMessages,
            params: { ...params },
            projectId: existingSession.projectId || activeProjectId || undefined,
            updatedAt: Date.now(),
            isBenchmarkRun: isBenchmarking,
            isAgentic: isAgenticMode,
            benchmarkCompetitors: isBenchmarking ? benchmarkCompetitors : undefined,
            benchmarkResults: resultsToSave,
            draftContent: draftToSave,
          };

      setSessions((prev) => {
        const updatedSessions = [...prev];
        const index = updatedSessions.findIndex((s) => s.id === sessionId);
        if (index === -1) {
          updatedSessions.unshift(sessionToSave);
        } else {
          updatedSessions[index] = sessionToSave;
          const [moved] = updatedSessions.splice(index, 1);
          updatedSessions.unshift(moved);
        }
        return updatedSessions;
      });

      await db.saveSession(sessionToSave);
      broadcastSyncSignal("sessions", sessionId);

      if (shouldGenerateTitle && newMessages.length > 0 && !isBenchmarking) {
        generateChatTitle(sessionId, newMessages[0].content, titlingMode);
      }
    },
    [
      activeSessionIdRef,
      setCurrentSessionId,
      isBenchmarking,
      benchmarkResults,
      draftContent,
      appSettings,
      params,
      activeProjectId,
      isAgenticMode,
      benchmarkCompetitors,
      setSessions,
      broadcastSyncSignal,
    ]
  );

  const handleSaveTemporarySession = useCallback(async () => {
    const current = sessionsRef.current.find((s) => s.id === currentSessionId);
    if (!current) {
      toast.error("Could not find current temporary session to save.");
      return;
    }
    const updated: db.ChatSession = {
      ...current,
      isTemporary: false,
      title: current.title.replace(" 👻", "").replace(" 🌿", ""),
      messages,
      params: { ...params },
      updatedAt: Date.now(),
    };
    setSessions((prev) => prev.map((s) => (s.id === currentSessionId ? updated : s)));
    await db.saveSession(updated);
    toast.success("Saved session persistently to workspace!");
  }, [currentSessionId, messages, params, setSessions]);

  return {
    loadSession,
    createNewSession,
    toggleAgenticMode,
    persistSessionSnapshot,
    handleSaveTemporarySession,
    isCollabConnected,
    collabPeers,
    collabIdentity,
    peerCollabActivity,
    broadcastSyncSignal,
    broadcastActivity,
  };
}
