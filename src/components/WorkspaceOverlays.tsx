/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useEffect, useState } from "react";
import {
  Bookmark,
  Copy,
  Maximize2,
  RotateCcw,
  SplitSquareHorizontal,
} from "lucide-react";
import { Toaster, toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import * as db from "@/lib/db";
import type { GenerationParams, Message } from "@/services/geminiService";
import type { PendingToolApproval } from "./McpPermissionDialog";

const FastMarkdownView = lazy(() =>
  import("./FastMarkdownView").then((m) => ({ default: m.FastMarkdownView }))
);

const ReactDiffViewer = lazy(() => import("react-diff-viewer-continued"));
const SemanticMap = lazy(() =>
  import("./SemanticMap").then((m) => ({ default: m.SemanticMap }))
);
const PromptLibrary = lazy(() =>
  import("./PromptLibrary").then((m) => ({ default: m.PromptLibrary }))
);
const BranchingTreeView = lazy(() =>
  import("./BranchingTreeView").then((m) => ({ default: m.BranchingTreeView }))
);
const OpenSourceInterfacesModal = lazy(() =>
  import("./OpenSourceInterfacesModal").then((m) => ({
    default: m.OpenSourceInterfacesModal,
  }))
);
const AgentTraceInspector = lazy(() =>
  import("./AgentTraceInspector").then((m) => ({ default: m.AgentTraceInspector }))
);
const DiffReviewModal = lazy(() =>
  import("./DiffReviewModal").then((m) => ({ default: m.DiffReviewModal }))
);
const KnowledgeHubDialog = lazy(() =>
  import("./KnowledgeHubDialog").then((m) => ({ default: m.KnowledgeHubDialog }))
);
const CommandPaletteDialog = lazy(() =>
  import("./CommandPaletteDialog").then((m) => ({ default: m.CommandPaletteDialog }))
);
const ModelHubDialog = lazy(() =>
  import("./ModelHubDialog").then((m) => ({ default: m.ModelHubDialog }))
);
const ProjectDialog = lazy(() =>
  import("./ProjectDialog").then((m) => ({ default: m.ProjectDialog }))
);
const SettingsDialog = lazy(() =>
  import("./SettingsDialog").then((m) => ({ default: m.SettingsDialog }))
);
const McpPermissionDialog = lazy(() =>
  import("./McpPermissionDialog").then((m) => ({ default: m.McpPermissionDialog }))
);

export const LazyPanelFallback = ({ label = "Loading..." }: { label?: string }) => (
  <div className="flex-1 flex flex-col items-center justify-center p-8 text-xs text-muted-foreground gap-2 select-none min-h-[140px]">
    <div className="w-5 h-5 rounded-full border-2 border-primary/20 border-t-primary animate-spin" />
    <span className="font-sans text-[11px] tracking-tight">{label}</span>
  </div>
);

export interface WorkspaceOverlaysProps {
  // Regenerate Dialog
  isRegenerateDialogOpen: boolean;
  setIsRegenerateDialogOpen: (open: boolean) => void;
  regenSelectedStyle: "truncate" | "branch";
  setRegenSelectedStyle: (style: "truncate" | "branch") => void;
  regeneratePopupIndex: number | null;
  executeRerunWithStyle: (index: number, style: "truncate" | "branch") => Promise<void>;

  // Settings Dialog
  isSettingsOpen: boolean;
  setIsSettingsOpen: (open: boolean) => void;
  settingsInitialSection?: string | null;
  onSettingsInitialSectionHandled?: () => void;
  appSettings: any;
  setAppSettings: React.Dispatch<React.SetStateAction<any>>;
  settingsSearchQuery: string;
  setSettingsSearchQuery: (q: string) => void;
  profiles: any[];
  setProfiles: React.Dispatch<React.SetStateAction<any[]>>;
  testTitlingPrompt: string;
  setTestTitlingPrompt: (p: string) => void;
  customSlashCommands: {
    command: string;
    label: string;
    description: string;
    promptText: string;
  }[];
  newSlashCommand: string;
  setNewSlashCommand: (v: string) => void;
  newSlashLabel: string;
  setNewSlashLabel: (v: string) => void;
  newSlashDescription: string;
  setNewSlashDescription: (v: string) => void;
  newSlashPrompt: string;
  setNewSlashPrompt: (v: string) => void;
  addCustomSlashCommand: (
    cmd: string,
    label: string,
    desc: string,
    prompt: string
  ) => void;
  removeCustomSlashCommand: (cmd: string) => void;
  params: GenerationParams;
  handleParamChange: (key: keyof GenerationParams, value: any) => void;
  isAgenticMode: boolean;
  toggleAgenticMode: (enabled: boolean) => Promise<void>;
  sessions: db.ChatSession[];
  setSessions: React.Dispatch<React.SetStateAction<db.ChatSession[]>>;
  folders: db.Folder[];
  setFolders: React.Dispatch<React.SetStateAction<db.Folder[]>>;
  knowledge: db.KnowledgeItem[];
  setKnowledge: React.Dispatch<React.SetStateAction<db.KnowledgeItem[]>>;
  downloadFolderAsZip: (folderId?: string) => Promise<void>;
  onResetSessionToolApprovals: () => void;

  // MCP HITL Gate
  pendingToolApproval: PendingToolApproval | null;
  onToolApprovalDecision: (decision: "once" | "session" | "deny") => void;

  // Compare Session Diff
  compareSessionTarget: db.ChatSession | null;
  setCompareSessionTarget: (target: db.ChatSession | null) => void;
  draftContent: string;
  messages: Message[];

  // Knowledge Hub
  isKnowledgeHubOpen: boolean;
  setIsKnowledgeHubOpen: (open: boolean) => void;
  lastKnowledgeHubToggleRef: React.MutableRefObject<number>;
  selectedKnowledgeId: string | null;
  setSelectedKnowledgeId: (id: string | null) => void;
  khSubject: string;
  setKhSubject: (v: string) => void;
  khDescription: string;
  setKhDescription: (v: string) => void;
  khContent: string;
  setKhContent: (v: string) => void;
  khTags: string;
  setKhTags: (v: string) => void;
  searchKnowledgeQuery: string;
  setSearchKnowledgeQuery: (v: string) => void;
  khSearchMode: "keyword" | "vector";
  setKhSearchMode: (m: "keyword" | "vector") => void;
  saveKnowledgeItem: () => Promise<void>;
  exportKnowledgeBase: () => void;
  handleImportKnowledge: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;

  // Command Palette
  openCommand: boolean;
  setOpenCommand: (open: boolean) => void;
  lastSearchToggleRef: React.MutableRefObject<number>;
  searchPadding: "comfortable" | "compact";
  setSearchPadding: (pad: "comfortable" | "compact") => void;
  allSlashCommands: {
    command: string;
    label: string;
    description: string;
    icon: any;
    isSystem: boolean;
  }[];
  projects: db.Project[];
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
  createNewSession: () => void;
  setIsSemanticMapOpen: (open: boolean) => void;
  setIsBranchTreeOpen: (open: boolean) => void;
  enterBenchmarkMode: () => void;
  setIsOpenSourceInterfacesOpen: (open: boolean) => void;
  setDiffReviewState: React.Dispatch<
    React.SetStateAction<{
      isOpen: boolean;
      oldCode: string;
      newCode: string;
      title: string;
    }>
  >;
  handleCompactContext: () => void;
  setSelectedTraceMessage: (msg: Message | null) => void;
  setSelectedTraceTurn: (turn: number | null) => void;
  openRightPanel: (tab?: "session" | "doc" | "lab", labSubTab?: "sandbox" | "browser") => void;
  unlockArtifacts: () => void;
  unlockLab: () => void;
  selectSlashCommand: (cmd: string) => void;
  openCreateProjectModal: () => void;
  projectImportInputRef: React.RefObject<HTMLInputElement | null>;
  loadSession: (sess: db.ChatSession) => void;

  // Trace & Diff Modals
  selectedTraceMessage: Message | null;
  selectedTraceTurn: number | null;
  diffReviewState: {
    isOpen: boolean;
    oldCode: string;
    newCode: string;
    title: string;
  };
  handleDraftChange: (newContent: string) => void;

  // Semantic Map
  isSemanticMapOpen: boolean;
  lastSemanticMapToggleRef: React.MutableRefObject<number>;

  // Model Hub
  isModelHubOpen: boolean;
  setIsModelHubOpen: (open: boolean) => void;
  modelHubActiveProvider: string;
  setModelHubActiveProvider: (p: string) => void;
  copyToClipboard: (text: string) => void;

  // Expanded Benchmark Output
  expandedBenchmark: { title: string; output: string } | null;
  setExpandedBenchmark: (val: { title: string; output: string } | null) => void;

  // Prompt Library
  isPromptLibraryOpen: boolean;
  setIsPromptLibraryOpen: (open: boolean) => void;
  setInput: React.Dispatch<React.SetStateAction<string>>;

  // Branch Tree
  isBranchTreeOpen: boolean;
  currentSessionId: string | null;
  mergeSessionToParent: (sessionId: string) => Promise<void>;

  // Open Source Interfaces
  isOpenSourceInterfacesOpen: boolean;

  // Project Dialog
  isProjectDialogOpen: boolean;
  setIsProjectDialogOpen: (open: boolean) => void;
  editingProject: db.Project | null;
  projectName: string;
  setProjectName: (v: string) => void;
  projectDescription: string;
  setProjectDescription: (v: string) => void;
  projectColor: string;
  setProjectColor: (v: string) => void;
  projectSystemPrompt: string;
  setProjectSystemPrompt: (v: string) => void;
  handleSaveProject: () => Promise<void>;
  handleDeleteProject: (id: string) => Promise<void>;
  handleExportProject: (projectId: string) => void;
}

export const WorkspaceOverlays: React.FC<WorkspaceOverlaysProps> = ({
  isRegenerateDialogOpen,
  setIsRegenerateDialogOpen,
  regenSelectedStyle,
  setRegenSelectedStyle,
  regeneratePopupIndex,
  executeRerunWithStyle,
  isSettingsOpen,
  setIsSettingsOpen,
  settingsInitialSection,
  onSettingsInitialSectionHandled,
  appSettings,
  setAppSettings,
  settingsSearchQuery,
  setSettingsSearchQuery,
  profiles,
  setProfiles,
  testTitlingPrompt,
  setTestTitlingPrompt,
  customSlashCommands,
  newSlashCommand,
  setNewSlashCommand,
  newSlashLabel,
  setNewSlashLabel,
  newSlashDescription,
  setNewSlashDescription,
  newSlashPrompt,
  setNewSlashPrompt,
  addCustomSlashCommand,
  removeCustomSlashCommand,
  params,
  handleParamChange,
  isAgenticMode,
  toggleAgenticMode,
  sessions,
  setSessions,
  folders,
  setFolders,
  knowledge,
  setKnowledge,
  downloadFolderAsZip,
  onResetSessionToolApprovals,
  pendingToolApproval,
  onToolApprovalDecision,
  compareSessionTarget,
  setCompareSessionTarget,
  draftContent,
  messages,
  isKnowledgeHubOpen,
  setIsKnowledgeHubOpen,
  lastKnowledgeHubToggleRef,
  selectedKnowledgeId,
  setSelectedKnowledgeId,
  khSubject,
  setKhSubject,
  khDescription,
  setKhDescription,
  khContent,
  setKhContent,
  khTags,
  setKhTags,
  searchKnowledgeQuery,
  setSearchKnowledgeQuery,
  khSearchMode,
  setKhSearchMode,
  saveKnowledgeItem,
  exportKnowledgeBase,
  handleImportKnowledge,
  openCommand,
  setOpenCommand,
  lastSearchToggleRef,
  searchPadding,
  setSearchPadding,
  allSlashCommands,
  projects,
  activeProjectId,
  setActiveProjectId,
  createNewSession,
  setIsSemanticMapOpen,
  setIsBranchTreeOpen,
  enterBenchmarkMode,
  setIsOpenSourceInterfacesOpen,
  setDiffReviewState,
  handleCompactContext,
  setSelectedTraceMessage,
  setSelectedTraceTurn,
  openRightPanel,
  unlockArtifacts,
  unlockLab,
  selectSlashCommand,
  openCreateProjectModal,
  projectImportInputRef,
  loadSession,
  selectedTraceMessage,
  selectedTraceTurn,
  diffReviewState,
  handleDraftChange,
  isSemanticMapOpen,
  lastSemanticMapToggleRef,
  isModelHubOpen,
  setIsModelHubOpen,
  modelHubActiveProvider,
  setModelHubActiveProvider,
  copyToClipboard,
  expandedBenchmark,
  setExpandedBenchmark,
  isPromptLibraryOpen,
  setIsPromptLibraryOpen,
  setInput,
  isBranchTreeOpen,
  currentSessionId,
  mergeSessionToParent,
  isOpenSourceInterfacesOpen,
  isProjectDialogOpen,
  setIsProjectDialogOpen,
  editingProject,
  projectName,
  setProjectName,
  projectDescription,
  setProjectDescription,
  projectColor,
  setProjectColor,
  projectSystemPrompt,
  setProjectSystemPrompt,
  handleSaveProject,
  handleDeleteProject,
  handleExportProject,
}) => {
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : true
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    const syncTheme = () => {
      setIsDarkTheme(document.documentElement.classList.contains("dark"));
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  const gitOpenTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const storageScrollTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (gitOpenTimerRef.current) clearTimeout(gitOpenTimerRef.current);
      if (storageScrollTimerRef.current) clearTimeout(storageScrollTimerRef.current);
    };
  }, []);

  return (
    <>
      {/* Regenerate Choice Dialog for Older Responses */}
      <Dialog open={isRegenerateDialogOpen} onOpenChange={setIsRegenerateDialogOpen}>
        <DialogContent className="max-w-[480px] w-[90vw] p-5 border border-zinc-200/85 dark:border-zinc-800/85 bg-background shadow-lg rounded-2xl flex flex-col gap-4">
          <DialogHeader className="space-y-1 pb-1">
            <DialogTitle className="text-sm font-semibold tracking-wide flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-primary animate-spin-reverse" /> Regenerate Older Response
            </DialogTitle>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Choose how the application should handle the subsequent messages in this session.
            </p>
          </DialogHeader>

          {/* Selection Options */}
          <div className="space-y-3">
            {[
              {
                id: "truncate",
                title: "Truncate downstream history",
                description:
                  "Deletes all messages from this point onward. Continues conversation along the new path.",
              },
              {
                id: "branch",
                title: "Auto-Branch to a new chat",
                description:
                  "Duplicates conversation history up to this point in a new session. Keeps original chat intact.",
              },
            ].map((styleOption) => {
              const isSelected = (regenSelectedStyle || "truncate") === styleOption.id;
              return (
                <button
                  key={styleOption.id}
                  type="button"
                  onClick={() =>
                    setRegenSelectedStyle(styleOption.id as "truncate" | "branch")
                  }
                  className={cn(
                    "w-full p-3 rounded-xl border text-left transition-all flex flex-col gap-1 cursor-pointer",
                    isSelected
                      ? "bg-primary/[0.04] border-primary/50"
                      : "bg-muted/10 border-border/40 hover:bg-muted/15"
                  )}
                >
                  <span className="text-xs font-bold text-foreground flex items-center gap-2">
                    <span
                      className={cn(
                        "w-3 h-3 rounded-full border flex items-center justify-center shrink-0",
                        isSelected
                          ? "border-primary text-primary"
                          : "border-muted-foreground/30"
                      )}
                    >
                      {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-primary" />}
                    </span>
                    {styleOption.title}
                  </span>
                  <span className="text-[11px] text-muted-foreground/85 leading-normal pl-5">
                    {styleOption.description}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 pt-2 border-t border-border/40">
            <div className="grid grid-cols-3 gap-2">
              <Button
                variant="outline"
                size="sm"
                className="rounded-xl text-[11px] font-bold h-9 cursor-pointer"
                onClick={() => {
                  if (regeneratePopupIndex !== null) {
                    executeRerunWithStyle(regeneratePopupIndex, regenSelectedStyle);
                  }
                  setIsRegenerateDialogOpen(false);
                }}
              >
                Just this time
              </Button>

              <Button
                variant="outline"
                size="sm"
                className="rounded-xl text-[11px] font-bold h-9 cursor-pointer"
                onClick={() => {
                  const days = appSettings.regeneratePopupCooldownDays ?? 7;
                  const snoozeTime = Date.now() + days * 24 * 60 * 60 * 1000;
                  setAppSettings({
                    ...appSettings,
                    snoozeRegeneratePopupUntil: snoozeTime,
                    snoozeDefaultStyle: regenSelectedStyle,
                  });
                  if (regeneratePopupIndex !== null) {
                    executeRerunWithStyle(regeneratePopupIndex, regenSelectedStyle);
                  }
                  setIsRegenerateDialogOpen(false);
                  toast.success(`Popup snoozed for ${days} days.`);
                }}
              >
                Snooze {appSettings.regeneratePopupCooldownDays ?? 7} days
              </Button>

              <Button
                variant="default"
                size="sm"
                className="rounded-xl text-[11px] font-bold h-9 cursor-pointer"
                onClick={() => {
                  setAppSettings({
                    ...appSettings,
                    preferredRegenerateStyle: regenSelectedStyle,
                  });
                  if (regeneratePopupIndex !== null) {
                    executeRerunWithStyle(regeneratePopupIndex, regenSelectedStyle);
                  }
                  setIsRegenerateDialogOpen(false);
                  toast.success(
                    `Default style set to ${regenSelectedStyle === "truncate" ? "Truncate" : "Branch"}.`
                  );
                }}
              >
                Always do this
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {isSettingsOpen && (
        <Suspense fallback={null}>
          <SettingsDialog
            open={isSettingsOpen}
            onOpenChange={setIsSettingsOpen}
            initialSectionId={settingsInitialSection}
            onInitialSectionHandled={onSettingsInitialSectionHandled}
            appSettings={appSettings}
            setAppSettings={setAppSettings}
            settingsSearchQuery={settingsSearchQuery}
            setSettingsSearchQuery={setSettingsSearchQuery}
            profiles={profiles}
            setProfiles={setProfiles}
            testTitlingPrompt={testTitlingPrompt}
            setTestTitlingPrompt={setTestTitlingPrompt}
            customSlashCommands={customSlashCommands}
            newSlashCommand={newSlashCommand}
            setNewSlashCommand={setNewSlashCommand}
            newSlashLabel={newSlashLabel}
            setNewSlashLabel={setNewSlashLabel}
            newSlashDescription={newSlashDescription}
            setNewSlashDescription={setNewSlashDescription}
            newSlashPrompt={newSlashPrompt}
            setNewSlashPrompt={setNewSlashPrompt}
            addCustomSlashCommand={addCustomSlashCommand}
            removeCustomSlashCommand={removeCustomSlashCommand}
            params={params}
            handleParamChange={handleParamChange}
            isAgenticMode={isAgenticMode}
            toggleAgenticMode={toggleAgenticMode}
            sessions={sessions}
            setSessions={setSessions}
            folders={folders}
            setFolders={setFolders}
            knowledge={knowledge}
            setKnowledge={setKnowledge}
            downloadFolderAsZip={downloadFolderAsZip}
            onResetSessionToolApprovals={onResetSessionToolApprovals}
          />
        </Suspense>
      )}

      {pendingToolApproval && (
        <Suspense fallback={null}>
          <McpPermissionDialog
            request={pendingToolApproval}
            onDecision={onToolApprovalDecision}
          />
        </Suspense>
      )}

      {/* Compare Diff Dialog */}
      <Dialog
        open={!!compareSessionTarget}
        onOpenChange={(open) => !open && setCompareSessionTarget(null)}
      >
        <DialogContent className="max-w-6xl max-h-[90vh] overflow-hidden flex flex-col p-0">
          <DialogHeader className="px-6 py-4 border-b">
            <DialogTitle className="flex items-center gap-2">
              <SplitSquareHorizontal className="w-5 h-5 text-primary" />
              Visual Diff: {compareSessionTarget?.title}
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto p-0 bg-muted/10">
            {compareSessionTarget && (
              <Suspense fallback={<LazyPanelFallback label="Loading Visual Diff..." />}>
                <ReactDiffViewer
                  oldValue={
                    compareSessionTarget.draftContent ||
                    compareSessionTarget.messages
                      .map((m) => m.role + ": " + m.content)
                      .join("\n\n")
                  }
                  newValue={
                    draftContent ||
                    messages.map((m) => m.role + ": " + m.content).join("\n\n")
                  }
                  splitView={true}
                  useDarkTheme={document.documentElement.classList.contains("dark")}
                  leftTitle={`Version: ${compareSessionTarget.title} (${new Date(compareSessionTarget.updatedAt).toLocaleString()})`}
                  rightTitle={`Current Workspace State`}
                  styles={{
                    variables: {
                      dark: {
                        diffViewerBackground: "transparent",
                      },
                    },
                  }}
                />
              </Suspense>
            )}
          </div>
          <DialogFooter className="px-6 py-4 border-t">
            <Button onClick={() => setCompareSessionTarget(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {isKnowledgeHubOpen && (
        <Suspense fallback={null}>
          <KnowledgeHubDialog
            open={isKnowledgeHubOpen}
            onOpenChange={(open) => {
              lastKnowledgeHubToggleRef.current = Date.now();
              setIsKnowledgeHubOpen(open);
            }}
            knowledge={knowledge}
            setKnowledge={setKnowledge}
            sessions={sessions}
            selectedKnowledgeId={selectedKnowledgeId}
            setSelectedKnowledgeId={setSelectedKnowledgeId}
            khSubject={khSubject}
            setKhSubject={setKhSubject}
            khDescription={khDescription}
            setKhDescription={setKhDescription}
            khContent={khContent}
            setKhContent={setKhContent}
            khTags={khTags}
            setKhTags={setKhTags}
            searchKnowledgeQuery={searchKnowledgeQuery}
            setSearchKnowledgeQuery={setSearchKnowledgeQuery}
            khSearchMode={khSearchMode}
            setKhSearchMode={setKhSearchMode}
            onSaveItem={saveKnowledgeItem}
            onExportBase={exportKnowledgeBase}
            onImportBase={handleImportKnowledge}
          />
        </Suspense>
      )}

      {openCommand && (
        <Suspense fallback={null}>
          <CommandPaletteDialog
            open={openCommand}
            onOpenChange={(v) => {
              lastSearchToggleRef.current = Date.now();
              setOpenCommand(v);
            }}
            searchPadding={searchPadding}
            onToggleSearchPadding={() =>
              setSearchPadding(
                searchPadding === "comfortable" ? "compact" : "comfortable"
              )
            }
            allSlashCommands={allSlashCommands}
            sessions={sessions}
            folders={folders}
            projects={projects}
            activeProjectId={activeProjectId}
            autonomousSelfHealMode={!!appSettings.autonomousSelfHealMode}
            onNewChat={createNewSession}
            onOpenSemanticMap={() => setIsSemanticMapOpen(true)}
            onOpenBranchTree={() => setIsBranchTreeOpen(true)}
            onOpenBenchmarking={() => enterBenchmarkMode()}
            onOpenKnowledgeHub={() => setIsKnowledgeHubOpen(true)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onOpenOpenSourceInterfaces={() => setIsOpenSourceInterfacesOpen(true)}
            onReviewDiff={() => {
              let targetCode = "";
              for (let i = messages.length - 1; i >= 0; i--) {
                const m = messages[i];
                if (m.role === "model" && m.content) {
                  const codeMatch = m.content.match(
                    /```(?:[a-zA-Z0-9_-]+)?\n([\s\S]*?)```/
                  );
                  if (codeMatch && codeMatch[1]) {
                    targetCode = codeMatch[1];
                    break;
                  }
                }
              }
              setDiffReviewState({
                isOpen: true,
                oldCode: draftContent || "// Empty active draft document\n",
                newCode:
                  targetCode ||
                  draftContent ||
                  "// Propose changes or paste code to review diff\n",
                title: targetCode
                  ? "Review Proposed Code Changes"
                  : "Draft Document Diff Review",
              });
              toast.success("Opened Diff & Patch Review.");
            }}
            onCompactContext={handleCompactContext}
            onToggleSelfHeal={() => {
              setAppSettings((prev: any) => {
                const next = !prev.autonomousSelfHealMode;
                const updated = { ...prev, autonomousSelfHealMode: next };
                try {
                  localStorage.setItem("uaw-settings", JSON.stringify(updated));
                } catch {}
                toast.success(
                  next
                    ? "Autonomous Self-Healing Loop: ACTIVATED (Auto-recovering failed tools up to 3 iterations)"
                    : "Autonomous Self-Healing Loop: DEACTIVATED"
                );
                return updated;
              });
            }}
            onOpenTrace={() => {
              let foundMsg: Message | null = null;
              let foundTurn = 0;
              for (let i = messages.length - 1; i >= 0; i--) {
                const m = messages[i];
                if (
                  m.role === "model" &&
                  (m.timing || m.toolCalls?.length || m.toolResponses?.length)
                ) {
                  foundMsg = m;
                  foundTurn = i;
                  break;
                }
              }
              if (foundMsg) {
                setSelectedTraceMessage(foundMsg);
                setSelectedTraceTurn(foundTurn);
                toast.success(`Opened Execution Waterfall Trace (Turn ${foundTurn + 1}).`);
              } else {
                toast.info(
                  "No agent execution traces recorded in active session yet. Run a prompt or tool first."
                );
              }
            }}
            onOpenArtifacts={() => {
              unlockArtifacts();
              openRightPanel("doc");
              toast.success("Opened Artifacts, Canvas & LaTeX workstation.");
            }}
            onOpenLab={() => {
              unlockLab();
              openRightPanel("lab", "sandbox");
              toast.success("Opened Sandbox Terminal & Workspace Lab.");
            }}
            onOpenGitVcs={() => {
              unlockArtifacts();
              openRightPanel("doc");
              if (gitOpenTimerRef.current) clearTimeout(gitOpenTimerRef.current);
              gitOpenTimerRef.current = setTimeout(() => {
                gitOpenTimerRef.current = null;
                window.dispatchEvent(new CustomEvent("workspace-open-git"));
              }, 150);
              toast.success("Opened Document Workstation & In-Browser Git VCS.");
            }}
            onOpenStorageMonitor={() => {
              setIsSettingsOpen(true);
              setSettingsSearchQuery("storage");
              if (storageScrollTimerRef.current) clearTimeout(storageScrollTimerRef.current);
              storageScrollTimerRef.current = setTimeout(() => {
                storageScrollTimerRef.current = null;
                document
                  .getElementById("settings-sec-data")
                  ?.scrollIntoView({ behavior: "smooth" });
              }, 150);
              toast.success("Opened Storage Quota & Eviction Immunity Monitor.");
            }}
            onSelectSlashCommand={selectSlashCommand}
            onSelectProject={(projectId, label) => {
              setActiveProjectId(projectId);
              if (projectId === null) {
                toast.info(`Switched to ${label}.`);
              } else {
                toast.success(`Switched to project workspace: ${label}`);
              }
            }}
            onCreateProject={openCreateProjectModal}
            onImportProject={() => projectImportInputRef.current?.click()}
            onLoadSession={loadSession}
          />
        </Suspense>
      )}

      {selectedTraceMessage && (
        <Suspense fallback={null}>
          <AgentTraceInspector
            message={selectedTraceMessage}
            isOpen={!!selectedTraceMessage}
            onClose={() => {
              setSelectedTraceMessage(null);
              setSelectedTraceTurn(null);
            }}
            turnIndex={selectedTraceTurn || undefined}
          />
        </Suspense>
      )}

      {diffReviewState.isOpen && (
        <Suspense fallback={null}>
          <DiffReviewModal
            isOpen={diffReviewState.isOpen}
            onClose={() =>
              setDiffReviewState((prev) => ({ ...prev, isOpen: false }))
            }
            originalContent={diffReviewState.oldCode}
            modifiedContent={diffReviewState.newCode}
            title={diffReviewState.title}
            fileTitle="Active Workspace Draft"
            onAccept={(newContent) => {
              handleDraftChange(newContent);
              setDiffReviewState((prev) => ({ ...prev, isOpen: false }));
            }}
          />
        </Suspense>
      )}

      {isSemanticMapOpen && (
        <Suspense fallback={<LazyPanelFallback label="Loading Semantic Map..." />}>
          <SemanticMap
            sessions={sessions}
            folders={folders}
            knowledgeBase={knowledge}
            projects={projects}
            activeProjectId={activeProjectId}
            onClose={() => {
              lastSemanticMapToggleRef.current = Date.now();
              setIsSemanticMapOpen(false);
            }}
            onNodeClick={(type, id) => {
              lastSemanticMapToggleRef.current = Date.now();
              setIsSemanticMapOpen(false);
              if (type === "project") {
                setActiveProjectId(id);
                const matchedProj = projects.find((p) => p.id === id);
                toast.success(
                  `Switched active workspace to project: ${matchedProj?.name || "Project"}`
                );
              } else if (type === "session") {
                const sessionToLoad = sessions.find((s) => s.id === id);
                if (sessionToLoad) loadSession(sessionToLoad);
              } else if (type === "knowledge") {
                lastKnowledgeHubToggleRef.current = Date.now();
                setIsKnowledgeHubOpen(true);
              }
            }}
          />
        </Suspense>
      )}

      {isModelHubOpen && (
        <Suspense fallback={null}>
          <ModelHubDialog
            open={isModelHubOpen}
            onOpenChange={setIsModelHubOpen}
            activeProvider={modelHubActiveProvider}
            onSelectProvider={setModelHubActiveProvider}
            onCopyModelId={copyToClipboard}
          />
        </Suspense>
      )}

      <Dialog
        open={!!expandedBenchmark}
        onOpenChange={(open) => !open && setExpandedBenchmark(null)}
      >
        <DialogContent className="max-w-4xl h-[80vh] flex flex-col p-0 gap-0">
          <DialogHeader className="p-4 border-b shrink-0">
            <DialogTitle className="flex items-center gap-2">
              <Maximize2 className="w-4 h-4 text-muted-foreground" />
              Benchmark Output: {expandedBenchmark?.title}
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto p-6 prose prose-sm dark:prose-invert max-w-none">
            <Suspense fallback={<LazyPanelFallback label="Rendering benchmark output..." />}>
              <FastMarkdownView content={expandedBenchmark?.output || ""} />
            </Suspense>
          </div>
          <DialogFooter className="p-4 border-t shrink-0 flex items-center shrink-0">
            <div className="flex w-full justify-between items-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => copyToClipboard(expandedBenchmark?.output || "")}
              >
                <Copy className="w-4 h-4 mr-2" /> Copy to Clipboard
              </Button>
              <Button type="button" onClick={() => setExpandedBenchmark(null)}>
                Close
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Prompt Library Dialog */}
      <Dialog open={isPromptLibraryOpen} onOpenChange={setIsPromptLibraryOpen}>
        <DialogContent className="max-w-[760px] w-[95vw] max-h-[85vh] flex flex-col p-6 gap-3 overflow-hidden bg-background/95 backdrop-blur rounded-2xl border border-border/40">
          <DialogHeader className="pb-2 border-b shrink-0">
            <DialogTitle className="flex items-center gap-2 text-base font-bold tracking-tight font-sans text-foreground">
              <Bookmark className="w-5 h-5 text-primary" /> Prompt Templates & Steering Presets Library
            </DialogTitle>
            <p className="text-xs text-muted-foreground mt-1">
              Browse preloaded expert instructions or create custom reusable system steering prompts.
            </p>
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-hidden">
            <Suspense fallback={<LazyPanelFallback label="Loading Prompt Library..." />}>
              <PromptLibrary
                currentInstruction={params.systemInstruction || ""}
                onApplyInstruction={(newPrompt) => {
                  handleParamChange("systemInstruction", newPrompt);
                  toast.success("Applied as System Instruction!");
                }}
                onAppendToComposer={(text) => {
                  setInput((prev) => (prev ? prev + "\n" + text : text));
                  toast.success("Inserted into message composer!");
                }}
                onClose={() => setIsPromptLibraryOpen(false)}
              />
            </Suspense>
          </div>
        </DialogContent>
      </Dialog>

      {isBranchTreeOpen && (
        <Suspense fallback={null}>
          <BranchingTreeView
            isOpen={isBranchTreeOpen}
            onClose={() => setIsBranchTreeOpen(false)}
            sessions={sessions}
            currentSessionId={currentSessionId}
            onSelectSession={(sess) => loadSession(sess)}
            onMergeFork={(sid) => mergeSessionToParent(sid)}
          />
        </Suspense>
      )}

      {isOpenSourceInterfacesOpen && (
        <Suspense fallback={null}>
          <OpenSourceInterfacesModal
            isOpen={isOpenSourceInterfacesOpen}
            onClose={() => setIsOpenSourceInterfacesOpen(false)}
          />
        </Suspense>
      )}

      {isProjectDialogOpen && (
        <Suspense fallback={null}>
          <ProjectDialog
            open={isProjectDialogOpen}
            onOpenChange={setIsProjectDialogOpen}
            editingProject={editingProject}
            projectName={projectName}
            setProjectName={setProjectName}
            projectDescription={projectDescription}
            setProjectDescription={setProjectDescription}
            projectColor={projectColor}
            setProjectColor={setProjectColor}
            projectSystemPrompt={projectSystemPrompt}
            setProjectSystemPrompt={setProjectSystemPrompt}
            onSave={handleSaveProject}
            onDelete={handleDeleteProject}
            onExport={handleExportProject}
            onImportClick={() => projectImportInputRef.current?.click()}
          />
        </Suspense>
      )}

      <Toaster position="bottom-right" theme={isDarkTheme ? "dark" : "light"} />
    </>
  );
};
