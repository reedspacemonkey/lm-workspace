/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useEffect, useMemo, useRef } from "react";
import {
  Bot,
  Brain,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Cpu,
  Download,
  Edit2,
  FileDown,
  FileText,
  Layers,
  PanelRightOpen,
  Share2,
  Sliders,
  Sparkles,
  Terminal,
  Type,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  getModelById,
  getModelDisplayName,
  getModelsForProvider,
} from "@/constants/models";
import type { GenerationParams, Message } from "@/services/geminiService";
import type { ChatTitlingMode } from "@/lib/chatTitle";
import {
  computeSessionHeaderMetrics,
  formatWorkspaceExportFilename,
} from "@/lib/workspaceHelpers";
import { triggerBlobDownload } from "@/lib/workspaceArchive";
import type * as db from "@/lib/db";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export interface WorkspaceHeaderProps {
  isBenchmarking: boolean;
  setIsBenchmarking: React.Dispatch<React.SetStateAction<boolean>>;
  sessions: db.ChatSession[];
  loadSession: (session: db.ChatSession) => void;
  createNewSession: () => void;
  currentSessionId: string | null;
  isEditingTitle: boolean;
  setIsEditingTitle: React.Dispatch<React.SetStateAction<boolean>>;
  titleInput: string;
  setTitleInput: React.Dispatch<React.SetStateAction<string>>;
  saveTitleEdit: () => void;
  startEditingTitle: () => void;
  messages: Message[];
  params: GenerationParams;
  handleParamChange: (key: keyof GenerationParams, value: any) => void;
  retitleSession: (sessionId: string, mode: ChatTitlingMode) => void;
  setIsSettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  showExportMore: boolean;
  setShowExportMore: React.Dispatch<React.SetStateAction<boolean>>;
  copyToClipboard: (text: string) => void;
  appSettings: any;
  isCollabConnected: boolean;
  collabPeers: { id: string; name: string; color: string }[];
  collabIdentity: { id: string; name: string; color: string };
  activeProjectId: string | null;
  projects: db.Project[];
  peerCollabActivity: { peerId: string; activity: string } | null;
  isEditingPeerName: boolean;
  setIsEditingPeerName: React.Dispatch<React.SetStateAction<boolean>>;
  collabNameInput: string;
  setCollabNameInput: React.Dispatch<React.SetStateAction<string>>;
  onUpdatePeerName: (name: string) => void;
  rightSidebarOpen: boolean;
  toggleRightSidebar: () => void;
  onPreloadRightPanel?: () => void;
}

export const WorkspaceHeader: React.FC<WorkspaceHeaderProps> = memo(({
  isBenchmarking,
  setIsBenchmarking,
  sessions,
  loadSession,
  createNewSession,
  currentSessionId,
  isEditingTitle,
  setIsEditingTitle,
  titleInput,
  setTitleInput,
  saveTitleEdit,
  startEditingTitle,
  messages,
  params,
  handleParamChange,
  retitleSession,
  setIsSettingsOpen,
  showExportMore,
  setShowExportMore,
  copyToClipboard,
  appSettings,
  isCollabConnected,
  collabPeers,
  collabIdentity,
  activeProjectId,
  projects,
  peerCollabActivity,
  isEditingPeerName,
  setIsEditingPeerName,
  collabNameInput,
  setCollabNameInput,
  onUpdatePeerName,
  rightSidebarOpen,
  toggleRightSidebar,
  onPreloadRightPanel,
}) => {
  const activeSession = useMemo(
    () => (currentSessionId ? sessions.find((s) => s.id === currentSessionId) : undefined),
    [sessions, currentSessionId]
  );

  const sessionMetrics = useMemo(
    () => computeSessionHeaderMetrics(messages),
    [messages]
  );

  const activeModelObj = useMemo(
    () =>
      getModelById(params.model) || {
        name: params.model,
        provider: "google",
      },
    [params.model]
  );

  const blurSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const titlingScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (blurSaveTimerRef.current) clearTimeout(blurSaveTimerRef.current);
      if (titlingScrollTimerRef.current) clearTimeout(titlingScrollTimerRef.current);
    };
  }, []);

  return (
    <header className="h-14 border-b grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 bg-background/80 backdrop-blur-sm sticky top-0 z-10 shrink-0 print:hidden">
      <div className="flex items-center gap-2 min-w-0" />

      <div className="flex items-center justify-center min-w-0 max-w-full px-2">
        {isBenchmarking ? (
          <div className="flex items-center gap-2 pointer-events-auto select-none">
            <span className="text-sm font-semibold tracking-tight text-foreground">
              Benchmarking Lab
            </span>
            <button
              type="button"
              onClick={() => {
                setIsBenchmarking(false);
                if (sessions.length > 0) {
                  loadSession(sessions[0]);
                } else {
                  createNewSession();
                }
              }}
              className="hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg p-1 transition-colors cursor-pointer"
              title="Exit Benchmarking"
              aria-label="Exit Benchmarking"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : currentSessionId ? (
          isEditingTitle ? (
            <div className="flex items-center gap-1.5 pointer-events-auto bg-muted/75 px-1.5 py-0.5 rounded-xl border border-border/40 shadow-sm animate-in zoom-in-95 duration-200">
              <input
                type="text"
                className="text-xs font-semibold bg-transparent px-1.5 py-0.5 focus:outline-none w-[145px] sm:w-[210px] md:w-[260px] text-foreground font-sans border-0 focus-visible:ring-0 focus-visible:ring-offset-0"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveTitleEdit();
                  if (e.key === "Escape") setIsEditingTitle(false);
                }}
                onBlur={() => {
                  if (blurSaveTimerRef.current) clearTimeout(blurSaveTimerRef.current);
                  blurSaveTimerRef.current = setTimeout(() => {
                    saveTitleEdit();
                  }, 150);
                }}
                autoFocus
              />
              <button
                type="button"
                onClick={saveTitleEdit}
                className="p-1 hover:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-lg hover:text-emerald-500 transition-all cursor-pointer"
                title="Save title"
                aria-label="Save title"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setIsEditingTitle(false)}
                className="p-1 hover:bg-muted/80 text-muted-foreground hover:text-foreground rounded-lg transition-all cursor-pointer"
                title="Cancel"
                aria-label="Cancel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            (() => {
              const {
                totalMsgs,
                totalUserMsgs,
                totalAssistantMsgs,
                totalTokens,
                totalFilesCount,
              } = sessionMetrics;

              return (
                <div className="flex items-center gap-2 pointer-events-auto">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          onClick={startEditingTitle}
                          className="text-sm font-semibold truncate hover:text-foreground pointer-events-auto cursor-pointer flex items-center gap-2 hover:bg-muted/50 rounded-xl px-3 py-1 group/header-title transition-all max-w-[180px] sm:max-w-[280px] select-none border border-transparent hover:border-border/40 shadow-xs text-left"
                        >
                          <span className="truncate">
                            {activeSession?.title || "Untitled Chat"}
                          </span>
                          <Edit2 className="w-3 h-3 opacity-0 group-hover/header-title:opacity-75 transition-opacity text-muted-foreground/80 shrink-0" />
                        </button>
                      }
                    />
                    <TooltipContent className="p-3 w-64 bg-background border border-border/80 shadow-lg rounded-xl pointer-events-none font-sans space-y-2.5 animate-in fade-in-50 zoom-in-95">
                      <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-border/40">
                        <h5 className="text-[11px] font-semibold text-foreground">
                          Session Metrics
                        </h5>
                        <span className="text-[11px] text-muted-foreground font-mono tabular-nums">
                          {currentSessionId.slice(0, 8)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs font-sans">
                        <div className="flex flex-col">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            Est. Tokens
                          </span>
                          <span className="font-mono tabular-nums text-xs font-semibold text-primary">
                            {totalTokens.toLocaleString()} tkn
                          </span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            Total Turns
                          </span>
                          <span className="font-mono tabular-nums text-xs font-semibold text-foreground">
                            {totalMsgs} turns
                          </span>
                        </div>
                        <div className="col-span-2 flex items-center justify-between pt-1.5 border-t border-border/40">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            Balance
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-foreground">
                            {totalUserMsgs} prompts · {totalAssistantMsgs} replies
                          </span>
                        </div>
                        {totalFilesCount > 0 && (
                          <div className="col-span-2 flex items-center gap-1.5 pt-1 text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums">
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {totalFilesCount} attached {totalFilesCount === 1 ? "file" : "files"}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="pt-2 border-t border-border/40 space-y-0.5 text-[11px] leading-relaxed text-muted-foreground tabular-nums">
                        <div className="truncate">
                          Model:{" "}
                          <strong className="font-medium text-foreground">
                            {getModelDisplayName(params.model)}
                          </strong>
                        </div>
                        <div>
                          Temp{" "}
                          <strong className="font-medium text-foreground">
                            {params.temperature}
                          </strong>{" "}
                          · Top P{" "}
                          <strong className="font-medium text-foreground">
                            {params.topP}
                          </strong>
                        </div>
                      </div>
                    </TooltipContent>
                  </Tooltip>

                  {/* Quick Auto-Title Dropdown */}
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <button
                          type="button"
                          aria-label="Auto-Title Chat Options"
                          className="p-1 hover:bg-muted/80 text-muted-foreground hover:text-foreground rounded-lg transition-all cursor-pointer select-none opacity-65 hover:opacity-100"
                          title="Auto-Title Chat Options"
                        >
                          <Wand2 className="w-3 h-3 text-primary" />
                        </button>
                      }
                    />
                    <DropdownMenuContent
                      align="center"
                      className="w-56 p-1.5 rounded-xl shadow-lg border border-border/70 bg-popover/95 backdrop-blur-sm"
                    >
                      <div className="px-2 py-0.5 text-[11px] font-medium text-muted-foreground border-b border-border/40 pb-1 mb-1">
                        Auto-Title This Chat
                      </div>
                      <DropdownMenuItem
                        onClick={() => retitleSession(currentSessionId, "llm")}
                        className="cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 mr-2 text-amber-500 shrink-0" />
                        <div className="flex flex-col">
                          <span className="font-medium text-xs">
                            AI Model (LLM Payload)
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            Gemini topic intent
                          </span>
                        </div>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => retitleSession(currentSessionId, "script")}
                        className="cursor-pointer"
                      >
                        <Zap className="w-3.5 h-3.5 mr-2 text-amber-500 shrink-0" />
                        <div className="flex flex-col">
                          <span className="font-medium text-xs">
                            Rule-Based Script (NLP)
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            0ms extraction, 0 quota
                          </span>
                        </div>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() =>
                          retitleSession(currentSessionId, "date_script")
                        }
                        className="cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5 mr-2 text-blue-500 shrink-0" />
                        <div className="flex flex-col">
                          <span className="font-medium text-xs">
                            Date + Script Title
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            Archival date &amp; NLP topic
                          </span>
                        </div>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() =>
                          retitleSession(currentSessionId, "date_prompt")
                        }
                        className="cursor-pointer"
                      >
                        <Calendar className="w-3.5 h-3.5 mr-2 text-purple-500 shrink-0" />
                        <div className="flex flex-col">
                          <span className="font-medium text-xs">
                            Date + Prompt Start
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            Date &amp; leading words
                          </span>
                        </div>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() =>
                          retitleSession(currentSessionId, "date_llm")
                        }
                        className="cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 mr-2 text-primary shrink-0" />
                        <div className="flex flex-col">
                          <span className="font-medium text-xs">
                            Date + AI Title (LLM)
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            Date &amp; Gemini title
                          </span>
                        </div>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() =>
                          retitleSession(currentSessionId, "prompt_start")
                        }
                        className="cursor-pointer"
                      >
                        <Type className="w-3.5 h-3.5 mr-2 text-muted-foreground shrink-0" />
                        <div className="flex flex-col">
                          <span className="font-medium text-xs">
                            First Words Only
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            Verbatim prompt snippet
                          </span>
                        </div>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => {
                          setIsSettingsOpen(true);
                          if (titlingScrollTimerRef.current) {
                            clearTimeout(titlingScrollTimerRef.current);
                          }
                          titlingScrollTimerRef.current = setTimeout(() => {
                            document
                              .getElementById("settings-sec-titling")
                              ?.scrollIntoView({ behavior: "smooth" });
                          }, 200);
                        }}
                        className="cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5 mr-2 text-muted-foreground shrink-0" />
                        <span className="text-xs">Titling Settings...</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  {/* Interactive Model Switcher */}
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <button
                          type="button"
                          className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg bg-muted/40 hover:bg-muted/75 text-muted-foreground hover:text-foreground border border-border/40 transition-colors cursor-pointer shrink-0 select-none font-sans"
                          title="Active Model (Click to Switch)"
                        >
                          {activeModelObj.provider === "google" && (
                            <Sparkles className="w-3 h-3 text-emerald-500 shrink-0" />
                          )}
                          {activeModelObj.provider === "openai" && (
                            <Cpu className="w-3 h-3 text-sky-500 shrink-0" />
                          )}
                          {activeModelObj.provider === "anthropic" && (
                            <Bot className="w-3 h-3 text-amber-500 shrink-0" />
                          )}
                          {activeModelObj.provider === "deepseek" && (
                            <Brain className="w-3 h-3 text-indigo-500 shrink-0" />
                          )}
                          {activeModelObj.provider === "huggingface" && (
                            <Layers className="w-3 h-3 text-pink-500 shrink-0" />
                          )}
                          {activeModelObj.provider === "llamacpp" && (
                            <Terminal className="w-3 h-3 text-violet-500 shrink-0" />
                          )}
                          <span className="truncate max-w-[100px] sm:max-w-[140px]">
                            {activeModelObj.name}
                          </span>
                          <ChevronDown className="w-3 h-3 opacity-60" />
                        </button>
                      }
                    />
                    <DropdownMenuContent
                      align="center"
                      className="w-[230px] p-1.5 bg-popover/95 backdrop-blur-sm border border-border/70 rounded-xl shadow-lg max-h-[380px] overflow-y-auto"
                    >
                      <div className="px-2 py-1 flex items-center justify-between border-b border-border/40 pb-1 mb-1 select-none">
                        <span className="text-[11px] font-medium text-muted-foreground">
                          Switch Model
                        </span>
                      </div>
                      {[
                        "google",
                        "openai",
                        "anthropic",
                        "deepseek",
                        "huggingface",
                        "llamacpp",
                      ].map((prov) => {
                        const provModels = getModelsForProvider(prov);
                        if (provModels.length === 0) return null;
                        const provLabel =
                          prov === "google"
                            ? "Google Gemini"
                            : prov === "openai"
                              ? "OpenAI GPT"
                              : prov === "anthropic"
                                ? "Anthropic Claude"
                                : prov === "deepseek"
                                  ? "DeepSeek AI"
                                  : prov === "huggingface"
                                    ? "Hugging Face"
                                    : "Local Llama.cpp";
                        return (
                          <div
                            key={prov}
                            className="space-y-0.5 mt-1.5 first:mt-0"
                          >
                            <div className="px-2 py-0.5 text-[11px] font-medium text-muted-foreground/85 select-none">
                              {provLabel}
                            </div>
                            {provModels.map((m) => (
                              <DropdownMenuItem
                                key={m.id}
                                className={cn(
                                  "rounded-lg py-1 px-1.5 cursor-pointer text-[11px] flex items-center justify-between hover:bg-muted/70 transition-all focus:bg-accent",
                                  params.model === m.id
                                    ? "bg-primary/5 text-primary font-medium"
                                    : "text-foreground"
                                )}
                                onClick={() => {
                                  handleParamChange("model", m.id);
                                  toast.success(`Switched model to ${m.name}`);
                                }}
                              >
                                <div className="flex items-center gap-1.5 truncate">
                                  {prov === "google" && (
                                    <Sparkles className="w-2.5 h-2.5 text-emerald-500 shrink-0" />
                                  )}
                                  {prov === "openai" && (
                                    <Cpu className="w-2.5 h-2.5 text-sky-500 shrink-0" />
                                  )}
                                  {prov === "anthropic" && (
                                    <Bot className="w-2.5 h-2.5 text-amber-500 shrink-0" />
                                  )}
                                  {prov === "deepseek" && (
                                    <Brain className="w-2.5 h-2.5 text-indigo-500 shrink-0" />
                                  )}
                                  {prov === "huggingface" && (
                                    <Layers className="w-2.5 h-2.5 text-pink-500 shrink-0" />
                                  )}
                                  {prov === "llamacpp" && (
                                    <Terminal className="w-2.5 h-2.5 text-violet-500 shrink-0" />
                                  )}
                                  <span className="truncate">{m.name}</span>
                                </div>
                                {params.model === m.id && (
                                  <Check className="w-3 h-3 text-primary shrink-0" />
                                )}
                              </DropdownMenuItem>
                            ))}
                          </div>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              );
            })()
          )
        ) : (
          <span className="text-sm text-muted-foreground font-medium truncate">
            New Chat
          </span>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 shrink-0 min-w-0">
        {currentSessionId && messages.length > 0 && (
          <DropdownMenu
            onOpenChange={(open) => {
              if (!open) setShowExportMore(false);
            }}
          >
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label="Export and Download Chat"
                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors cursor-pointer"
                  title="Export & Download Chat"
                >
                  <Download className="w-4 h-4" />
                </button>
              }
            />
            <DropdownMenuContent
              align="end"
              className="w-[280px] p-2 space-y-1 bg-popover/95 backdrop-blur-sm rounded-xl border border-border/70 shadow-lg animate-in fade-in-50 zoom-in-95"
            >
              <div className="px-2 py-1 flex items-center justify-between">
                <span className="text-[11px] font-medium text-muted-foreground">
                  Copy Clipboard Actions
                </span>
              </div>

              <DropdownMenuItem
                className="rounded-lg py-2 px-2.5 cursor-pointer text-xs flex items-center gap-2.5 hover:bg-muted/70 transition-colors focus:bg-accent"
                onClick={() => {
                  const text = messages
                    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
                    .join("\n\n");
                  copyToClipboard(text);
                }}
              >
                <Copy className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <div className="flex flex-col text-left">
                  <span className="font-medium text-foreground">
                    Copy as Markdown
                  </span>
                  <span className="text-[11px] text-muted-foreground leading-none mt-0.5">
                    Plain structured conversational copy
                  </span>
                </div>
              </DropdownMenuItem>

              <DropdownMenuItem
                className="rounded-lg py-2 px-2.5 cursor-pointer text-xs flex items-center gap-2.5 hover:bg-muted/70 transition-colors focus:bg-accent"
                onClick={() => {
                  const text = JSON.stringify(messages, null, 2);
                  copyToClipboard(text);
                }}
              >
                <FileText className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <div className="flex flex-col text-left">
                  <span className="font-medium text-foreground">
                    Copy JSON Schema
                  </span>
                  <span className="text-[11px] text-muted-foreground leading-none mt-0.5">
                    Raw structured data payload
                  </span>
                </div>
              </DropdownMenuItem>

              <DropdownMenuSeparator className="my-1.5 opacity-60" />

              <div className="px-2 py-1 flex items-center justify-between">
                <span className="text-[11px] font-medium text-muted-foreground">
                  Download Export Files
                </span>
              </div>

              <DropdownMenuItem
                className="rounded-lg py-2 px-2.5 cursor-pointer text-xs flex items-center gap-2.5 hover:bg-muted/70 transition-colors focus:bg-accent"
                onClick={() => {
                  const activeSession = sessions.find(
                    (s) => s.id === currentSessionId
                  );
                  const sessionTitle = activeSession?.title || "Untitled Chat";
                  const modelUsed = activeSession?.params?.model || "unknown";
                  const tempUsed = activeSession?.params?.temperature ?? 0.7;
                  const messageCount = messages.length;
                  const timestampStr = new Date().toISOString();

                  let text = "";
                  if (appSettings.includeExportMetadata !== false) {
                    text += `---\n`;
                    text += `app: "LM Workspace"\n`;
                    text += `title: ${JSON.stringify(sessionTitle)}\n`;
                    text += `model: "${modelUsed}"\n`;
                    text += `temperature: ${tempUsed}\n`;
                    text += `exported_at: "${timestampStr}"\n`;
                    text += `message_count: ${messageCount}\n`;
                    text += `---\n\n`;
                  }

                  text += `# ${sessionTitle}\n\n`;
                  text += messages
                    .map((m) => `### ${m.role.toUpperCase()}\n\n${m.content}`)
                    .join("\n\n---\n\n");

                  const blob = new Blob([text], { type: "text/markdown" });
                  triggerBlobDownload(blob, formatWorkspaceExportFilename(sessionTitle, "md"));
                }}
              >
                <FileDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <div className="flex flex-col text-left">
                  <span className="font-medium text-foreground">
                    Markdown (.md)
                  </span>
                  <span className="text-[11px] text-muted-foreground leading-none mt-0.5">
                    Ideal for Obsidian, Notion, GitHub
                  </span>
                </div>
              </DropdownMenuItem>

              <DropdownMenuItem
                className="rounded-lg py-2 px-2.5 cursor-pointer text-xs flex items-center gap-2.5 hover:bg-muted/70 transition-colors focus:bg-accent"
                onClick={() => {
                  const activeSession = sessions.find(
                    (s) => s.id === currentSessionId
                  );
                  const sessionTitle = activeSession?.title || "Untitled Chat";
                  const modelUsed = activeSession?.params?.model || "unknown";
                  const tempUsed = activeSession?.params?.temperature ?? 0.7;
                  const messageCount = messages.length;
                  const timestampStr = new Date().toISOString();

                  let exportObj: any = messages;
                  if (appSettings.includeExportMetadata !== false) {
                    exportObj = {
                      $schema: "lm-workspace-export-schema-v1",
                      metadata: {
                        app: "LM Workspace",
                        title: sessionTitle,
                        model: modelUsed,
                        temperature: tempUsed,
                        exported_at: timestampStr,
                        message_count: messageCount,
                      },
                      messages,
                    };
                  }

                  const text = JSON.stringify(exportObj, null, 2);
                  const blob = new Blob([text], { type: "application/json" });
                  triggerBlobDownload(
                    blob,
                    formatWorkspaceExportFilename(sessionTitle, "json")
                  );
                }}
              >
                <Download className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <div className="flex flex-col text-left">
                  <span className="font-medium text-foreground">
                    JSON Structure (.json)
                  </span>
                  <span className="text-[11px] text-muted-foreground leading-none mt-0.5">
                    Full metadata &amp; chat context backup
                  </span>
                </div>
              </DropdownMenuItem>

              {!appSettings.hideMoreExportUtility && (
                <>
                  {!showExportMore ? (
                    <div className="pt-2 px-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          setShowExportMore(true);
                        }}
                        className="w-full flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-muted-foreground hover:text-foreground bg-muted/30 hover:bg-muted/65 rounded-xl border border-dashed border-border/70 transition-all cursor-pointer shadow-xs select-none"
                      >
                        <span>Show More Options</span>
                        <ChevronDown className="w-3.5 h-3.5 text-muted-foreground/50" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <DropdownMenuSeparator className="my-1.5 opacity-60" />

                      <div className="px-2 py-1 flex items-center justify-between">
                        <span className="text-[11px] font-medium text-muted-foreground">
                          Advanced Utilities
                        </span>
                      </div>

                      {appSettings.showPdfAndPrint !== false && (
                        <DropdownMenuItem
                          className="rounded-lg py-2 px-2.5 cursor-pointer text-xs flex items-center gap-2.5 hover:bg-muted/70 transition-colors focus:bg-accent"
                          onClick={() => window.print()}
                        >
                          <Share2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          <div className="flex flex-col text-left">
                            <span className="font-medium text-foreground">
                              Print / PDF Document
                            </span>
                            <span className="text-[11px] text-muted-foreground leading-none mt-0.5">
                              Save as system PDF layout
                            </span>
                          </div>
                        </DropdownMenuItem>
                      )}

                      <div className="pt-2 px-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            setShowExportMore(false);
                          }}
                          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-muted-foreground hover:text-foreground bg-muted/30 hover:bg-muted/65 rounded-xl border border-dashed border-border/70 transition-all cursor-pointer shadow-xs select-none"
                        >
                          <span>Hide More Options</span>
                          <ChevronUp className="w-3.5 h-3.5 text-muted-foreground/50" />
                        </button>
                      </div>
                    </>
                  )}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {/* Ambient Collaborative Presence & Multi-Device Sync Indicator */}
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                aria-label="Collaboration and sync status"
                className={cn(
                  "h-8 px-2.5 rounded-xl border inline-flex items-center gap-2 text-xs font-medium transition-all cursor-pointer shadow-xs",
                  isCollabConnected
                    ? "bg-background/80 hover:bg-muted/50 border-border/40 text-foreground"
                    : "bg-muted/30 border-border/40 text-muted-foreground/75"
                )}
              >
                <span className="relative flex h-2 w-2">
                  <span
                    className={cn(
                      "relative inline-flex rounded-full h-2 w-2",
                      isCollabConnected ? "bg-emerald-500" : "bg-zinc-400"
                    )}
                  />
                </span>

                {collabPeers.length > 0 ? (
                  <div className="flex items-center -space-x-1.5 overflow-hidden py-0.5">
                    {collabPeers.slice(0, 3).map((peer) => (
                      <div
                        key={peer.id}
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold text-white shadow-xs border border-background ring-1 ring-border/20"
                        style={{ backgroundColor: peer.color || "#8b5cf6" }}
                        title={peer.name}
                      >
                        {peer.name.charAt(0).toUpperCase()}
                      </div>
                    ))}
                    {collabPeers.length > 3 && (
                      <div className="w-5 h-5 rounded-full bg-muted flex items-center justify-center text-[11px] font-mono tabular-nums font-bold text-muted-foreground border border-background">
                        +{collabPeers.length - 3}
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="text-[11px] font-mono text-muted-foreground/80 hidden sm:inline whitespace-nowrap">
                    {isCollabConnected ? "Synced" : "Local"}
                  </span>
                )}
              </button>
            }
          />
          <PopoverContent
            className="w-72 p-3 rounded-xl shadow-lg border border-border/70 bg-popover/95 backdrop-blur-sm space-y-3"
            align="end"
          >
            <div className="flex items-center justify-between border-b border-border/40 pb-2">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "w-2 h-2 rounded-full",
                    isCollabConnected ? "bg-emerald-500" : "bg-zinc-400"
                  )}
                />
                <span className="text-xs font-semibold text-foreground">
                  {isCollabConnected ? "Live Room Active" : "Connecting..."}
                </span>
              </div>
              <span className="text-[11px] font-mono text-muted-foreground font-medium">
                {activeProjectId ? "Project Room" : "Global Scope"}
              </span>
            </div>

            <div className="text-[11px] text-muted-foreground bg-muted/20 p-2 rounded-lg space-y-0.5">
              <div className="text-[11px] font-medium text-muted-foreground">
                Connected Room
              </div>
              <div className="font-medium text-foreground truncate">
                {activeProjectId
                  ? projects.find((p) => p.id === activeProjectId)?.name ||
                    activeProjectId
                  : "Global Workspace"}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium tabular-nums text-muted-foreground px-1">
                Active Peers ({collabPeers.length + 1})
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                <div className="flex items-center justify-between p-1.5 rounded-lg bg-primary/5 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold text-white shadow-xs shrink-0"
                      style={{ backgroundColor: collabIdentity.color }}
                    >
                      {collabIdentity.name.charAt(0).toUpperCase()}
                    </div>
                    <span className="font-medium text-foreground truncate">
                      {collabIdentity.name}
                    </span>
                  </div>
                  <span className="text-[11px] text-primary font-mono shrink-0 font-semibold">
                    (You)
                  </span>
                </div>

                {collabPeers.map((peer) => (
                  <div
                    key={peer.id}
                    className="flex items-center justify-between p-1.5 rounded-lg hover:bg-muted/40 text-xs transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold text-white shadow-xs shrink-0"
                        style={{ backgroundColor: peer.color }}
                      >
                        {peer.name.charAt(0).toUpperCase()}
                      </div>
                      <span className="text-foreground truncate">
                        {peer.name}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 shrink-0">
                      online
                    </span>
                  </div>
                ))}

                {collabPeers.length === 0 && (
                  <div className="text-[11px] text-muted-foreground/60 italic py-2 text-center bg-muted/10 rounded-lg">
                    No remote peers in room yet. Open LM Workspace in another
                    device or tab to sync in real-time.
                  </div>
                )}
              </div>
            </div>

            {peerCollabActivity && peerCollabActivity.activity === "typing" && (
              <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-[11px] flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">A remote peer is typing...</span>
              </div>
            )}

            <div className="pt-1 border-t border-border/40 flex items-center justify-between">
              {isEditingPeerName ? (
                <div className="flex items-center gap-1.5 w-full">
                  <Input
                    value={collabNameInput}
                    onChange={(e) => setCollabNameInput(e.target.value)}
                    placeholder="Your display name..."
                    className="h-7 text-xs focus-visible:ring-0 focus-visible:border-primary/50"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && collabNameInput.trim()) {
                        onUpdatePeerName(collabNameInput.trim());
                        setIsEditingPeerName(false);
                        toast.success(
                          `Display name set to "${collabNameInput.trim()}"`
                        );
                      } else if (e.key === "Escape") {
                        setIsEditingPeerName(false);
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs text-primary cursor-pointer"
                    onClick={() => {
                      if (collabNameInput.trim()) {
                        onUpdatePeerName(collabNameInput.trim());
                        setIsEditingPeerName(false);
                        toast.success(
                          `Display name set to "${collabNameInput.trim()}"`
                        );
                      }
                    }}
                  >
                    Save
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setCollabNameInput(collabIdentity.name);
                    setIsEditingPeerName(true);
                  }}
                  className="text-[11px] text-muted-foreground/80 hover:text-foreground cursor-pointer flex items-center gap-1 transition-colors"
                >
                  <Edit2 className="w-2.5 h-2.5" />
                  Edit Your Nickname
                </button>
              )}
            </div>
          </PopoverContent>
        </Popover>

        {!rightSidebarOpen && (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Expand Workspace Controls"
                  onMouseEnter={onPreloadRightPanel}
                  onFocus={onPreloadRightPanel}
                  onClick={toggleRightSidebar}
                  className="ml-2 h-8 w-8 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors cursor-pointer"
                >
                  <PanelRightOpen className="w-4 h-4" />
                </button>
              }
            />
            <TooltipContent>Expand Workspace Controls</TooltipContent>
          </Tooltip>
        )}
      </div>
    </header>
  );
});

WorkspaceHeader.displayName = "WorkspaceHeader";
