/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { streamChat, type GenerationParams, type Message } from "../services/geminiService";
import type { AppSettings } from "../constants/settings";
import type { ToolOriginCategory } from "../components/McpPermissionDialog";
import * as db from "../lib/db";
import { vectorIndex } from "../lib/vectorRAG";
import { TokenBucket } from "../lib/rateLimit";
import { buildContextCompactionPlan } from "../lib/slashCommands";
import { createPendingModelMessage, runChatGeneration } from "../lib/chatStreamRunner";
import { extractKnowledgeCandidate } from "../lib/workspaceHelpers";
import { readBoundedJson, readBoundedResponseText } from "../lib/utils";

export interface UseChatStreamOptions {
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  attachedFiles: { mimeType: string; data: string; name: string }[];
  setAttachedFiles: React.Dispatch<
    React.SetStateAction<{ mimeType: string; data: string; name: string }[]>
  >;
  promptQueue: { content: string; files: any[] }[];
  setPromptQueue: React.Dispatch<
    React.SetStateAction<{ content: string; files: any[] }[]>
  >;
  isGenerating: boolean;
  setIsGenerating: React.Dispatch<React.SetStateAction<boolean>>;
  isRefactoring: boolean;
  setIsRefactoring: React.Dispatch<React.SetStateAction<boolean>>;
  setDraftContent: React.Dispatch<React.SetStateAction<string>>;
  draftContent: string;
  params: GenerationParams;
  isComparisonMode: boolean;
  compareModelId: string;
  isAgenticMode: boolean;
  isBenchmarking: boolean;
  benchmarkCompetitors: { id: string; params: GenerationParams }[];
  setBenchmarkResults: React.Dispatch<
    React.SetStateAction<
      Record<
        string,
        {
          content: string;
          timing?: { ttft: number; total: number; tokens?: number };
        }
      >
    >
  >;
  knowledge: db.KnowledgeItem[];
  setKnowledge: React.Dispatch<React.SetStateAction<db.KnowledgeItem[]>>;
  projects: db.Project[];
  activeProjectId: string | null;
  sessions: db.ChatSession[];
  setSessions: React.Dispatch<React.SetStateAction<db.ChatSession[]>>;
  currentSessionId: string | null;
  setCurrentSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  activeSessionIdRef: React.MutableRefObject<string | null>;
  isNearBottomRef: React.MutableRefObject<boolean>;
  forceReasoning: boolean;
  appSettings: AppSettings;
  setRegeneratePopupIndex: React.Dispatch<React.SetStateAction<number | null>>;
  setIsRegenerateDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  requestToolApproval: (
    toolName: string,
    origin: ToolOriginCategory,
    riskLevel: "elevated" | "high",
    description: string,
    args: Record<string, any>
  ) => Promise<boolean>;
  saveCurrentSession: (
    newMessages: Message[],
    extBenchmarkResults?: Record<string, any>,
    extDraftContent?: string
  ) => Promise<void>;
  broadcastActivity: (activity: "idle" | "typing" | "generating", details?: string) => void;
  handleSlashCommandRef: React.MutableRefObject<(cmdText: string) => boolean>;
}

export function useChatStream(opts: UseChatStreamOptions) {
  const {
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
    broadcastActivity,
    handleSlashCommandRef,
  } = opts;

  const [isCompactingContext, setIsCompactingContext] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const draftAbortRef = useRef<AbortController | null>(null);
  const compactAbortRef = useRef<AbortController | null>(null);
  const rateLimiter = useRef(new TokenBucket(5, 0.5));
  const lastDraftMessageLength = useRef<number>(0);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      draftAbortRef.current?.abort();
      compactAbortRef.current?.abort();
    };
  }, []);

  const handleGenerateDraft = useCallback(
    async (isBackground = false) => {
      if (messages.length === 0) return;
      draftAbortRef.current?.abort();
      const controller = new AbortController();
      draftAbortRef.current = controller;

      setIsRefactoring(true);
      if (isBackground) {
        toast.info("Auto-Refactoring Agent is synthesizing the draft...", { duration: 3000 });
      }

      try {
        const historyText = messages
          .map((m) => m.role.toUpperCase() + ": " + m.content)
          .join("\n\n");
        const prompt =
          "Please refactor and synthesize the entire conversation history into a single, polished, and comprehensive Markdown document. Capture the main points, structured outlines, or narrative outcomes of the chat. Do not include introductory chatter.\n\nCHAT HISTORY:\n" +
          historyText;

        const stream = streamChat(
          [
            {
              id: crypto.randomUUID(),
              role: "user",
              content: prompt,
              timestamp: Date.now(),
            },
          ],
          {
            ...params,
            model: "gemini-flash-latest",
            temperature: 0.2,
          },
          controller.signal
        );

        let accumulatedContent = "";
        for await (const chunk of stream) {
          if (controller.signal.aborted) return;
          if (chunk.text) {
            accumulatedContent += chunk.text;
            setDraftContent(accumulatedContent);
          }
        }
        if (controller.signal.aborted) return;

        saveCurrentSession(messages, undefined, accumulatedContent);
        if (isBackground) {
          toast.success("Auto-Refactoring Agent completed successfully!", { duration: 3000 });
        } else {
          toast.success("Document Draft Auto-Refactored!");
        }
      } catch (e: any) {
        if (controller.signal.aborted || e?.name === "AbortError") return;
        console.error("Failed to generate draft", e);
        toast.error("Failed to generate draft.");
      } finally {
        if (draftAbortRef.current === controller) {
          draftAbortRef.current = null;
          setIsRefactoring(false);
        }
      }
    },
    [messages, params, saveCurrentSession, setDraftContent, setIsRefactoring]
  );

  useEffect(() => {
    if (!appSettings.autoRefactorAgent || isRefactoring || messages.length === 0) return;

    let userMessageCount = 0;
    for (const m of messages) {
      if (m.role === "user") userMessageCount += 1;
    }

    if (lastDraftMessageLength.current === 0) {
      lastDraftMessageLength.current = userMessageCount;
      return;
    }

    if (userMessageCount - lastDraftMessageLength.current >= 4) {
      lastDraftMessageLength.current = userMessageCount;
      handleGenerateDraft(true);
    }
  }, [messages, appSettings.autoRefactorAgent, isRefactoring, handleGenerateDraft]);

  const checkAndAutoCaptureKnowledge = useCallback(
    async (assistantContent: string, userPrompt: string) => {
      if (!appSettings.autoCaptureKnowledge) return;
      const candidate = extractKnowledgeCandidate(assistantContent, userPrompt, knowledge);
      if (!candidate) return;

      const newItem: db.KnowledgeItem = {
        id: `auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        subject: candidate.subject,
        description: candidate.description,
        content: candidate.content,
        tags: candidate.tags,
        createdAt: Date.now(),
      };

      try {
        await db.saveKnowledge(newItem);
        setKnowledge((prev) => [newItem, ...prev]);
        vectorIndex.indexKnowledge([newItem, ...knowledge]);
        toast.success(`Auto-captured to Knowledge Hub as @${newItem.subject}`, {
          description: "Synthesized code/concept saved for future context injection.",
        });
      } catch (err) {
        console.warn("Failed to auto-capture knowledge item", err);
      }
    },
    [appSettings.autoCaptureKnowledge, knowledge, setKnowledge]
  );

  const handleCompactContext = useCallback(async () => {
    const plan = buildContextCompactionPlan(messages);
    if (!plan.canCompact || !plan.rootTurn || !plan.middleTurns || !plan.recentTurns || !plan.distillationPrompt) {
      toast.info(plan.reason || "Context is already compact.");
      return;
    }
    if (isGenerating || isCompactingContext) {
      toast.warning("Please wait for active generation to finish before compacting.");
      return;
    }

    compactAbortRef.current?.abort();
    const compactController = new AbortController();
    compactAbortRef.current = compactController;

    setIsCompactingContext(true);
    const toastId = toast.loading(
      "Compacting conversational context into high-density memory checkpoint..."
    );

    try {
      const estimatedOriginalTokens = plan.estimatedOriginalTokens || 0;
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: compactController.signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: plan.distillationPrompt }] }],
          model: "gemini-flash-latest",
          systemInstruction:
            "You are an expert context compressor. You output dense, high-utility memory briefings preserving critical state.",
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 2048,
          },
        }),
      });

      if (!res.ok) {
        const errText = await readBoundedResponseText(res, 2048, "...");
        throw new Error(
          `Compaction gateway error: HTTP ${res.status}${errText ? ` - ${errText}` : ""}`
        );
      }

      const data = await readBoundedJson(res, 256 * 1024);
      if (compactController.signal.aborted) {
        toast.dismiss(toastId);
        return;
      }
      const compactedText = data.text || "";
      if (!compactedText.trim()) {
        throw new Error("Empty compaction response from gateway.");
      }

      const estimatedNewTokens = Math.round(compactedText.length / 4);
      const savedTokens = Math.max(0, estimatedOriginalTokens - estimatedNewTokens);

      const compactedMessage: Message = {
        id: crypto.randomUUID(),
        role: "model",
        content: `${compactedText}\n\n*Context compacted: Saved ~${savedTokens.toLocaleString()} tokens across ${plan.middleTurns.length} turns.*`,
        timestamp: Date.now(),
      };

      const updatedMessages = [plan.rootTurn, compactedMessage, ...plan.recentTurns];
      setMessages(updatedMessages);
      saveCurrentSession(updatedMessages);

      toast.success(
        `Context compacted: saved ~${savedTokens.toLocaleString()} tokens (${Math.round(
          (savedTokens / (estimatedOriginalTokens || 1)) * 100
        )}% reduction).`,
        { id: toastId, duration: 4000 }
      );
    } catch (err: any) {
      if (compactController.signal.aborted || err?.name === "AbortError") {
        toast.dismiss(toastId);
        return;
      }
      console.error("Context compaction failed", err);
      toast.error(`Compaction failed: ${err.message || "Unknown error"}`, { id: toastId });
    } finally {
      if (compactAbortRef.current === compactController) {
        compactAbortRef.current = null;
        setIsCompactingContext(false);
      }
    }
  }, [messages, isGenerating, isCompactingContext, setMessages, saveCurrentSession]);

  const generateResponse = useCallback(
    async (history: Message[], forceThinking = false) => {
      isNearBottomRef.current = true;
      setIsGenerating(true);
      const modelMessage = createPendingModelMessage(
        history,
        params,
        isComparisonMode,
        compareModelId
      );
      setMessages((prev) => [...prev, modelMessage]);

      const abortController = new AbortController();
      abortControllerRef.current = abortController;

      try {
        await runChatGeneration({
          history,
          forceThinking,
          params,
          isComparisonMode,
          compareModelId,
          isAgenticMode,
          knowledge,
          draftContent,
          projects,
          activeProjectId,
          sessions,
          appSettings,
          abortController,
          requestToolApproval,
          setMessages,
          onSaveMessages: (finalMessages) => saveCurrentSession(finalMessages),
          onAutoCapture: checkAndAutoCaptureKnowledge,
        });
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setMessages((prev) => {
          const updated = [...prev];
          if (updated.length > 0) {
            updated[updated.length - 1] = {
              ...updated[updated.length - 1],
              content:
                "Error: Failed to generate response. Please check your API key and settings.",
            };
            saveCurrentSession(updated);
          }
          return updated;
        });
      } finally {
        setIsGenerating(false);
        abortControllerRef.current = null;
      }
    },
    [
      isNearBottomRef,
      setIsGenerating,
      params,
      isComparisonMode,
      compareModelId,
      setMessages,
      isAgenticMode,
      knowledge,
      draftContent,
      projects,
      activeProjectId,
      sessions,
      appSettings,
      requestToolApproval,
      saveCurrentSession,
      checkAndAutoCaptureKnowledge,
    ]
  );

  const runBenchmarkMatrix = useCallback(
    async (targetMessages: Message[]) => {
      setIsGenerating(true);
      setBenchmarkResults({});
      const abortController = new AbortController();
      abortControllerRef.current = abortController;
      const results: Record<
        string,
        {
          content: string;
          timing?: { ttft: number; total: number; tokens?: number };
        }
      > = {};

      let rafId: number | null = null;
      let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
      const cloneResults = () => {
        const copy: typeof results = {};
        for (const [k, v] of Object.entries(results)) {
          copy[k] = {
            ...v,
            timing: v.timing ? { ...v.timing } : undefined,
          };
        }
        return copy;
      };
      const cancelScheduledFlush = () => {
        if (rafId !== null && typeof cancelAnimationFrame === "function") {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (fallbackTimer !== null) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
      };
      const flushResultsNow = () => {
        cancelScheduledFlush();
        setBenchmarkResults(cloneResults());
      };
      const scheduleResultsFlush = () => {
        if (rafId !== null || fallbackTimer !== null) return;
        if (typeof requestAnimationFrame === "function") {
          rafId = requestAnimationFrame(() => {
            rafId = null;
            setBenchmarkResults(cloneResults());
          });
        } else {
          fallbackTimer = setTimeout(() => {
            fallbackTimer = null;
            setBenchmarkResults(cloneResults());
          }, 16);
        }
      };

      try {
        await Promise.all(
          benchmarkCompetitors.map(async (comp) => {
            results[comp.id] = { content: "", timing: { ttft: 0, total: 0 } };
            let firstTokenTime = 0;
            let lastTokens = 0;
            const modelStartTime = Date.now();

            try {
              const stream = streamChat(targetMessages, comp.params, abortController.signal);
              for await (const chunk of stream) {
                if (abortController.signal.aborted) break;
                if (firstTokenTime === 0 && chunk.text) firstTokenTime = Date.now();
                if (chunk.text) results[comp.id].content += chunk.text;
                if (chunk.usageMetadata?.candidatesTokenCount) {
                  lastTokens = chunk.usageMetadata.candidatesTokenCount;
                }
                results[comp.id].timing = {
                  ttft: firstTokenTime ? firstTokenTime - modelStartTime : 0,
                  total: Date.now() - modelStartTime,
                  tokens: lastTokens,
                };
                scheduleResultsFlush();
              }
            } catch (err) {
              if (err instanceof Error && err.name === "AbortError") return;
              results[comp.id].content = "Error: Failed to generate response.";
              scheduleResultsFlush();
            }
          })
        );
      } finally {
        flushResultsNow();
      }

      if (abortControllerRef.current === abortController) {
        abortControllerRef.current = null;
      }

      const modelMessage: Message = {
        id: crypto.randomUUID(),
        role: "model",
        content: abortController.signal.aborted
          ? "Benchmarking stopped by user."
          : "Benchmarking complete. See results below.",
        timestamp: Date.now(),
      };
      setMessages((prev) => {
        const withModel = [...prev, modelMessage];
        saveCurrentSession(withModel, results);
        return withModel;
      });
      setIsGenerating(false);
    },
    [benchmarkCompetitors, saveCurrentSession, setBenchmarkResults, setIsGenerating, setMessages]
  );

  const handleSend = useCallback(async () => {
    if (!input.trim() && attachedFiles.length === 0) return;
    broadcastActivity("idle");

    if (input.trim().startsWith("/")) {
      if (handleSlashCommandRef.current(input)) {
        return;
      }
    }

    if (isGenerating) {
      setPromptQueue((prev) => [
        ...prev,
        {
          content: input,
          files: attachedFiles.length > 0 ? [...attachedFiles] : [],
        },
      ]);
      setInput("");
      setAttachedFiles([]);
      return;
    }

    if (!rateLimiter.current.tryConsume()) {
      console.warn("Rate limit exceeded. Please wait a moment.");
      return;
    }

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: input,
      files: attachedFiles.length > 0 ? [...attachedFiles] : undefined,
      timestamp: Date.now(),
    };
    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    saveCurrentSession(newMessages);
    setInput("");
    setAttachedFiles([]);

    if (isBenchmarking && benchmarkCompetitors.length > 0) {
      await runBenchmarkMatrix(newMessages);
    } else {
      await generateResponse(newMessages);
    }
  }, [
    input,
    attachedFiles,
    broadcastActivity,
    handleSlashCommandRef,
    isGenerating,
    setPromptQueue,
    setInput,
    setAttachedFiles,
    messages,
    setMessages,
    saveCurrentSession,
    isBenchmarking,
    benchmarkCompetitors,
    runBenchmarkMatrix,
    generateResponse,
  ]);

  useEffect(() => {
    if (!isGenerating && promptQueue.length > 0) {
      const next = promptQueue[0];
      setPromptQueue((prev) => prev.slice(1));

      const userMessage: Message = {
        id: crypto.randomUUID(),
        role: "user",
        content: next.content,
        files: next.files.length > 0 ? next.files : undefined,
        timestamp: Date.now(),
      };

      setMessages((prev) => {
        const newMessages = [...prev, userMessage];
        saveCurrentSession(newMessages);

        if (isBenchmarking && benchmarkCompetitors.length > 0) {
          void runBenchmarkMatrix(newMessages);
        } else {
          void generateResponse(newMessages);
        }

        return newMessages;
      });
    }
  }, [
    isGenerating,
    promptQueue,
    isBenchmarking,
    benchmarkCompetitors,
    params,
    setPromptQueue,
    setMessages,
    saveCurrentSession,
    runBenchmarkMatrix,
    generateResponse,
  ]);

  const stopGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsGenerating(false);
    }
    import("../lib/pythonRunner")
      .then((m) => m.terminatePythonExecution())
      .catch(() => {});
  }, [setIsGenerating]);

  const executeRerunWithStyle = useCallback(
    async (index: number, style: "truncate" | "branch") => {
      if (style === "branch" && currentSessionId) {
        const parentSession = sessions.find((s) => s.id === currentSessionId);
        if (parentSession) {
          const forkedMessages = messages.slice(0, index);
          const newSessionId = crypto.randomUUID();
          const newSession: db.ChatSession = {
            id: newSessionId,
            title: `${parentSession.title} (Regen Branch)`,
            messages: forkedMessages,
            params: { ...parentSession.params },
            updatedAt: Date.now(),
            forkOrigin: {
              parentId: parentSession.id,
              parentTitle: parentSession.title,
              turnIndex: index - 1,
            },
          };
          await db.saveSession(newSession);
          setSessions((prev) => [newSession, ...prev]);
          setCurrentSessionId(newSessionId);
          activeSessionIdRef.current = newSessionId;
          setMessages(forkedMessages);
          await generateResponse(forkedMessages, forceReasoning);
        }
      } else {
        const newMessages = messages.slice(0, index);
        setMessages(newMessages);
        await generateResponse(newMessages, forceReasoning);
      }
    },
    [
      currentSessionId,
      sessions,
      messages,
      setSessions,
      setCurrentSessionId,
      activeSessionIdRef,
      setMessages,
      generateResponse,
      forceReasoning,
    ]
  );

  const handleRerun = useCallback(
    async (index: number) => {
      if (isGenerating) return;
      const userMsgIndex = index - 1;
      if (userMsgIndex < 0 || messages[userMsgIndex].role !== "user") return;

      const style = appSettings.preferredRegenerateStyle || "ask";
      const snoozeUntil = appSettings.snoozeRegeneratePopupUntil || 0;
      const isSnoozed = Date.now() < snoozeUntil;

      if (style === "ask" && !isSnoozed) {
        setRegeneratePopupIndex(index);
        setIsRegenerateDialogOpen(true);
      } else {
        const actualStyle = style === "ask" ? appSettings.snoozeDefaultStyle || "truncate" : style;
        executeRerunWithStyle(index, actualStyle as "truncate" | "branch");
      }
    },
    [
      isGenerating,
      messages,
      appSettings.preferredRegenerateStyle,
      appSettings.snoozeRegeneratePopupUntil,
      appSettings.snoozeDefaultStyle,
      setRegeneratePopupIndex,
      setIsRegenerateDialogOpen,
      executeRerunWithStyle,
    ]
  );

  const handleEditSubmit = useCallback(
    async (index: number, newContent: string, isCheckboxToggle?: boolean) => {
      if (isGenerating) return;

      if (isCheckboxToggle || messages[index].role !== "user") {
        const newMessages = [...messages];
        newMessages[index] = { ...newMessages[index], content: newContent };
        setMessages(newMessages);
        saveCurrentSession(newMessages);
        return;
      }

      if (index < messages.length - 1 && currentSessionId) {
        const parentSession = sessions.find((s) => s.id === currentSessionId);
        if (parentSession) {
          const forkedMessages = messages.slice(0, index + 1);
          forkedMessages[index] = { ...forkedMessages[index], content: newContent };

          const newSessionId = crypto.randomUUID();
          const newSession: db.ChatSession = {
            id: newSessionId,
            title: `${parentSession.title} (Branch)`,
            messages: forkedMessages,
            params: { ...parentSession.params },
            updatedAt: Date.now(),
            forkOrigin: {
              parentId: parentSession.id,
              parentTitle: parentSession.title,
              turnIndex: index,
            },
          };

          setSessions((prev) => [newSession, ...prev]);
          setCurrentSessionId(newSessionId);
          setMessages(forkedMessages);
          await db.saveSession(newSession);
          await generateResponse(forkedMessages);
          return;
        }
      }

      const newMessages = messages.slice(0, index + 1);
      newMessages[index] = { ...newMessages[index], content: newContent };
      setMessages(newMessages);
      await generateResponse(newMessages);
    },
    [
      isGenerating,
      messages,
      setMessages,
      saveCurrentSession,
      currentSessionId,
      sessions,
      setSessions,
      setCurrentSessionId,
      generateResponse,
    ]
  );

  return {
    isCompactingContext,
    handleGenerateDraft,
    checkAndAutoCaptureKnowledge,
    handleCompactContext,
    generateResponse,
    runBenchmarkMatrix,
    handleSend,
    stopGeneration,
    executeRerunWithStyle,
    handleRerun,
    handleEditSubmit,
  };
}
