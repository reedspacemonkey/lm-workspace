import { Check, Download, FolderSync, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import * as db from "@/lib/db";
import { PROJECT_COLOR_PRESETS } from "@/constants/presets";

interface ProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingProject: db.Project | null;
  projectName: string;
  setProjectName: (val: string) => void;
  projectDescription: string;
  setProjectDescription: (val: string) => void;
  projectColor: string;
  setProjectColor: (val: string) => void;
  projectSystemPrompt: string;
  setProjectSystemPrompt: (val: string) => void;
  onSave: () => void;
  onDelete: (id: string) => void;
  onExport: (id: string) => void;
  onImportClick: () => void;
}

export function ProjectDialog({
  open,
  onOpenChange,
  editingProject,
  projectName,
  setProjectName,
  projectDescription,
  setProjectDescription,
  projectColor,
  setProjectColor,
  projectSystemPrompt,
  setProjectSystemPrompt,
  onSave,
  onDelete,
  onExport,
  onImportClick,
}: ProjectDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px] bg-background border border-border/60 shadow-lg rounded-xl p-6">
        <DialogHeader className="space-y-1.5 pb-2">
          <DialogTitle className="text-base font-semibold flex items-center gap-2">
            <FolderSync className="w-5 h-5 text-primary" />
            {editingProject ? "Edit Project Workspace" : "Create Isolated Project"}
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            Isolate conversation history, document trees, and custom steering instructions within dedicated workspace boundaries.
          </p>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Project Name</Label>
            <Input
              placeholder="e.g. Next.js Architecture, Quantum Research..."
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="h-9 text-xs focus-visible:ring-0 focus-visible:border-primary/50 transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Description (Optional)</Label>
            <Input
              placeholder="Brief scope, domain, or purpose of this project..."
              value={projectDescription}
              onChange={(e) => setProjectDescription(e.target.value)}
              className="h-9 text-xs focus-visible:ring-0 focus-visible:border-primary/50 transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Project Color Theme</Label>
            <div className="flex items-center gap-2 pt-1">
              {PROJECT_COLOR_PRESETS.map((color) => (
                <button
                  key={color.value}
                  type="button"
                  onClick={() => setProjectColor(color.value)}
                  className={cn(
                    "w-7 h-7 rounded-full transition-transform hover:scale-110 flex items-center justify-center border-2 cursor-pointer",
                    projectColor === color.value ? "border-foreground scale-110 shadow-sm" : "border-transparent"
                  )}
                  style={{ backgroundColor: color.value }}
                  title={color.name}
                  aria-label={`Select ${color.name} project color`}
                >
                  {projectColor === color.value && <Check className="w-3.5 h-3.5 text-white stroke-[3px]" />}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Custom System Prompt (Context Steering)</Label>
            <Textarea
              placeholder="Optional instruction automatically applied to new conversations in this project..."
              value={projectSystemPrompt}
              onChange={(e) => setProjectSystemPrompt(e.target.value)}
              rows={4}
              className="text-xs resize-none font-mono focus-visible:ring-0 focus-visible:border-primary/50 transition-colors"
            />
            <p className="text-[11px] text-muted-foreground/80">
              This system prompt will automatically preload as the default instruction for all new chats initiated in this project.
            </p>
          </div>
        </div>

        <DialogFooter className="pt-2 flex items-center justify-between sm:justify-between w-full">
          {editingProject ? (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-foreground text-xs cursor-pointer"
                onClick={() => onExport(editingProject.id)}
              >
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Export Package
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:bg-destructive/10 text-xs cursor-pointer"
                onClick={() => {
                  onDelete(editingProject.id);
                  onOpenChange(false);
                }}
              >
                <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                Delete
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-foreground text-xs cursor-pointer"
              onClick={() => {
                onOpenChange(false);
                onImportClick();
              }}
            >
              <Upload className="w-3.5 h-3.5 mr-1.5" />
              Import Package
            </Button>
          )}
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs cursor-pointer"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              className="text-xs cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={onSave}
            >
              {editingProject ? "Save Changes" : "Create Project"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
