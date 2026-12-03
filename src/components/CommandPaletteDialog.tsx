import React, { useMemo } from "react";
import {
  Activity,
  Database,
  FileText,
  Folder,
  FolderPlus,
  Ghost,
  GitBranch,
  GitPullRequest,
  Globe,
  Layers,
  MessageSquare,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Terminal,
  Upload,
} from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { BenchmarkingIcon, SemanticMapIcon } from "@/components/CustomIcons";
import * as db from "@/lib/db";
import { computeProjectSessionCounts } from "@/lib/workspaceHelpers";
import { formatRecentTime } from "@/constants/presets";

interface SlashCommandItem {
  command: string;
  label: string;
  description: string;
  icon?: React.ComponentType<{ className?: string }>;
  aliases?: string[];
}

interface CommandPaletteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  searchPadding: "comfortable" | "compact";
  onToggleSearchPadding: () => void;
  allSlashCommands: SlashCommandItem[];
  sessions: db.ChatSession[];
  folders: db.Folder[];
  projects: db.Project[];
  activeProjectId: string | null;
  autonomousSelfHealMode: boolean;
  onNewChat: () => void;
  onOpenSemanticMap: () => void;
  onOpenBranchTree: () => void;
  onOpenBenchmarking: () => void;
  onOpenKnowledgeHub: () => void;
  onOpenSettings: () => void;
  onOpenOpenSourceInterfaces: () => void;
  onReviewDiff: () => void;
  onCompactContext: () => void;
  onToggleSelfHeal: () => void;
  onOpenTrace: () => void;
  onOpenGitVcs: () => void;
  onOpenArtifacts: () => void;
  onOpenLab: () => void;
  onOpenStorageMonitor: () => void;
  onSelectSlashCommand: (command: string) => void;
  onSelectProject: (projectId: string | null, label: string) => void;
  onCreateProject: () => void;
  onImportProject: () => void;
  onLoadSession: (session: db.ChatSession) => void;
}

const commandItemClass =
  "cursor-pointer hover:bg-muted/70 data-[selected=true]:bg-muted border border-transparent data-[selected=true]:border-border/50 rounded-xl px-3.5 py-2 transition-colors duration-75 flex items-center justify-between mb-1 text-foreground";

export function CommandPaletteDialog({
  open,
  onOpenChange,
  searchPadding,
  onToggleSearchPadding,
  allSlashCommands,
  sessions,
  folders,
  projects,
  activeProjectId,
  autonomousSelfHealMode,
  onNewChat,
  onOpenSemanticMap,
  onOpenBranchTree,
  onOpenBenchmarking,
  onOpenKnowledgeHub,
  onOpenSettings,
  onOpenOpenSourceInterfaces,
  onReviewDiff,
  onCompactContext,
  onToggleSelfHeal,
  onOpenTrace,
  onOpenGitVcs,
  onOpenArtifacts,
  onOpenLab,
  onOpenStorageMonitor,
  onSelectSlashCommand,
  onSelectProject,
  onCreateProject,
  onImportProject,
  onLoadSession,
}: CommandPaletteDialogProps) {
  const projectSessionCounts = useMemo(
    () => computeProjectSessionCounts(sessions),
    [sessions]
  );

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      modal={true}
      className="max-w-[960px] w-[92vw] overflow-hidden border border-border rounded-2xl shadow-lg bg-card font-sans"
    >
      <CommandInput
        placeholder="Search chats, folders, or workspace actions..."
        paddingMode={searchPadding}
      />
      <CommandList className="max-h-[580px] scrollbar-custom p-1.5 space-y-0.5">
        <CommandEmpty className="py-8 text-center text-xs text-muted-foreground font-sans">
          No matching results found.
        </CommandEmpty>

        <CommandGroup heading="Quick actions">
          <CommandItem
            value="new chat|start new chat prompt query message conversation create build helper offline empty compose|create a new blank conversation"
            onSelect={() => {
              onNewChat();
              onOpenChange(false);
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                <Plus className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">New chat</span>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">Enter</span>
          </CommandItem>

          <CommandItem
            value="view semantic map|semantic connection map layout force-directed d3 relation sessions network graph workspace diagram visual nodes|visualize connections"
            onSelect={() => {
              onOpenSemanticMap();
              onOpenChange(false);
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-500">
                <SemanticMapIcon className="w-4 h-4 text-current" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">View Semantic Map</span>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">/map</span>
          </CommandItem>

          <CommandItem
            value="conversation branching tree|branches|forks|timeline map|lineage|divergent turns|fork history"
            onSelect={() => {
              onOpenBranchTree();
              onOpenChange(false);
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-500">
                <GitBranch className="w-4 h-4 text-current" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">
                Conversation Branching Tree
              </span>
            </div>
          </CommandItem>

          <CommandItem
            value="calibration benchmarking lab|benchmarking speed indicator tps model latency performance benchmark run tests evaluation speedometer diagnostics|benchmark model performance"
            onSelect={() => {
              onOpenBenchmarking();
              onOpenChange(false);
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-500">
                <BenchmarkingIcon className="w-4 h-4 text-current" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">
                Calibration Benchmarking Lab
              </span>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">/benchmark</span>
          </CommandItem>

          <CommandItem
            value="open knowledge hub|knowledge hub rag external files documents crawler scrape web context index source download ingest search pdf|manage knowledge base"
            onSelect={() => {
              onOpenKnowledgeHub();
              onOpenChange(false);
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-500">
                <Database className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">Open Knowledge Hub</span>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">/knowledge</span>
          </CommandItem>

          <CommandItem
            value="workspace settings|settings configuration system engine visual layout custom slash commands template edit parameters key setup safety|configure preferences"
            onSelect={() => {
              onOpenSettings();
              onOpenChange(false);
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-muted flex items-center justify-center text-muted-foreground">
                <Settings className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">Workspace Settings</span>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">/settings</span>
          </CommandItem>

          <CommandItem
            value="open source llm interfaces|webui librechat open-webui lobechat big-agi chatbot-ui jan nextchat codebases github repos ui reference list collection"
            onSelect={() => {
              onOpenOpenSourceInterfaces();
              onOpenChange(false);
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-500">
                <Globe className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">
                Open Source LLM Interfaces
              </span>
            </div>
          </CommandItem>

          <CommandItem
            value="review diff against draft|diff patch code review merge changes inspection composer windsurf cursor side-by-side unified"
            onSelect={() => {
              onOpenChange(false);
              onReviewDiff();
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-orange-500/10 flex items-center justify-center text-orange-500">
                <GitPullRequest className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">
                Review Diff against Draft
              </span>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">/diff</span>
          </CommandItem>

          <CommandItem
            value="compact context window|compact condense distill compress tokens history memory checkpoint prune"
            onSelect={() => {
              onOpenChange(false);
              onCompactContext();
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-500">
                <Sparkles className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">
                Compact Context Window
              </span>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">/compact</span>
          </CommandItem>

          <CommandItem
            value="toggle autonomous self-healing loop|loop reflex selfheal healing auto repair agent recovery diagnostic tool fail"
            onSelect={() => {
              onOpenChange(false);
              onToggleSelfHeal();
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-cyan-500/10 flex items-center justify-center text-cyan-500">
                <RefreshCw className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">
                Autonomous Self-Healing Loop
              </span>
            </div>
            <span
              className={`text-[11px] font-medium ${
                autonomousSelfHealMode ? "text-cyan-500" : "text-muted-foreground"
              }`}
            >
              {autonomousSelfHealMode ? "Active" : "Off"}
            </span>
          </CommandItem>

          <CommandItem
            value="open execution waterfall trace|agent trace latency openinference tokens profiler timeline span inspect gantt"
            onSelect={() => {
              onOpenChange(false);
              onOpenTrace();
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-pink-500/10 flex items-center justify-center text-pink-500">
                <Activity className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">
                Execution Waterfall Trace
              </span>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">/trace</span>
          </CommandItem>

          <CommandItem
            value="open artifacts canvas document latex workstation|artifact docs"
            onSelect={() => {
              onOpenChange(false);
              onOpenArtifacts();
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                <FileText className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">
                Open Artifacts
              </span>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">/artifacts</span>
          </CommandItem>

          <CommandItem
            value="open lab sandbox terminal wasmsh python files web browser|workbench"
            onSelect={() => {
              onOpenChange(false);
              onOpenLab();
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-500">
                <Terminal className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">
                Open Lab
              </span>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">/lab</span>
          </CommandItem>

          <CommandItem
            value="in-browser git version control system|vcs repo commits commit log branch snapshot history workspace doc checkpoints"
            onSelect={() => {
              onOpenChange(false);
              onOpenGitVcs();
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-500">
                <GitBranch className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">
                In-Browser Git VCS
              </span>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">/git</span>
          </CommandItem>

          <CommandItem
            value="storage quota eviction immunity monitor|indexeddb disk space persistent storage persist quota health backup secure"
            onSelect={() => {
              onOpenChange(false);
              onOpenStorageMonitor();
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-violet-500/10 flex items-center justify-center text-violet-500">
                <Database className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">
                Storage Quota & Immunity
              </span>
            </div>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator className="my-1.5 opacity-30" />

        <CommandGroup heading="Slash Commands">
          {allSlashCommands.map((cmd) => {
            const IconComponent = cmd.icon || Terminal;
            const aliasesStr = cmd.aliases ? cmd.aliases.join(" ") : "";
            const searchValue = `${cmd.command} ${cmd.label}|${aliasesStr}|${cmd.description}`.toLowerCase();
            return (
              <CommandItem
                key={cmd.command}
                value={searchValue}
                onSelect={() => {
                  onSelectSlashCommand(cmd.command);
                  onOpenChange(false);
                }}
                className={commandItemClass}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-6 h-6 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
                    <IconComponent className="w-4 h-4 text-current" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[13px] font-semibold text-foreground truncate">
                      {cmd.label}
                    </span>
                    <span className="text-[11px] text-muted-foreground line-clamp-1">
                      {cmd.description}
                    </span>
                  </div>
                </div>
                <span className="text-[11px] font-mono text-muted-foreground shrink-0 ml-2">
                  {cmd.command}
                </span>
              </CommandItem>
            );
          })}
        </CommandGroup>

        <CommandSeparator className="my-1.5 opacity-30" />

        <CommandGroup heading="Project Workspaces">
          <CommandItem
            value="all projects global scope workspace filter reset view"
            onSelect={() => {
              onSelectProject(null, "All Projects (Global Scope)");
              onOpenChange(false);
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-6 h-6 rounded-lg bg-muted flex items-center justify-center text-muted-foreground shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-semibold text-foreground">
                    All Projects (Global Scope)
                  </span>
                  {activeProjectId === null && (
                    <span className="text-[11px] text-primary font-medium">
                      · Active
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-muted-foreground truncate">
                  View all conversations, drafts, and knowledge assets
                </span>
              </div>
            </div>
            <div className="text-[11px] text-muted-foreground shrink-0 ml-2 font-mono tabular-nums">
              {projectSessionCounts.totalUnarchived} chats
            </div>
          </CommandItem>

          {projects.map((proj) => {
            const projCount = projectSessionCounts.byProjectId[proj.id] || 0;
            const isActive = activeProjectId === proj.id;
            const projSearchVal = `project ${proj.name} ${proj.description || ""} workspace`.toLowerCase();
            return (
              <CommandItem
                key={proj.id}
                value={projSearchVal}
                onSelect={() => {
                  onSelectProject(proj.id, proj.name);
                  onOpenChange(false);
                }}
                className={commandItemClass}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: `${proj.color || "#8b5cf6"}20`,
                      color: proj.color || "#8b5cf6",
                    }}
                  >
                    <Folder className="w-4 h-4 text-current" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-foreground truncate">
                        {proj.name}
                      </span>
                      {isActive && (
                        <span className="text-[11px] text-primary font-medium">
                          · Active
                        </span>
                      )}
                    </div>
                    {proj.description && (
                      <span className="text-[11px] text-muted-foreground truncate">
                        {proj.description}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-[11px] text-muted-foreground shrink-0 ml-2 font-mono tabular-nums">
                  {projCount} {projCount === 1 ? "chat" : "chats"}
                </div>
              </CommandItem>
            );
          })}

          <CommandItem
            value="create new project workspace add container"
            onSelect={() => {
              onOpenChange(false);
              onCreateProject();
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                <FolderPlus className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">
                Create New Project...
              </span>
            </div>
          </CommandItem>

          <CommandItem
            value="import project package upload workspace restore container bundle"
            onSelect={() => {
              onOpenChange(false);
              onImportProject();
            }}
            className={commandItemClass}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-6 h-6 rounded-lg bg-sky-500/10 flex items-center justify-center text-sky-500">
                <Upload className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-foreground">
                Import Project Package...
              </span>
            </div>
          </CommandItem>
        </CommandGroup>

        {sessions.length > 0 && <CommandSeparator className="my-1.5 opacity-30" />}

        <CommandGroup heading="Recent Chats">
          {sessions.slice(0, 10).map((session) => {
            const isTemp = session.isTemporary;
            const formattedTime = formatRecentTime(session.updatedAt);
            return (
              <CommandItem
                key={session.id}
                value={`chat ${session.title || "Untitled Chat"}`}
                onSelect={() => {
                  onLoadSession(session);
                  onOpenChange(false);
                }}
                className={commandItemClass}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-6 h-6 rounded-lg bg-muted/60 flex items-center justify-center shrink-0 text-muted-foreground">
                    {isTemp ? (
                      <Ghost className="w-3.5 h-3.5" />
                    ) : (
                      <MessageSquare className="w-3.5 h-3.5 text-primary/70" />
                    )}
                  </div>
                  <span className="text-[13px] font-medium text-foreground truncate max-w-[500px]">
                    {session.title || "Untitled Chat"}
                  </span>
                </div>
                <span className="text-[11px] text-muted-foreground font-mono shrink-0">
                  {formattedTime}
                </span>
              </CommandItem>
            );
          })}
        </CommandGroup>

        {folders.length > 0 && <CommandSeparator className="my-1.5 opacity-30" />}

        <CommandGroup heading="Folders">
          {folders.map((folder) => (
            <CommandItem
              key={folder.id}
              value={`folder ${folder.name}`}
              onSelect={() => {
                const fSessions = sessions.filter((s) => s.folderId === folder.id);
                if (fSessions.length > 0) onLoadSession(fSessions[0]);
                onOpenChange(false);
              }}
              className={commandItemClass}
            >
              <div className="flex items-center gap-3.5">
                <div className="w-6 h-6 rounded-lg bg-amber-500/10 flex items-center justify-center shrink-0 text-amber-500">
                  <Folder className="w-3.5 h-3.5" />
                </div>
                <span className="text-[13px] font-medium text-foreground truncate">
                  {folder.name}
                </span>
              </div>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>

      <div className="border-t border-border/40 px-5 pt-3 pb-4 bg-muted/25 text-[11px] text-muted-foreground flex items-center justify-between font-sans select-none shrink-0">
        <div className="flex gap-4 items-center">
          <span className="flex items-center gap-1.5">
            <kbd className="bg-muted px-1.5 py-0.5 rounded border border-border/60 font-mono text-[11px]">↑</kbd>
            <kbd className="bg-muted px-1.5 py-0.5 rounded border border-border/60 font-mono text-[11px]">↓</kbd>
            <span>Select</span>
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="bg-muted px-1.5 py-0.5 rounded border border-border/60 font-mono text-[11px]">Enter</kbd>
            <span>Open</span>
          </span>
          <span className="flex items-center gap-1.5 border-l border-border/40 pl-4 ml-1">
            <kbd className="bg-muted px-1.5 py-0.5 rounded border border-border/60 font-mono text-[11px]">Ctrl+K</kbd>
            <span>Toggle menu</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground">Layout:</span>
          <button
            type="button"
            onClick={onToggleSearchPadding}
            className="bg-muted hover:bg-muted/80 text-foreground border border-border/60 px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer min-w-[76px]"
          >
            {searchPadding === "comfortable" ? "Comfortable" : "Compact"}
          </button>
        </div>
      </div>
    </CommandDialog>
  );
}
