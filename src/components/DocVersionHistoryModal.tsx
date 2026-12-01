import React, { useState, useEffect, useRef, lazy, Suspense } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  History,
  RotateCcw,
  Trash2,
  FolderGit2,
  GitBranch,
  Plus,
  Download,
  GitCommit as GitCommitIcon,
  X,
} from "lucide-react";
import { InBrowserGit, GitCommit as GitCommitData } from "@/lib/gitEngine";
import type { DocCheckpoint, DocType } from "@/lib/docWorkstation";
import { triggerBlobDownload } from "@/lib/workspaceArchive";

const ReactDiffViewer = lazy(() => import("react-diff-viewer-continued"));

const DIFF_VIEWER_STYLES = {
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
      codeFoldBackground: "#f1f5f9",
      codeFoldGutterBackground: "#f1f5f9",
      codeFoldContentColor: "#475569",
    },
    dark: {
      diffViewerBackground: "transparent",
      diffViewerColor: "#e2e8f0",
      gutterBackground: "rgba(255,255,255,0.03)",
      gutterColor: "#94a3b8",
    },
  },
};

export interface DocVersionHistoryModalProps {
  open: boolean;
  onClose: () => void;
  initialTab: "snapshots" | "git";
  sessionId: string | null;
  docContent: string;
  docType: DocType;
  checkpoints: DocCheckpoint[];
  onSaveCheckpoint: (customLabel?: string) => void;
  onRollbackCheckpoint: (cp: DocCheckpoint) => void;
  onDeleteCheckpoint: (id: string) => void;
  onUpdateDocContent: (content: string) => void;
  onGitBranchChange?: (branch: string) => void;
}

export const DocVersionHistoryModal: React.FC<DocVersionHistoryModalProps> = ({
  open,
  onClose,
  initialTab,
  sessionId,
  docContent,
  docType,
  checkpoints,
  onSaveCheckpoint,
  onRollbackCheckpoint,
  onDeleteCheckpoint,
  onUpdateDocContent,
  onGitBranchChange,
}) => {
  const [activeTab, setActiveTab] = useState<"snapshots" | "git">(initialTab);
  const [newCheckpointName, setNewCheckpointName] = useState("");
  const [diffCheckpoint, setDiffCheckpoint] = useState<DocCheckpoint | null>(null);

  const [gitBranches, setGitBranches] = useState<string[]>(["main"]);
  const [currentGitBranch, setCurrentGitBranch] = useState<string>("main");
  const [gitCommits, setGitCommits] = useState<GitCommitData[]>([]);
  const [gitCommitMsg, setGitCommitMsg] = useState("");
  const [newBranchInput, setNewBranchInput] = useState("");
  const [isCreatingBranch, setIsCreatingBranch] = useState(false);
  const [diffGitCommit, setDiffGitCommit] = useState<GitCommitData | null>(null);

  const gitEngineRef = useRef<InBrowserGit | null>(null);
  const isDarkTheme =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const repoId = sessionId || "default-doc";
    const git = new InBrowserGit(repoId);
    gitEngineRef.current = git;

    git
      .load()
      .then(async () => {
        const branchesInfo = await git.listBranches();
        if (cancelled) return;
        setGitBranches(branchesInfo.branches);
        const activeBranch = branchesInfo.current || "main";
        setCurrentGitBranch(activeBranch);
        onGitBranchChange?.(activeBranch);
        const log = await git.getLog();
        if (cancelled) return;
        setGitCommits(log);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [open, sessionId, onGitBranchChange]);

  if (!open) return null;

  const handleClose = () => {
    setDiffCheckpoint(null);
    setDiffGitCommit(null);
    onClose();
  };

  const handleCreateSnapshot = () => {
    onSaveCheckpoint(newCheckpointName);
    setNewCheckpointName("");
  };

  const handleGitCommit = async () => {
    if (!docContent.trim()) {
      toast.error("Cannot commit empty document");
      return;
    }
    const msg =
      gitCommitMsg.trim() || `Update draft (${new Date().toLocaleTimeString()})`;
    const fileName =
      docType === "latex"
        ? "main.tex"
        : docType === "html_jsx"
          ? "App.jsx"
          : "document.md";
    try {
      const newCommit = await gitEngineRef.current?.commit(
        { [fileName]: docContent },
        msg,
        { name: "Workspace Author", email: "author@lm-workspace.local" }
      );
      if (newCommit) {
        setGitCommitMsg("");
        const log = await gitEngineRef.current!.getLog();
        setGitCommits(log);
        toast.success(`Committed [${newCommit.oid.slice(0, 7)}]: ${msg}`);
      }
    } catch (e: any) {
      toast.error(`Commit failed: ${e.message}`);
    }
  };

  const handleCreateBranch = async () => {
    if (!newBranchInput.trim()) return;
    try {
      await gitEngineRef.current?.createBranch(newBranchInput.trim());
      const branchesInfo = await gitEngineRef.current!.listBranches();
      setGitBranches(branchesInfo.branches);
      setNewBranchInput("");
      setIsCreatingBranch(false);
      toast.success(`Created branch "${newBranchInput.trim()}"`);
    } catch (e: any) {
      toast.error(`Branch creation failed: ${e.message}`);
    }
  };

  const handleSwitchBranch = async (branchName: string) => {
    try {
      const res = await gitEngineRef.current?.checkoutBranch(branchName);
      if (res) {
        setCurrentGitBranch(res.branch);
        onGitBranchChange?.(res.branch);
        const fileName =
          docType === "latex"
            ? "main.tex"
            : docType === "html_jsx"
              ? "App.jsx"
              : "document.md";
        const content = res.files[fileName] || Object.values(res.files)[0];
        if (content !== undefined) {
          onUpdateDocContent(content);
        }
        const log = await gitEngineRef.current!.getLog();
        setGitCommits(log);
        toast.success(`Switched to branch "${branchName}"`);
      }
    } catch (e: any) {
      toast.error(`Switch branch failed: ${e.message}`);
    }
  };

  const handleCheckoutCommit = async (commit: GitCommitData) => {
    try {
      await gitEngineRef.current?.checkoutCommit(commit.oid);
      const fileName =
        docType === "latex"
          ? "main.tex"
          : docType === "html_jsx"
            ? "App.jsx"
            : "document.md";
      const content = commit.files[fileName] || Object.values(commit.files)[0];
      if (content !== undefined) {
        onUpdateDocContent(content);
      }
      toast.success(
        `Checked out commit [${commit.oid.slice(0, 7)}] (detached HEAD)`
      );
    } catch (e: any) {
      toast.error(`Checkout commit failed: ${e.message}`);
    }
  };

  const handleExportGitRepo = async () => {
    try {
      toast.loading("Generating Git repository ZIP package...", {
        id: "git-zip",
      });
      const blob = await gitEngineRef.current?.exportAsZip(
        sessionId || "document-repo"
      );
      if (blob) {
        triggerBlobDownload(blob, `git-repo-${(sessionId || "doc").slice(0, 8)}.zip`);
        toast.success("Downloaded standard Git repository with .git metadata!", {
          id: "git-zip",
        });
      }
    } catch (e: any) {
      toast.error(`Failed to export Git repo: ${e.message}`, {
        id: "git-zip",
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-card border border-border/70 shadow-lg rounded-xl max-w-2xl w-full p-5 space-y-4 max-h-[85vh] flex flex-col">
        {/* Header with Mode Switcher */}
        <div className="flex items-center justify-between border-b border-border/50 pb-3 shrink-0">
          <div className="flex items-center gap-2">
            <div className="flex bg-muted p-0.5 rounded-lg border border-border/50 text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("snapshots");
                  setDiffGitCommit(null);
                }}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1 rounded-md transition-all cursor-pointer",
                  activeTab === "snapshots"
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <History className="w-3.5 h-3.5 text-primary" />
                <span>Snapshots</span>
                <span className="text-[11px] opacity-75 font-mono tabular-nums">
                  ({checkpoints.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("git");
                  setDiffCheckpoint(null);
                }}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1 rounded-md transition-all cursor-pointer",
                  activeTab === "git"
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <FolderGit2 className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                <span>In-Browser Git</span>
                <span className="text-[11px] opacity-75 font-mono tabular-nums">
                  ({gitCommits.length})
                </span>
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close version history modal"
            className="text-muted-foreground hover:text-foreground p-1 rounded-lg hover:bg-muted/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* TAB 1: SNAPSHOTS */}
        {activeTab === "snapshots" && (
          <>
            <div className="flex items-center gap-2 shrink-0">
              <input
                type="text"
                placeholder="Label this snapshot (e.g. 'v1.1 - Added Proof')..."
                value={newCheckpointName}
                onChange={(e) => setNewCheckpointName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCreateSnapshot();
                }}
                className="flex-1 bg-muted/30 border border-border/70 rounded-xl px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus-visible:outline-none focus-visible:ring-0 focus-visible:border-primary/50 transition-colors"
              />
              <Button
                size="sm"
                onClick={handleCreateSnapshot}
                className="h-8 px-3 text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <GitBranch className="w-3.5 h-3.5" />
                Save Snapshot
              </Button>
            </div>

            {diffCheckpoint && (
              <div className="border border-border/70 rounded-xl overflow-hidden bg-background flex flex-col shrink-0 max-h-56">
                <div className="p-2 border-b border-border/50 bg-muted/20 flex items-center justify-between text-xs font-medium">
                  <span className="text-muted-foreground">
                    Diff: <strong className="text-foreground">{diffCheckpoint.label}</strong> vs{" "}
                    <strong className="text-primary">Current Draft</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setDiffCheckpoint(null)}
                    className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    Close Diff
                  </button>
                </div>
                <div className="overflow-auto text-[11px] p-2 flex-1 font-mono">
                  <Suspense
                    fallback={
                      <div className="p-4 text-center text-xs text-muted-foreground">
                        Loading diff viewer...
                      </div>
                    }
                  >
                    <ReactDiffViewer
                      oldValue={diffCheckpoint.content}
                      newValue={docContent}
                      splitView={true}
                      useDarkTheme={isDarkTheme}
                      styles={DIFF_VIEWER_STYLES}
                      leftTitle={diffCheckpoint.label}
                      rightTitle="Current Working Copy"
                    />
                  </Suspense>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[160px]">
              {checkpoints.length === 0 ? (
                <div className="text-center py-8 text-xs text-muted-foreground/80 flex flex-col items-center gap-2">
                  <History className="w-7 h-7 text-muted-foreground/40" />
                  <span>No checkpoints saved yet for this document.</span>
                  <span className="text-[11px]">
                    Click &quot;Save Snapshot&quot; above to preserve a version you can roll back to anytime.
                  </span>
                </div>
              ) : (
                checkpoints.map((cp) => (
                  <div
                    key={cp.id}
                    className="p-3 rounded-xl border border-border/60 bg-muted/15 hover:bg-muted/30 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-foreground truncate">
                          {cp.label}
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                          · {cp.docType}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-3 tabular-nums">
                        <span>{new Date(cp.timestamp).toLocaleString()}</span>
                        <span>{cp.charCount.toLocaleString()} chars</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        size="xs"
                        variant="outline"
                        className="h-7 text-[11px] flex items-center gap-1 text-primary border-primary/30 hover:bg-primary/10 cursor-pointer"
                        title="Compare diff with current version"
                        onClick={() =>
                          setDiffCheckpoint(diffCheckpoint?.id === cp.id ? null : cp)
                        }
                      >
                        {diffCheckpoint?.id === cp.id ? "Hide Diff" : "Compare"}
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary"
                        className="h-7 text-[11px] flex items-center gap-1 text-foreground cursor-pointer"
                        title="Restore this revision"
                        onClick={() => onRollbackCheckpoint(cp)}
                      >
                        <RotateCcw className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        Rollback
                      </Button>
                      <button
                        type="button"
                        onClick={() => {
                          if (diffCheckpoint?.id === cp.id) {
                            setDiffCheckpoint(null);
                          }
                          onDeleteCheckpoint(cp.id);
                        }}
                        className="p-1.5 text-muted-foreground hover:text-destructive rounded-lg hover:bg-muted/60 transition-colors cursor-pointer"
                        title="Delete checkpoint"
                        aria-label={`Delete checkpoint ${cp.label}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {/* TAB 2: IN-BROWSER GIT REPOSITORY */}
        {activeTab === "git" && (
          <>
            <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-muted/30 border border-border/60 shrink-0 text-xs">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                <span className="text-muted-foreground font-medium flex items-center gap-1 shrink-0">
                  <GitBranch className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" /> Branch:
                </span>
                <select
                  value={currentGitBranch}
                  onChange={(e) => handleSwitchBranch(e.target.value)}
                  className="bg-background border border-border rounded-lg px-2 py-1 text-xs font-mono text-foreground focus-visible:outline-none focus-visible:ring-0 cursor-pointer"
                >
                  {gitBranches.map((b) => (
                    <option key={b} value={b}>
                      {b} {b === currentGitBranch ? " (HEAD)" : ""}
                    </option>
                  ))}
                </select>

                {isCreatingBranch ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      placeholder="new-branch-name..."
                      value={newBranchInput}
                      onChange={(e) => setNewBranchInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleCreateBranch();
                        if (e.key === "Escape") setIsCreatingBranch(false);
                      }}
                      className="w-32 bg-background border border-border rounded-lg px-2 py-0.5 text-xs font-mono focus-visible:outline-none focus-visible:ring-0 focus-visible:border-primary/50"
                      autoFocus
                    />
                    <Button
                      size="xs"
                      onClick={handleCreateBranch}
                      className="h-6 px-2 text-[11px] cursor-pointer"
                    >
                      Create
                    </Button>
                    <button
                      type="button"
                      onClick={() => setIsCreatingBranch(false)}
                      aria-label="Cancel new branch creation"
                      className="text-muted-foreground hover:text-foreground text-xs p-1 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => setIsCreatingBranch(true)}
                    className="h-6 px-2 text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> New Branch
                  </Button>
                )}
              </div>

              <Button
                size="xs"
                variant="outline"
                onClick={handleExportGitRepo}
                className="h-7 px-2.5 text-[11px] flex items-center gap-1.5 text-purple-600 dark:text-purple-400 border-purple-500/30 hover:bg-purple-500/10 shrink-0 cursor-pointer"
                title="Export complete Git repository ZIP with .git directory"
              >
                <Download className="w-3 h-3" />
                <span>Export .git Zip</span>
              </Button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="relative flex-1">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/70 font-mono text-xs pointer-events-none">
                  $ git commit -m
                </span>
                <input
                  type="text"
                  placeholder={`"Update draft on ${currentGitBranch}..."`}
                  value={gitCommitMsg}
                  onChange={(e) => setGitCommitMsg(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleGitCommit();
                  }}
                  className="w-full bg-muted/30 border border-border/70 rounded-xl pl-28 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/50 font-mono focus-visible:outline-none focus-visible:ring-0 focus-visible:border-purple-500/50 transition-colors"
                />
              </div>
              <Button
                size="sm"
                onClick={handleGitCommit}
                className="h-8 px-3 text-xs flex items-center gap-1.5 shrink-0 bg-purple-600 hover:bg-purple-500 text-white cursor-pointer"
              >
                <GitCommitIcon className="w-3.5 h-3.5" />
                Commit
              </Button>
            </div>

            {diffGitCommit && (
              <div className="border border-border/70 rounded-xl overflow-hidden bg-background flex flex-col shrink-0 max-h-56">
                <div className="p-2 border-b border-border/50 bg-muted/20 flex items-center justify-between text-xs font-medium">
                  <span className="text-muted-foreground">
                    Diff: Commit{" "}
                    <strong className="text-purple-600 dark:text-purple-400 font-mono">
                      {diffGitCommit.oid.slice(0, 7)}
                    </strong>{" "}
                    vs <strong className="text-primary">Current Working Copy</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setDiffGitCommit(null)}
                    className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    Close Diff
                  </button>
                </div>
                <div className="overflow-auto text-[11px] p-2 flex-1 font-mono">
                  <Suspense
                    fallback={
                      <div className="p-4 text-center text-xs text-muted-foreground">
                        Loading diff viewer...
                      </div>
                    }
                  >
                    <ReactDiffViewer
                      oldValue={Object.values(diffGitCommit.files)[0] || ""}
                      newValue={docContent}
                      splitView={true}
                      useDarkTheme={isDarkTheme}
                      styles={DIFF_VIEWER_STYLES}
                      leftTitle={`Commit ${diffGitCommit.oid.slice(0, 7)}`}
                      rightTitle="Current Working Copy"
                    />
                  </Suspense>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[160px]">
              {gitCommits.length === 0 ? (
                <div className="text-center py-8 text-xs text-muted-foreground/80 flex flex-col items-center gap-2">
                  <FolderGit2 className="w-7 h-7 text-purple-600/40 dark:text-purple-400/40" />
                  <span>No Git commits recorded yet for this document repository.</span>
                  <span className="text-[11px]">
                    Type a commit message above and click &quot;Commit&quot; to create your initial Git commit.
                  </span>
                </div>
              ) : (
                gitCommits.map((commit, idx) => {
                  const isHead = idx === 0;
                  return (
                    <div
                      key={commit.oid}
                      className="p-3 rounded-xl border border-border/60 bg-muted/15 hover:bg-muted/30 transition-colors flex items-center justify-between gap-3 font-sans"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-purple-600 dark:text-purple-400">
                            {commit.oid.slice(0, 7)}
                          </span>
                          {isHead && (
                            <span className="text-[11px] font-semibold font-mono text-emerald-600 dark:text-emerald-400 shrink-0">
                              HEAD · {currentGitBranch}
                            </span>
                          )}
                          <span className="text-xs font-medium text-foreground truncate">
                            {commit.message}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-1 flex items-center gap-3 tabular-nums">
                          <span>{commit.author.name}</span>
                          <span>{new Date(commit.author.timestamp).toLocaleString()}</span>
                          {commit.parentOids.length > 0 && (
                            <span className="font-mono text-[11px] text-muted-foreground/80">
                              parent: {commit.parentOids[0].slice(0, 7)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          size="xs"
                          variant="outline"
                          className="h-7 text-[11px] flex items-center gap-1 text-purple-600 dark:text-purple-400 border-purple-500/30 hover:bg-purple-500/10 cursor-pointer"
                          title="Compare commit diff with current draft"
                          onClick={() =>
                            setDiffGitCommit(
                              diffGitCommit?.oid === commit.oid ? null : commit
                            )
                          }
                        >
                          {diffGitCommit?.oid === commit.oid ? "Hide Diff" : "Diff"}
                        </Button>
                        <Button
                          size="xs"
                          variant="secondary"
                          className="h-7 text-[11px] flex items-center gap-1 text-foreground cursor-pointer"
                          title="Checkout this commit (restore working files)"
                          onClick={() => handleCheckoutCommit(commit)}
                        >
                          <RotateCcw className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          Checkout
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* Footer */}
        <div className="border-t border-border/50 pt-3 flex items-center justify-between text-[11px] text-muted-foreground shrink-0">
          <span>
            Zero-server in-browser Git engine &amp; checkpoints stored 100% locally.
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs cursor-pointer"
            onClick={handleClose}
          >
            Done
          </Button>
        </div>
      </div>
    </div>
  );
};
