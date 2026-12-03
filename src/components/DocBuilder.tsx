import React, { memo, useCallback, useState, useEffect, useRef, useMemo, lazy, Suspense } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { printHtmlDocument } from "@/lib/printFrame";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn, copyToClipboard } from "@/lib/utils";
import { toast } from "sonner";
import {
  FileText,
  FileDown,
  MessageSquare,
  Plus,
  Trash2,
  Copy,
  Check,
  Code,
  List,
  Type,
  Printer,
  Sparkles,
  Eye,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  Play,
  Palette,
  Laptop,
  BookOpen,
  Bookmark,
  Package,
  GitBranch,
  FolderGit2,
} from "lucide-react";
import { createYjsDraftBinding, type YjsDraftBinding } from "@/lib/yjsDraft";
import { triggerBlobDownload } from "@/lib/workspaceArchive";
import {
  type ChatArtifact,
  type DocCheckpoint,
  type DocElement,
  type DocStyle,
  type DocType,
  DOC_WORKSTATION_TEMPLATES,
  detectDocTypeFromContent,
  extractChatArtifacts,
  parseDocElements,
  parseDocSlides,
  buildLatexPackageFiles,
  wrapLatexDocumentSource,
  buildDocSandboxSrcdoc,
  renderDocPrintHtml,
  computeArtifactDiffPair,
  parseDocCheckpoints,
} from "@/lib/docWorkstation";
import type { ChatSession, Message } from "@/lib/db";

export type { DocCheckpoint };

const ReactDiffViewer = lazy(() => import("react-diff-viewer-continued"));

const DOC_DIFF_STYLES = {
  variables: {
    light: {
      diffViewerBackground: "transparent",
      diffViewerColor: "#0f172a",
      addedBackground: "#ecfdf5",
      addedColor: "#065f46",
      removedBackground: "#fff1f2",
      removedColor: "#9f1239",
      wordAddedBackground: "#a7f3d0",
      wordRemovedBackground: "#fecdd3",
      gutterBackground: "#f8fafc",
      gutterColor: "#64748b",
      addedGutterBackground: "#d1fae5",
      removedGutterBackground: "#ffe4e6",
    },
    dark: {
      diffViewerBackground: "transparent",
      diffViewerColor: "#e2e8f0",
      gutterBackground: "rgba(255,255,255,0.03)",
      gutterColor: "#94a3b8",
    },
  },
};

const DocVersionHistoryModal = lazy(() =>
  import("./DocVersionHistoryModal").then((m) => ({
    default: m.DocVersionHistoryModal,
  }))
);

interface DocBuilderProps {
  activeDraft: string;
  onUpdateDraft?: (content: string) => void;
  onInsertDraftMention?: () => void;
  sessions: ChatSession[];
  messages?: Message[];
  currentSessionId: string | null;
}

const ARTIFACT_TYPE_META: Record<
  DocType,
  { label: string; badgeClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  markdown: {
    label: "Document",
    badgeClass: "bg-primary/10 text-primary border-primary/20",
    Icon: FileText,
  },
  latex: {
    label: "LaTeX",
    badgeClass: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
    Icon: BookOpen,
  },
  html_jsx: {
    label: "Canvas",
    badgeClass: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20",
    Icon: Code,
  },
  slides: {
    label: "Slides",
    badgeClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    Icon: Laptop,
  },
};

function renderDocMathHtml(latex: string): { kind: "empty" | "html" | "error"; html?: string } {
  try {
    const cleanLatex = (latex || "")
      .replace(/\\begin{equation}/g, "")
      .replace(/\\end{equation}/g, "")
      .replace(/\\begin{align}/g, "")
      .replace(/\\end{align}/g, "")
      .replace(/\$\$/g, "")
      .trim();
    if (!cleanLatex) {
      return { kind: "empty" };
    }
    return {
      kind: "html",
      html: katex.renderToString(cleanLatex, {
        displayMode: true,
        throwOnError: false,
        trust: false,
        maxExpand: 1000,
      }),
    };
  } catch {
    return { kind: "error" };
  }
}

function renderTextWithMath(text: string): React.ReactNode {
  if (!text) return "";
  const parts = text.split(/(\$[^\$]+\$)/g);
  return parts.map((part, index) => {
    if (part.startsWith("$") && part.endsWith("$")) {
      const math = part.slice(1, -1);
      try {
        return (
          <span
            key={index}
            className="inline-math px-0.5 tex2jax_ignore"
            dangerouslySetInnerHTML={{
              __html: katex.renderToString(math, {
                displayMode: false,
                throwOnError: false,
                trust: false,
                maxExpand: 1000,
              }),
            }}
          />
        );
      } catch {
        return (
          <code key={index} className="font-mono text-[11px] tex2jax_ignore">
            {part}
          </code>
        );
      }
    }
    return <span key={index}>{part}</span>;
  });
}

const DocBuilderEquation = memo(function DocBuilderEquation({ raw }: { raw: string }) {
  const [showRaw, setShowRaw] = useState(false);
  const rendered = useMemo(() => renderDocMathHtml(raw), [raw]);

  return (
    <div className="relative group/eq w-full my-1">
      {showRaw ? (
        <div className="w-full p-3 bg-muted/40 dark:bg-zinc-900/40 border border-border/40 rounded-lg text-left overflow-x-auto">
          <pre className="font-mono text-[11px] text-muted-foreground select-all whitespace-pre-wrap">
            {raw}
          </pre>
        </div>
      ) : (
        <div className="w-full flex justify-center py-1">
          {rendered.kind === "empty" ? (
            <div className="text-muted-foreground/50 italic text-[11px] tex2jax_ignore">Empty equation</div>
          ) : rendered.kind === "error" ? (
            <div className="text-amber-500 font-mono text-[11px] tex2jax_ignore">{raw}</div>
          ) : (
            <div className="tex2jax_ignore" dangerouslySetInnerHTML={{ __html: rendered.html || "" }} />
          )}
        </div>
      )}
      <button
        type="button"
        onClick={() => setShowRaw((prev) => !prev)}
        className="absolute -top-3 right-2 h-5 px-1.5 text-[11px] rounded-md opacity-0 group-hover/eq:opacity-100 focus:opacity-100 transition-opacity bg-background hover:bg-muted border border-border/45 text-muted-foreground hover:text-foreground flex items-center gap-1 shadow-xs shrink-0 select-none cursor-pointer"
      >
        {showRaw ? (
          <>
            <Eye className="w-2.5 h-2.5" />
            <span>Show Math</span>
          </>
        ) : (
          <>
            <Code className="w-2.5 h-2.5" />
            <span>Show LaTeX</span>
          </>
        )}
      </button>
    </div>
  );
});

interface DocBuilderInteractiveBlockProps {
  el: DocElement;
  isEditing: boolean;
  editingText: string;
  docType: DocType;
  docStyle: DocStyle;
  onStartEdit: (id: string, raw: string) => void;
  onEditChange: (id: string, text: string) => void;
  onFinishEdit: () => void;
}

const DocBuilderInteractiveBlock = memo(function DocBuilderInteractiveBlock({
  el,
  isEditing,
  editingText,
  docType,
  docStyle,
  onStartEdit,
  onEditChange,
  onFinishEdit,
}: DocBuilderInteractiveBlockProps) {
  if (isEditing) {
    return (
      <div className="p-3 border border-amber-500/30 bg-amber-500/[0.02] rounded-xl my-2 flex flex-col gap-2 relative text-left">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 select-none flex items-center gap-1">
            <Sparkles className="w-3 h-3" /> Editing block ({el.type})
          </span>
        </div>
        <textarea
          autoFocus
          aria-label={`Edit ${el.type} block`}
          value={editingText}
          onChange={(e) => onEditChange(el.id, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onFinishEdit();
            } else if (e.key === "Escape") {
              onEditChange(el.id, el.raw);
              onFinishEdit();
            }
          }}
          onBlur={onFinishEdit}
          className="w-full text-xs font-mono p-2 bg-background border border-border/50 rounded-lg focus:outline-none focus-visible:ring-0 focus-visible:border-primary/50 leading-relaxed resize-y min-h-[60px] transition-colors"
        />
        <div className="flex items-center justify-between text-[11px] text-muted-foreground select-none">
          <span>
            Press <kbd className="bg-muted px-1 rounded text-[11px]">Enter</kbd> to save ·{" "}
            <kbd className="bg-muted px-1 rounded text-[11px]">Esc</kbd> to discard
          </span>
          <Button
            type="button"
            size="xs"
            variant="outline"
            className="h-5 px-1.5 text-[11px] text-amber-600 bg-amber-500/5 hover:bg-amber-500/10 cursor-pointer"
            onClick={onFinishEdit}
          >
            <Check className="w-2.5 h-2.5 mr-1" /> Done
          </Button>
        </div>
      </div>
    );
  }

  let innerContent: React.ReactNode = null;

  if (el.type === "heading") {
    innerContent = (
      <h3
        className={cn(
          "font-bold mt-4",
          docStyle === "cyber"
            ? "text-emerald-300"
            : docStyle === "slate"
              ? "text-indigo-200"
              : "text-foreground",
          docType === "latex" && [
            "border-b pb-1 mt-5 font-bold",
            docStyle === "swiss" && "text-sm tracking-tight border-border/60",
            docStyle === "academic" && "text-center text-sm font-serif italic uppercase tracking-wide mt-6",
            docStyle === "cyber" && "text-xs font-mono text-emerald-400 border-emerald-500/20",
            docStyle === "slate" && "text-sm font-sans tracking-tight border-indigo-400/30 text-slate-50",
          ],
          docType !== "latex" && [
            docStyle === "swiss" && "text-sm font-sans tracking-tight border-b border-border/60 pb-1 mt-4",
            docStyle === "academic" && "text-base italic font-serif mt-5",
            docStyle === "cyber" && "text-xs text-emerald-400 font-mono border-b border-emerald-500/20 pb-0.5",
            docStyle === "slate" && "text-sm font-sans font-semibold tracking-tight border-b border-indigo-400/30 pb-1 text-slate-50",
          ]
        )}
      >
        {renderTextWithMath(el.displayText.replace(/^#+\s*/, ""))}
      </h3>
    );
  } else if (el.type === "equation") {
    innerContent = (
      <div
        className={cn(
          "my-4 p-3 rounded-xl text-center bg-amber-500/5 border border-amber-500/15 font-serif italic text-[11px] overflow-x-auto select-all",
          docStyle === "cyber" && "bg-neutral-900 border border-emerald-500/25 text-emerald-400 font-mono text-[11px]",
          docStyle === "slate" && "bg-indigo-500/10 border border-indigo-400/25 text-slate-100"
        )}
      >
        <DocBuilderEquation raw={el.raw} />
      </div>
    );
  } else if (el.type === "list") {
    innerContent = (
      <li
        className={cn(
          "list-disc ml-5 my-1 text-xs leading-relaxed",
          docStyle === "slate"
            ? "text-slate-200 marker:text-indigo-400"
            : docStyle === "cyber"
              ? "font-mono text-emerald-300"
              : "text-foreground/85",
          docType === "latex" && docStyle === "academic" && "font-serif"
        )}
      >
        {renderTextWithMath(el.displayText.replace(/^[-*]\s*/, ""))}
      </li>
    );
  } else if (el.type === "code") {
    const cleanCode = el.displayText.replace(/^```[a-zA-Z0-9_+-]*\n?/, "").replace(/\n?```$/, "");
    innerContent = (
      <pre className="p-3 bg-zinc-950 text-zinc-100 font-mono text-[11px] overflow-x-auto my-2 border border-border/40 rounded-xl whitespace-pre scrollbar-custom">
        {cleanCode}
      </pre>
    );
  } else {
    if (
      docType === "latex" &&
      (el.raw.startsWith("\\documentclass") ||
        el.raw.startsWith("\\usepackage") ||
        el.raw.startsWith("\\begin{document}") ||
        el.raw.startsWith("\\end{document}"))
    ) {
      return null;
    }

    innerContent = (
      <p
        className={cn(
          "leading-relaxed text-xs my-1.5",
          docStyle === "slate"
            ? "text-slate-200"
            : docStyle === "cyber"
              ? "text-emerald-300 font-mono text-[11px]"
              : "text-foreground/85",
          docType === "latex" && docStyle === "academic" && "indent-4 font-serif"
        )}
      >
        {renderTextWithMath(el.displayText)}
      </p>
    );
  }

  return (
    <div
      className="relative group/block cursor-pointer hover:bg-primary/[0.03] p-1.5 -m-1.5 rounded-lg border border-transparent hover:border-border/50 transition-all duration-150 select-text"
      onClick={(e) => {
        if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLButtonElement) {
          return;
        }
        onStartEdit(el.id, el.raw);
      }}
      title="Click to edit this section inline"
    >
      <span className="absolute right-1 top-1 hidden group-hover/block:flex items-center gap-1 bg-background/90 text-muted-foreground text-[11px] font-medium px-1.5 py-0.5 rounded-md border border-border/50 select-none">
        Edit
      </span>
      {innerContent}
    </div>
  );
});

export const DocBuilder = ({
  activeDraft,
  onUpdateDraft,
  onInsertDraftMention,
  sessions,
  messages,
  currentSessionId,
}: DocBuilderProps) => {
  const [docType, setDocType] = useState<DocType>("markdown");
  const [docContent, setDocContent] = useState("");
  const [surfaceView, setSurfaceView] = useState<"preview" | "source" | "diff" | "annotate">("preview");
  const [diffSplitView, setDiffSplitView] = useState(false);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, string[]>>({});
  const [newCommentText, setNewCommentText] = useState("");
  const [copied, setCopied] = useState(false);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);
  const [docStyle, setDocStyle] = useState<DocStyle>("swiss");
  const [latexPreviewMode, setLatexPreviewMode] = useState<"compiled" | "source">("compiled");

  // Chat artifact selection state
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);
  const [isManualBlank, setIsManualBlank] = useState(false);
  const isManualBlankRef = useRef(false);
  isManualBlankRef.current = isManualBlank;
  const prevArtifactCountRef = useRef<number>(0);

  // Inline interactive editing state
  const [editingElementId, setEditingElementId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  // Document version checkpoints & lazy Git modal state
  const [checkpoints, setCheckpoints] = useState<DocCheckpoint[]>(() => {
    try {
      const stored = localStorage.getItem(`uaw_doc_checkpoints_${currentSessionId || "default"}`);
      return parseDocCheckpoints(stored);
    } catch {
      return [];
    }
  });
  const [showCheckpointsModal, setShowCheckpointsModal] = useState(false);
  const [gitActiveTab, setGitActiveTab] = useState<"snapshots" | "git">("snapshots");
  const [currentGitBranch, setCurrentGitBranch] = useState<string>("main");

  // Presentation slides state
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [isFullscreenPresentation, setIsFullscreenPresentation] = useState(false);

  // LaTeX scientific packages configuration state
  const [enabledPackages, setEnabledPackages] = useState<string[]>([
    "amsmath",
    "amssymb",
    "geometry",
    "hyperref",
    "graphicx",
    "listings",
  ]);

  const yjsBindingRef = useRef<YjsDraftBinding | null>(null);
  const isApplyingRemoteYjsRef = useRef(false);
  const onUpdateDraftRef = useRef(onUpdateDraft);
  onUpdateDraftRef.current = onUpdateDraft;
  const activeDraftRef = useRef(activeDraft);
  activeDraftRef.current = activeDraft;

  // Derive artifacts created inside the active conversation (covering unsaved & streaming chats)
  const activeSession = useMemo(
    () => (currentSessionId ? sessions.find((s) => s.id === currentSessionId) || null : null),
    [sessions, currentSessionId]
  );

  const sourceMessages = useMemo<Message[]>(
    () => (Array.isArray(messages) ? messages : activeSession?.messages || []),
    [messages, activeSession?.messages]
  );

  const [extractionMessages, setExtractionMessages] = useState<Message[]>(sourceMessages);
  const prevExtractMetaRef = useRef<{ sessionId: string | null; count: number }>({
    sessionId: currentSessionId,
    count: sourceMessages.length,
  });

  useEffect(() => {
    const prev = prevExtractMetaRef.current;
    const sessionChanged = prev.sessionId !== currentSessionId;
    const countChanged = prev.count !== sourceMessages.length;
    prevExtractMetaRef.current = {
      sessionId: currentSessionId,
      count: sourceMessages.length,
    };

    if (sessionChanged || countChanged || sourceMessages.length === 0) {
      setExtractionMessages(sourceMessages);
      return;
    }

    const timer = window.setTimeout(() => {
      setExtractionMessages(sourceMessages);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [sourceMessages, currentSessionId]);

  const chatArtifacts = useMemo<ChatArtifact[]>(
    () => extractChatArtifacts(extractionMessages, activeDraft),
    [extractionMessages, activeDraft]
  );

  const activeArtifact = useMemo(() => {
    if (isManualBlank || chatArtifacts.length === 0) return null;
    if (selectedArtifactId) {
      const found = chatArtifacts.find((a) => a.id === selectedArtifactId);
      if (found) return found;
    }
    return chatArtifacts[chatArtifacts.length - 1];
  }, [chatArtifacts, selectedArtifactId, isManualBlank]);

  // Reset manual selection only when navigating away from a prior session (preserve null -> new session auto-save)
  const prevSessionIdForResetRef = useRef<string | null>(currentSessionId);
  useEffect(() => {
    const prevId = prevSessionIdForResetRef.current;
    prevSessionIdForResetRef.current = currentSessionId;
    if (prevId === null && currentSessionId !== null) {
      return;
    }
    setIsManualBlank(false);
    setSelectedArtifactId(null);
    prevArtifactCountRef.current = 0;
  }, [currentSessionId]);

  // Auto-select newest artifact when model creates a new one in the active session
  useEffect(() => {
    if (chatArtifacts.length > prevArtifactCountRef.current) {
      const newest = chatArtifacts[chatArtifacts.length - 1];
      setIsManualBlank(false);
      setSelectedArtifactId(newest.id);
      setSurfaceView("preview");
    }
    prevArtifactCountRef.current = chatArtifacts.length;
  }, [chatArtifacts]);

  // Bind Yjs CRDT collaborative session only when an active chat session exists
  useEffect(() => {
    if (!currentSessionId) {
      yjsBindingRef.current = null;
      return;
    }
    const seedText = activeDraftRef.current || "";
    const binding = createYjsDraftBinding(currentSessionId, seedText, (updatedText, source) => {
      if (
        updatedText.trim() === DOC_WORKSTATION_TEMPLATES.markdown.trim() &&
        !isManualBlankRef.current
      ) {
        return;
      }
      if (source === "remote" || (source === "hydrated" && !activeDraftRef.current && updatedText)) {
        isApplyingRemoteYjsRef.current = true;
        setDocContent(updatedText);
        onUpdateDraftRef.current?.(updatedText);
        queueMicrotask(() => {
          isApplyingRemoteYjsRef.current = false;
        });
      }
    });
    yjsBindingRef.current = binding;

    return () => {
      binding.destroy();
      if (yjsBindingRef.current === binding) {
        yjsBindingRef.current = null;
      }
    };
  }, [currentSessionId]);

  // Sync checkpoints if session changes
  useEffect(() => {
    try {
      const stored = localStorage.getItem(`uaw_doc_checkpoints_${currentSessionId || "default"}`);
      setCheckpoints(parseDocCheckpoints(stored));
    } catch {
      setCheckpoints([]);
    }
  }, [currentSessionId]);

  // Listen for global workspace-open-git command
  useEffect(() => {
    const handleOpenGit = () => {
      setShowCheckpointsModal(true);
      setGitActiveTab("git");
    };
    window.addEventListener("workspace-open-git", handleOpenGit);
    return () => window.removeEventListener("workspace-open-git", handleOpenGit);
  }, []);

  // Sync editor content from active chat artifact or explicit user draft
  useEffect(() => {
    if (isManualBlank) return;
    if (activeArtifact) {
      setDocContent(activeArtifact.content);
      if (
        !isApplyingRemoteYjsRef.current &&
        yjsBindingRef.current &&
        yjsBindingRef.current.getText() !== activeArtifact.content
      ) {
        yjsBindingRef.current.setLocalText(activeArtifact.content);
      }
      setDocType(activeArtifact.docType);
      setCurrentSlideIndex(0);
      return;
    }
    const hasMessages = sourceMessages.length > 0;
    const isStaleTemplate =
      activeDraft.trim() === DOC_WORKSTATION_TEMPLATES.markdown.trim();
    if (activeDraft && (hasMessages || !isStaleTemplate)) {
      setDocContent(activeDraft);
      if (
        !isApplyingRemoteYjsRef.current &&
        yjsBindingRef.current &&
        yjsBindingRef.current.getText() !== activeDraft
      ) {
        yjsBindingRef.current.setLocalText(activeDraft);
      }
      setDocType(detectDocTypeFromContent(activeDraft));
    } else {
      setDocContent("");
      setDocType("markdown");
    }
  }, [activeArtifact, activeDraft, isManualBlank, sourceMessages.length]);

  const handleContentChange = useCallback(
    (val: string) => {
      setDocContent(val);
      yjsBindingRef.current?.setLocalText(val);
      if (onUpdateDraft) {
        onUpdateDraft(val);
      }
    },
    [onUpdateDraft]
  );

  const handleSelectArtifact = (artifact: ChatArtifact) => {
    setIsManualBlank(false);
    setSelectedArtifactId(artifact.id);
    setDocContent(artifact.content);
    if (yjsBindingRef.current && yjsBindingRef.current.getText() !== artifact.content) {
      yjsBindingRef.current.setLocalText(artifact.content);
    }
    setDocType(artifact.docType);
    setCurrentSlideIndex(0);
    setSurfaceView("preview");
  };

  const handleStartNewDoc = (type: DocType = "markdown", withSampleTemplate = false) => {
    setIsManualBlank(true);
    setSelectedArtifactId(null);
    setDocType(type);
    setCurrentSlideIndex(0);
    const starter = withSampleTemplate
      ? DOC_WORKSTATION_TEMPLATES[type]
      : type === "latex"
      ? "\\documentclass{article}\n\\usepackage{amsmath}\n\\begin{document}\n\n\\end{document}"
      : type === "html_jsx"
      ? "<div class=\"p-6 rounded-xl border border-slate-200 bg-white\">\n  <h2 class=\"text-lg font-semibold\">Interactive Canvas</h2>\n</div>"
      : type === "slides"
      ? "# Slide 1\n"
      : "";
    setDocContent(starter);
    yjsBindingRef.current?.setLocalText(starter);
    if (onUpdateDraft && (starter.length > 0 || activeDraft.length > 0)) {
      onUpdateDraft(starter);
    }
    setSurfaceView(withSampleTemplate ? "preview" : "source");
  };

  const handleSaveCheckpoint = (customLabel?: string) => {
    if (!docContent.trim()) {
      toast.error("Cannot snapshot empty artifact");
      return;
    }
    const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const label = customLabel?.trim() || `Revision ${checkpoints.length + 1} (${timeStr})`;
    const newCp: DocCheckpoint = {
      id: "cp-" + Date.now(),
      label,
      timestamp: Date.now(),
      docType,
      content: docContent,
      charCount: docContent.length,
    };
    const updated = [newCp, ...checkpoints].slice(0, 50);
    setCheckpoints(updated);
    try {
      localStorage.setItem(
        `uaw_doc_checkpoints_${currentSessionId || "default"}`,
        JSON.stringify(updated)
      );
    } catch (e) {
      console.error("Failed to save checkpoint to localStorage", e);
    }
    toast.success(`Checkpoint saved: "${label}"`);
  };

  const handleRollbackCheckpoint = (cp: DocCheckpoint) => {
    setDocContent(cp.content);
    if (yjsBindingRef.current && yjsBindingRef.current.getText() !== cp.content) {
      yjsBindingRef.current.setLocalText(cp.content);
    }
    setDocType(cp.docType);
    if (onUpdateDraft) {
      onUpdateDraft(cp.content);
    }
    toast.success(`Rolled back to "${cp.label}"`);
  };

  const handleDeleteCheckpoint = (id: string) => {
    const updated = checkpoints.filter((c) => c.id !== id);
    setCheckpoints(updated);
    try {
      localStorage.setItem(
        `uaw_doc_checkpoints_${currentSessionId || "default"}`,
        JSON.stringify(updated)
      );
    } catch (e) {
      console.error("Failed to update checkpoints in localStorage", e);
    }
    toast.success("Checkpoint removed");
  };

  const parsedElements = useMemo(
    () => parseDocElements(docContent, docType),
    [docContent, docType]
  );
  const selectedElement = useMemo(
    () => parsedElements.find((e) => e.id === selectedElementId),
    [parsedElements, selectedElementId]
  );

  const slides = useMemo(() => parseDocSlides(docContent), [docContent]);

  const handleStartInlineEdit = useCallback((id: string, raw: string) => {
    setEditingElementId(id);
    setEditingText(raw);
  }, []);

  const handleFinishInlineEdit = useCallback(() => {
    setEditingElementId(null);
  }, []);

  const handleInlineBlockEdit = useCallback(
    (id: string, text: string) => {
      setEditingText(text);
      const updated = parsedElements.map((el) => {
        if (el.id === id) {
          return { ...el, raw: text, displayText: text };
        }
        return el;
      });
      const joined = updated.map((e) => e.raw).join("\n\n");
      handleContentChange(joined);
    },
    [parsedElements, handleContentChange]
  );

  // Safe snippet text injection at the cursor position inside raw textarea
  const insertSnippet = (snippet: string) => {
    const textarea = document.getElementById("markup-textarea") as HTMLTextAreaElement;
    if (textarea) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const before = docContent.substring(0, start);
      const after = docContent.substring(end, docContent.length);
      const updated = before + snippet + after;
      handleContentChange(updated);
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
      focusTimerRef.current = setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(start + snippet.length, start + snippet.length);
      }, 50);
    } else {
      handleContentChange(docContent + "\n" + snippet);
    }
  };

  const handleNextSlide = () => {
    if (currentSlideIndex < slides.length - 1) {
      setCurrentSlideIndex((prev) => prev + 1);
    }
  };

  const handlePrevSlide = () => {
    if (currentSlideIndex > 0) {
      setCurrentSlideIndex((prev) => prev - 1);
    }
  };

  const handleAddComment = () => {
    if (!selectedElementId || !newCommentText.trim()) return;
    setComments((prev) => ({
      ...prev,
      [selectedElementId]: [...(prev[selectedElementId] || []), newCommentText.trim()],
    }));
    setNewCommentText("");
  };

  const handleDeleteComment = (elId: string, commentIdx: number) => {
    setComments((prev) => ({
      ...prev,
      [elId]: (prev[elId] || []).filter((_, idx) => idx !== commentIdx),
    }));
  };

  const handleCopyText = async () => {
    if (!docContent) return;
    const ok = await copyToClipboard(docContent);
    if (!ok) {
      toast.error("Clipboard access denied by browser.");
      return;
    }
    setCopied(true);
    toast.success("Artifact copied to clipboard");
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopied(false), 2000);
  };

  const handleExportPDF = () => {
    if (!docContent.trim()) return;
    printHtmlDocument(
      renderDocPrintHtml({
        docType,
        docContent,
        slides,
        parsedElements,
        comments,
      })
    );
  };

  const handleExportLatexPackage = async () => {
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      const files = buildLatexPackageFiles(docContent, enabledPackages);
      for (const [name, content] of Object.entries(files)) {
        zip.file(name, content);
      }
      const content = await zip.generateAsync({ type: "blob" });
      triggerBlobDownload(content, `latex-package-${Date.now()}.zip`);
      toast.success("LaTeX Package (.zip) created & downloaded!");
    } catch (err: any) {
      console.error("Failed to generate LaTeX package:", err);
      toast.error("Failed to package LaTeX project: " + err.message);
    }
  };

  const handleExportHTML = () => {
    if (!docContent.trim()) return;
    const exportedText =
      docType === "latex"
        ? wrapLatexDocumentSource(docContent, enabledPackages)
        : docContent;
    const blob = new Blob([exportedText], { type: "text/plain;charset=utf-8" });
    const ext = docType === "latex" ? "tex" : docType === "html_jsx" ? "html" : "md";
    triggerBlobDownload(
      blob,
      `${(activeArtifact?.title || "artifact").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.${ext}`
    );
  };

  const sandboxSrcDoc = useMemo(
    () => (docType === "html_jsx" && docContent.trim() ? buildDocSandboxSrcdoc(docContent) : ""),
    [docType, docContent]
  );

  const artifactDiffPair = useMemo(
    () => computeArtifactDiffPair(chatArtifacts, activeArtifact?.id, docContent, activeDraft),
    [chatArtifacts, activeArtifact?.id, docContent, activeDraft]
  );

  const isDarkTheme =
    typeof document !== "undefined" && document.documentElement.classList.contains("dark");

  const hasContent = docContent.trim().length > 0;
  const showDocWorkspace = isManualBlank || hasContent || chatArtifacts.length > 0;
  const TypeMeta = ARTIFACT_TYPE_META[docType];
  const TypeIcon = TypeMeta.Icon;

  return (
    <div className="flex flex-col h-full bg-background text-xs text-left rounded-xl border border-border/50 overflow-hidden shadow-xs min-w-0">
      {showDocWorkspace && (
        <div className="shrink-0 border-b border-border/50 bg-muted/20">
          {/* Row 1: Artifact Switcher / Title + Compact File Actions */}
          <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              {chatArtifacts.length > 0 ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <button
                        type="button"
                        className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-background border border-border/60 hover:border-border text-xs font-medium text-foreground max-w-full min-w-0 transition-colors cursor-pointer"
                      >
                        <TypeIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span className="truncate">
                          {isManualBlank ? "New Document" : activeArtifact?.title || "Artifact"}
                        </span>
                        {!isManualBlank && activeArtifact && (
                          <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                            v{activeArtifact.version}
                          </span>
                        )}
                        <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />
                      </button>
                    }
                  />
                  <DropdownMenuContent align="start" className="w-64 max-h-80 overflow-y-auto scrollbar-custom">
                    <DropdownMenuGroup>
                      <DropdownMenuLabel className="text-[11px] text-muted-foreground font-medium">
                        Created in This Chat ({chatArtifacts.length})
                      </DropdownMenuLabel>
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    {chatArtifacts.map((art) => {
                      const Meta = ARTIFACT_TYPE_META[art.docType];
                      const Icon = Meta.Icon;
                      const isCurrent = !isManualBlank && activeArtifact?.id === art.id;
                      return (
                        <DropdownMenuItem
                          key={art.id}
                          onClick={() => handleSelectArtifact(art)}
                          className={cn(
                            "flex items-center justify-between gap-2 text-xs cursor-pointer py-2",
                            isCurrent && "bg-primary/10 text-primary font-medium"
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Icon className="w-3.5 h-3.5 shrink-0 opacity-80" />
                            <span className="truncate">{art.title}</span>
                          </div>
                          <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                            v{art.version}
                          </span>
                        </DropdownMenuItem>
                      );
                    })}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => handleStartNewDoc("markdown", false)}
                      className="text-xs cursor-pointer flex items-center gap-2"
                    >
                      <Plus className="w-3.5 h-3.5 text-primary" />
                      New Document
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <div className="flex items-center gap-1.5 px-1 text-xs font-medium text-foreground min-w-0">
                  <TypeIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="truncate">Draft Document</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground"
                title="Create new document"
                aria-label="Create new document"
                onClick={() => handleStartNewDoc("markdown", false)}
              >
                <Plus className="w-3.5 h-3.5" />
              </Button>
              {hasContent && (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground"
                    title="Copy artifact content"
                    aria-label="Copy artifact content"
                    onClick={handleCopyText}
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground"
                    title="Download file"
                    aria-label="Download artifact file"
                    onClick={handleExportHTML}
                  >
                    <FileDown className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground"
                    title="Print / Export PDF"
                    aria-label="Print or export PDF"
                    onClick={handleExportPDF}
                  >
                    <Printer className="w-3.5 h-3.5" />
                  </Button>
                  {docType === "latex" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground"
                      title="Export LaTeX Package (.zip)"
                      aria-label="Export LaTeX Package zip"
                      onClick={handleExportLatexPackage}
                    >
                      <Package className="w-3.5 h-3.5 text-purple-500" />
                    </Button>
                  )}
                </>
              )}
              <Button
                type="button"
                variant={showCheckpointsModal ? "secondary" : "ghost"}
                size="icon"
                className={cn(
                  "h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground",
                  showCheckpointsModal && "text-primary bg-primary/10"
                )}
                title={`Checkpoints & Git (${currentGitBranch})`}
                aria-label={`Checkpoints and Git (${currentGitBranch})`}
                onClick={() => setShowCheckpointsModal((prev) => !prev)}
              >
                <FolderGit2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          {/* Row 2: Segmented View Switch + @draft Reference Action */}
          <div className="px-2.5 py-1.5 border-t border-border/35 bg-background/60 flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center bg-muted/70 p-0.5 rounded-lg border border-border/40 shrink-0">
              <button
                type="button"
                onClick={() => setSurfaceView("preview")}
                className={cn(
                  "px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap",
                  surfaceView === "preview"
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Canvas
              </button>
              <button
                type="button"
                onClick={() => setSurfaceView("source")}
                className={cn(
                  "px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap",
                  surfaceView === "source"
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Code
              </button>
              <button
                type="button"
                onClick={() => setSurfaceView("diff")}
                className={cn(
                  "px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap",
                  surfaceView === "diff"
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Diff
              </button>
              <button
                type="button"
                onClick={() => setSurfaceView("annotate")}
                className={cn(
                  "px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap",
                  surfaceView === "annotate"
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Notes
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onInsertDraftMention && hasContent && (
                <button
                  type="button"
                  onClick={onInsertDraftMention}
                  title="Attach @draft reference in chat composer"
                  className="px-2 py-0.5 rounded-md border border-primary/25 bg-primary/10 text-primary hover:bg-primary/15 text-[11px] font-mono font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  +@draft
                </button>
              )}
              {isManualBlank && (
                <button
                  type="button"
                  onClick={() => {
                    setIsManualBlank(false);
                    setSelectedArtifactId(null);
                    handleContentChange("");
                  }}
                  title="Discard draft document"
                  className="h-6 w-6 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Minimal Empty Chat Artifact State */}
      {!showDocWorkspace ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center select-none">
          <div className="max-w-xs space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Artifacts created in this chat appear here. You can also create a document to pass via <code className="font-mono text-[11px] text-foreground">@draft</code>.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleStartNewDoc("markdown", false)}
              className="h-8 px-3.5 text-xs rounded-lg gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> New Document
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Sub-Toolbar for Preview Styling (Markdown / LaTeX / Slides only) */}
          {surfaceView === "preview" && docType !== "html_jsx" && (
            <div className="px-3 py-1.5 border-b border-border/50 bg-muted/10 shrink-0 flex items-center justify-between gap-2 overflow-x-auto scrollbar-custom">
              <div className="flex items-center gap-1.5 shrink-0">
                <Palette className="w-3.5 h-3.5 text-muted-foreground/70" />
                <span className="text-[11px] font-medium text-muted-foreground">Style</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {[
                  { id: "swiss", label: "Swiss" },
                  { id: "academic", label: "Journal" },
                  { id: "cyber", label: "Mono" },
                  { id: "slate", label: "Modern" },
                ].map((theme) => {
                  const isSelected = docStyle === theme.id;
                  return (
                    <button
                      type="button"
                      key={theme.id}
                      onClick={() => setDocStyle(theme.id as DocStyle)}
                      className={cn(
                        "px-2 py-0.5 text-[11px] rounded-md transition-colors border cursor-pointer",
                        isSelected
                          ? "bg-foreground text-background font-semibold border-foreground"
                          : "bg-background border-border/40 hover:bg-muted text-muted-foreground"
                      )}
                    >
                      {theme.label}
                    </button>
                  );
                })}
                {docType === "latex" && (
                  <div className="flex bg-background border border-border/50 rounded-md p-0.5 text-[11px] ml-2">
                    <button
                      type="button"
                      onClick={() => setLatexPreviewMode("compiled")}
                      className={cn(
                        "px-1.5 py-0.5 rounded transition-colors cursor-pointer",
                        latexPreviewMode === "compiled"
                          ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold"
                          : "text-muted-foreground"
                      )}
                    >
                      Typeset
                    </button>
                    <button
                      type="button"
                      onClick={() => setLatexPreviewMode("source")}
                      className={cn(
                        "px-1.5 py-0.5 rounded transition-colors cursor-pointer",
                        latexPreviewMode === "source"
                          ? "bg-muted text-foreground font-semibold"
                          : "text-muted-foreground"
                      )}
                    >
                      TeX
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* CANVAS PREVIEW SURFACE */}
          {surfaceView === "preview" && (
            <div className="flex-1 overflow-y-auto scrollbar-custom p-3 flex flex-col items-center bg-muted/15 dark:bg-zinc-950/30">
              {docType === "slides" ? (
                <div className="w-full flex flex-col items-center justify-center space-y-4 flex-1">
                  <div
                    className={cn(
                      "w-full aspect-[16/10] border border-border/80 shadow-sm rounded-2xl p-5 sm:p-7 flex flex-col justify-between text-left relative transition-all duration-300",
                      docStyle === "swiss" && "bg-white text-zinc-900 font-sans border-slate-200",
                      docStyle === "academic" && "bg-stone-50 text-stone-900 font-serif border-stone-300",
                      docStyle === "cyber" && "bg-zinc-900 text-emerald-400 font-mono border-emerald-500/30",
                      docStyle === "slate" && "bg-slate-900 text-slate-100 border-indigo-500/20"
                    )}
                  >
                    <div className="text-[11px] font-medium font-mono tabular-nums text-muted-foreground absolute top-4 right-4">
                      Slide {currentSlideIndex + 1} of {slides.length}
                    </div>
                    <div className="flex-1 flex flex-col justify-center space-y-3 overflow-y-auto scrollbar-custom pr-2">
                      {slides[currentSlideIndex] ? (
                        slides[currentSlideIndex].split("\n").map((line, pIdx) => {
                          const trimmed = line.trim();
                          if (trimmed.startsWith("##")) {
                            return (
                              <h2 key={pIdx} className="text-lg font-bold tracking-tight border-b border-border/20 pb-1">
                                {trimmed.replace(/^##\s*/, "")}
                              </h2>
                            );
                          }
                          if (trimmed.startsWith("#")) {
                            return (
                              <h1 key={pIdx} className="text-2xl font-bold text-center py-4">
                                {trimmed.replace(/^#\s*/, "")}
                              </h1>
                            );
                          }
                          if (trimmed.startsWith("-") || trimmed.startsWith("*")) {
                            return (
                              <div key={pIdx} className="flex items-start gap-2 text-xs leading-relaxed">
                                <span className="text-indigo-500 select-none">•</span>
                                <span>{trimmed.replace(/^[-*]\s*/, "")}</span>
                              </div>
                            );
                          }
                          if (!trimmed) return null;
                          return (
                            <p key={pIdx} className="text-xs leading-relaxed opacity-85">
                              {line}
                            </p>
                          );
                        })
                      ) : (
                        <div className="text-center text-muted-foreground italic">No slide parsed.</div>
                      )}
                    </div>
                    <div className="flex items-center justify-between border-t border-border/15 pt-2.5 text-[11px] text-muted-foreground font-medium">
                      <span>Presentation Canvas</span>
                      <div className="flex items-center gap-1.5 font-mono tabular-nums">
                        <button
                          type="button"
                          onClick={handlePrevSlide}
                          disabled={currentSlideIndex === 0}
                          className="p-1 hover:bg-muted/80 rounded transition-colors disabled:opacity-30 cursor-pointer"
                          aria-label="Previous slide"
                          title="Previous slide"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <span>
                          {currentSlideIndex + 1} / {slides.length}
                        </span>
                        <button
                          type="button"
                          onClick={handleNextSlide}
                          disabled={currentSlideIndex === slides.length - 1}
                          className="p-1 hover:bg-muted/80 rounded transition-colors disabled:opacity-30 cursor-pointer"
                          aria-label="Next slide"
                          title="Next slide"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-xl font-medium text-[11px] border-primary/25 text-primary"
                    onClick={() => setIsFullscreenPresentation(true)}
                  >
                    <Play className="w-3.5 h-3.5 mr-1.5" /> Present Fullscreen
                  </Button>
                </div>
              ) : docType === "html_jsx" ? (
                <div className="w-full h-full min-h-[260px] flex flex-col bg-white dark:bg-zinc-950 border border-border/60 rounded-xl overflow-hidden shadow-xs">
                  <iframe
                    srcDoc={sandboxSrcDoc}
                    sandbox="allow-scripts"
                    title="artifact-canvas-frame"
                    className="flex-1 w-full border-none bg-transparent"
                  />
                </div>
              ) : (
                <div
                  className={cn(
                    "w-full border rounded-2xl p-5 break-words space-y-3 text-left transition-colors max-w-full select-text shadow-xs",
                    docStyle === "swiss" && "font-sans leading-relaxed bg-card text-card-foreground border-border/60",
                    docStyle === "academic" && "font-serif leading-loose bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 border-stone-200 dark:border-stone-800",
                    docStyle === "cyber" && "font-mono leading-relaxed bg-zinc-950 text-emerald-400 border-emerald-500/25",
                    docStyle === "slate" && "font-sans leading-relaxed bg-slate-900 text-slate-100 border-indigo-500/30 shadow-md"
                  )}
                >
                  {docType === "latex" && latexPreviewMode === "source" ? (
                    <pre
                      className={cn(
                        "font-mono text-[11px] whitespace-pre-wrap overflow-x-auto leading-relaxed",
                        docStyle === "slate"
                          ? "text-slate-100"
                          : docStyle === "cyber"
                            ? "text-emerald-300"
                            : "text-foreground/90"
                      )}
                    >
                      {docContent}
                    </pre>
                  ) : parsedElements.length === 0 && docContent.trim().length === 0 ? (
                    <div className="py-10 text-center space-y-2.5">
                      <p className="text-xs text-muted-foreground">
                        Document is empty. Switch to Code to start writing.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-[11px] px-3 rounded-lg cursor-pointer"
                        onClick={() => setSurfaceView("source")}
                      >
                        Edit Code
                      </Button>
                    </div>
                  ) : (
                    parsedElements.map((el) => (
                      <DocBuilderInteractiveBlock
                        key={el.id}
                        el={el}
                        isEditing={editingElementId === el.id}
                        editingText={editingElementId === el.id ? editingText : ""}
                        docType={docType}
                        docStyle={docStyle}
                        onStartEdit={handleStartInlineEdit}
                        onEditChange={handleInlineBlockEdit}
                        onFinishEdit={handleFinishInlineEdit}
                      />
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* RAW SOURCE EDITOR VIEW */}
          {surfaceView === "source" && (
            <div className="flex-1 flex flex-col min-h-0 p-3 space-y-2.5 overflow-hidden">
              <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap">
                <div className="flex items-center gap-1">
                  {(["markdown", "latex", "html_jsx", "slides"] as DocType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setDocType(t)}
                      className={cn(
                        "px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer",
                        docType === t
                          ? "bg-primary/10 text-primary border-primary/25 font-semibold"
                          : "bg-background text-muted-foreground border-border/50 hover:text-foreground"
                      )}
                    >
                      {ARTIFACT_TYPE_META[t].label}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-muted-foreground text-[11px] tabular-nums">
                  {docContent.length.toLocaleString()} chars · ~{Math.ceil(docContent.length / 4).toLocaleString()} tokens
                </span>
              </div>

              {docType === "latex" && (
                <div className="flex flex-wrap gap-1 shrink-0">
                  {["amsmath", "amssymb", "geometry", "hyperref", "graphicx", "listings"].map((pkg) => {
                    const active = enabledPackages.includes(pkg);
                    return (
                      <button
                        key={pkg}
                        type="button"
                        onClick={() =>
                          setEnabledPackages((prev) =>
                            prev.includes(pkg) ? prev.filter((p) => p !== pkg) : [...prev, pkg]
                          )
                        }
                        className={cn(
                          "px-1.5 py-0.5 text-[11px] font-mono rounded border cursor-pointer",
                          active
                            ? "bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400 font-semibold"
                            : "bg-background border-border/40 text-muted-foreground"
                        )}
                      >
                        \usepackage&#123;{pkg}&#125;
                      </button>
                    );
                  })}
                </div>
              )}

              <textarea
                id="markup-textarea"
                value={docContent}
                onChange={(e) => handleContentChange(e.target.value)}
                className="flex-1 w-full p-3 text-xs font-mono bg-muted/20 border border-border/50 focus-visible:border-primary/50 focus-visible:ring-0 rounded-xl resize-none focus:outline-none leading-relaxed scrollbar-custom"
                placeholder="Write Markdown, LaTeX, HTML, or notes to reference via @draft..."
              />

              <div className="flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1 overflow-x-auto scrollbar-custom">
                  {docType === "markdown" && (
                    <>
                      <button
                        type="button"
                        onClick={() => insertSnippet("\n## Section Heading\n")}
                        className="px-2 py-0.5 bg-background border border-border/50 text-muted-foreground hover:text-foreground text-[11px] rounded-md cursor-pointer"
                      >
                        + Heading
                      </button>
                      <button
                        type="button"
                        onClick={() => insertSnippet("\n| Col A | Col B |\n| :--- | :--- |\n| Val 1 | Val 2 |\n")}
                        className="px-2 py-0.5 bg-background border border-border/50 text-muted-foreground hover:text-foreground text-[11px] rounded-md cursor-pointer"
                      >
                        + Table
                      </button>
                    </>
                  )}
                  {docType === "slides" && (
                    <button
                      type="button"
                      onClick={() => insertSnippet("\n---\n## New Slide\n- Point\n")}
                      className="px-2 py-0.5 bg-background border border-border/50 text-emerald-600 dark:text-emerald-400 text-[11px] rounded-md font-medium cursor-pointer"
                    >
                      + Slide Divider
                    </button>
                  )}
                </div>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => handleSaveCheckpoint()}
                  className="h-6 text-[11px] gap-1"
                >
                  <GitBranch className="w-3 h-3 text-emerald-500" /> Save Snapshot
                </Button>
              </div>
            </div>
          )}

          {/* ARTIFACT VERSION / DRAFT DIFF VIEW */}
          {surfaceView === "diff" && (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="px-3 py-2 border-b border-border/50 bg-muted/10 shrink-0 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-mono truncate">
                  <span className="text-foreground/80 truncate">{artifactDiffPair.beforeLabel}</span>
                  <span aria-hidden="true">→</span>
                  <span className="text-foreground font-semibold truncate">{artifactDiffPair.afterLabel}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDiffSplitView((prev) => !prev)}
                    className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-border/50 bg-background hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {diffSplitView ? "Unified" : "Split"}
                  </button>
                  {onUpdateDraft && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateDraft(docContent);
                        toast.success("Artifact applied to active workspace draft");
                      }}
                      className="px-2 py-0.5 text-[11px] font-semibold rounded-md border border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 cursor-pointer"
                    >
                      Apply to Draft
                    </button>
                  )}
                </div>
              </div>
              <div className="flex-1 overflow-auto scrollbar-custom p-2 text-[11px] bg-background">
                <Suspense
                  fallback={
                    <div className="py-12 text-center text-xs text-muted-foreground">
                      Loading diff viewer...
                    </div>
                  }
                >
                  <ReactDiffViewer
                    oldValue={artifactDiffPair.originalContent}
                    newValue={artifactDiffPair.modifiedContent}
                    splitView={diffSplitView}
                    useDarkTheme={isDarkTheme}
                    styles={DOC_DIFF_STYLES}
                  />
                </Suspense>
              </div>
            </div>
          )}

          {/* SECTION ANNOTATIONS VIEW */}
          {surfaceView === "annotate" && (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto scrollbar-custom p-3 space-y-2">
                {parsedElements.map((el) => {
                  const elementComments = comments[el.id] || [];
                  const isSelected = selectedElementId === el.id;
                  return (
                    <div
                      key={el.id}
                      onClick={() => setSelectedElementId(el.id)}
                      className={cn(
                        "p-2.5 rounded-xl border transition-all cursor-pointer text-left relative",
                        isSelected
                          ? "bg-primary/[0.05] border-primary/40"
                          : "bg-background hover:bg-muted/20 border-border/40"
                      )}
                    >
                      <div className="flex items-start gap-2">
                        <div className="mt-0.5 opacity-60 shrink-0">
                          {el.type === "heading" ? (
                            <Type className="w-3.5 h-3.5 text-blue-500" />
                          ) : el.type === "code" ? (
                            <Code className="w-3.5 h-3.5 text-zinc-500" />
                          ) : el.type === "list" ? (
                            <List className="w-3.5 h-3.5 text-purple-500" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-muted-foreground" />
                          )}
                        </div>
                        <p className="flex-1 min-w-0 pr-6 truncate text-[11px] text-foreground/85">
                          {el.displayText || <em className="text-muted-foreground italic">empty block</em>}
                        </p>
                        {elementComments.length > 0 && (
                          <span className="px-1.5 py-0.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold rounded-md text-[11px] tabular-nums flex items-center gap-0.5">
                            <MessageSquare className="w-2.5 h-2.5" />
                            {elementComments.length}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-3 bg-muted/15 shrink-0 border-t border-border/50">
                {selectedElement ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-foreground flex items-center gap-1.5">
                        <Bookmark className="w-3.5 h-3.5 text-primary" /> Notes on #{selectedElement.id}
                      </span>
                      <span className="text-[11px] font-mono text-muted-foreground capitalize">
                        {selectedElement.type}
                      </span>
                    </div>
                    <div className="max-h-[90px] overflow-y-auto scrollbar-custom space-y-1.5">
                      {(comments[selectedElement.id] || []).map((cmt, idx) => (
                        <div
                          key={idx}
                          className="p-2 bg-background border border-border/40 rounded-lg flex items-start gap-2 group/cmt"
                        >
                          <span className="text-[11px] text-foreground/80 flex-1 break-words">{cmt}</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(selectedElement.id, idx)}
                            className="opacity-0 group-hover/cmt:opacity-100 text-muted-foreground hover:text-destructive p-0.5 cursor-pointer"
                            title="Delete Note"
                            aria-label="Delete review note"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newCommentText}
                        onChange={(e) => setNewCommentText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleAddComment();
                        }}
                        placeholder="Add review note..."
                        aria-label="Add review note"
                        className="flex-1 h-7 px-2.5 bg-background border border-border/50 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg text-[11px] focus:outline-none text-foreground"
                      />
                      <Button
                        type="button"
                        size="icon"
                        aria-label="Submit review note"
                        className="h-7 w-7 rounded-lg shrink-0"
                        onClick={handleAddComment}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-muted-foreground text-center py-1">
                    Select any block above to attach review notes.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* OVERLAY: Fullscreen Slide Presentation Deck Mode */}
      {isFullscreenPresentation && (
        <div
          className={cn(
            "fixed inset-0 z-50 flex flex-col justify-between p-6 sm:p-12",
            docStyle === "swiss" && "bg-white text-zinc-900 font-sans",
            docStyle === "academic" && "bg-stone-50 text-stone-950 font-serif",
            docStyle === "cyber" && "bg-zinc-950 text-emerald-400 font-mono",
            docStyle === "slate" && "bg-slate-950 text-slate-100 font-sans"
          )}
        >
          <div className="flex items-center justify-between border-b border-border/20 pb-4">
            <div className="flex items-center gap-2">
              <Laptop className="w-5 h-5 text-indigo-500" />
              <span className="text-xs font-semibold opacity-80">Fullscreen Presentation</span>
            </div>
            <button
              type="button"
              onClick={() => setIsFullscreenPresentation(false)}
              className="p-2 hover:bg-muted/80 rounded-xl transition-colors cursor-pointer"
              title="Exit Presentation"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 flex flex-col justify-center items-center max-w-4xl mx-auto w-full py-8 text-left">
            <div className="space-y-6 w-full">
              {slides[currentSlideIndex] ? (
                slides[currentSlideIndex].split("\n").map((line, fIdx) => {
                  const trimmed = line.trim();
                  if (trimmed.startsWith("##")) {
                    return (
                      <h2 key={fIdx} className="text-3xl font-bold tracking-tight border-b pb-2">
                        {trimmed.replace(/^##\s*/, "")}
                      </h2>
                    );
                  }
                  if (trimmed.startsWith("#")) {
                    return (
                      <h1 key={fIdx} className="text-4xl font-bold text-center py-6">
                        {trimmed.replace(/^#\s*/, "")}
                      </h1>
                    );
                  }
                  if (trimmed.startsWith("-") || trimmed.startsWith("*")) {
                    return (
                      <div key={fIdx} className="flex items-start gap-3 text-lg leading-relaxed">
                        <span className="text-indigo-500 font-bold select-none">•</span>
                        <span>{trimmed.replace(/^[-*]\s*/, "")}</span>
                      </div>
                    );
                  }
                  if (!trimmed) return null;
                  return (
                    <p key={fIdx} className="text-base leading-relaxed opacity-85">
                      {line}
                    </p>
                  );
                })
              ) : (
                <div className="text-center text-muted-foreground italic">No slide parsed.</div>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-border/20 pt-4 text-xs font-medium">
            <span className="tabular-nums">
              Slide {currentSlideIndex + 1} of {slides.length}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handlePrevSlide}
                disabled={currentSlideIndex === 0}
                className="p-2 hover:bg-muted/80 rounded-xl disabled:opacity-20 cursor-pointer"
                aria-label="Previous slide"
                title="Previous slide"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <span className="text-sm font-semibold font-mono tabular-nums">
                {currentSlideIndex + 1} / {slides.length}
              </span>
              <button
                type="button"
                onClick={handleNextSlide}
                disabled={currentSlideIndex === slides.length - 1}
                className="p-2 hover:bg-muted/80 rounded-xl disabled:opacity-20 cursor-pointer"
                aria-label="Next slide"
                title="Next slide"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {showCheckpointsModal && (
        <Suspense fallback={null}>
          <DocVersionHistoryModal
            open={showCheckpointsModal}
            onClose={() => setShowCheckpointsModal(false)}
            initialTab={gitActiveTab}
            sessionId={currentSessionId}
            docContent={docContent}
            docType={docType}
            checkpoints={checkpoints}
            onSaveCheckpoint={handleSaveCheckpoint}
            onRollbackCheckpoint={handleRollbackCheckpoint}
            onDeleteCheckpoint={handleDeleteCheckpoint}
            onUpdateDocContent={(content) => handleContentChange(content)}
            onGitBranchChange={setCurrentGitBranch}
          />
        </Suspense>
      )}
    </div>
  );
};
