/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Virtualizer } from "@tanstack/react-virtual";
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  Bookmark,
  Calculator,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Cpu,
  Download,
  Edit2,
  FolderSync,
  GitBranch,
  GitFork,
  GitMerge,
  Globe,
  MessageSquare,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Plus,
  Search,
  Settings,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Type,
  Upload,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  BenchmarkingIcon,
  BespokeChatIcon,
  BespokeFolderIcon,
  SemanticMapIcon,
} from "@/components/CustomIcons";
import { TAG_PRESETS } from "@/constants/presets";
import type { Message } from "@/services/geminiService";
import type { ChatTitlingMode } from "@/lib/chatTitle";
import * as db from "@/lib/db";
import { computeProjectSessionCounts } from "@/lib/workspaceHelpers";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export interface WorkspaceSidebarProps {
  leftSidebarOpen: boolean;
  leftSidebarWidth: number;
  isDraggingLeftSidebar: boolean;
  toggleLeftSidebar: () => void;
  startResizingLeft: (e: React.MouseEvent) => void;
  isBenchmarking: boolean;
  isMathModeOpen: boolean;
  isSemanticMapOpen: boolean;
  isKnowledgeHubOpen: boolean;
  openCommand: boolean;
  setIsBenchmarking: React.Dispatch<React.SetStateAction<boolean>>;
  setIsMathModeOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsAgenticMode: React.Dispatch<React.SetStateAction<boolean>>;
  setIsSemanticMapOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsKnowledgeHubOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setOpenCommand: React.Dispatch<React.SetStateAction<boolean>>;
  toggleCommandSearch: (e?: React.MouseEvent) => void;
  toggleSemanticMap: (e?: React.MouseEvent) => void;
  toggleKnowledgeHub: (e?: React.MouseEvent) => void;
  toggleMathMode: (e?: React.MouseEvent) => void;
  enterBenchmarkMode: () => void;
  exitBenchmarkMode: () => void;
  setIsSettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsBranchTreeOpen: React.Dispatch<React.SetStateAction<boolean>>;
  sessions: db.ChatSession[];
  setSessions: React.Dispatch<React.SetStateAction<db.ChatSession[]>>;
  folders: db.Folder[];
  projects: db.Project[];
  activeProjectId: string | null;
  setActiveProjectId: React.Dispatch<React.SetStateAction<string | null>>;
  currentSessionId: string | null;
  setCurrentSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  activeSessionIdRef: React.MutableRefObject<string | null>;
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  showArchived: boolean;
  setShowArchived: React.Dispatch<React.SetStateAction<boolean>>;
  sidebarSearchQuery: string;
  setSidebarSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  isBulkSelectMode: boolean;
  setIsBulkSelectMode: React.Dispatch<React.SetStateAction<boolean>>;
  selectedSessionIds: string[];
  setSelectedSessionIds: React.Dispatch<React.SetStateAction<string[]>>;
  toggleSessionSelection: (sessionId: string) => void;
  activeDropdownId: string | null;
  setActiveDropdownId: React.Dispatch<React.SetStateAction<string | null>>;
  sessionRenameId: string | null;
  setSessionRenameId: React.Dispatch<React.SetStateAction<string | null>>;
  sessionRenameInput: string;
  setSessionRenameInput: React.Dispatch<React.SetStateAction<string>>;
  folderRenameId: string | null;
  setFolderRenameId: React.Dispatch<React.SetStateAction<string | null>>;
  folderRenameInput: string;
  setFolderRenameInput: React.Dispatch<React.SetStateAction<string>>;
  searchSessionResults: db.ChatSession[];
  uncategorizedSessions: db.ChatSession[];
  sessionVirtualizer: Virtualizer<HTMLDivElement, Element>;
  sessionListRef: React.RefObject<HTMLDivElement | null>;
  projectImportInputRef: React.RefObject<HTMLInputElement | null>;
  createNewSession: () => void;
  loadSession: (session: db.ChatSession) => void;
  openCreateProjectModal: () => void;
  openEditProjectModal: (proj: db.Project) => void;
  handleExportProject: (projectId: string) => void;
  handleImportProject: (file: File) => void;
  handleBulkExport: () => void;
  handleDragStart: (
    e: React.DragEvent,
    id: string,
    type: "folder" | "session"
  ) => void;
  handleDragOver: (e: React.DragEvent) => void;
  handleDropOnFolder: (e: React.DragEvent, targetFolderId: string) => void;
  togglePinSession: (id: string, e?: React.MouseEvent) => void;
  renameSession: (id: string, newTitle: string) => void;
  retitleSession: (sessionId: string, mode: ChatTitlingMode) => void;
  toggleArchiveSession: (id: string, e: React.MouseEvent) => void;
  mergeSessionToParent: (sessionId: string) => void;
  toggleSessionTag: (sessionId: string, tagId: string) => void;
  branchAllFromBenchmark: (session: db.ChatSession) => void;
  deleteSession: (id: string, e: React.MouseEvent) => void;
  createFolder: (name: string, parentId?: string) => void;
  renameFolder: (id: string, newName: string) => void;
  downloadFolderAsZip: (folderId?: string) => void;
  downloadFolder: (folderId: string) => void;
  deleteFolder: (id: string) => void;
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = memo(({
  leftSidebarOpen,
  leftSidebarWidth,
  isDraggingLeftSidebar,
  toggleLeftSidebar,
  startResizingLeft,
  isBenchmarking,
  isMathModeOpen,
  isSemanticMapOpen,
  isKnowledgeHubOpen,
  openCommand,
  setIsBenchmarking,
  setIsMathModeOpen,
  setIsAgenticMode,
  setIsSemanticMapOpen,
  setIsKnowledgeHubOpen,
  setOpenCommand,
  toggleCommandSearch,
  toggleSemanticMap,
  toggleKnowledgeHub,
  toggleMathMode,
  enterBenchmarkMode,
  exitBenchmarkMode,
  setIsSettingsOpen,
  setIsBranchTreeOpen,
  sessions,
  setSessions,
  folders,
  projects,
  activeProjectId,
  setActiveProjectId,
  currentSessionId,
  setCurrentSessionId,
  activeSessionIdRef,
  setMessages,
  showArchived,
  setShowArchived,
  sidebarSearchQuery,
  setSidebarSearchQuery,
  isBulkSelectMode,
  setIsBulkSelectMode,
  selectedSessionIds,
  setSelectedSessionIds,
  toggleSessionSelection,
  activeDropdownId,
  setActiveDropdownId,
  sessionRenameId,
  setSessionRenameId,
  sessionRenameInput,
  setSessionRenameInput,
  folderRenameId,
  setFolderRenameId,
  folderRenameInput,
  setFolderRenameInput,
  searchSessionResults,
  uncategorizedSessions,
  sessionVirtualizer,
  sessionListRef,
  projectImportInputRef,
  createNewSession,
  loadSession,
  openCreateProjectModal,
  openEditProjectModal,
  handleExportProject,
  handleImportProject,
  handleBulkExport,
  handleDragStart,
  handleDragOver,
  handleDropOnFolder,
  togglePinSession,
  renameSession,
  retitleSession,
  toggleArchiveSession,
  mergeSessionToParent,
  toggleSessionTag,
  branchAllFromBenchmark,
  deleteSession,
  createFolder,
  renameFolder,
  downloadFolderAsZip,
  downloadFolder,
  deleteFolder,
}) => {
  const dragGhostTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragGhostWrapperRef = useRef<HTMLDivElement | null>(null);
  const sessionVirtualizerRef = useRef(sessionVirtualizer);
  sessionVirtualizerRef.current = sessionVirtualizer;

  useEffect(() => {
    if (!leftSidebarOpen) return;
    sessionVirtualizerRef.current.measure();
    const raf = requestAnimationFrame(() => sessionVirtualizerRef.current.measure());
    const timer = setTimeout(() => sessionVirtualizerRef.current.measure(), 300);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [leftSidebarOpen, uncategorizedSessions.length]);

  useEffect(() => {
    return () => {
      if (dragGhostTimerRef.current) clearTimeout(dragGhostTimerRef.current);
      if (dragGhostWrapperRef.current && document.body.contains(dragGhostWrapperRef.current)) {
        document.body.removeChild(dragGhostWrapperRef.current);
      }
      dragGhostWrapperRef.current = null;
    };
  }, []);

  const sessionCounts = useMemo(
    () => computeProjectSessionCounts(sessions),
    [sessions]
  );

  const archivedCount = useMemo(
    () =>
      sessions.filter(
        (s) => Boolean(s.isArchived) && (!activeProjectId || s.projectId === activeProjectId)
      ).length,
    [sessions, activeProjectId]
  );

  const projectById = useMemo(() => {
    const map = new Map<string, db.Project>();
    for (const proj of projects) {
      map.set(proj.id, proj);
    }
    return map;
  }, [projects]);

  const foldersByParentId = useMemo(() => {
    const map = new Map<string, db.Folder[]>();
    for (const f of folders) {
      const key = f.parentId || "__root__";
      const list = map.get(key);
      if (list) list.push(f);
      else map.set(key, [f]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.order || 0) - (b.order || 0));
    }
    return map;
  }, [folders]);

  const sessionsByFolderId = useMemo(() => {
    const map = new Map<string, db.ChatSession[]>();
    for (const s of sessions) {
      if (!s.folderId) continue;
      if (!!s.isArchived !== showArchived) continue;
      if (activeProjectId && s.projectId !== activeProjectId) continue;
      const list = map.get(s.folderId);
      if (list) list.push(s);
      else map.set(s.folderId, [s]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
    }
    return map;
  }, [sessions, showArchived, activeProjectId]);

  const activeProject = activeProjectId ? projectById.get(activeProjectId) : undefined;

  const renderSessionItem = (
    session: db.ChatSession,
    _idx: number,
    style?: React.CSSProperties,
    className?: string
  ) => (
    <div
      key={session.id}
      className={cn("group relative", className)}
      style={style}
    >
      {sessionRenameId === session.id ? (
        <div className="flex items-center gap-2 pl-3 py-1 pr-2">
          <Input
            value={sessionRenameInput}
            onChange={(e) => setSessionRenameInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") renameSession(session.id, sessionRenameInput);
              if (e.key === "Escape") setSessionRenameId(null);
            }}
            autoFocus
            className="h-6 text-xs bg-background/50 focus-visible:ring-0 focus-visible:border-primary/50"
          />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Save chat title"
            className="h-6 w-6"
            onClick={() => renameSession(session.id, sessionRenameInput)}
          >
            <Check className="w-3 h-3 text-green-500" />
          </Button>
        </div>
      ) : (
        <>
          <Button
            type="button"
            variant={currentSessionId === session.id ? "secondary" : "ghost"}
            className={cn(
              "w-full justify-between text-xs font-normal pr-8 pl-3 h-9 flex items-center rounded-xl transition-all",
              currentSessionId === session.id
                ? "bg-muted shadow-sm font-medium"
                : "hover:bg-muted/50",
              isBulkSelectMode &&
                selectedSessionIds.includes(session.id) &&
                "bg-primary/5 hover:bg-primary/10 border border-primary/10"
            )}
            onClick={() =>
              isBulkSelectMode
                ? toggleSessionSelection(session.id)
                : loadSession(session)
            }
            onContextMenu={(e) => {
              if (isBulkSelectMode) return;
              e.preventDefault();
              e.stopPropagation();
              setActiveDropdownId(session.id);
            }}
          >
            <div className="flex items-center truncate max-w-[calc(100%-20px)]">
              {isBulkSelectMode ? (
                <div
                  className={cn(
                    "w-4 h-4 rounded-md flex items-center justify-center mr-2 shrink-0 border border-muted-foreground/35 transition-colors cursor-pointer",
                    selectedSessionIds.includes(session.id)
                      ? "bg-primary border-primary text-primary-foreground"
                      : "bg-muted/10 hover:bg-muted/20"
                  )}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleSessionSelection(session.id);
                  }}
                >
                  {selectedSessionIds.includes(session.id) && (
                    <Check className="w-2.5 h-2.5 stroke-[3.5px] text-white" />
                  )}
                </div>
              ) : (
                <div
                  className={cn(
                    "w-6 h-6 rounded-lg flex items-center justify-center mr-2 shrink-0 relative",
                    currentSessionId === session.id
                      ? "bg-background shadow-sm"
                      : "bg-muted/30"
                  )}
                >
                  {session.isPinned && (
                    <div className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 flex items-center justify-center border border-background z-10">
                      <Pin className="w-1.5 h-1.5 text-white fill-current" />
                    </div>
                  )}
                  {session.isBenchmarkRun ? (
                    <Terminal className="w-3 h-3 opacity-70 text-emerald-500" />
                  ) : session.isAgentic ? (
                    <Cpu className="w-3 h-3 opacity-80 text-violet-500" />
                  ) : session.forkOrigin ? (
                    <GitFork className="w-3 h-3 text-amber-500 shrink-0" />
                  ) : (
                    <BespokeChatIcon className="w-3.5 h-3.5 opacity-70 text-primary" />
                  )}
                </div>
              )}
              <span className="truncate">{session.title}</span>
            </div>
            {session.tags && session.tags.length > 0 && (
              <div className="flex gap-[3px] items-center ml-1.5 shrink-0">
                {session.tags.slice(0, 3).map((tag) => {
                  const preset = TAG_PRESETS.find((p) => p.id === tag);
                  return (
                    <div
                      key={tag}
                      className={cn(
                        "w-2 h-2 rounded-full transition-transform hover:scale-125 shadow-xs",
                        preset ? preset.color : "bg-primary"
                      )}
                      title={`#${preset?.label || tag}`}
                    />
                  );
                })}
              </div>
            )}
            {!activeProjectId &&
              session.projectId &&
              (() => {
                const proj = projectById.get(session.projectId);
                if (!proj) return null;
                return (
                  <div
                    className="w-1.5 h-1.5 rounded-full shrink-0 ml-1.5"
                    style={{ backgroundColor: proj.color || "#8b5cf6" }}
                    title={`Project: ${proj.name}`}
                  />
                );
              })()}
          </Button>
          {!isBulkSelectMode && (
            <DropdownMenu
              open={activeDropdownId === session.id}
              onOpenChange={(open) => {
                setActiveDropdownId(open ? session.id : null);
              }}
            >
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    draggable={!isBulkSelectMode}
                    aria-label="Session options"
                    onDragStart={(e) => {
                      handleDragStart(e, session.id, "session");
                      const wrapper = document.createElement("div");
                      wrapper.style.position = "absolute";
                      wrapper.style.top = "-1000px";

                      const ghost = document.createElement("div");
                      ghost.style.cssText =
                        "background-color: var(--muted); border-radius: 16px; padding: 8px 18px; display: flex; align-items: center; justify-content: flex-start; font-size: 13px; opacity: 0.98; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04); border: 1px solid var(--border); width: 220px; pointer-events: none; color: var(--foreground);";

                      const svgNS = "http://www.w3.org/2000/svg";
                      const icon = document.createElementNS(svgNS, "svg");
                      icon.setAttribute("width", "14");
                      icon.setAttribute("height", "14");
                      icon.setAttribute("viewBox", "0 0 24 24");
                      icon.setAttribute("fill", "none");
                      icon.setAttribute("stroke", "currentColor");
                      icon.setAttribute("stroke-width", "2");
                      icon.setAttribute("stroke-linecap", "round");
                      icon.setAttribute("stroke-linejoin", "round");
                      icon.setAttribute(
                        "style",
                        "margin-right: 10px; opacity: 0.6; color: var(--primary); flex-shrink: 0;"
                      );
                      const pathEl = document.createElementNS(svgNS, "path");
                      pathEl.setAttribute(
                        "d",
                        "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"
                      );
                      icon.appendChild(pathEl);

                      const label = document.createElement("span");
                      label.style.cssText =
                        "white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600;";
                      label.textContent = session.title || "Untitled Chat";

                      ghost.appendChild(icon);
                      ghost.appendChild(label);
                      wrapper.appendChild(ghost);

                      document.body.appendChild(wrapper);
                      dragGhostWrapperRef.current = wrapper;
                      e.dataTransfer.setDragImage(wrapper, 20, 20);
                      if (dragGhostTimerRef.current) clearTimeout(dragGhostTimerRef.current);
                      dragGhostTimerRef.current = setTimeout(() => {
                        dragGhostTimerRef.current = null;
                        if (document.body.contains(wrapper)) {
                          document.body.removeChild(wrapper);
                        }
                        if (dragGhostWrapperRef.current === wrapper) {
                          dragGhostWrapperRef.current = null;
                        }
                      }, 100);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-6 w-6 inline-flex items-center justify-center opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100 transition-opacity outline-none rounded-lg hover:bg-muted/80 z-10 cursor-grab active:cursor-grabbing"
                  >
                    <MoreHorizontal className="w-3 h-3 text-muted-foreground pointer-events-none" />
                  </button>
                }
              />
              <DropdownMenuContent className="w-52 min-w-[208px]">
                <DropdownMenuItem
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePinSession(session.id, e);
                  }}
                  className="cursor-pointer"
                >
                  <Pin className="w-3.5 h-3.5 mr-2 text-amber-500" />{" "}
                  {session.isPinned ? "Unpin Chat" : "Pin Chat"}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={(e) => {
                    e.stopPropagation();
                    setSessionRenameId(session.id);
                    setSessionRenameInput(session.title);
                  }}
                  className="cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5 mr-2" /> Rename
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={(e) => toggleArchiveSession(session.id, e)}
                  className="cursor-pointer"
                >
                  {session.isArchived ? (
                    <ArchiveRestore className="w-3.5 h-3.5 mr-2 text-primary" />
                  ) : (
                    <Archive className="w-3.5 h-3.5 mr-2 text-muted-foreground" />
                  )}
                  {session.isArchived ? "Unarchive" : "Archive"}
                </DropdownMenuItem>
                {session.forkOrigin &&
                  sessions.some((s) => s.id === session.forkOrigin?.parentId) && (
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation();
                        mergeSessionToParent(session.id);
                      }}
                      className="text-amber-600 dark:text-amber-400 focus:text-amber-600 font-semibold cursor-pointer"
                    >
                      <GitMerge className="w-3.5 h-3.5 mr-2" /> Merge Back to Parent
                    </DropdownMenuItem>
                  )}
                {(session.forkOrigin ||
                  sessions.some((s) => s.forkOrigin?.parentId === session.id)) && (
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation();
                      setCurrentSessionId(session.id);
                      setIsBranchTreeOpen(true);
                    }}
                    className="cursor-pointer text-primary focus:text-primary"
                  >
                    <GitBranch className="w-3.5 h-3.5 mr-2" /> View Branch Tree
                  </DropdownMenuItem>
                )}
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger className="cursor-pointer">
                    <Bookmark className="w-3.5 h-3.5 mr-2 text-indigo-400" />
                    <span className="text-xs">Labels &amp; Tags</span>
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-44">
                    {TAG_PRESETS.map((preset) => {
                      const isChecked = (session.tags || []).includes(preset.id);
                      return (
                        <DropdownMenuItem
                          key={preset.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSessionTag(session.id, preset.id);
                          }}
                          className="cursor-pointer flex items-center justify-between py-1.5"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={cn("w-2 h-2 rounded-full", preset.color)}
                            />
                            <span className="text-xs">{preset.label}</span>
                          </div>
                          {isChecked && (
                            <Check className="w-3.5 h-3.5 text-primary" />
                          )}
                        </DropdownMenuItem>
                      );
                    })}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger className="cursor-pointer">
                    <FolderSync className="w-3.5 h-3.5 mr-2 text-violet-400" />
                    <span className="text-xs">Assign Project</span>
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-48">
                    <DropdownMenuItem
                      onClick={async (e) => {
                        e.stopPropagation();
                        const updated = {
                          ...session,
                          projectId: undefined,
                          updatedAt: Date.now(),
                        };
                        await db.saveSession(updated);
                        setSessions((prev) =>
                          prev.map((s) => (s.id === session.id ? updated : s))
                        );
                        toast.success("Removed from project");
                      }}
                      className="cursor-pointer flex items-center justify-between py-1.5"
                    >
                      <span className="text-xs text-muted-foreground">
                        None (Global)
                      </span>
                      {!session.projectId && (
                        <Check className="w-3.5 h-3.5 text-primary" />
                      )}
                    </DropdownMenuItem>
                    {projects.map((proj) => (
                      <DropdownMenuItem
                        key={proj.id}
                        onClick={async (e) => {
                          e.stopPropagation();
                          const updated = {
                            ...session,
                            projectId: proj.id,
                            updatedAt: Date.now(),
                          };
                          await db.saveSession(updated);
                          setSessions((prev) =>
                            prev.map((s) => (s.id === session.id ? updated : s))
                          );
                          toast.success(`Assigned to "${proj.name}"`);
                        }}
                        className="cursor-pointer flex items-center justify-between py-1.5"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: proj.color || "#8b5cf6" }}
                          />
                          <span className="text-xs truncate">{proj.name}</span>
                        </div>
                        {session.projectId === proj.id && (
                          <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                        )}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuItem
                  onClick={async (e) => {
                    e.stopPropagation();
                    const checkpoint: db.ChatSession = {
                      ...session,
                      id: crypto.randomUUID(),
                      title: `[Duplicate] ${session.title}`,
                      updatedAt: Date.now(),
                    };
                    setSessions((prev) => [checkpoint, ...prev]);
                    await db.saveSession(checkpoint);
                    setCurrentSessionId(checkpoint.id);
                    toast.success("Session duplicated!");
                  }}
                  className="cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 mr-2" /> Duplicate
                </DropdownMenuItem>
                {session.isBenchmarkRun && (
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation();
                      branchAllFromBenchmark(session);
                    }}
                  >
                    <MessageSquare className="w-3 h-3 mr-2" /> Merge to Chat
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={(e) => deleteSession(session.id, e)}
                >
                  <Trash2 className="w-3 h-3 mr-2" /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </>
      )}
    </div>
  );

  const renderFolderNode = (folder: db.Folder, depth = 0) => {
    const children = foldersByParentId.get(folder.id) || [];
    const folderSessions = sessionsByFolderId.get(folder.id) || [];

    return (
      <motion.div
        layout
        key={folder.id}
        className="space-y-1 mt-2 flex flex-col items-stretch"
      >
        <div
          onDragOver={handleDragOver}
          onDrop={(e) => handleDropOnFolder(e, folder.id)}
          className="folder-row group flex items-center justify-between px-3 py-1 hover:bg-muted/50 rounded-xl transition-colors h-9"
        >
          {folderRenameId === folder.id ? (
            <div className="flex w-full gap-1">
              <Input
                value={folderRenameInput}
                onChange={(e) => setFolderRenameInput(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" && renameFolder(folder.id, folderRenameInput)
                }
                autoFocus
                className="h-7 text-xs rounded-lg bg-background focus-visible:ring-0 focus-visible:border-primary/50"
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 rounded-lg"
                onClick={() => renameFolder(folder.id, folderRenameInput)}
              >
                <Check className="w-3 h-3 text-green-500" />
              </Button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground truncate flex-1 min-w-0 pr-2 pointer-events-none">
                <BespokeFolderIcon className="w-3.5 h-3.5 shrink-0 opacity-70 text-primary/80" />{" "}
                <span className="truncate">{folder.name}</span>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <button
                      type="button"
                      draggable
                      aria-label={`Folder options for ${folder.name}`}
                      onDragStart={(e) => {
                        handleDragStart(e, folder.id, "folder");
                        const wrapper = document.createElement("div");
                        wrapper.style.position = "absolute";
                        wrapper.style.top = "-1000px";

                        const ghost = document.createElement("div");
                        ghost.style.cssText =
                          "background-color: var(--muted); border-radius: 16px; padding: 8px 18px; display: flex; align-items: center; justify-content: flex-start; font-size: 13px; opacity: 0.98; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04); border: 1px solid var(--border); width: 220px; pointer-events: none; color: var(--foreground);";

                        const svgNS = "http://www.w3.org/2000/svg";
                        const icon = document.createElementNS(svgNS, "svg");
                        icon.setAttribute("width", "14");
                        icon.setAttribute("height", "14");
                        icon.setAttribute("viewBox", "0 0 24 24");
                        icon.setAttribute("fill", "none");
                        icon.setAttribute("stroke", "currentColor");
                        icon.setAttribute("stroke-width", "2");
                        icon.setAttribute("stroke-linecap", "round");
                        icon.setAttribute("stroke-linejoin", "round");
                        icon.setAttribute(
                          "style",
                          "margin-right: 10px; opacity: 0.6; color: var(--primary); flex-shrink: 0;"
                        );
                        const pathEl = document.createElementNS(svgNS, "path");
                        pathEl.setAttribute(
                          "d",
                          "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"
                        );
                        icon.appendChild(pathEl);

                        const label = document.createElement("span");
                        label.style.cssText =
                          "white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600;";
                        label.textContent = folder.name;

                        ghost.appendChild(icon);
                        ghost.appendChild(label);
                        wrapper.appendChild(ghost);

                        document.body.appendChild(wrapper);
                        dragGhostWrapperRef.current = wrapper;
                        e.dataTransfer.setDragImage(wrapper, 20, 20);
                        if (dragGhostTimerRef.current) clearTimeout(dragGhostTimerRef.current);
                        dragGhostTimerRef.current = setTimeout(() => {
                          dragGhostTimerRef.current = null;
                          if (document.body.contains(wrapper)) {
                            document.body.removeChild(wrapper);
                          }
                          if (dragGhostWrapperRef.current === wrapper) {
                            dragGhostWrapperRef.current = null;
                          }
                        }, 100);
                      }}
                      className="flex shrink-0 items-center justify-center rounded-lg hover:bg-muted h-7 w-7 opacity-25 group-hover/sidebar:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 transition-all outline-none z-10 cursor-grab active:cursor-grabbing active:scale-90"
                    >
                      <MoreHorizontal className="w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
                    </button>
                  }
                />
                <DropdownMenuContent>
                  <DropdownMenuItem
                    onClick={() => {
                      setFolderRenameId(folder.id);
                      setFolderRenameInput(folder.name);
                    }}
                  >
                    <Edit2 className="w-3 h-3 mr-2" /> Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => downloadFolderAsZip(folder.id)}>
                    <Download className="w-3 h-3 mr-2" /> Export as ZIP
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => downloadFolder(folder.id)}>
                    <Download className="w-3 h-3 mr-2" /> Export Backup
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => deleteFolder(folder.id)}
                  >
                    <Trash2 className="w-3 h-3 mr-2" /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>
        <div className="pl-2 space-y-1 border-l ml-3">
          {children.map((child) => renderFolderNode(child, depth + 1))}
          {folderSessions.map((session, idx) => renderSessionItem(session, idx))}
        </div>
      </motion.div>
    );
  };

  return (
    <div className="flex h-full shrink-0 z-30 group/sidebar items-stretch select-none">
      {/* The Permanent Side Rail */}
      <div className="w-[64px] h-full py-5 px-3 flex flex-col items-center shrink-0 bg-background border-r border-border/40 select-none print:hidden z-40 gap-4">
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label={leftSidebarOpen ? "Collapse Sidebar" : "Expand Sidebar"}
                onClick={toggleLeftSidebar}
                className={cn(
                  "h-10 w-10 rounded-xl transition-all flex items-center justify-center cursor-pointer outline-none text-muted-foreground hover:text-foreground relative group/collapse-toggle",
                  leftSidebarOpen
                    ? "bg-muted/20 hover:bg-muted/30"
                    : "bg-primary/5 text-primary hover:bg-primary/10"
                )}
              >
                {leftSidebarOpen ? (
                  <PanelLeftClose className="w-4 h-4 transition-transform duration-200 group-hover/collapse-toggle:scale-110" />
                ) : (
                  <PanelLeftOpen className="w-4 h-4 transition-transform duration-200 group-hover/collapse-toggle:scale-110" />
                )}
              </button>
            }
          />
          <TooltipContent side="right" sideOffset={12}>
            {leftSidebarOpen ? "Collapse Sidebar" : "Expand Sidebar"}
          </TooltipContent>
        </Tooltip>

        <div className="w-8 h-px bg-border/40 opacity-40 my-0.5" />

        <div className="flex flex-col gap-3.5 items-center flex-1">
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="New Prompt"
                  className={cn(
                    "h-10 w-10 rounded-xl transition-all flex items-center justify-center cursor-pointer outline-none hover:scale-105 active:scale-95",
                    !isBenchmarking &&
                      !isMathModeOpen &&
                      !isSemanticMapOpen &&
                      !isKnowledgeHubOpen &&
                      !openCommand
                      ? "shadow-sm shadow-primary/15 bg-primary text-primary-foreground font-medium"
                      : "text-muted-foreground/85 hover:bg-muted/45 hover:text-primary"
                  )}
                  onClick={() => {
                    createNewSession();
                    setIsBenchmarking(false);
                    setIsMathModeOpen(false);
                    setIsAgenticMode(false);
                    setIsSemanticMapOpen(false);
                    setIsKnowledgeHubOpen(false);
                    setOpenCommand(false);
                  }}
                >
                  <Plus className="w-4 h-4" />
                </button>
              }
            />
            <TooltipContent side="right" sideOffset={12}>
              New Prompt
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Search (Ctrl+K)"
                  className={cn(
                    "h-10 w-10 rounded-xl transition-all flex items-center justify-center cursor-pointer outline-none",
                    openCommand
                      ? "shadow-sm shadow-primary/15 bg-primary text-primary-foreground"
                      : "text-muted-foreground/85 hover:bg-muted/45 hover:text-foreground"
                  )}
                  onClick={toggleCommandSearch}
                >
                  <Search className="w-4 h-4" />
                </button>
              }
            />
            <TooltipContent side="right" sideOffset={12}>
              Search (Ctrl+K)
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Math Mode"
                  className={cn(
                    "h-10 w-10 rounded-xl transition-all flex items-center justify-center cursor-pointer outline-none",
                    isMathModeOpen &&
                      !isSemanticMapOpen &&
                      !isKnowledgeHubOpen &&
                      !openCommand
                      ? "shadow-sm shadow-primary/15 bg-primary text-primary-foreground"
                      : "text-muted-foreground/85 hover:bg-muted/45 hover:text-foreground"
                  )}
                  onClick={toggleMathMode}
                >
                  <Calculator className="w-4 h-4" />
                </button>
              }
            />
            <TooltipContent side="right" sideOffset={12}>
              Math Mode
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Semantic Map"
                  className={cn(
                    "h-10 w-10 rounded-xl transition-all flex items-center justify-center cursor-pointer outline-none",
                    isSemanticMapOpen
                      ? "shadow-sm shadow-primary/15 bg-primary text-primary-foreground"
                      : "text-muted-foreground/85 hover:bg-muted/45 hover:text-foreground"
                  )}
                  onClick={toggleSemanticMap}
                >
                  <SemanticMapIcon className="w-4 h-4" />
                </button>
              }
            />
            <TooltipContent side="right" sideOffset={12}>
              Semantic Map
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Knowledge Hub"
                  className={cn(
                    "h-10 w-10 rounded-xl transition-all flex items-center justify-center cursor-pointer outline-none",
                    isKnowledgeHubOpen
                      ? "shadow-sm shadow-primary/15 bg-primary text-primary-foreground"
                      : "text-muted-foreground/85 hover:bg-muted/45 hover:text-foreground"
                  )}
                  onClick={toggleKnowledgeHub}
                >
                  <BookOpen className="w-4 h-4" />
                </button>
              }
            />
            <TooltipContent side="right" sideOffset={12}>
              Knowledge Hub
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Benchmarking Lab"
                  className={cn(
                    "h-10 w-10 rounded-xl transition-all flex items-center justify-center cursor-pointer outline-none",
                    isBenchmarking &&
                      !isMathModeOpen &&
                      !isSemanticMapOpen &&
                      !isKnowledgeHubOpen &&
                      !openCommand
                      ? "shadow-sm shadow-primary/15 bg-primary text-primary-foreground"
                      : "text-muted-foreground/85 hover:bg-muted/45 hover:text-foreground"
                  )}
                  onClick={() => {
                    if (isBenchmarking) {
                      exitBenchmarkMode();
                      if (sessions.length > 0) {
                        loadSession(sessions[0]);
                      } else {
                        createNewSession();
                      }
                    } else {
                      setIsMathModeOpen(false);
                      setIsSemanticMapOpen(false);
                      setIsKnowledgeHubOpen(false);
                      setOpenCommand(false);
                      setCurrentSessionId(null);
                      activeSessionIdRef.current = null;
                      setMessages([]);
                      enterBenchmarkMode();
                    }
                  }}
                >
                  <BenchmarkingIcon className="w-4 h-4" />
                </button>
              }
            />
            <TooltipContent side="right" sideOffset={12}>
              Benchmarking Lab
            </TooltipContent>
          </Tooltip>
        </div>

        <div className="mt-auto flex flex-col gap-3.5 pt-3.5 items-center border-t border-border/40 w-full animate-fade-in">
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label="Settings"
                  className="h-10 w-10 rounded-xl hover:bg-muted/45 text-muted-foreground/80 hover:text-foreground transition-colors flex items-center justify-center cursor-pointer outline-none"
                  onClick={() => setIsSettingsOpen(true)}
                >
                  <Settings className="w-4 h-4 text-muted-foreground/80" />
                </button>
              }
            />
            <TooltipContent side="right" sideOffset={12}>
              Settings
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Expandable Workspace Sidebar Area */}
      <div className="relative flex h-full shrink-0">
        <AnimatePresence initial={false}>
          {leftSidebarOpen && (
            <motion.div
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: `${leftSidebarWidth}px`, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={
                isDraggingLeftSidebar
                  ? { duration: 0 }
                  : { duration: 0.28, ease: [0.16, 1, 0.3, 1] }
              }
              className="bg-muted/5 h-full overflow-hidden border-r border-border/40 shrink-0 shadow-[inset_-1px_0_0_0_rgba(0,0,0,0.02)] will-change-[width] relative"
            >
              <motion.div
                initial={{ x: -15, opacity: 0.8 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: -15, opacity: 0.8 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="h-full flex flex-col"
                style={{ width: `${leftSidebarWidth}px` }}
              >
                <div className="px-4 border-b border-border/40 flex items-center justify-between h-14 shrink-0 overflow-hidden whitespace-nowrap bg-muted/10">
                  <h2 className="font-semibold text-xs tracking-tight text-foreground/90 transition-all">
                    LM Workspace
                  </h2>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          aria-label="Collapse Sidebar Panel"
                          onClick={toggleLeftSidebar}
                          className="h-8 w-8 inline-flex items-center justify-center text-muted-foreground/75 hover:text-foreground hover:bg-muted/50 rounded-xl transition-colors cursor-pointer"
                        >
                          <PanelLeftClose className="w-4 h-4" />
                        </button>
                      }
                    />
                    <TooltipContent>Collapse Sidebar Panel</TooltipContent>
                  </Tooltip>
                </div>

                <div
                  className="flex-1 overflow-y-auto p-4 space-y-5"
                  ref={sessionListRef}
                >
                  {/* Project Workspace Isolation Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        Project Scope
                      </span>
                      {activeProject && (
                        <button
                          type="button"
                          onClick={() => openEditProjectModal(activeProject)}
                          className="text-[11px] text-primary/85 hover:text-primary transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <Edit2 className="w-2.5 h-2.5" />
                          Settings
                        </button>
                      )}
                    </div>

                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <button
                            type="button"
                            className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-muted/20 hover:bg-muted/40 border border-border/40 text-xs font-medium transition-all group cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {activeProjectId ? (
                                <>
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{
                                      backgroundColor:
                                        activeProject?.color || "#8b5cf6",
                                    }}
                                  />
                                  <span className="truncate text-foreground font-medium">
                                    {activeProject?.name || "Project"}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Globe className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                  <span className="truncate text-foreground/90 font-medium">
                                    All Projects (Global)
                                  </span>
                                </>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0 text-muted-foreground">
                              <span className="text-[11px] font-mono tabular-nums opacity-75">
                                {activeProjectId
                                  ? sessionCounts.byProjectId[activeProjectId] || 0
                                  : sessionCounts.totalUnarchived}
                              </span>
                              <ChevronDown className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 transition-opacity" />
                            </div>
                          </button>
                        }
                      />
                      <DropdownMenuContent className="w-64 p-1.5 rounded-xl shadow-lg border border-border/70 bg-popover/95 backdrop-blur-sm">
                        <div className="px-2 py-1 text-[11px] font-medium text-muted-foreground">
                          Workspace Containers
                        </div>
                        <DropdownMenuItem
                          onClick={() => setActiveProjectId(null)}
                          className="cursor-pointer flex items-center justify-between py-2 rounded-lg"
                        >
                          <div className="flex items-center gap-2">
                            <Globe className="w-3.5 h-3.5 text-muted-foreground" />
                            <div className="flex flex-col">
                              <span className="text-xs font-medium">
                                All Projects (Global)
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                Show all conversations
                              </span>
                            </div>
                          </div>
                          {!activeProjectId && (
                            <Check className="w-3.5 h-3.5 text-primary" />
                          )}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator className="my-1" />

                        {projects.length > 0 && (
                          <div className="max-h-48 overflow-y-auto space-y-0.5">
                            {projects.map((proj) => {
                              const count = sessionCounts.byProjectId[proj.id] || 0;
                              const isSelected = activeProjectId === proj.id;
                              return (
                                <DropdownMenuItem
                                  key={proj.id}
                                  onClick={() => setActiveProjectId(proj.id)}
                                  className="cursor-pointer flex items-center justify-between py-1.5 rounded-lg group/item"
                                >
                                  <div className="flex items-center gap-2 truncate">
                                    <span
                                      className="w-2.5 h-2.5 rounded-full shrink-0"
                                      style={{
                                        backgroundColor: proj.color || "#8b5cf6",
                                      }}
                                    />
                                    <div className="flex flex-col truncate">
                                      <span className="text-xs font-medium truncate">
                                        {proj.name}
                                      </span>
                                      {proj.description && (
                                        <span className="text-[11px] text-muted-foreground truncate">
                                          {proj.description}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="text-[11px] font-mono tabular-nums text-muted-foreground/75">
                                      {count}
                                    </span>
                                    {isSelected && (
                                      <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                                    )}
                                  </div>
                                </DropdownMenuItem>
                              );
                            })}
                          </div>
                        )}

                        {projects.length > 0 && (
                          <DropdownMenuSeparator className="my-1" />
                        )}

                        <DropdownMenuItem
                          onClick={openCreateProjectModal}
                          className="cursor-pointer py-1.5 text-primary focus:text-primary font-medium flex items-center gap-2 rounded-lg"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span className="text-xs">Create New Project...</span>
                        </DropdownMenuItem>

                        <DropdownMenuItem
                          onClick={() => projectImportInputRef.current?.click()}
                          className="cursor-pointer py-1.5 text-muted-foreground hover:text-foreground font-medium flex items-center gap-2 rounded-lg"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span className="text-xs">
                            Import Project Package...
                          </span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>

                    <input
                      type="file"
                      ref={projectImportInputRef}
                      accept=".json,.uaw-project.json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          handleImportProject(file);
                          e.target.value = "";
                        }
                      }}
                    />

                    {activeProject && (
                      <div className="p-2.5 rounded-xl bg-primary/5 border border-primary/15 text-[11px] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-primary truncate">
                            {activeProject.name}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              aria-label="Export Project Package"
                              onClick={() =>
                                handleExportProject(activeProject.id)
                              }
                              className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer flex items-center gap-0.5 px-1 py-0.5 rounded hover:bg-primary/10 whitespace-nowrap transition-colors"
                            >
                              <Download className="w-2.5 h-2.5" />
                              <span>Export</span>
                            </button>
                            <span className="text-muted-foreground/30">
                              ·
                            </span>
                            <button
                              type="button"
                              aria-label="Switch to Global view"
                              onClick={() => setActiveProjectId(null)}
                              className="text-[11px] text-muted-foreground hover:text-foreground whitespace-nowrap cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                        </div>
                        {activeProject.description && (
                          <p className="text-[11px] text-muted-foreground line-clamp-1">
                            {activeProject.description}
                          </p>
                        )}
                        {activeProject.systemPrompt && (
                          <p className="text-[11px] text-muted-foreground/80 line-clamp-1 italic font-mono">
                            Steering: &quot;{activeProject.systemPrompt}&quot;
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Filter + Bulk Export */}
                  <div className="flex items-center gap-2">
                    <div className="relative group/filter flex-1">
                      <Search className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground opacity-35 group-focus-within/filter:opacity-65 transition-opacity" />
                      <Input
                        placeholder="Filter history..."
                        className="pl-10 h-10 text-xs bg-muted/10 border-border/40 focus-visible:ring-0 focus-visible:border-primary/50 rounded-2xl"
                        value={sidebarSearchQuery}
                        onChange={(e) => setSidebarSearchQuery(e.target.value)}
                      />
                    </div>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            aria-label="Bulk Download and Export"
                            className={cn(
                              "h-10 w-10 shrink-0 rounded-2xl inline-flex items-center justify-center transition-colors cursor-pointer",
                              isBulkSelectMode
                                ? "bg-primary/10 text-primary border border-primary/20 hover:bg-primary/15"
                                : "hover:bg-muted/40 text-muted-foreground/80 hover:text-foreground"
                            )}
                            onClick={() => {
                              setIsBulkSelectMode(!isBulkSelectMode);
                              setSelectedSessionIds([]);
                            }}
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        }
                      />
                      <TooltipContent side="bottom" sideOffset={6}>
                        Bulk Download &amp; Export
                      </TooltipContent>
                    </Tooltip>
                  </div>

                  {isBulkSelectMode && (
                    <div className="p-3 bg-primary/5 hover:bg-primary/10 rounded-2xl border border-primary/15 space-y-2.5 transition-all">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold tabular-nums text-foreground">
                          {selectedSessionIds.length} of {sessions.length} Selected
                        </span>
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-lg"
                            onClick={() => {
                              if (selectedSessionIds.length === sessions.length) {
                                setSelectedSessionIds([]);
                              } else {
                                setSelectedSessionIds(sessions.map((s) => s.id));
                              }
                            }}
                          >
                            {selectedSessionIds.length === sessions.length
                              ? "De-select All"
                              : "Select All"}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-lg p-0 flex items-center justify-center"
                            onClick={() => {
                              setIsBulkSelectMode(false);
                              setSelectedSessionIds([]);
                            }}
                          >
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>

                      <Button
                        type="button"
                        className="w-full h-8 text-xs font-semibold tabular-nums bg-primary text-primary-foreground hover:bg-primary/95 rounded-xl flex items-center justify-center gap-1.5 shadow-sm"
                        disabled={selectedSessionIds.length === 0}
                        onClick={handleBulkExport}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>
                          Export {selectedSessionIds.length} Chats as ZIP
                        </span>
                      </Button>
                    </div>
                  )}

                  <div className="space-y-1">
                    {sidebarSearchQuery.trim() ? (
                      <div className="space-y-2">
                        <div className="px-1 text-[11px] font-medium text-muted-foreground">
                          Matches
                        </div>
                        {searchSessionResults.length === 0 ? (
                          <div className="px-4 py-12 text-center text-[11px] text-muted-foreground/60 italic bg-muted/5 rounded-2xl border border-dashed border-border/40">
                            No conversations found
                          </div>
                        ) : (
                          searchSessionResults.map((session, idx) =>
                            renderSessionItem(session, idx)
                          )
                        )}
                      </div>
                    ) : sessions.length === 0 && folders.length === 0 ? (
                      <div className="flex flex-col gap-4">
                        <div className="flex items-center justify-between px-2 pb-1.5">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            {showArchived ? "Archived Chats" : "Recent Chats"}
                          </span>
                          {!showArchived && (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <button
                                    type="button"
                                    aria-label="New Folder"
                                    className="h-5 w-5 rounded-md hover:bg-muted inline-flex items-center justify-center text-muted-foreground/60 hover:text-foreground transition-colors cursor-pointer"
                                    onClick={() => createFolder("New Folder")}
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                }
                              />
                              <TooltipContent side="right">
                                New Folder
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                        <div className="px-4 py-16 text-center flex flex-col items-center">
                          <Sparkles className="w-10 h-10 text-muted-foreground/15 mb-4" />
                          <p className="text-xs font-medium text-muted-foreground/70 leading-relaxed">
                            Your workspace is empty
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-4">
                        {/* Folders Section */}
                        <div className="space-y-0.5">
                          {(foldersByParentId.get("__root__") || []).map((folder) =>
                            renderFolderNode(folder)
                          )}
                        </div>

                        {/* Root Chat Sessions */}
                        <div className="flex flex-col gap-1.5 pt-2 border-t border-border/40">
                          <div className="flex items-center justify-between px-2 pb-1.5">
                            <span className="text-[11px] font-medium text-muted-foreground">
                              {showArchived ? "Archived Chats" : "Recent Chats"}
                            </span>
                            {!showArchived && (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <button
                                      type="button"
                                      aria-label="New Folder"
                                      className="h-5 w-5 rounded-md hover:bg-muted inline-flex items-center justify-center text-muted-foreground/60 hover:text-foreground transition-colors cursor-pointer"
                                      onClick={() => createFolder("New Folder")}
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                  }
                                />
                                <TooltipContent side="right">
                                  New Folder
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </div>

                          {uncategorizedSessions.length === 0 ? (
                            <div className="px-3 py-6 text-center text-[11px] text-muted-foreground/60 italic rounded-xl border border-dashed border-border/40">
                              {showArchived
                                ? "No archived chats"
                                : "No active chats"}
                            </div>
                          ) : (() => {
                            const virtualItems = sessionVirtualizer.getVirtualItems();
                            if (virtualItems.length === 0) {
                              return (
                                <div className="space-y-1">
                                  {uncategorizedSessions
                                    .slice(0, 25)
                                    .map((session, idx) => renderSessionItem(session, idx))}
                                </div>
                              );
                            }
                            return (
                              <div
                                className="relative"
                                style={{
                                  height: `${sessionVirtualizer.getTotalSize()}px`,
                                }}
                              >
                                {virtualItems.map((virtualItem) => {
                                  const session =
                                    uncategorizedSessions[virtualItem.index];
                                  return renderSessionItem(
                                    session,
                                    virtualItem.index,
                                    {
                                      position: "absolute",
                                      top: 0,
                                      left: 0,
                                      width: "100%",
                                      height: `${virtualItem.size}px`,
                                      transform: `translateY(${virtualItem.start}px)`,
                                    }
                                  );
                                })}
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {(showArchived || archivedCount > 0) && (
                  <div className="shrink-0 border-t border-border/30 px-3 py-2.5 bg-muted/10">
                    <Button
                      type="button"
                      variant={showArchived ? "secondary" : "ghost"}
                      className="w-full justify-between text-xs font-medium h-9 px-3 rounded-xl transition-all cursor-pointer"
                      onClick={() => {
                        setShowArchived(!showArchived);
                        if (!showArchived) {
                          setCurrentSessionId(null);
                          activeSessionIdRef.current = null;
                          setMessages([]);
                          setIsBenchmarking(false);
                          setIsKnowledgeHubOpen(false);
                        }
                      }}
                    >
                      <span className="flex items-center gap-2 text-muted-foreground/85">
                        <Archive className="w-3.5 h-3.5 opacity-60" />
                        <span>{showArchived ? "Exit Archives" : "Archives"}</span>
                      </span>
                      <span className="flex items-center gap-1.5 text-muted-foreground/60">
                        {!showArchived && archivedCount > 0 && (
                          <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md bg-muted/60">
                            {archivedCount}
                          </span>
                        )}
                        {showArchived ? (
                          <X className="w-3.5 h-3.5 opacity-55" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 opacity-55" />
                        )}
                      </span>
                    </Button>
                  </div>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {leftSidebarOpen && (
          <div
            onMouseDown={startResizingLeft}
            className={cn(
              "absolute right-[-4px] top-0 bottom-0 w-2 cursor-col-resize z-50 transition-all group",
              isDraggingLeftSidebar
                ? "bg-primary/50 border-r border-primary/30"
                : "hover:bg-primary/25 border-r border-transparent"
            )}
            title="Drag to slide and resize sidebar"
          />
        )}
      </div>
    </div>
  );
});
WorkspaceSidebar.displayName = "WorkspaceSidebar";
