/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AtSign,
  ArrowUp,
  Bookmark,
  Calculator,
  Check,
  Clock,
  CornerDownLeft,
  Cpu,
  FileText,
  Folder,
  Image as ImageIcon,
  MessageSquare,
  Package,
  Paperclip,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Square,
  Terminal,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GenerationTimer } from "./GenerationTimer";
import {
  formatModelContextBadge,
  getModelContextWindowLimit,
  getModelDisplayName,
  getSupportedThinkingLevels,
  getThinkingLevelLabel,
  isThinkingSupportedForModel,
} from "@/constants/models";
import type { GenerationParams, Message } from "@/services/geminiService";
import type * as db from "@/lib/db";
import { cn } from "@/lib/utils";
import {
  calculateDetailedContextBudget,
  computeMentionSuggestions,
  formatContextBudgetSummary,
  hasPromptMathSegments,
  PROMPT_DOMAIN_LABELS,
  PROMPTIONS_PRESETS,
  type PromptDomain,
} from "@/lib/workspaceHelpers";
import {
  decodeTextAttachment,
  isTextAttachment,
  updateTextAttachment,
} from "@/lib/workspaceArchive";
import { stripTrailingSlashToken } from "@/lib/slashCommands";
import { toast } from "sonner";

const InlineMathComposer = lazy(() =>
  import("./EquationEditor").then((m) => ({ default: m.InlineMathComposer }))
);
const PlainTextAttachmentDialog = lazy(() =>
  import("./PlainTextAttachmentDialog").then((m) => ({
    default: m.PlainTextAttachmentDialog,
  }))
);

export interface SlashCommandItem {
  command: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  isSystem?: boolean;
}

export interface ChatComposerProps {
  isCentered: boolean;
  isGenerating: boolean;
  messages: Message[];
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  pendingPasteText: string | null;
  setPendingPasteText: (val: string | null) => void;
  attachedFiles: { mimeType: string; data: string; name: string }[];
  setAttachedFiles: React.Dispatch<
    React.SetStateAction<{ mimeType: string; data: string; name: string }[]>
  >;
  removeAttachedFile: (index: number) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  handleFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handlePaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  handlePasteRaw: (text: string) => void;
  addPastedContentAsAttachment: (text: string) => void;
  handleAttachSession: (session: db.ChatSession) => void;
  attachChatSearchQuery: string;
  setAttachChatSearchQuery: (q: string) => void;
  mentionSearch: string | null;
  setMentionSearch: (val: string | null) => void;
  knowledge: db.KnowledgeItem[];
  draftContent: string;
  projects: db.Project[];
  activeProjectId: string | null;
  sessions: db.ChatSession[];
  currentSessionId: string | null;
  filteredCommands: SlashCommandItem[];
  slashMenuIndex: number;
  setSlashMenuIndex: React.Dispatch<React.SetStateAction<number>>;
  selectSlashCommand: (cmd: string) => void;
  mathComposerOpen: boolean;
  setMathComposerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  promptionsOpen: boolean;
  setPromptionsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  promptDomain: PromptDomain;
  params: GenerationParams;
  handleParamChange: (key: keyof GenerationParams, value: any) => void;
  appSettings: any;
  broadcastActivity: (activity: "typing" | "generating" | "idle", details?: string) => void;
  historyNavIndex: number;
  setHistoryNavIndex: React.Dispatch<React.SetStateAction<number>>;
  unsentDraft: string;
  setUnsentDraft: (val: string) => void;
  unsentDraftFiles: { mimeType: string; data: string; name: string }[];
  setUnsentDraftFiles: (files: { mimeType: string; data: string; name: string }[]) => void;
  getUniquePromptsHistory: () => {
    content: string;
    files: { mimeType: string; data: string; name: string }[];
  }[];
  handleSend: () => void;
  stopGeneration: () => void;
  isCompactingContext: boolean;
  handleCompactContext: () => void;
  indexedChunkCount?: number;
  promptQueue: {
    content: string;
    files: { mimeType: string; data: string; name: string }[];
  }[];
  setPromptQueue: React.Dispatch<
    React.SetStateAction<
      {
        content: string;
        files: { mimeType: string; data: string; name: string }[];
      }[]
    >
  >;
  onOpenKnowledgeHub?: () => void;
}

export const ChatComposer: React.FC<ChatComposerProps> = memo(({
  isCentered,
  isGenerating,
  messages,
  input,
  setInput,
  pendingPasteText,
  setPendingPasteText,
  attachedFiles,
  setAttachedFiles,
  removeAttachedFile,
  fileInputRef,
  textareaRef,
  handleFileUpload,
  handlePaste,
  handlePasteRaw,
  addPastedContentAsAttachment,
  handleAttachSession,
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
  filteredCommands,
  slashMenuIndex,
  setSlashMenuIndex,
  selectSlashCommand,
  mathComposerOpen,
  setMathComposerOpen,
  promptionsOpen,
  setPromptionsOpen,
  promptDomain,
  params,
  handleParamChange,
  appSettings,
  broadcastActivity,
  historyNavIndex,
  setHistoryNavIndex,
  unsentDraft,
  setUnsentDraft,
  unsentDraftFiles,
  setUnsentDraftFiles,
  getUniquePromptsHistory,
  handleSend,
  stopGeneration,
  isCompactingContext,
  handleCompactContext,
  indexedChunkCount = 0,
  promptQueue,
  setPromptQueue,
  onOpenKnowledgeHub,
}) => {
  const matchSlash =
    !appSettings.simplePlugAndPlayMode && input.match(/(?:^|\s)\/(\w*)$/);
  const isSlashSearch = !!matchSlash;
  const slashQuery = matchSlash ? matchSlash[1] : "";
  const [slashKeyboardNav, setSlashKeyboardNav] = useState(false);
  const [editingAttachmentIdx, setEditingAttachmentIdx] = useState<number | null>(null);
  const mathFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attachSearchFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (mathFocusTimerRef.current) clearTimeout(mathFocusTimerRef.current);
      if (attachSearchFocusTimerRef.current) clearTimeout(attachSearchFocusTimerRef.current);
    };
  }, []);

  const activeSlashIndex =
    filteredCommands.length > 0
      ? Math.min(slashMenuIndex, filteredCommands.length - 1)
      : 0;

  useEffect(() => {
    if (!isSlashSearch) {
      setSlashKeyboardNav(false);
    }
  }, [isSlashSearch]);

  useEffect(() => {
    if (
      editingAttachmentIdx !== null &&
      (editingAttachmentIdx < 0 || editingAttachmentIdx >= attachedFiles.length)
    ) {
      setEditingAttachmentIdx(null);
    }
  }, [attachedFiles.length, editingAttachmentIdx]);

  const insertAttachmentTextInline = useCallback(
    (idx: number, overrideText?: string) => {
      const target = attachedFiles[idx];
      if (!target) return;
      const resolvedText =
        overrideText !== undefined ? overrideText : decodeTextAttachment(target.data);
      handlePasteRaw(resolvedText);
      removeAttachedFile(idx);
      toast.success("Inserted attachment text inline.");
    },
    [attachedFiles, handlePasteRaw, removeAttachedFile]
  );

  const editingAttachment =
    editingAttachmentIdx !== null ? attachedFiles[editingAttachmentIdx] || null : null;
  const editingAttachmentInitialText = useMemo(
    () => (editingAttachment ? decodeTextAttachment(editingAttachment.data) : ""),
    [editingAttachment]
  );
  const supportedThinkingLevels = useMemo(
    () => getSupportedThinkingLevels(params.model),
    [params.model]
  );
  const isThinkingSupported = useMemo(
    () => isThinkingSupportedForModel(params.model),
    [params.model]
  );

  const activeProjectObj = useMemo(
    () => (activeProjectId ? projects.find((p) => p.id === activeProjectId) || null : null),
    [activeProjectId, projects]
  );

  const modelWindowLimit = useMemo(
    () => getModelContextWindowLimit(params.model),
    [params.model]
  );
  const modelWindowBadge = useMemo(
    () => formatModelContextBadge(modelWindowLimit),
    [modelWindowLimit]
  );

  const contextBudget = useMemo(
    () =>
      calculateDetailedContextBudget({
        input,
        attachedFiles,
        messages,
        systemInstruction: params.systemInstruction,
        steeringPrompt: params.steeringPrompt,
        knowledge,
        draftContent,
        activeProject: activeProjectObj,
        sessions,
        indexedChunkCount,
        maxOutputTokens: params.maxOutputTokens,
        modelWindowLimit,
        systemElements: {
          includeBaseInstruction: appSettings.sysIncludeBaseInstruction !== false,
          includeSteeringPrompt: appSettings.sysIncludeSteeringPrompt !== false,
          includeKnowledgeMentions: appSettings.sysIncludeKnowledgeMentions !== false,
          includeDraftContext: appSettings.sysIncludeDraftContext !== false,
          includeProjectContext: appSettings.sysIncludeProjectContext !== false,
          includeSessionMentions: appSettings.sysIncludeSessionMentions !== false,
        },
      }),
    [
      input,
      attachedFiles,
      messages,
      params.systemInstruction,
      params.steeringPrompt,
      knowledge,
      draftContent,
      activeProjectObj,
      sessions,
      indexedChunkCount,
      params.maxOutputTokens,
      modelWindowLimit,
      appSettings.sysIncludeBaseInstruction,
      appSettings.sysIncludeSteeringPrompt,
      appSettings.sysIncludeKnowledgeMentions,
      appSettings.sysIncludeDraftContext,
      appSettings.sysIncludeProjectContext,
      appSettings.sysIncludeSessionMentions,
    ]
  );

  const contextBudgetSummary = useMemo(
    () => formatContextBudgetSummary(contextBudget, modelWindowBadge),
    [contextBudget, modelWindowBadge]
  );

  const hasPromptMath = useMemo(() => hasPromptMathSegments(input), [input]);
  const otherSessions = useMemo(
    () => sessions.filter((s) => s.id !== currentSessionId),
    [sessions, currentSessionId]
  );

  const mentionSuggestions = useMemo(
    () =>
      computeMentionSuggestions({
        mentionSearch,
        knowledge,
        draftContent,
        activeProjectObj,
        otherSessions,
      }),
    [mentionSearch, knowledge, draftContent, activeProjectObj, otherSessions]
  );

  const handlePromptValueChange = useCallback(
    (val: string) => {
      setInput(val);
      setSlashKeyboardNav(false);
      setSlashMenuIndex(0);
      if (val.trim()) {
        broadcastActivity("typing");
      } else {
        broadcastActivity("idle");
      }
      setHistoryNavIndex(-1);
      const match = val.match(/(?:^|\s)@(\w*)$/);
      if (match) {
        setMentionSearch(match[1].toLowerCase());
      } else {
        setMentionSearch(null);
      }
    },
    [broadcastActivity, setHistoryNavIndex, setInput, setMentionSearch, setSlashMenuIndex]
  );

  const handleSlashOrMentionKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>): boolean => {
      if (isSlashSearch && filteredCommands.length > 0) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setSlashKeyboardNav(true);
          setSlashMenuIndex((prev) => {
            const next = (prev + 1) % filteredCommands.length;
            const nextCmd = filteredCommands[next]?.command;
            if (nextCmd) {
              window.requestAnimationFrame(() => {
                document
                  .getElementById(`slash-cmd-${nextCmd.slice(1)}`)
                  ?.scrollIntoView({ block: "nearest" });
              });
            }
            return next;
          });
          return true;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          setSlashKeyboardNav(true);
          setSlashMenuIndex((prev) => {
            const next =
              (prev - 1 + filteredCommands.length) % filteredCommands.length;
            const nextCmd = filteredCommands[next]?.command;
            if (nextCmd) {
              window.requestAnimationFrame(() => {
                document
                  .getElementById(`slash-cmd-${nextCmd.slice(1)}`)
                  ?.scrollIntoView({ block: "nearest" });
              });
            }
            return next;
          });
          return true;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          const selectedCmd =
            filteredCommands[Math.min(slashMenuIndex, filteredCommands.length - 1)]
              ?.command;
          if (selectedCmd) {
            selectSlashCommand(selectedCmd);
          }
          return true;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setInput((prev) => stripTrailingSlashToken(prev));
          return true;
        }
      }
      if (mentionSearch !== null && e.key === "Escape") {
        e.preventDefault();
        setMentionSearch(null);
        return true;
      }
      return false;
    },
    [
      filteredCommands,
      isSlashSearch,
      mentionSearch,
      selectSlashCommand,
      setInput,
      setMentionSearch,
      setSlashMenuIndex,
      slashMenuIndex,
    ]
  );

  return (
    <>
      <GenerationTimer
        isGenerating={isGenerating}
        lastMessageRole={messages[messages.length - 1]?.role}
        lastTiming={messages[messages.length - 1]?.timing}
      />

      {pendingPasteText !== null && (
        <div className="mb-3 p-3 bg-primary/[0.03] border border-primary/25 rounded-2xl animate-in fade-in slide-in-from-bottom-2 duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-sans">
            <div className="space-y-1 text-left">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                Ingestion Wizard: Long Paste Detected
              </span>
              <p className="text-[11px] text-muted-foreground leading-normal">
                You pasted a snippet of{" "}
                <strong className="text-foreground font-mono tabular-nums">
                  {pendingPasteText.length.toLocaleString()}
                </strong>{" "}
                characters (~
                <span className="font-mono tabular-nums">
                  {Math.ceil(pendingPasteText.length / 4)}
                </span>{" "}
                tokens). Select processing option:
              </p>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 text-[11px] font-semibold hover:bg-muted cursor-pointer"
                onClick={() => setPendingPasteText(null)}
              >
                Discard
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-[11px] font-semibold border-border/50 cursor-pointer gap-1.5"
                onClick={() => {
                  handlePasteRaw(pendingPasteText);
                  setPendingPasteText(null);
                }}
              >
                <FileText className="w-3.5 h-3.5" />
                Paste as Text
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                className="h-8 text-[11px] font-semibold text-primary-foreground bg-primary hover:bg-primary/90 shadow-xs cursor-pointer gap-1.5"
                onClick={() => {
                  addPastedContentAsAttachment(pendingPasteText);
                  setPendingPasteText(null);
                }}
              >
                <Package className="w-3.5 h-3.5" />
                Convert to Attachment
              </Button>
            </div>
          </div>
        </div>
      )}

      {attachedFiles.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-3">
          {attachedFiles.map((file, idx) => {
            const canEditText = isTextAttachment(file);
            return (
              <div
                key={idx}
                className="flex items-center gap-1.5 bg-background border px-2.5 py-1.5 rounded-lg text-xs font-medium shadow-xs hover:border-primary/50 transition-colors"
                id={`attachment-badge-${idx}`}
              >
                {canEditText ? (
                  <button
                    type="button"
                    id={`edit-attachment-${idx}`}
                    aria-label={`Inspect or edit ${file.name}`}
                    onClick={() => setEditingAttachmentIdx(idx)}
                    className="flex items-center gap-1.5 min-w-0 text-left hover:text-primary transition-colors cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="truncate max-w-[160px]">{file.name}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 min-w-0">
                    {file.mimeType.startsWith("image/") ? (
                      <ImageIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                    )}
                    <span className="truncate max-w-[150px]">{file.name}</span>
                  </div>
                )}

                {canEditText && (
                  <button
                    type="button"
                    id={`inline-attachment-${idx}`}
                    onClick={() => insertAttachmentTextInline(idx)}
                    title="Insert text inline into message"
                    aria-label={`Insert ${file.name} inline`}
                    className="hover:text-primary ml-0.5 opacity-60 hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <CornerDownLeft className="w-3 h-3" />
                  </button>
                )}

                <button
                  type="button"
                  id={`remove-attachment-${idx}`}
                  onClick={() => removeAttachedFile(idx)}
                  title="Remove attachment"
                  aria-label={`Remove ${file.name}`}
                  className="hover:text-destructive ml-0.5 opacity-60 hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {editingAttachment && editingAttachmentIdx !== null && (
        <Suspense fallback={null}>
          <PlainTextAttachmentDialog
            open={editingAttachmentIdx !== null}
            onOpenChange={(open) => {
              if (!open) setEditingAttachmentIdx(null);
            }}
            initialName={editingAttachment.name}
            initialText={editingAttachmentInitialText}
            onSave={(nextText, nextName) => {
              setAttachedFiles((prev) =>
                prev.map((item, i) =>
                  i === editingAttachmentIdx
                    ? updateTextAttachment(item, nextText, nextName)
                    : item
                )
              );
              toast.success("Updated attachment text.");
            }}
            onInsertInline={(textToInsert) => {
              insertAttachmentTextInline(editingAttachmentIdx, textToInsert);
            }}
          />
        </Suspense>
      )}

      <div
        className={cn(
          "relative group border border-border/50 hover:border-border/70 bg-muted/15 focus-within:bg-muted/20 focus-within:border-primary/50 rounded-2xl transition-colors duration-150 flex flex-col",
          isCentered ? "shadow-sm hover:shadow-md focus-within:shadow-lg" : "shadow-xs"
        )}
      >
        {mentionSuggestions && (
              <div
                className={cn(
                  "absolute left-0 w-[22rem] max-w-[calc(100vw-2rem)] bg-background/95 backdrop-blur-md border border-border/80 rounded-xl shadow-lg overflow-hidden animate-in fade-in z-50",
                  isCentered
                    ? "top-[calc(100%+8px)] slide-in-from-top-2"
                    : "bottom-[calc(100%+8px)] slide-in-from-bottom-2"
                )}
              >
                <div className="px-3 py-2 bg-muted/60 border-b text-[11px] font-semibold text-muted-foreground flex items-center justify-between select-none">
                  <div className="flex items-center gap-1.5 text-primary">
                    <AtSign className="w-3.5 h-3.5" />
                    <span>Workspace Context Mentions</span>
                  </div>
                  <span className="text-[11px] font-mono text-muted-foreground/75">
                    {mentionSuggestions.hasAny ? "Select to attach" : "No matches"}
                  </span>
                </div>
                <div
                  className={cn(
                    "overflow-y-auto p-1.5 space-y-1 scrollbar-custom",
                    isCentered
                      ? "max-h-[min(19rem,42vh)]"
                      : "max-h-[min(16rem,45vh)]"
                  )}
                >
                  {!mentionSuggestions.hasAny && (
                    <div className="px-2.5 py-2.5 rounded-lg bg-muted/25 border border-dashed border-border/50 space-y-2">
                      <p className="text-xs font-medium text-foreground/90">
                        {mentionSearch
                          ? `No workspace mentions matching "@${mentionSearch}"`
                          : "No workspace context available yet"}
                      </p>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        Add notes in Knowledge Hub, start a document draft, or open another chat to attach context with <code className="font-mono text-foreground/80">@</code>.
                      </p>
                      {onOpenKnowledgeHub && (
                        <button
                          type="button"
                          onClick={() => {
                            setInput((prev) => prev.replace(/((?:^|\s))@\w*$/, "$1"));
                            setMentionSearch(null);
                            onOpenKnowledgeHub();
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-primary/10 hover:bg-primary/15 text-primary border border-primary/25 transition-colors cursor-pointer"
                        >
                          <Bookmark className="w-3 h-3 shrink-0" />
                          <span>Add notes in Knowledge Hub</span>
                        </button>
                      )}
                    </div>
                  )}

                  {mentionSuggestions.matchDraft && (
                    <button
                      type="button"
                      className="w-full text-left flex items-start gap-2.5 px-2.5 py-1.5 hover:bg-muted/80 rounded-lg transition-colors cursor-pointer group"
                      onClick={() => {
                        const newInput = input.replace(
                          /((?:^|\s))@(\w*)$/,
                          "$1@draft "
                        );
                        setInput(newInput);
                        setMentionSearch(null);
                        textareaRef.current?.focus();
                      }}
                    >
                      <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-foreground">
                            @draft
                          </span>
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                            Document Draft
                          </span>
                        </div>
                        <span className="text-[11px] text-muted-foreground line-clamp-1 font-mono tabular-nums">
                          Includes active {draftContent.length.toLocaleString()}{" "}
                          chars from Document Workstation
                        </span>
                      </div>
                    </button>
                  )}

                  {mentionSuggestions.matchProject && activeProjectObj && (
                    <button
                      type="button"
                      className="w-full text-left flex items-start gap-2.5 px-2.5 py-1.5 hover:bg-muted/80 rounded-lg transition-colors cursor-pointer group"
                      onClick={() => {
                        const newInput = input.replace(
                          /((?:^|\s))@(\w*)$/,
                          "$1@project "
                        );
                        setInput(newInput);
                        setMentionSearch(null);
                        textareaRef.current?.focus();
                      }}
                    >
                      <Folder className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-foreground">
                            @project
                          </span>
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                            Project Scope
                          </span>
                        </div>
                        <span className="text-[11px] text-muted-foreground line-clamp-1">
                          {activeProjectObj.name}{" "}
                          {activeProjectObj.description
                            ? `— ${activeProjectObj.description}`
                            : ""}
                        </span>
                      </div>
                    </button>
                  )}

                  {mentionSuggestions.filteredKnowledge.map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      id={`mention-knowledge-${k.id}`}
                      className="w-full text-left flex items-start gap-2.5 px-2.5 py-1.5 hover:bg-muted/80 rounded-lg transition-colors cursor-pointer group"
                      onClick={() => {
                        const newInput = input.replace(
                          /((?:^|\s))@(\w*)$/,
                          `$1@${k.subject} `
                        );
                        setInput(newInput);
                        setMentionSearch(null);
                        textareaRef.current?.focus();
                      }}
                    >
                      <Bookmark className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-foreground truncate">
                            @{k.subject}
                          </span>
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                            Knowledge Note
                          </span>
                        </div>
                        <span className="text-[11px] text-muted-foreground line-clamp-1">
                          {k.content}
                        </span>
                      </div>
                    </button>
                  ))}

                  {mentionSuggestions.filteredSessions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="w-full text-left flex items-start gap-2.5 px-2.5 py-1.5 hover:bg-muted/80 rounded-lg transition-colors cursor-pointer group"
                      onClick={() => {
                        const newInput = input.replace(
                          /((?:^|\s))@(\w*)$/,
                          `$1@session:"${s.title}" `
                        );
                        setInput(newInput);
                        setMentionSearch(null);
                        textareaRef.current?.focus();
                      }}
                    >
                      <Clock className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium text-foreground truncate">
                            @{s.title}
                          </span>
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                            Past Session
                          </span>
                        </div>
                        <span className="text-[11px] text-muted-foreground line-clamp-1 tabular-nums">
                          {s.messages?.length || 0} messages ·{" "}
                          {new Date(s.updatedAt).toLocaleDateString()}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

        {isSlashSearch && filteredCommands.length > 0 && (
          <div
            className={cn(
              "absolute left-0 right-0 bg-background/95 backdrop-blur-md border border-border/75 shadow-lg rounded-xl overflow-hidden animate-in fade-in z-50",
              isCentered
                ? "top-[calc(100%+8px)] slide-in-from-top-2"
                : "bottom-[calc(100%+8px)] slide-in-from-bottom-2"
            )}
          >
            <div className="px-3.5 py-2 border-b border-border/40 flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground select-none">
              <div className="flex items-center gap-2 min-w-0">
                <Terminal className="w-3.5 h-3.5 text-muted-foreground/80 shrink-0" />
                <span className="truncate">
                  {slashQuery
                    ? `Matching commands (${filteredCommands.length})`
                    : "Commands"}
                </span>
              </div>
              <span className="text-[11px] text-muted-foreground/65 font-mono shrink-0">
                ↑↓ · Enter
              </span>
            </div>

            <div
              className={cn(
                "overflow-y-auto p-1 scrollbar-custom",
                isCentered
                  ? "max-h-[min(20rem,44vh)]"
                  : "max-h-[min(17rem,45vh)]"
              )}
            >
              <div className="flex flex-col gap-0.5">
                {filteredCommands.map((cmd, idx) => {
                  const isSelected = slashKeyboardNav && activeSlashIndex === idx;
                  const CmdIcon = cmd.icon;
                  return (
                    <button
                      key={cmd.command}
                      type="button"
                      id={`slash-cmd-${cmd.command.slice(1)}`}
                      className={cn(
                        "w-full text-left flex items-center gap-3 px-3 py-2 transition-colors duration-100 rounded-lg focus-visible:outline-none focus-visible:bg-muted select-none cursor-pointer",
                        isSelected
                          ? "bg-muted/85 text-foreground"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                      )}
                      onClick={() => selectSlashCommand(cmd.command)}
                    >
                      <CmdIcon
                        className={cn(
                          "w-3.5 h-3.5 shrink-0 transition-colors",
                          isSelected
                            ? "text-primary"
                            : "text-muted-foreground/75"
                        )}
                      />
                      <span
                        className={cn(
                          "font-mono text-[12.5px] font-medium w-28 shrink-0 truncate",
                          isSelected ? "text-primary" : "text-foreground"
                        )}
                      >
                        {cmd.command}
                      </span>
                      <span className="text-xs text-muted-foreground/80 truncate flex-1">
                        {cmd.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {slashKeyboardNav &&
                filteredCommands[activeSlashIndex]?.description && (
                  <div className="mt-1 px-3 py-1.5 border-t border-border/30 flex items-center gap-2 select-none">
                    <span className="text-[11px] text-muted-foreground/85 truncate">
                      {filteredCommands[activeSlashIndex].description}
                    </span>
                  </div>
                )}
            </div>
          </div>
        )}

        {mathComposerOpen ? (
          <Suspense
            fallback={
              <div className="min-h-[104px] px-4 py-3.5 flex items-center text-xs text-muted-foreground font-mono">
                Loading inline math engine...
              </div>
            }
          >
            <InlineMathComposer
              value={input}
              onChangeValue={handlePromptValueChange}
              onSubmit={() => {
                if (mentionSearch === null) {
                  handleSend();
                }
              }}
              onClose={() => {
                setMathComposerOpen(false);
                if (mathFocusTimerRef.current) {
                  clearTimeout(mathFocusTimerRef.current);
                }
                mathFocusTimerRef.current = setTimeout(() => textareaRef.current?.focus(), 20);
              }}
              isCentered={isCentered}
              isMacMode={!!appSettings.mathMacShortcutsEnabled}
              showMacShortcutBar={!!appSettings.showMathMacShortcutBar}
              enterSendsMessage={appSettings.enterSendsMessage !== false}
              suppressFloatingBar={isSlashSearch || mentionSearch !== null}
              onSlashOrMentionKeyDown={handleSlashOrMentionKeyDown}
              onPaste={handlePaste}
            />
          </Suspense>
        ) : (
          <Textarea
            ref={textareaRef}
            onPaste={handlePaste}
            spellCheck={false}
            data-gramm="false"
            data-gramm_editor="false"
            data-enable-grammarly="false"
            placeholder={`Message ${getModelDisplayName(params.model)}...`}
            className={cn(
              "w-full bg-transparent border-0 ring-0 focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0 focus:ring-offset-0 border-transparent focus:border-transparent focus-visible:border-transparent outline-none resize-none text-[14px] md:text-[15px] placeholder:text-muted-foreground/45 transition-colors scrollbar-custom shadow-none",
              isCentered ? "min-h-[104px]" : "min-h-[68px]"
            )}
            style={{
              border: "none",
              boxShadow: "none",
              paddingLeft: "16px",
              paddingRight: "16px",
              paddingTop: "14px",
              paddingBottom: "8px",
            }}
            value={input}
            onChange={(e) => handlePromptValueChange(e.target.value)}
            onKeyDown={(e) => {
              if (handleSlashOrMentionKeyDown(e)) return;

              if (
                appSettings.promptHistoryNavEnabled &&
                !isSlashSearch &&
                mentionSearch === null
              ) {
                if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                  let allowed = false;
                  const type = appSettings.promptHistoryNavLimitType || "empty";
                  const limitVal = appSettings.promptHistoryNavLimitVal ?? 10;

                  if (type === "empty") {
                    allowed = input === "";
                  } else if (type === "chars") {
                    allowed = historyNavIndex >= 0 || input.length <= limitVal;
                  } else if (type === "words") {
                    const words = input.trim().split(/\s+/).filter(Boolean).length;
                    allowed = historyNavIndex >= 0 || words <= limitVal;
                  }

                  if (allowed) {
                    const prompts = getUniquePromptsHistory();
                    if (prompts.length > 0) {
                      if (e.key === "ArrowUp") {
                        e.preventDefault();
                        let nextIndex = historyNavIndex + 1;
                        if (historyNavIndex === -1) {
                          setUnsentDraft(input);
                          setUnsentDraftFiles(attachedFiles);
                          nextIndex = 0;
                        }
                        if (nextIndex < prompts.length) {
                          setHistoryNavIndex(nextIndex);
                          setInput(prompts[nextIndex].content);
                          setAttachedFiles(prompts[nextIndex].files || []);
                        }
                      } else if (e.key === "ArrowDown") {
                        e.preventDefault();
                        if (historyNavIndex > 0) {
                          const nextIndex = historyNavIndex - 1;
                          setHistoryNavIndex(nextIndex);
                          setInput(prompts[nextIndex].content);
                          setAttachedFiles(prompts[nextIndex].files || []);
                        } else if (historyNavIndex === 0) {
                          setHistoryNavIndex(-1);
                          setInput(unsentDraft);
                          setAttachedFiles(unsentDraftFiles);
                        }
                      }
                      return;
                    }
                  }
                }
              }

              if (e.key === "Enter") {
                if (e.shiftKey) return;
                if (e.ctrlKey || e.metaKey) {
                  e.preventDefault();
                  if (mentionSearch === null) {
                    handleSend();
                  }
                  return;
                }
                const enterSends = appSettings.enterSendsMessage !== false;
                if (enterSends) {
                  e.preventDefault();
                  if (mentionSearch === null) {
                    handleSend();
                  }
                }
              }
            }}
          />
        )}

        {promptionsOpen && (
          <div className="px-3 py-2 border-t border-border/40 bg-muted/15 flex flex-col gap-2 transition-colors">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-amber-500" />
                <span className="text-[11px] font-semibold text-muted-foreground">
                  Style
                </span>
                <span className="px-1.5 py-0.5 rounded-md text-[11px] font-medium bg-primary/10 text-primary">
                  {PROMPT_DOMAIN_LABELS[promptDomain]}
                </span>
              </div>
              <div className="flex items-center gap-1">
                {params.steeringPrompt && (
                  <button
                    type="button"
                    onClick={() => {
                      handleParamChange("steeringPrompt", "");
                      toast.success("Style cleared");
                    }}
                    className="text-[11px] text-muted-foreground hover:text-destructive flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-muted/60 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Clear</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPromptionsOpen(false)}
                  className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted/60 cursor-pointer"
                  title="Close style presets"
                  aria-label="Close style presets"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {PROMPTIONS_PRESETS[promptDomain].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => {
                    const newVal =
                      params.steeringPrompt === opt.prompt ? "" : opt.prompt;
                    handleParamChange("steeringPrompt", newVal);
                    toast.success(
                      newVal ? `Style: ${opt.label}` : "Style cleared"
                    );
                  }}
                  className={cn(
                    "px-2 py-1 rounded-lg text-[11px] font-medium transition-colors border cursor-pointer",
                    params.steeringPrompt === opt.prompt
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-400 font-semibold"
                      : "bg-background/60 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {params.steeringPrompt && (
              <div className="text-[11px] text-muted-foreground/80 bg-background/50 border border-border/40 rounded-lg px-2 py-1 flex items-center justify-between gap-2">
                <span className="truncate italic">"{params.steeringPrompt}"</span>
                <button
                  type="button"
                  onClick={() => {
                    handleParamChange("steeringPrompt", "");
                    toast.success("Steering prompt cleared");
                  }}
                  className="text-muted-foreground hover:text-destructive shrink-0 cursor-pointer"
                  title="Remove steering"
                  aria-label="Remove steering prompt"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted/85 rounded-lg shrink-0 cursor-pointer flex items-center justify-center p-0 transition-colors"
                    title="Attach Files & Context"
                    aria-label="Attach Files and Context"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                }
              />
              <DropdownMenuContent
                align="start"
                className="w-[230px] p-1 bg-popover/95 backdrop-blur-md border border-border/70 rounded-xl shadow-lg animate-in fade-in zoom-in-95"
              >
                <DropdownMenuItem
                  onClick={() => fileInputRef.current?.click()}
                  className="cursor-pointer gap-2"
                >
                  <Paperclip className="w-4 h-4 text-muted-foreground" />
                  <div className="flex-1 flex items-center justify-between">
                    <span>Add files or photos</span>
                    <span className="text-[11px] font-mono text-muted-foreground/70 bg-muted px-1 py-0.5 rounded">
                      Ctrl+U
                    </span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={async () => {
                    if (
                      typeof navigator === "undefined" ||
                      !navigator.mediaDevices?.getDisplayMedia
                    ) {
                      toast.info(
                        "Screen capture is unavailable in this browser context — paste a screenshot with Ctrl/Cmd+V or attach an image file."
                      );
                      return;
                    }
                    try {
                      const stream = await navigator.mediaDevices.getDisplayMedia({
                        video: true,
                      });
                      const video = document.createElement("video");
                      video.srcObject = stream;
                      video.muted = true;
                      await video.play();
                      await new Promise((r) => window.setTimeout(r, 120));
                      const canvas = document.createElement("canvas");
                      canvas.width = video.videoWidth || 1280;
                      canvas.height = video.videoHeight || 720;
                      const ctx = canvas.getContext("2d");
                      if (ctx) {
                        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                        const dataUrl = canvas.toDataURL("image/png");
                        const base64 = dataUrl.split(",")[1];
                        if (base64) {
                          const stamp = new Date()
                            .toISOString()
                            .replace(/[:.]/g, "-")
                            .slice(0, 19);
                          setAttachedFiles((prev) => [
                            ...prev,
                            {
                              mimeType: "image/png",
                              data: base64,
                              name: `screenshot-${stamp}.png`,
                            },
                          ]);
                          toast.success("Screenshot captured and attached.");
                        }
                      }
                      stream.getTracks().forEach((t) => t.stop());
                    } catch (err: any) {
                      if (err?.name !== "AbortError" && err?.name !== "NotAllowedError") {
                        toast.info(
                          "Screen capture blocked — paste directly with Ctrl/Cmd+V or attach an image file."
                        );
                      }
                    }
                  }}
                  className="cursor-pointer gap-2"
                >
                  <ImageIcon className="w-4 h-4 text-muted-foreground" />
                  <span>Capture screen</span>
                </DropdownMenuItem>

                <DropdownMenuSub
                  onOpenChange={(open) => {
                    if (!open) {
                      setAttachChatSearchQuery("");
                    }
                  }}
                >
                  <DropdownMenuSubTrigger className="cursor-pointer gap-2">
                    <MessageSquare className="w-4 h-4 text-muted-foreground" />
                    <span>Attach previous chat</span>
                  </DropdownMenuSubTrigger>
                  <DropdownMenuPortal>
                    <DropdownMenuSubContent className="p-0 flex flex-col w-[260px] bg-popover/95 backdrop-blur-md border border-border/70 rounded-xl shadow-lg overflow-hidden">
                      <div className="p-2 border-b border-border/40 bg-muted/20">
                        <input
                          type="text"
                          placeholder="Search conversations..."
                          value={attachChatSearchQuery}
                          onChange={(e) => setAttachChatSearchQuery(e.target.value)}
                          onKeyDown={(e) => e.stopPropagation()}
                          onPointerDown={(e) => e.stopPropagation()}
                          className="w-full text-xs px-2.5 py-1.5 bg-background border border-border/50 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg outline-none transition-colors placeholder:text-muted-foreground/50 text-foreground"
                          ref={(el) => {
                            if (el) {
                              if (attachSearchFocusTimerRef.current) {
                                clearTimeout(attachSearchFocusTimerRef.current);
                              }
                              attachSearchFocusTimerRef.current = setTimeout(() => {
                                el.focus();
                              }, 30);
                            }
                          }}
                        />
                      </div>

                      <div className="p-1 max-h-[220px] overflow-y-auto scrollbar-custom flex flex-col gap-0.5">
                        {otherSessions.length === 0 ? (
                          <div className="p-4 text-xs text-muted-foreground text-center">
                            No prior conversations found
                          </div>
                        ) : (
                          (() => {
                            const filtered = !attachChatSearchQuery.trim()
                              ? otherSessions
                              : otherSessions.filter((s) =>
                                  (s.title || "Untitled Chat")
                                    .toLowerCase()
                                    .includes(attachChatSearchQuery.toLowerCase())
                                );

                            if (filtered.length === 0) {
                              return (
                                <div className="p-4 text-xs text-muted-foreground text-center">
                                  No matching chats found
                                </div>
                              );
                            }

                            return filtered.map((s) => (
                              <DropdownMenuItem
                                key={s.id}
                                onClick={() => handleAttachSession(s)}
                                className="cursor-pointer text-xs truncate max-w-[250px] p-2 rounded-lg flex items-center"
                              >
                                <MessageSquare className="w-3.5 h-3.5 mr-2 shrink-0 text-muted-foreground" />
                                <span className="truncate">
                                  {s.title || "Untitled Chat"}
                                </span>
                              </DropdownMenuItem>
                            ));
                          })()
                        )}
                      </div>
                    </DropdownMenuSubContent>
                  </DropdownMenuPortal>
                </DropdownMenuSub>

                {(draftContent.trim().length > 0 || activeProjectObj) && (
                  <>
                    <DropdownMenuSeparator />
                    {draftContent.trim().length > 0 && (
                      <DropdownMenuItem
                        onClick={() => {
                          setInput((prev) => {
                            const trimmed = prev.trimEnd();
                            return trimmed ? `${trimmed} @draft ` : "@draft ";
                          });
                          textareaRef.current?.focus();
                        }}
                        className="cursor-pointer gap-2"
                      >
                        <FileText className="w-4 h-4 text-muted-foreground" />
                        <span>Reference active draft (@draft)</span>
                      </DropdownMenuItem>
                    )}
                    {activeProjectObj && (
                      <DropdownMenuItem
                        onClick={() => {
                          setInput((prev) => {
                            const trimmed = prev.trimEnd();
                            return trimmed ? `${trimmed} @project ` : "@project ";
                          });
                          textareaRef.current?.focus();
                        }}
                        className="cursor-pointer gap-2"
                      >
                        <Folder className="w-4 h-4 text-muted-foreground" />
                        <span className="truncate">
                          Reference {activeProjectObj.name} (@project)
                        </span>
                      </DropdownMenuItem>
                    )}
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {!appSettings.simplePlugAndPlayMode && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label={mathComposerOpen ? "Close Inline Math Composer" : "Open Inline Math Composer"}
                      onClick={() => setMathComposerOpen((prev) => !prev)}
                      className={cn(
                        "h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted/80 rounded-lg shrink-0 cursor-pointer flex items-center justify-center p-0 transition-colors",
                        mathComposerOpen
                          ? "bg-primary/15 text-primary hover:bg-primary/20"
                          : hasPromptMath
                          ? "bg-primary/5 text-primary/80 hover:bg-primary/10"
                          : ""
                      )}
                    >
                      <Calculator className="w-4 h-4" />
                    </button>
                  }
                />
                <TooltipContent>
                  {mathComposerOpen
                    ? "Close Inline Math Composer"
                    : "Inline Mathematical Equation Editor"}
                </TooltipContent>
              </Tooltip>
            )}

            {!appSettings.simplePlugAndPlayMode && (
              <button
                type="button"
                aria-label="Response style options"
                onClick={() => setPromptionsOpen((prev) => !prev)}
                className={cn(
                  "h-8 px-2 text-muted-foreground hover:text-foreground hover:bg-muted/80 rounded-lg shrink-0 cursor-pointer flex items-center gap-1.5 transition-colors",
                  promptionsOpen || params.steeringPrompt
                    ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/15"
                    : ""
                )}
              >
                <Sliders className="w-4 h-4" />
                <span className="text-[11px] font-medium hidden sm:inline">
                  Style
                </span>
                {params.steeringPrompt && (
                  <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400">
                    · On
                  </span>
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              type="file"
              multiple
              className="hidden"
              ref={fileInputRef}
              onChange={handleFileUpload}
            />

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label="Context token budget details"
                    className="h-8 px-2.5 rounded-lg shrink-0 cursor-default flex items-center gap-1.5 text-[11px] font-mono tabular-nums transition-colors border border-border/50 text-muted-foreground hover:text-foreground bg-background/50 hover:bg-muted/40"
                  >
                    <Cpu className="w-3.5 h-3.5 text-primary/70 shrink-0" />
                    <span>{contextBudgetSummary.primaryText}</span>
                    <span className="text-[11px] text-muted-foreground/70 hidden sm:inline">
                      {contextBudgetSummary.windowText}
                    </span>
                  </button>
                }
              />
              <TooltipContent className="w-72 flex flex-col gap-2 text-xs font-mono tabular-nums p-3.5 bg-card border shadow-md rounded-xl text-card-foreground">
                <div className="font-sans font-semibold text-foreground text-xs border-b border-border/40 pb-1.5 flex items-center justify-between">
                  <span>
                    {contextBudget.generatedOutTokens > 0 || contextBudget.modelTurnCount > 0
                      ? "Context In / Out Breakdown"
                      : "Context Budget Breakdown"}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {contextBudget.contextPct}% used
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex justify-between gap-4 text-[11px] font-sans font-semibold text-foreground/90">
                    <span>Context In</span>
                    <span className="font-mono text-primary">
                      ~{contextBudget.totalContextInTokens.toLocaleString()} tok
                    </span>
                  </div>
                  <div className="flex justify-between gap-4 text-[11px] pl-2">
                    <span className="text-muted-foreground font-sans">Draft Text:</span>
                    <span>~{contextBudget.draftTextTokens.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between gap-4 text-[11px] pl-2">
                    <span className="text-muted-foreground font-sans">
                      Attachments ({contextBudget.attachmentDocsCount}):
                    </span>
                    <span>~{contextBudget.attachmentDocsTokens.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between gap-4 text-[11px] pl-2">
                    <span className="text-muted-foreground font-sans">
                      Media ({contextBudget.mediaCount}):
                    </span>
                    <span>~{contextBudget.mediaTokens.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between gap-4 text-[11px] pl-2">
                    <span className="text-muted-foreground font-sans">
                      KB / @Context ({contextBudget.knowledgeBaseRefsCount}
                      {contextBudget.indexedChunkCount > 0
                        ? ` · ${contextBudget.indexedChunkCount} RAG`
                        : ""}
                      ):
                    </span>
                    <span>~{contextBudget.knowledgeBaseTokens.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between gap-4 text-[11px] pl-2">
                    <span className="text-muted-foreground font-sans">
                      History In ({contextBudget.userTurnCount}):
                    </span>
                    <span>~{contextBudget.historyInTokens.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between gap-4 text-[11px] pl-2">
                    <span className="text-muted-foreground font-sans">System / Steering:</span>
                    <span>~{contextBudget.systemPromptTokens.toLocaleString()}</span>
                  </div>
                </div>

                {(contextBudget.generatedOutTokens > 0 || contextBudget.modelTurnCount > 0) && (
                  <div className="flex flex-col gap-1 border-t border-border/35 pt-1.5">
                    <div className="flex justify-between gap-4 text-[11px] font-sans font-semibold text-foreground/90">
                      <span>Context Out</span>
                      <span className="font-mono text-emerald-600 dark:text-emerald-400">
                        ~{contextBudget.generatedOutTokens.toLocaleString()} tok
                      </span>
                    </div>
                    <div className="flex justify-between gap-4 text-[11px] pl-2">
                      <span className="text-muted-foreground font-sans">
                        Model Replies ({contextBudget.modelTurnCount}):
                      </span>
                      <span>~{contextBudget.generatedOutTokens.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between gap-4 text-[11px] pl-2">
                      <span className="text-muted-foreground font-sans">Max Output Limit:</span>
                      <span>{contextBudget.maxOutputTokensLimit.toLocaleString()}</span>
                    </div>
                  </div>
                )}

                <div className="flex justify-between gap-4 border-t border-border/40 pt-1.5 text-[11px]">
                  <span className="text-muted-foreground font-sans">Total Window:</span>
                  <span className="font-semibold text-primary">
                    ~{contextBudget.totalContextTokens.toLocaleString()} /{" "}
                    {contextBudget.modelWindowLimit.toLocaleString()}
                  </span>
                </div>

                {contextBudget.isCacheEligible && (
                  <div className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-500/10 p-1.5 rounded border border-amber-500/20 font-sans">
                    Prompt Cache Eligible (&gt;32k tokens in)
                  </div>
                )}

                {messages.length > 2 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCompactContext();
                    }}
                    disabled={isCompactingContext}
                    className="mt-1 w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary border border-primary/20 text-[11px] font-sans font-medium transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-primary" />
                    {isCompactingContext
                      ? "Compacting Context..."
                      : "Compact Context Window (/compact)"}
                  </button>
                )}
              </TooltipContent>
            </Tooltip>

            {!appSettings.simplePlugAndPlayMode && isThinkingSupported && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <button
                      type="button"
                      aria-label={`Thinking level: ${getThinkingLevelLabel(params.thinking)}`}
                      className={cn(
                        "h-8 px-2.5 rounded-lg shrink-0 cursor-pointer flex items-center gap-1 text-xs font-medium transition-colors border",
                        params.thinking && params.thinking !== "none"
                          ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15"
                          : "border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/70"
                      )}
                    >
                      <span>{getThinkingLevelLabel(params.thinking)}</span>
                    </button>
                  }
                />
                <DropdownMenuContent
                  align="end"
                  className="w-52 p-1.5 rounded-xl shadow-lg border border-border/70 bg-popover/95 backdrop-blur-sm z-50"
                >
                  <div className="px-2 py-1 text-[11px] font-medium text-muted-foreground border-b border-border/30 mb-1">
                    Thinking Level
                  </div>
                  {supportedThinkingLevels.map((opt) => (
                    <DropdownMenuItem
                      key={opt.level}
                      onClick={() => {
                        handleParamChange("thinking", opt.level);
                        toast.success(`Thinking level set to "${opt.label}"`);
                      }}
                      className={cn(
                        "cursor-pointer flex items-center justify-between text-xs py-1.5 px-2 rounded-lg",
                        (params.thinking === opt.level ||
                          (!params.thinking && opt.level === "none")) &&
                          "bg-primary/10 text-primary font-semibold"
                      )}
                    >
                      <div className="flex flex-col">
                        <span>{opt.label}</span>
                        <span className="text-[11px] text-muted-foreground">
                          {opt.desc}
                        </span>
                      </div>
                      {(params.thinking === opt.level ||
                        (!params.thinking && opt.level === "none")) && (
                        <Check className="w-3.5 h-3.5 text-primary" />
                      )}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {isGenerating ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label="Stop generating"
                      className="rounded-lg shadow-sm h-8 w-8 bg-destructive/10 text-destructive border border-destructive/20 hover:bg-destructive/20 cursor-pointer flex items-center justify-center p-0 transition-colors"
                      onClick={stopGeneration}
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                    </button>
                  }
                />
                <TooltipContent>Stop Generating</TooltipContent>
              </Tooltip>
            ) : (
              <Button
                type="button"
                size="icon"
                aria-label="Send message"
                onClick={handleSend}
                disabled={!input.trim() && attachedFiles.length === 0}
                className={cn(
                  "rounded-lg h-8 w-8 shrink-0 flex items-center justify-center p-0 transition-all duration-200 cursor-pointer border",
                  !input.trim() && attachedFiles.length === 0
                    ? "bg-muted/40 text-muted-foreground/35 border-muted/50 cursor-not-allowed shadow-none"
                    : "bg-primary text-primary-foreground border-transparent shadow-sm hover:scale-[1.04] hover:bg-primary/90 active:scale-95"
                )}
              >
                <ArrowUp className="w-4 h-4 shrink-0 stroke-[2.5]" />
              </Button>
            )}
          </div>
        </div>
      </div>

      {promptQueue.length > 0 && (
        <div className="mt-3 bg-muted/20 border border-border/60 rounded-xl overflow-hidden">
          <div className="px-3 py-2 text-[11px] font-medium text-muted-foreground border-b border-border/40 flex items-center gap-2 select-none font-sans tabular-nums">
            <Clock className="w-3 h-3" /> Queued Prompts ({promptQueue.length})
          </div>
          <div className="divide-y divide-border/40 max-h-32 overflow-y-auto">
            {promptQueue.map((item, idx) => (
              <div
                key={idx}
                className="flex flex-col gap-1 px-3 py-2 text-xs text-muted-foreground group hover:bg-muted/30 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">
                    {item.content || "<No text content>"}
                  </span>
                  <button
                    type="button"
                    aria-label="Remove queued prompt"
                    onClick={() =>
                      setPromptQueue((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="opacity-0 group-hover:opacity-100 transition-opacity hover:text-destructive cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                {item.files && item.files.length > 0 && (
                  <span className="text-[11px] italic flex items-center gap-1 select-none font-sans tabular-nums">
                    <Paperclip className="w-2.5 h-2.5" /> {item.files.length}{" "}
                    attached file(s)
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
});
ChatComposer.displayName = "ChatComposer";
