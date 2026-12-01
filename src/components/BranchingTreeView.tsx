import React, { useState, useMemo } from "react";
import {
  GitBranch,
  GitFork,
  GitMerge,
  Clock,
  ArrowRight,
  MessageSquare,
  Sparkles,
  Check,
  Layers,
  Filter,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ChatSession } from "@/lib/db";
import { cn } from "@/lib/utils";

interface BranchNode {
  session: ChatSession;
  children: BranchNode[];
  level: number;
}

interface BranchingTreeViewProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: ChatSession[];
  currentSessionId: string | null;
  onSelectSession: (session: ChatSession) => void;
  onMergeFork?: (sessionId: string) => void;
}

export const BranchingTreeView: React.FC<BranchingTreeViewProps> = ({
  isOpen,
  onClose,
  sessions,
  currentSessionId,
  onSelectSession,
  onMergeFork,
}) => {
  const [filterMode, setFilterMode] = useState<"current" | "all">("current");
  const [searchQuery, setSearchQuery] = useState("");

  const currentSession = useMemo(
    () => sessions.find((s) => s.id === currentSessionId),
    [sessions, currentSessionId]
  );

  // Find root family ID for the current session (tracing backwards up parentId)
  const currentFamilyRootId = useMemo(() => {
    if (!currentSession) return null;
    let curr = currentSession;
    const visited = new Set<string>();
    while (curr.forkOrigin?.parentId && !visited.has(curr.id)) {
      visited.add(curr.id);
      const parent = sessions.find((s) => s.id === curr.forkOrigin?.parentId);
      if (!parent) break;
      curr = parent;
    }
    return curr.id;
  }, [currentSession, sessions]);

  // Build the hierarchical tree structure
  const trees = useMemo(() => {
    // Collect all family session IDs if in "current" mode
    let targetSessions = sessions;

    if (filterMode === "current" && currentFamilyRootId) {
      // Find all descendants of currentFamilyRootId
      const familyIds = new Set<string>([currentFamilyRootId]);
      let added = true;
      while (added) {
        added = false;
        for (const s of sessions) {
          if (s.forkOrigin?.parentId && familyIds.has(s.forkOrigin.parentId) && !familyIds.has(s.id)) {
            familyIds.add(s.id);
            added = true;
          }
        }
      }
      targetSessions = sessions.filter((s) => familyIds.has(s.id));
    } else if (filterMode === "current" && !currentFamilyRootId) {
      // Current session has no forks or parents, show it or allow toggle to all
      targetSessions = currentSession ? [currentSession] : sessions;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      targetSessions = targetSessions.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.messages.some((m) => m.content.toLowerCase().includes(q))
      );
    }

    // Build adjacency: parentId -> children sessions
    const childrenMap = new Map<string, ChatSession[]>();
    const rootSessions: ChatSession[] = [];

    for (const s of targetSessions) {
      if (s.forkOrigin?.parentId && targetSessions.some((p) => p.id === s.forkOrigin?.parentId)) {
        const list = childrenMap.get(s.forkOrigin.parentId) || [];
        list.push(s);
        childrenMap.set(s.forkOrigin.parentId, list);
      } else {
        rootSessions.push(s);
      }
    }

    const buildNode = (sess: ChatSession, level: number): BranchNode => {
      const children = (childrenMap.get(sess.id) || [])
        .sort((a, b) => (a.forkOrigin?.turnIndex ?? 0) - (b.forkOrigin?.turnIndex ?? 0))
        .map((child) => buildNode(child, level + 1));
      return { session: sess, children, level };
    };

    return rootSessions
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((root) => buildNode(root, 0));
  }, [sessions, filterMode, currentFamilyRootId, currentSession, searchQuery]);

  // Count total branching relationships in the workspace
  const totalBranchedSessions = useMemo(
    () => sessions.filter((s) => s.forkOrigin).length,
    [sessions]
  );

  const renderNode = (node: BranchNode, isLastChild = false) => {
    const isCurrent = node.session.id === currentSessionId;
    const isFork = !!node.session.forkOrigin;
    const turnIndex = node.session.forkOrigin?.turnIndex;

    return (
      <div key={node.session.id} className="relative flex flex-col items-start select-none">
        <div className="flex items-center gap-3 w-full py-1.5 group/node">
          {/* Level indentation with branch guide line */}
          {node.level > 0 && (
            <div className="flex items-center text-muted-foreground/40 shrink-0 pl-1">
              <div
                className="w-5 h-6 border-l border-b border-primary/35 rounded-bl-lg -mt-3 mr-2"
                style={{ marginLeft: `${(node.level - 1) * 20}px` }}
              />
              {turnIndex !== undefined && (
                <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 shrink-0">
                  Turn #{turnIndex + 1}
                </span>
              )}
            </div>
          )}

          {/* Node Card */}
          <div
            onClick={() => {
              onSelectSession(node.session);
              onClose();
            }}
            className={cn(
              "flex-1 flex items-center justify-between p-3 rounded-xl border transition-all cursor-pointer text-left",
              isCurrent
                ? "bg-primary/10 border-primary/50 shadow-sm shadow-primary/10 ring-1 ring-primary/30"
                : "bg-muted/10 hover:bg-muted/25 border-border/30 hover:border-primary/30"
            )}
          >
            <div className="flex items-center gap-3 min-w-0 pr-3">
              <div
                className={cn(
                  "p-2 rounded-lg shrink-0 flex items-center justify-center transition-colors",
                  isCurrent
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : isFork
                    ? "bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20"
                    : "bg-muted text-muted-foreground"
                )}
              >
                {isCurrent ? (
                  <Check className="w-4 h-4" />
                ) : isFork ? (
                  <GitFork className="w-4 h-4" />
                ) : (
                  <MessageSquare className="w-4 h-4" />
                )}
              </div>

              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "text-xs font-semibold truncate",
                      isCurrent ? "text-primary font-bold" : "text-foreground"
                    )}
                  >
                    {node.session.title || "Untitled Conversation"}
                  </span>
                  {isCurrent && (
                    <span className="text-[11px] font-semibold bg-primary/15 text-primary px-1.5 py-0.5 rounded-md border border-primary/20 shrink-0">
                      Active
                    </span>
                  )}
                  {node.children.length > 0 && (
                    <span className="text-[11px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded tabular-nums shrink-0">
                      {node.children.length} {node.children.length === 1 ? "branch" : "branches"}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-[11px] text-muted-foreground mt-0.5">
                  <span className="flex items-center gap-1">
                    <Layers className="w-3 h-3" />
                    {node.session.messages.length} msgs
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {new Date(node.session.updatedAt).toLocaleDateString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  {node.session.params?.model && (
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-muted/60 border border-border/10 truncate max-w-[120px]">
                      {node.session.params.model}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
              {isFork && onMergeFork && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className="h-6 text-[11px] px-2 gap-1 text-muted-foreground hover:text-foreground"
                  onClick={() => onMergeFork(node.session.id)}
                  title="Merge new messages back into parent timeline"
                >
                  <GitMerge className="w-3 h-3 text-purple-500" />
                  Merge
                </Button>
              )}

              <Button
                type="button"
                variant={isCurrent ? "default" : "ghost"}
                size="xs"
                className={cn(
                  "h-6 text-[11px] px-2.5 gap-1 font-medium",
                  isCurrent ? "bg-primary text-primary-foreground" : "hover:bg-primary/10 hover:text-primary"
                )}
                onClick={() => {
                  onSelectSession(node.session);
                  onClose();
                }}
              >
                {isCurrent ? "Current" : "Switch"}
                {!isCurrent && <ArrowRight className="w-3 h-3" />}
              </Button>
            </div>
          </div>
        </div>

        {/* Child Sub-branches */}
        {node.children.length > 0 && (
          <div className="w-full flex flex-col pl-4 border-l border-border/35 ml-5 my-1">
            {node.children.map((child, idx) =>
              renderNode(child, idx === node.children.length - 1)
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()} modal={true}>
      <DialogContent className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[92vw] max-w-4xl h-[80vh] max-h-[750px] z-50 shadow-lg bg-background border border-border/60 rounded-xl flex flex-col p-0 gap-0 overflow-hidden">
        {/* Header */}
        <DialogHeader className="px-6 py-4 border-b shrink-0 bg-muted/20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
                <GitBranch className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold tracking-tight text-foreground font-sans flex items-center gap-2">
                  Conversation Branching Tree
                  <span className="text-xs font-mono font-normal tabular-nums text-muted-foreground">
                    · {totalBranchedSessions} {totalBranchedSessions === 1 ? "branch" : "branches"}
                  </span>
                </DialogTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Visual timeline and lineage map of divergent conversation forks.
                </p>
              </div>
            </div>

            {/* Filter Toggle Buttons */}
            <div className="flex items-center gap-1.5 bg-muted/50 p-1 rounded-xl border border-border/20 mr-8">
              <Button
                type="button"
                variant={filterMode === "current" ? "default" : "ghost"}
                size="xs"
                className={cn(
                  "h-7 text-xs font-semibold px-3 rounded-lg cursor-pointer",
                  filterMode === "current" ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground"
                )}
                onClick={() => setFilterMode("current")}
              >
                Current Family
              </Button>
              <Button
                type="button"
                variant={filterMode === "all" ? "default" : "ghost"}
                size="xs"
                className={cn(
                  "h-7 text-xs font-semibold px-3 rounded-lg cursor-pointer",
                  filterMode === "all" ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground"
                )}
                onClick={() => setFilterMode("all")}
              >
                All Timelines
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Tree Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {trees.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
              <GitFork className="w-12 h-12 text-muted-foreground/30 mb-3" />
              <h3 className="text-sm font-semibold text-foreground">No branched timelines found</h3>
              <p className="text-xs text-muted-foreground/80 max-w-sm mt-1">
                Fork any message turn using the fork icon to create divergent conversation timelines and explore alternative reasoning paths.
              </p>
              {filterMode === "current" && totalBranchedSessions > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-4 text-xs font-medium"
                  onClick={() => setFilterMode("all")}
                >
                  View All {totalBranchedSessions} Workspace Branches
                </Button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-border/30 space-y-4">
              {trees.map((rootNode) => (
                <div
                  key={rootNode.session.id}
                  className="pt-4 first:pt-0 space-y-2"
                >
                  <div className="text-[11px] font-semibold tracking-tight text-muted-foreground flex items-center gap-1.5 pb-1">
                    <GitBranch className="w-3.5 h-3.5 text-primary/80 shrink-0" />
                    <span>Root Timeline: {rootNode.session.title}</span>
                  </div>
                  <div>{renderNode(rootNode)}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="px-6 py-3 border-t bg-muted/15 flex items-center justify-between text-[11px] text-muted-foreground shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>Click any timeline node to switch your active conversation instantly.</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="text-xs h-7 px-3 text-muted-foreground hover:text-foreground"
            onClick={onClose}
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
