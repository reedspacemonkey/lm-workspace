import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ShieldAlert, Terminal, Globe, FolderSync, Server, Check, ShieldCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToolOriginCategory =
  | "MCP Server"
  | "Custom API"
  | "Workspace Filesystem"
  | "Terminal Sandbox";

export interface PendingToolApproval {
  id: string;
  toolName: string;
  origin: ToolOriginCategory;
  riskLevel: "elevated" | "high";
  description: string;
  args: Record<string, any>;
}

interface McpPermissionDialogProps {
  request: PendingToolApproval | null;
  onDecision: (decision: "once" | "session" | "deny") => void;
}

export const McpPermissionDialog: React.FC<McpPermissionDialogProps> = ({
  request,
  onDecision,
}) => {
  if (!request) return null;

  const formattedArgs = (() => {
    try {
      return JSON.stringify(request.args ?? {}, null, 2);
    } catch {
      return String(request.args ?? "");
    }
  })();

  const OriginIcon =
    request.origin === "Terminal Sandbox"
      ? Terminal
      : request.origin === "Workspace Filesystem"
      ? FolderSync
      : request.origin === "MCP Server"
      ? Server
      : Globe;

  return (
    <Dialog
      open={!!request}
      onOpenChange={(open) => {
        if (!open) onDecision("deny");
      }}
    >
      <DialogContent className="max-w-lg w-[94vw] p-0 overflow-hidden border border-border/70 shadow-lg rounded-xl bg-background">
        <DialogHeader className="px-5 py-4 border-b border-border/40 bg-muted/20">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className={cn(
                  "p-1.5 rounded-lg shrink-0",
                  request.riskLevel === "high"
                    ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                    : "bg-primary/10 text-primary"
                )}
              >
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div>
                <DialogTitle className="text-sm font-semibold text-foreground tracking-tight">
                  Approve Agent Tool Execution
                </DialogTitle>
                <DialogDescription className="text-[11px] text-muted-foreground mt-0.5">
                  Review requested parameters before allowing this side-effecting action.
                </DialogDescription>
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="px-5 py-4 space-y-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-border/30">
            <div className="flex items-center gap-2 min-w-0">
              <OriginIcon className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span className="font-mono font-semibold text-foreground truncate">
                {request.toolName}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-mono">
              <span>{request.origin}</span>
              <span aria-hidden="true">·</span>
              <span
                className={cn(
                  "font-semibold",
                  request.riskLevel === "high"
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-foreground/80"
                )}
              >
                {request.riskLevel === "high" ? "State-Mutating" : "External Call"}
              </span>
            </div>
          </div>

          <p className="text-xs text-muted-foreground leading-relaxed">
            {request.description}
          </p>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
              <span>Requested Arguments</span>
              <span className="font-mono tabular-nums text-[11px]">
                {Object.keys(request.args || {}).length} keys
              </span>
            </div>
            <pre className="max-h-48 overflow-auto rounded-xl border border-border/60 bg-muted/45 text-foreground dark:bg-zinc-950/90 dark:text-zinc-100 p-3 font-mono text-[11px] leading-relaxed scrollbar-custom">
              {formattedArgs}
            </pre>
          </div>
        </div>

        <DialogFooter className="px-5 py-3.5 border-t border-border/40 bg-muted/10 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onDecision("deny")}
            className="text-destructive hover:text-destructive hover:bg-destructive/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5 mr-1.5" /> Deny
          </Button>
          <div className="flex flex-wrap items-center gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onDecision("session")}
              className="cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-emerald-600 dark:text-emerald-400" /> Allow All This Session
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => onDecision("once")}
              className="cursor-pointer"
            >
              <Check className="w-3.5 h-3.5 mr-1.5" /> Allow Once
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
