/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from "react";
import { toast } from "sonner";
import { streamChat, type GenerationParams, type Message } from "../services/geminiService";
import type * as db from "./db";
import type { AppSettings } from "../constants/settings";
import { assemblePromptContext, pruneHistoryToTokenBudget } from "./promptContext";
import {
  executeAgentToolBatch,
  MAX_SELF_HEAL_ATTEMPTS,
  type RequestToolApprovalFn,
} from "./toolExecutor";
import { stripSecretsFromCustomAddons } from "./serverSecurity";
import { vectorIndex } from "./vectorRAG";

export interface StreamRunContext {
  history: Message[];
  forceThinking?: boolean;
  params: GenerationParams;
  isComparisonMode: boolean;
  compareModelId: string;
  isAgenticMode: boolean;
  knowledge: db.KnowledgeItem[];
  draftContent: string;
  projects: db.Project[];
  activeProjectId: string | null;
  sessions: db.ChatSession[];
  appSettings: AppSettings;
  abortController: AbortController;
  requestToolApproval: RequestToolApprovalFn;
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  onSaveMessages: (finalMessages: Message[]) => void;
  onAutoCapture?: (assistantContent: string, userPrompt: string) => void;
}

export function createPendingModelMessage(
  history: Message[],
  params: GenerationParams,
  isComparisonMode: boolean,
  compareModelId: string
): Message {
  const isBtwActive = history.length > 0 && history[history.length - 1].isBtw;
  return {
    id: crypto.randomUUID(),
    role: "model",
    content: "",
    isBtw: isBtwActive || undefined,
    timestamp: Date.now(),
    modelMetadata: {
      model: params.model,
      temperature: params.temperature,
    },
    isComparison: isComparisonMode || undefined,
    compareModel: isComparisonMode ? compareModelId : undefined,
    contentCompare: isComparisonMode ? "" : undefined,
  };
}

export function applyStreamPatch(
  prev: Message[],
  patch: Partial<Message>
): Message[] {
  if (prev.length === 0) return prev;
  const updated = [...prev];
  const lastIdx = updated.length - 1;
  updated[lastIdx] = {
    ...updated[lastIdx],
    ...patch,
  };
  return updated;
}

export async function runChatGeneration(ctx: StreamRunContext): Promise<void> {
  const {
    history,
    forceThinking = false,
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
    onSaveMessages,
    onAutoCapture,
  } = ctx;

  const resolvedSystemInstruction = assemblePromptContext({
    baseSystemInstruction: params.systemInstruction || "",
    isAgenticMode,
    lastUserContent: history[history.length - 1]?.content || "",
    knowledge,
    draftContent,
    projects,
    activeProjectId,
    sessions,
    elements: {
      includeBaseInstruction: appSettings.sysIncludeBaseInstruction !== false,
      includeAgenticDirective: appSettings.sysIncludeAgenticDirective !== false,
      includeArtifactDirective:
        appSettings.sysIncludeArtifactDirective !== false && !params.structuredOutputEnabled,
      includeKnowledgeMentions: appSettings.sysIncludeKnowledgeMentions !== false,
      includeDraftContext: appSettings.sysIncludeDraftContext !== false,
      includeProjectContext: appSettings.sysIncludeProjectContext !== false,
      includeSessionMentions: appSettings.sysIncludeSessionMentions !== false,
      includeSemanticRag: appSettings.sysIncludeSemanticRag !== false,
    },
    vectorSearch: (query) =>
      vectorIndex.search(query, {
        topK: 3,
        minScore: 0.38,
        filterSource: "knowledge",
      }),
  });

  const effectiveParams: GenerationParams = {
    ...params,
    systemInstruction: resolvedSystemInstruction,
    steeringPrompt:
      appSettings.sysIncludeSteeringPrompt !== false
        ? params.steeringPrompt
        : undefined,
    enableWorkspaceDocs: Boolean(
      params.enableWorkspaceDocs && appSettings.sysIncludeWorkspaceDocs !== false
    ),
    enableGraphing: Boolean(
      params.enableGraphing !== false && appSettings.permissionGraphingCanvas !== false
    ),
    customApiAddons: stripSecretsFromCustomAddons(appSettings.customApiAddons),
    mcpServers: appSettings.mcpServers,
  };

  const currentHistory = pruneHistoryToTokenBudget(history);

  if (isComparisonMode) {
    let fullContentA = "";
    let fullContentB = "";
    let firstTokenTimeA = 0;
    let firstTokenTimeB = 0;
    const startTime = Date.now();

    const runLane = async (
      laneModelId: string,
      isSecondary: boolean
    ): Promise<void> => {
      try {
        const stream = streamChat(
          currentHistory,
          {
            ...effectiveParams,
            model: laneModelId,
          },
          abortController.signal
        );

        let rafPending = false;
        let rafId = 0;
        let lastTokens = 0;
        const flush = () => {
          setMessages((prev) => {
            if (prev.length === 0) return prev;
            const target = prev[prev.length - 1];
            const firstTokenTime = isSecondary ? firstTokenTimeB : firstTokenTimeA;
            const existingTokens = isSecondary
              ? target.compareTiming?.tokens
              : target.timing?.tokens;
            const timing = {
              ttft: firstTokenTime ? firstTokenTime - startTime : 0,
              total: Date.now() - startTime,
              tokens: lastTokens || existingTokens,
            };
            return applyStreamPatch(
              prev,
              isSecondary
                ? { contentCompare: fullContentB, compareTiming: timing }
                : { content: fullContentA, timing }
            );
          });
        };

        try {
          for await (const chunk of stream) {
            if (abortController.signal.aborted) break;
            if (chunk.notice) {
              toast.info(chunk.notice);
            }
            if (chunk.fallbackModel) {
              toast.warning(`Model quota fallback active: switched to ${chunk.fallbackModel}.`);
            }
            if (chunk.text) {
              if (isSecondary) {
                if (firstTokenTimeB === 0) firstTokenTimeB = Date.now();
                fullContentB += chunk.text;
              } else {
                if (firstTokenTimeA === 0) firstTokenTimeA = Date.now();
                fullContentA += chunk.text;
              }
              if (chunk.usageMetadata?.candidatesTokenCount) {
                lastTokens = chunk.usageMetadata.candidatesTokenCount;
              }
              if (!rafPending) {
                rafPending = true;
                rafId = requestAnimationFrame(() => {
                  rafId = 0;
                  rafPending = false;
                  if (!abortController.signal.aborted) {
                    flush();
                  }
                });
              }
            }
          }
        } finally {
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
          rafPending = false;
        }
        flush();
      } catch (err: any) {
        const label = isSecondary ? "Model B" : "Model A";
        console.error(`Comparison ${label} stream error`, err);
        const errorSuffix = `\n\n**${label} Generation Error:** ${err?.message || err}`;
        if (isSecondary) {
          fullContentB += errorSuffix;
        } else {
          fullContentA += errorSuffix;
        }
        setMessages((prev) =>
          applyStreamPatch(
            prev,
            isSecondary
              ? { contentCompare: fullContentB }
              : { content: fullContentA }
          )
        );
      }
    };

    try {
      await Promise.all([
        runLane(params.model, false),
        runLane(compareModelId, true),
      ]);
    } catch (allErr) {
      console.error("Comparison thread group error", allErr);
    }

    setMessages((prev) => {
      onSaveMessages(prev);
      return prev;
    });
    return;
  }

  let fullContent = "";
  const startTime = Date.now();
  let firstTokenTime = 0;
  let generateComplete = false;
  const selfHealTracker = { attempts: 0, maxAttempts: MAX_SELF_HEAL_ATTEMPTS };

  while (!generateComplete && !abortController.signal.aborted) {
    const stream = streamChat(
      currentHistory,
      {
        ...effectiveParams,
        model: forceThinking ? "gemini-pro-latest" : effectiveParams.model,
        thinking: forceThinking ? "high" : effectiveParams.thinking,
      },
      abortController.signal
    );

    let hadFunctionCalls = false;
    let rafPendingMain = false;
    let rafIdMain = 0;
    let lastTokensMain = 0;
    const flushMain = () => {
      setMessages((prev) => {
        if (prev.length === 0) return prev;
        const target = prev[prev.length - 1];
        return applyStreamPatch(prev, {
          content: fullContent,
          timing: {
            ttft: firstTokenTime ? firstTokenTime - startTime : 0,
            total: Date.now() - startTime,
            tokens: lastTokensMain || target.timing?.tokens,
          },
        });
      });
    };

    try {
      for await (const chunk of stream) {
        if (abortController.signal.aborted) break;

        if (chunk.notice) {
          toast.info(chunk.notice);
        }
        if (chunk.fallbackModel) {
          toast.warning(`Model quota fallback active: switched to ${chunk.fallbackModel}.`);
        }

        if (chunk.functionCalls && chunk.functionCalls.length > 0) {
          hadFunctionCalls = true;
          if (rafIdMain) {
            cancelAnimationFrame(rafIdMain);
            rafIdMain = 0;
            rafPendingMain = false;
          }

          currentHistory.push({
            role: "model",
            content: "",
            timestamp: Date.now(),
            toolCalls: chunk.functionCalls,
          });

          const { functionResponses, statusBanner } = await executeAgentToolBatch(
            chunk.functionCalls,
            {
              requestToolApproval,
              sessions,
              knowledge,
              appSettings,
              selfHealTracker,
            },
            (call) => {
              if (abortController.signal.aborted) return;
              setMessages((prev) =>
                applyStreamPatch(prev, {
                  content: `${fullContent}\n\n> Executing Tool: **${call.name}**...`,
                })
              );
            }
          );

          if (abortController.signal.aborted) break;

          currentHistory.push({
            role: "user",
            content: "",
            timestamp: Date.now(),
            toolResponses: functionResponses,
          });

          fullContent = fullContent + statusBanner;
          setMessages((prev) => {
            if (prev.length === 0) return prev;
            const target = prev[prev.length - 1];
            const existingTools = target.toolCalls || [];
            const existingResponses = target.toolResponses || [];
            return applyStreamPatch(prev, {
              toolCalls: [...existingTools, ...chunk.functionCalls!],
              toolResponses: [
                ...existingResponses,
                ...functionResponses.map((r) => r.response),
              ],
              content: fullContent,
            });
          });
          break;
        }

        if (firstTokenTime === 0 && chunk.text) firstTokenTime = Date.now();
        if (chunk.text) {
          fullContent += chunk.text;
          if (chunk.usageMetadata?.candidatesTokenCount) {
            lastTokensMain = chunk.usageMetadata.candidatesTokenCount;
          }
          if (!rafPendingMain) {
            rafPendingMain = true;
            rafIdMain = requestAnimationFrame(() => {
              rafIdMain = 0;
              rafPendingMain = false;
              if (!abortController.signal.aborted) {
                flushMain();
              }
            });
          }
        }
      }
    } finally {
      if (rafIdMain) {
        cancelAnimationFrame(rafIdMain);
        rafIdMain = 0;
      }
      rafPendingMain = false;
    }
    flushMain();

    if (!hadFunctionCalls) {
      generateComplete = true;
    }
  }

  setMessages((prev) => {
    onSaveMessages(prev);
    const lastMsg = prev[prev.length - 1];
    if (lastMsg && lastMsg.role === "model" && lastMsg.content && onAutoCapture) {
      const lastUserMsg = prev.filter((m) => m.role === "user").pop();
      onAutoCapture(lastMsg.content, lastUserMsg?.content || "");
    }
    return prev;
  });
}
