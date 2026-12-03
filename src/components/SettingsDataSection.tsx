import React, { lazy, memo, Suspense } from "react";
import { Download, FolderPlus, RotateCcw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import * as db from "@/lib/db";
import { exportAllGitRepos, importGitRepos } from "@/lib/gitEngine";
import { getWasmShell } from "@/lib/webcontainer";
import { parseWorkspaceBackupJson } from "@/lib/workspaceHelpers";
import { triggerBlobDownload } from "@/lib/workspaceArchive";
import { toast } from "sonner";
import { DEFAULT_APP_SETTINGS, type AppSettings } from "@/constants/settings";

const StorageHealthMonitor = lazy(() =>
  import("./StorageHealthMonitor").then((m) => ({
    default: m.StorageHealthMonitor,
  }))
);

interface SettingsDataSectionProps {
  sessions: db.ChatSession[];
  setSessions: (s: db.ChatSession[]) => void;
  folders: db.Folder[];
  setFolders: (f: db.Folder[]) => void;
  knowledge: db.KnowledgeItem[];
  setKnowledge: (k: db.KnowledgeItem[]) => void;
  profiles: db.Profile[];
  setProfiles: (p: db.Profile[]) => void;
  setAppSettings: (s: AppSettings) => void;
  downloadFolderAsZip: () => void;
  onCloseDialog: () => void;
}

export const SettingsDataSection: React.FC<SettingsDataSectionProps> = memo(
  ({
    sessions,
    setSessions,
    folders,
    setFolders,
    knowledge,
    setKnowledge,
    profiles,
    setProfiles,
    setAppSettings,
    downloadFolderAsZip,
    onCloseDialog,
  }) => {
    const handleRestoreFile = (file: File) => {
      const reader = new FileReader();
      reader.onload = async (event) => {
        const parsed = parseWorkspaceBackupJson(
          (event.target?.result as string) || ""
        );
        if (!parsed) {
          toast.error("Failed to parse or restore JSON backup file.");
          return;
        }
        if (parsed.sessions) {
          for (const s of parsed.sessions) await db.saveSession(s);
          setSessions(parsed.sessions);
        }
        if (parsed.folders) {
          for (const f of parsed.folders) await db.saveFolder(f);
          setFolders(parsed.folders);
        }
        if (parsed.knowledge) {
          for (const k of parsed.knowledge) await db.saveKnowledge(k);
          setKnowledge(parsed.knowledge);
        }
        if (parsed.profiles) {
          for (const p of parsed.profiles) await db.saveProfile(p);
          setProfiles(parsed.profiles);
        }
        if (parsed.workspaceFiles) {
          await getWasmShell().importSnapshot(parsed.workspaceFiles);
        }
        if (parsed.gitRepos) {
          await importGitRepos(parsed.gitRepos);
        }
        toast.success("Workspace data restored successfully!");
        onCloseDialog();
      };
      reader.readAsText(file);
    };

    const handleLegacyImport = (file: File) => {
      const reader = new FileReader();
      reader.onload = async (event) => {
        const parsed = parseWorkspaceBackupJson(
          (event.target?.result as string) || ""
        );
        if (!parsed?.sessions) {
          toast.error("Failed to parse legacy JSON backup file.");
          return;
        }
        for (const session of parsed.sessions) {
          await db.saveSession(session);
        }
        const updated = await db.getSessions();
        setSessions(updated);
        toast.success("Legacy chat backup imported!");
        onCloseDialog();
      };
      reader.readAsText(file);
    };

    return (
      <div
        id="settings-sec-data"
        className="space-y-4 pt-1 pb-8 scroll-mt-14 transition-all duration-300"
      >
        <h4 className="text-[13px] font-semibold tracking-tight text-foreground flex items-center gap-2">
          <span className="w-6 h-6 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center">
            <Download className="w-3.5 h-3.5 text-primary" />
          </span>
          <span>Data Backup &amp; Security Management</span>
        </h4>
        <div className="bg-amber-500/5 border border-amber-500/25 rounded-xl p-4 space-y-4">
          <p className="text-xs text-muted-foreground leading-relaxed">
            LM Workspace is 100% local-first. All messages, draft documents,
            settings, and knowledge modules reside in your local IndexedDB
            storage container.
          </p>

          <Suspense fallback={null}>
            <StorageHealthMonitor />
          </Suspense>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="w-full justify-start px-3 py-5 h-auto bg-background/50 hover:bg-background cursor-pointer"
              onClick={async () => {
                const shell = getWasmShell();
                await shell.ensureHydrated();
                const workspaceFiles = shell.exportSnapshot();
                const gitRepos = await exportAllGitRepos();
                const payload = {
                  sessions,
                  folders,
                  knowledge,
                  profiles,
                  workspaceFiles,
                  gitRepos,
                };
                triggerBlobDownload(
                  new Blob([JSON.stringify(payload, null, 2)], {
                    type: "application/json;charset=utf-8",
                  }),
                  `uaw-full-backup-${new Date().toISOString().split("T")[0]}.json`
                );
              }}
            >
              <Download className="w-4 h-4 mr-2 text-primary shrink-0" />
              <div className="text-left overflow-hidden">
                <div className="text-xs font-bold">Backup (JSON)</div>
                <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  Raw system backup state
                </div>
              </div>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full justify-start px-3 py-5 h-auto bg-background/50 hover:bg-background cursor-pointer"
              onClick={() => downloadFolderAsZip()}
            >
              <Download className="w-4 h-4 mr-2 text-primary shrink-0" />
              <div className="text-left overflow-hidden">
                <div className="text-xs font-bold">Export (ZIP)</div>
                <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  Markdown files package
                </div>
              </div>
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <div className="relative">
              <input
                type="file"
                accept=".json"
                className="hidden"
                id="restore-workspace-file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleRestoreFile(file);
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="outline"
                className="w-full justify-start px-3 py-5 h-auto bg-background/50 hover:bg-background cursor-pointer"
                onClick={() =>
                  document.getElementById("restore-workspace-file")?.click()
                }
              >
                <Upload className="w-4 h-4 mr-2 text-blue-500 shrink-0" />
                <div className="text-left overflow-hidden">
                  <div className="text-xs font-bold">Restore Backup</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                    Import full JSON database
                  </div>
                </div>
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              className="w-full justify-start px-3 py-5 h-auto bg-background/50 hover:bg-background overflow-hidden relative"
            >
              <input
                type="file"
                accept=".json"
                className="absolute inset-0 opacity-0 cursor-pointer"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleLegacyImport(file);
                  e.target.value = "";
                }}
              />
              <FolderPlus className="w-4 h-4 mr-2 text-green-500 shrink-0" />
              <div className="text-left overflow-hidden">
                <div className="text-xs font-bold">Legacy Backup</div>
                <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  Plain array JSON imports
                </div>
              </div>
            </Button>
          </div>

          <div className="pt-1">
            <Button
              type="button"
              variant="ghost"
              className="w-full justify-start px-3 py-5 h-auto text-destructive hover:bg-destructive/10 cursor-pointer"
              onClick={() => {
                setAppSettings({
                  ...DEFAULT_APP_SETTINGS,
                  customApiAddons: [],
                  mcpServers: [],
                });
                toast.success(
                  "Settings have been successfully reset to defaults!"
                );
              }}
            >
              <RotateCcw className="w-4 h-4 mr-2 text-destructive shrink-0" />
              <div className="text-left overflow-hidden">
                <div className="text-xs font-bold text-destructive">
                  Reset Settings
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  Revert to default configuration
                </div>
              </div>
            </Button>
          </div>
        </div>
      </div>
    );
  }
);
SettingsDataSection.displayName = "SettingsDataSection";
