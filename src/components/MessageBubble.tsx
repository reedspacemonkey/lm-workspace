import React, { lazy, memo, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bookmark,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerDownLeft,
  Edit2,
  FileText,
  GitFork,
  GitPullRequest,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  MessageSquareText,
  RotateCcw,
  Sparkles,
  SplitSquareHorizontal,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn, copyToClipboard } from "@/lib/utils";
import { toast } from "sonner";
import type { Message } from "@/services/geminiService";
import { getModelDisplayName } from "@/constants/models";
import { MessageAttachmentCard } from "./MessageAttachmentCard";

const FastMarkdownView = lazy(() =>
  import("./FastMarkdownView").then((m) => ({ default: m.FastMarkdownView }))
);
const MarkdownBlockEditor = lazy(() =>
  import("./MarkdownBlockEditor").then((m) => ({ default: m.MarkdownBlockEditor }))
);
const ReactDiffViewer = lazy(() => import("react-diff-viewer-continued"));

export const ThinkingProcessBlock = ({
  content,
  isGenerating = false,
  isComplete = true,
}: {
  content: string;
  isGenerating?: boolean;
  isComplete?: boolean;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyToClipboard(content);
    if (!ok) {
      toast.error("Clipboard access denied by browser.");
      return;
    }
    setCopied(true);
    toast.success("Thinking process copied!");
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
  };

  const isStreamingThoughts = isGenerating && !isComplete;

  return (
    <div className="mb-4 bg-muted/20 hover:bg-muted/30 dark:bg-zinc-900/10 dark:hover:bg-zinc-900/15 border border-border/40 rounded-xl overflow-hidden transition-colors duration-200">
      <div className="px-4 py-2 text-[11px] font-semibold text-muted-foreground select-none flex items-center justify-between gap-2 group/think-hdr">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          aria-expanded={isOpen}
          className="flex-1 flex items-center gap-2 font-mono tracking-wide text-left cursor-pointer focus-visible:outline-none"
        >
          <Brain className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
          <span className="text-foreground/85">Thinking Process</span>
          {isStreamingThoughts && (
            <span className="inline-flex items-center gap-1 text-purple-600 dark:text-purple-400 text-[11px] font-sans font-medium pl-1">
              <Loader2 className="w-3 h-3 animate-spin shrink-0" />
              Streaming thoughts...
            </span>
          )}
        </button>
        <div className="flex items-center gap-2 shrink-0">
          {isOpen && (
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy thought process"
              className="p-1 hover:bg-muted rounded-md text-muted-foreground/60 hover:text-foreground transition-colors shrink-0 cursor-pointer pointer-events-auto"
              title="Copy Thought Process"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            aria-label={isOpen ? "Collapse thinking process" : "Expand thinking process"}
            aria-expanded={isOpen}
            className="p-0.5 text-muted-foreground/50 group-hover/think-hdr:text-foreground transition-colors cursor-pointer"
          >
            {isOpen ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>
      {isOpen && (
        <div className="px-4 pb-4 pt-1.5 text-[11.5px] text-muted-foreground/85 font-mono whitespace-pre-wrap border-t border-border/40 max-h-[350px] overflow-y-auto leading-relaxed dark:text-zinc-400 selection:bg-purple-500/15">
          {content}
        </div>
      )}
    </div>
  );
};

interface MessageBubbleProps {
  msg: Message;
  idx: number;
  isGenerating: boolean;
  copyToClipboard: (text: string) => void;
  handleRerun: (idx: number) => void;
  setForceReasoning: (v: boolean) => void;
  onFork: (idx: number) => void;
  onCapture: (idx: number) => void;
  onEditSubmit: (idx: number, newContent: string, isCheckboxToggle?: boolean) => void;
  onOpenArtifact?: (code: string, language: string) => void;
  onAddNote: (idx: number, text: string) => void;
  onDeleteNote: (idx: number, noteId: string) => void;
  showNotes: boolean;
  attachmentStyle?: string;
  downloadAttachment?: (file: any) => void;
  onInsertRawText?: (text: string) => void;
  onSynthesizeBeam?: (msg: Message) => void;
  onOpenTrace?: (msg: Message, turn: number) => void;
  onOpenDiff?: (code: string, language?: string) => void;
}

export const MessageBubble = memo(
  ({
    msg,
    idx,
    isGenerating,
    copyToClipboard,
    handleRerun,
    setForceReasoning,
    onFork,
    onCapture,
    onEditSubmit,
    onAddNote,
    onDeleteNote,
    showNotes,
    attachmentStyle,
    downloadAttachment,
    onInsertRawText,
    onSynthesizeBeam,
    onOpenTrace,
    onOpenDiff,
  }: MessageBubbleProps) => {
    const [isEditing, setIsEditing] = useState(false);
    const [editValue, setEditValue] = useState(msg.content);
    const [isAddingNote, setIsAddingNote] = useState(false);
    const [noteValue, setNoteValue] = useState("");
    const [showDiff, setShowDiff] = useState(false);

    const parsedMain = useMemo(() => {
      const thinkMatch = msg.content.match(/<think>([\s\S]*?)(?:<\/think>|$)/);
      return {
        thinkContent: thinkMatch ? thinkMatch[1].trim() : null,
        mainContent: msg.content.replace(/<think>[\s\S]*?(?:<\/think>|$)/, "").trim(),
      };
    }, [msg.content]);

    const parsedCompare = useMemo(() => {
      const valB = msg.contentCompare || "";
      if (!valB) return { thinkContent: null, mainContent: "" };
      const thinkMatch = valB.match(/<think>([\s\S]*?)(?:<\/think>|$)/);
      return {
        thinkContent: thinkMatch ? thinkMatch[1].trim() : null,
        mainContent: valB.replace(/<think>[\s\S]*?(?:<\/think>|$)/, "").trim(),
      };
    }, [msg.contentCompare]);

    if (msg.role === "model" && msg.isComparison) {
      return (
        <div
          id={`msg-${idx}`}
          className="flex gap-4 group py-3 flex-row w-full"
        >
          <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-1 bg-muted">
            <Sparkles className="w-4 h-4 text-muted-foreground" />
          </div>
          <div className="flex-1 flex flex-col gap-1.5 w-full overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
              {/* Model A */}
              <div className="flex flex-col bg-muted/25 border border-border/40 rounded-xl p-4 relative">
                <div className="flex items-center justify-between border-b pb-2 mb-3 border-border/40 gap-2">
                  <span className="text-xs font-semibold text-primary flex items-center gap-1.5 truncate">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Model A: {getModelDisplayName(msg.modelMetadata?.model, "Primary")}
                    </span>
                  </span>
                  {msg.timing && (
                    <span className="text-[11px] font-mono tabular-nums text-muted-foreground shrink-0">
                      {(msg.timing.total / 1000).toFixed(2)}s · {msg.timing.tokens || Math.round(msg.content.length / 4)} tok
                    </span>
                  )}
                </div>

                <div className="w-full">
                  {parsedMain.thinkContent && (
                    <ThinkingProcessBlock
                      content={parsedMain.thinkContent}
                      isGenerating={isGenerating}
                      isComplete={!isGenerating}
                    />
                  )}
                  {parsedMain.mainContent ? (
                    <Suspense fallback={<div className="whitespace-pre-wrap text-sm leading-relaxed">{parsedMain.mainContent}</div>}>
                      <FastMarkdownView content={parsedMain.mainContent} />
                    </Suspense>
                  ) : (
                    <div className="flex gap-2 items-center h-5 px-1 text-muted-foreground text-xs">
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Generating...</span>
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-1.5 mt-auto pt-3 border-t border-border/40">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 hover:bg-muted"
                    onClick={() => copyToClipboard(msg.content)}
                    title="Copy output A"
                    aria-label="Copy Model A output"
                  >
                    <Copy className="w-3 h-3 text-muted-foreground" />
                  </Button>
                </div>
              </div>

              {/* Model B */}
              <div className="flex flex-col bg-muted/25 border border-border/40 rounded-xl p-4 relative">
                <div className="flex items-center justify-between border-b pb-2 mb-3 border-border/40 gap-2">
                  <span className="text-xs font-semibold text-violet-600 dark:text-violet-400 flex items-center gap-1.5 truncate">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Model B: {getModelDisplayName(msg.compareModel, "Comparison Model")}
                    </span>
                  </span>
                  {msg.compareTiming && (
                    <span className="text-[11px] font-mono tabular-nums text-muted-foreground shrink-0">
                      {(msg.compareTiming.total / 1000).toFixed(2)}s · {msg.compareTiming.tokens || Math.round((msg.contentCompare || "").length / 4)} tok
                    </span>
                  )}
                </div>

                <div className="w-full">
                  {parsedCompare.thinkContent && (
                    <ThinkingProcessBlock
                      content={parsedCompare.thinkContent}
                      isGenerating={isGenerating}
                      isComplete={!isGenerating}
                    />
                  )}
                  {parsedCompare.mainContent ? (
                    <Suspense fallback={<div className="whitespace-pre-wrap text-sm leading-relaxed">{parsedCompare.mainContent}</div>}>
                      <FastMarkdownView content={parsedCompare.mainContent} />
                    </Suspense>
                  ) : (
                    <div className="flex gap-2 items-center h-5 px-1 text-muted-foreground text-xs">
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Generating...</span>
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-1.5 mt-auto pt-3 border-t border-border/40">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 hover:bg-muted"
                    onClick={() => copyToClipboard(msg.contentCompare || "")}
                    title="Copy output B"
                    aria-label="Copy Model B output"
                  >
                    <Copy className="w-3 h-3 text-muted-foreground" />
                  </Button>
                </div>
              </div>
            </div>

            {(() => {
              const tA = msg.timing;
              const tB = msg.compareTiming;
              if (!tA || !tB || !msg.content || !msg.contentCompare) return null;

              const tokensA = tA.tokens || Math.round(msg.content.length / 4);
              const tokensB = tB.tokens || Math.round(msg.contentCompare.length / 4);

              const tpsA = tokensA / (tA.total / 1000 || 1);
              const tpsB = tokensB / (tB.total / 1000 || 1);

              const fasterInTps = tpsA > tpsB ? "Model A" : "Model B";
              const tpsRatio = tpsA > tpsB ? tpsA / (tpsB || 1) : tpsB / (tpsA || 1);

              return (
                <div className="mt-1.5 space-y-2">
                  <div className="bg-muted/15 border border-border/30 rounded-xl p-3 flex flex-col md:flex-row items-center justify-between gap-4 text-xs font-sans">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-muted-foreground shrink-0">Arena Comparison:</span>
                      <span className="text-foreground leading-relaxed tabular-nums">
                        {fasterInTps} generated at a <strong className="text-emerald-600 dark:text-emerald-400">{tpsRatio.toFixed(1)}x faster</strong> rate ({Math.max(tpsA, tpsB).toFixed(1)} vs {Math.min(tpsA, tpsB).toFixed(1)} TPS).
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 w-full md:w-auto justify-between md:justify-end">
                      <div className="flex items-center gap-4 text-[11px] font-mono tabular-nums">
                        <div className="flex flex-col items-end">
                          <span className="text-muted-foreground text-[11px] font-medium font-sans">Model A</span>
                          <span className="text-foreground font-semibold">{tpsA.toFixed(1)} t/s</span>
                        </div>
                        <div className="w-[1px] h-6 bg-border/30" />
                        <div className="flex flex-col items-end">
                          <span className="text-muted-foreground text-[11px] font-medium font-sans">Model B</span>
                          <span className="text-foreground font-semibold">{tpsB.toFixed(1)} t/s</span>
                        </div>
                      </div>
                      <div className="w-[1px] h-6 bg-border/30" />
                      {onSynthesizeBeam && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 text-[11px] font-semibold gap-1.5 px-2.5 cursor-pointer rounded-lg border border-purple-500/30 bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20 whitespace-nowrap shrink-0 transition-colors"
                          onClick={() => onSynthesizeBeam(msg)}
                          title="Synthesize both model outputs into an optimal consensus response"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Beam Synthesize</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className={cn(
                          "h-8 text-[11px] font-semibold gap-1.5 px-2.5 cursor-pointer rounded-lg border whitespace-nowrap shrink-0 transition-colors",
                          showDiff
                            ? "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20 hover:bg-violet-500/15"
                            : "bg-background text-muted-foreground border-border/40 hover:text-foreground hover:bg-muted/50"
                        )}
                        onClick={() => setShowDiff(!showDiff)}
                      >
                        <SplitSquareHorizontal className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                        {showDiff ? "Hide Diff" : "Compare Diff"}
                      </Button>
                    </div>
                  </div>

                  {showDiff && (
                    <div className="border border-border/40 rounded-xl overflow-hidden bg-background max-h-[400px] overflow-y-auto text-[11px] font-mono">
                      <div className="bg-muted/30 px-3 py-1.5 text-[11px] font-medium text-muted-foreground border-b border-border/30 flex items-center justify-between">
                        <span>Side-by-side Response Difference Analysis</span>
                        <span className="text-[11px] font-normal text-violet-600 dark:text-violet-400">
                          character-by-character diff
                        </span>
                      </div>
                      <Suspense fallback={<div className="p-6 text-center text-xs text-muted-foreground">Loading Diff Viewer...</div>}>
                        <ReactDiffViewer
                          oldValue={parsedMain.mainContent}
                          newValue={parsedCompare.mainContent}
                          splitView={true}
                          useDarkTheme={document.documentElement.classList.contains("dark")}
                          leftTitle="Model A Output"
                          rightTitle="Model B Output"
                          styles={{
                            variables: {
                              dark: {
                                diffViewerBackground: "transparent",
                                diffViewerColor: "#cbd5e1",
                                addedBackground: "rgba(16, 185, 129, 0.1)",
                                addedColor: "#34d399",
                                removedBackground: "rgba(239, 68, 68, 0.1)",
                                removedColor: "#f87171",
                                wordAddedBackground: "rgba(16, 185, 129, 0.25)",
                                wordRemovedBackground: "rgba(239, 68, 68, 0.25)",
                              },
                              light: {
                                diffViewerBackground: "transparent",
                                diffViewerColor: "#1e293b",
                                addedBackground: "rgba(16, 185, 129, 0.08)",
                                addedColor: "#059669",
                                removedBackground: "rgba(239, 68, 68, 0.08)",
                                removedColor: "#dc2626",
                                wordAddedBackground: "rgba(16, 185, 129, 0.18)",
                                wordRemovedBackground: "rgba(239, 68, 68, 0.18)",
                              },
                            },
                          }}
                        />
                      </Suspense>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      );
    }

    const { thinkContent, mainContent } = parsedMain;
    const isError =
      msg.role === "model" &&
      (msg.content.startsWith("Error:") || msg.content.includes("Failed to generate response"));

    return (
      <div
        id={`msg-${idx}`}
        className={cn(
          "flex gap-4 group py-2",
          msg.role === "user" ? "flex-row-reverse" : "flex-row"
        )}
      >
        <div
          className={cn(
            "w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-1",
            msg.isBtw
              ? "bg-amber-500/15"
              : msg.role === "user"
              ? "bg-primary/20"
              : isError
              ? "bg-red-500/15"
              : "bg-muted"
          )}
        >
          {msg.isBtw ? (
            <GitFork className="w-4 h-4 text-amber-500 shrink-0" />
          ) : msg.role === "user" ? (
            <MessageSquare className="w-4 h-4 text-primary" />
          ) : isError ? (
            <AlertTriangle className="w-4 h-4 text-red-500" />
          ) : (
            <Sparkles className="w-4 h-4 text-muted-foreground" />
          )}
        </div>
        <div
          className={cn(
            "flex flex-col gap-1 max-w-[85%] lg:max-w-[78%]",
            msg.role === "user" ? "items-end" : "items-start"
          )}
        >
          <div
            className={cn(
              "rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm w-full",
              msg.isBtw
                ? msg.role === "user"
                  ? "bg-amber-500/10 dark:bg-amber-500/[0.03] border border-amber-500/30 text-foreground rounded-tr-none"
                  : "bg-amber-500/[0.04] dark:bg-amber-500/[0.01] border border-amber-500/20 text-foreground rounded-tl-none"
                : msg.role === "user"
                ? "bg-primary text-primary-foreground rounded-tr-none"
                : isError
                ? "bg-red-500/5 dark:bg-red-500/[0.02] border border-red-500/20 text-red-500 rounded-tl-none relative overflow-hidden"
                : "bg-muted/50 border rounded-tl-none"
            )}
          >
            {msg.isBtw && (
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400 mb-1.5 select-none">
                <GitFork className="w-3 h-3" />
                <span>BTW Mini Branch (Excluded from history)</span>
              </div>
            )}
            {msg.files && msg.files.length > 0 && (() => {
              const style = attachmentStyle || "card";

              if (style === "badge") {
                return (
                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {msg.files.map((file, fIdx) => {
                      const isTextFile =
                        file.mimeType.startsWith("text/") ||
                        file.mimeType === "application/json" ||
                        file.name.endsWith(".txt") ||
                        file.name.endsWith(".csv");
                      let decodedText = "";
                      if (isTextFile && file.data) {
                        try {
                          decodedText = decodeURIComponent(escape(window.atob(file.data)));
                        } catch {
                          try {
                            decodedText = window.atob(file.data);
                          } catch {}
                        }
                      }
                      return (
                        <div
                          key={fIdx}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-background/25 border border-border/25 text-[11px] font-mono shadow-xs font-medium text-foreground"
                        >
                          <button
                            type="button"
                            onClick={() => downloadAttachment && downloadAttachment(file)}
                            className="inline-flex items-center gap-1 hover:text-primary transition-colors cursor-pointer"
                            title={`Download ${file.name}`}
                          >
                            {file.mimeType.startsWith("image/") ? (
                              <ImageIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                            )}
                            <span className="truncate max-w-[140px]">{file.name}</span>
                          </button>
                          {isTextFile && decodedText && (
                            <div className="flex items-center gap-1 border-l border-border/30 pl-1.5 ml-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => onInsertRawText?.(decodedText)}
                                aria-label={`Insert ${file.name} content as raw text`}
                                className="text-muted-foreground hover:text-primary p-0.5 transition-colors cursor-pointer"
                                title="Insert content as raw text in composer"
                              >
                                <CornerDownLeft className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              }

              if (style === "minimal") {
                return (
                  <div className="flex flex-wrap gap-x-3 gap-y-1.5 mb-2.5 text-[11.5px]">
                    {msg.files.map((file, fIdx) => {
                      const isTextFile =
                        file.mimeType.startsWith("text/") ||
                        file.mimeType === "application/json" ||
                        file.name.endsWith(".txt") ||
                        file.name.endsWith(".csv");
                      let decodedText = "";
                      if (isTextFile && file.data) {
                        try {
                          decodedText = decodeURIComponent(escape(window.atob(file.data)));
                        } catch {
                          try {
                            decodedText = window.atob(file.data);
                          } catch {}
                        }
                      }
                      return (
                        <div key={fIdx} className="inline-flex items-center gap-1.5 text-[11.5px] font-sans">
                          <button
                            type="button"
                            onClick={() => downloadAttachment && downloadAttachment(file)}
                            className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary underline decoration-dotted underline-offset-2 transition-colors cursor-pointer"
                            title={`Click to download ${file.name}`}
                          >
                            {file.mimeType.startsWith("image/") ? (
                              <ImageIcon className="w-3 h-3 text-muted-foreground/50 shrink-0" />
                            ) : (
                              <FileText className="w-3 h-3 text-muted-foreground/50 shrink-0" />
                            )}
                            <span>{file.name}</span>
                          </button>
                          {isTextFile && decodedText && (
                            <>
                              <span className="text-muted-foreground/40 select-none text-[11px]">·</span>
                              <button
                                type="button"
                                onClick={() => onInsertRawText?.(decodedText)}
                                className="text-[11px] text-muted-foreground hover:text-primary hover:underline transition-colors cursor-pointer flex items-center gap-0.5"
                                title="Insert raw text in composer"
                              >
                                <CornerDownLeft className="w-2.5 h-2.5 opacity-60" />
                                <span>Insert Raw</span>
                              </button>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              }

              return (
                <div className="flex flex-wrap gap-3 mb-3.5">
                  {msg.files.map((file, fIdx) => {
                    const isTextFile =
                      file.mimeType.startsWith("text/") ||
                      file.mimeType === "application/json" ||
                      file.name.endsWith(".txt") ||
                      file.name.endsWith(".csv");
                    let decodedText = "";
                    if (isTextFile && file.data) {
                      try {
                        decodedText = decodeURIComponent(escape(window.atob(file.data)));
                      } catch {
                        try {
                          decodedText = window.atob(file.data);
                        } catch {}
                      }
                    }
                    return (
                      <MessageAttachmentCard
                        key={fIdx}
                        file={file}
                        decodedText={decodedText}
                        onDownload={() => downloadAttachment && downloadAttachment(file)}
                        onInsertIntoComposer={(text) => onInsertRawText?.(text)}
                      />
                    );
                  })}
                </div>
              );
            })()}
            {msg.content && (
              <div className="max-w-none [&>*:last-child]:mb-0">
                {isError ? (
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-red-500" />
                    <div className="space-y-2.5 font-sans w-full">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[11px] text-red-500">
                          Generation Failed
                        </span>
                      </div>
                      <p className="m-0 text-xs text-foreground/90 dark:text-zinc-200">
                        {msg.content.startsWith("Error:") ? msg.content.substring(6).trim() : msg.content}
                      </p>

                      <div className="pt-1">
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          onClick={() => handleRerun(idx)}
                          className="h-7 gap-1.5 text-[11px] font-semibold px-3 rounded-lg whitespace-nowrap shrink-0 transition-colors flex items-center cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Retry Generation
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    {thinkContent && (
                      <ThinkingProcessBlock
                        content={thinkContent}
                        isGenerating={isGenerating}
                        isComplete={!isGenerating || msg.content.includes("</think>")}
                      />
                    )}
                    {mainContent && (
                      <div className="relative w-full">
                        {isEditing ? (
                          <Suspense fallback={<div className="p-3 text-xs text-muted-foreground">Loading editor...</div>}>
                            <MarkdownBlockEditor
                              content={editValue}
                              isEditing={true}
                              onChange={(val) => setEditValue(val)}
                              className="p-3 border rounded-md bg-background/50 focus-within:border-primary/50 transition-colors"
                            />
                          </Suspense>
                        ) : (
                          <Suspense fallback={<div className="whitespace-pre-wrap text-sm leading-relaxed">{mainContent}</div>}>
                            <FastMarkdownView
                              content={mainContent}
                              className={msg.role === "user" ? "prose-invert" : undefined}
                              onChange={(val) => {
                                let fullNewContent = val;
                                if (thinkContent) {
                                  fullNewContent = `<think>\n${thinkContent}\n</think>\n\n${val}`;
                                }
                                onEditSubmit(idx, fullNewContent, true);
                              }}
                            />
                          </Suspense>
                        )}
                        {isEditing && (
                          <div className="flex justify-end gap-2 mt-3">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setIsEditing(false);
                                setEditValue(msg.content);
                              }}
                              className="h-7 text-xs"
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                setIsEditing(false);
                                onEditSubmit(idx, editValue);
                              }}
                              className="h-7 text-xs"
                            >
                              Save & Submit
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
                {msg.notes && msg.notes.length > 0 && (
                  <div className="mt-4 space-y-2 border-t pt-2 border-primary/10">
                    {msg.notes.map((note) => (
                      <div
                        key={note.id}
                        className="relative group/note bg-yellow-400/10 dark:bg-yellow-400/5 text-yellow-800 dark:text-yellow-200 p-3 rounded-lg text-xs leading-relaxed border border-yellow-400/20"
                      >
                        <div className="flex items-center gap-1.5 font-semibold mb-1 opacity-70">
                          <MessageSquareText className="w-3.5 h-3.5" /> Note
                        </div>
                        <p>{note.text}</p>
                        <button
                          type="button"
                          aria-label="Delete note"
                          className="absolute top-2 right-2 opacity-0 group-hover/note:opacity-100 transition-opacity p-1 hover:bg-yellow-400/20 rounded text-yellow-800 dark:text-yellow-200/50 hover:dark:text-yellow-200 cursor-pointer"
                          onClick={() => onDeleteNote(idx, note.id)}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {isAddingNote && (
              <div className="mt-3 bg-background border rounded-lg p-2 shadow-sm animate-in zoom-in-95 duration-150">
                <Textarea
                  value={noteValue}
                  onChange={(e) => setNoteValue(e.target.value)}
                  placeholder="Add an inline note or suggestion..."
                  className="min-h-[60px] text-xs resize-none border-none focus-visible:ring-0 focus-visible:border-primary/50 px-2 py-1 bg-transparent"
                  autoFocus
                />
                <div className="flex justify-end gap-1 mt-1 border-t pt-1 border-border/50">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setIsAddingNote(false);
                      setNoteValue("");
                    }}
                    className="h-6 text-[11px] px-2 text-muted-foreground"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      if (noteValue.trim()) {
                        onAddNote(idx, noteValue.trim());
                        setIsAddingNote(false);
                        setNoteValue("");
                      }
                    }}
                    className="h-6 text-[11px] px-2"
                  >
                    Save Note
                  </Button>
                </div>
              </div>
            )}
            {msg.content === "" && isGenerating && (
              <div className="flex gap-2 items-center h-5 px-1 text-muted-foreground text-xs">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>Generating...</span>
              </div>
            )}
          </div>

          <div
            className={cn(
              "flex items-center w-full mt-0.5",
              msg.role === "user" && "flex-row-reverse"
            )}
          >
            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground px-1">
              {!isGenerating && (
                <>
                  {!isError && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            aria-label={msg.role === "user" ? "Copy prompt" : "Copy response"}
                            className="h-6 w-6 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                            onClick={() => copyToClipboard(msg.content)}
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        }
                      />
                      <TooltipContent>
                        {msg.role === "user" ? "Copy prompt" : "Copy response"}
                      </TooltipContent>
                    </Tooltip>
                  )}

                  {showNotes && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            aria-label="Add inline note"
                            className="h-6 w-6 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                            onClick={() => setIsAddingNote(true)}
                          >
                            <MessageSquareText className="w-3 h-3" />
                          </button>
                        }
                      />
                      <TooltipContent>Add inline note</TooltipContent>
                    </Tooltip>
                  )}

                  {msg.role === "user" && !isEditing && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            aria-label="Edit prompt"
                            className="h-6 w-6 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                            onClick={() => setIsEditing(true)}
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                        }
                      />
                      <TooltipContent>Edit prompt</TooltipContent>
                    </Tooltip>
                  )}

                  {msg.role === "model" && !isError && (
                    <>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button
                              type="button"
                              aria-label="Rerun this turn"
                              className="h-6 w-6 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                              onClick={() => {
                                setForceReasoning(false);
                                handleRerun(idx);
                              }}
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          }
                        />
                        <TooltipContent>Rerun this turn</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button
                              type="button"
                              aria-label="Regenerate with reasoning"
                              className="h-6 w-6 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                              onClick={() => {
                                setForceReasoning(true);
                                handleRerun(idx);
                              }}
                            >
                              <Brain className="w-3 h-3" />
                            </button>
                          }
                        />
                        <TooltipContent>Regenerate with reasoning</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button
                              type="button"
                              aria-label="Fork chat from here"
                              className="h-6 w-6 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                              onClick={() => onFork(idx)}
                            >
                              <GitFork className="w-3 h-3" />
                            </button>
                          }
                        />
                        <TooltipContent>Fork chat from here</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button
                              type="button"
                              aria-label="Capture to Knowledge Hub"
                              className="h-6 w-6 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                              onClick={() => onCapture(idx)}
                            >
                              <Bookmark className="w-3 h-3" />
                            </button>
                          }
                        />
                        <TooltipContent>Capture to Knowledge Hub</TooltipContent>
                      </Tooltip>

                      {showNotes && (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <button
                                type="button"
                                aria-label="Add inline note"
                                className="h-6 w-6 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                                onClick={() => setIsAddingNote(true)}
                              >
                                <MessageSquareText className="w-3 h-3" />
                              </button>
                            }
                          />
                          <TooltipContent>Add inline note</TooltipContent>
                        </Tooltip>
                      )}

                      {onOpenDiff && msg.content.includes("```") && (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <button
                                type="button"
                                className="h-6 px-1.5 inline-flex items-center gap-1 rounded-md text-[11px] font-mono text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer whitespace-nowrap"
                                onClick={() => {
                                  const match = msg.content.match(/```([a-zA-Z0-9_-]+)?\n([\s\S]*?)```/);
                                  if (match && match[2]) {
                                    onOpenDiff(match[2], match[1] || "code");
                                  }
                                }}
                              >
                                <GitPullRequest className="w-3 h-3 text-primary" />
                                <span>Diff</span>
                              </button>
                            }
                          />
                          <TooltipContent>Review code diff against active workspace draft</TooltipContent>
                        </Tooltip>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
            {msg.role === "model" && !isGenerating && (
              <div className="ml-auto flex items-center gap-3">
                {msg.modelMetadata && (
                  <div className="flex items-center gap-1 text-[11px] text-muted-foreground font-mono opacity-0 group-hover:opacity-100 transition-opacity">
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>{msg.modelMetadata.model}</span>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            className="border-b border-dashed border-muted-foreground/30 ml-1 cursor-default"
                          >
                            Config
                          </button>
                        }
                      />
                      <TooltipContent className="flex flex-col gap-1.5 text-xs font-mono p-3 bg-card border shadow-md rounded-xl text-card-foreground">
                        <div className="flex justify-between gap-4">
                          <span>Model:</span> <span>{msg.modelMetadata.model}</span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span>Temp:</span> <span>{msg.modelMetadata.temperature}</span>
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  </div>
                )}
                {msg.timing &&
                  (() => {
                    const tokensActual = msg.timing.tokens || msg.content.length / 4;
                    const timeSecs = msg.timing.total ? msg.timing.total / 1000 : 0;
                    const tps = timeSecs > 0 ? (tokensActual / timeSecs).toFixed(1) : 0;
                    const ttft = msg.timing.ttft ? (msg.timing.ttft / 1000).toFixed(2) : 0;

                    return (
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-mono tabular-nums">
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <button
                                type="button"
                                className="cursor-default border-b border-dashed border-muted-foreground/30 hover:border-muted-foreground/60 pb-0.5 tabular-nums"
                              >
                                {timeSecs.toFixed(2)}s
                              </button>
                            }
                          />
                          <TooltipContent className="flex flex-col gap-1.5 text-xs font-mono tabular-nums p-3 bg-card border shadow-md rounded-xl text-card-foreground">
                            <div className="flex justify-between gap-4">
                              <span>TTFT:</span> <span>{ttft}s</span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span>Total time:</span> <span>{timeSecs.toFixed(2)}s</span>
                            </div>
                            <div className="flex justify-between gap-4 border-t border-border pt-1 mt-1">
                              <span>Tokens:</span>{" "}
                              <span>
                                {msg.timing.tokens ? msg.timing.tokens : `~${Math.round(tokensActual)}`}
                              </span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span>Speed:</span> <span>{tps} tok/s</span>
                            </div>
                          </TooltipContent>
                        </Tooltip>
                        <button
                          type="button"
                          onClick={() => onOpenTrace?.(msg, idx + 1)}
                          className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground font-mono hover:bg-muted/60 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                          title="Open Agent Trajectory & Execution Waterfall Inspector"
                        >
                          <Activity className="w-2.5 h-2.5 text-primary" />
                          <span>Trace</span>
                        </button>
                      </div>
                    );
                  })()}
                {!msg.timing && msg.role === "model" && msg.content && (
                  <button
                    type="button"
                    onClick={() => onOpenTrace?.(msg, idx + 1)}
                    className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground font-mono hover:bg-muted/60 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                    title="Open Agent Trajectory & Execution Waterfall Inspector"
                  >
                    <Activity className="w-2.5 h-2.5 text-primary" />
                    <span>Trace</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }
);

MessageBubble.displayName = "MessageBubble";
