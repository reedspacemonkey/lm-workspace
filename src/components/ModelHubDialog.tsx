import { Sparkles, Terminal } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  getModelById,
  getModelDisplayName,
  getModelsForProvider,
  MODEL_DETAILS,
  PROVIDERS,
} from "@/constants/models";

interface ModelHubDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeProvider: string;
  onSelectProvider: (provider: string) => void;
  onCopyModelId: (id: string) => void;
}

export function ModelHubDialog({
  open,
  onOpenChange,
  activeProvider,
  onSelectProvider,
  onCopyModelId,
}: ModelHubDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden bg-background">
        <DialogHeader className="p-6 border-b shrink-0 bg-muted/20">
          <DialogTitle className="flex items-center gap-2 text-xl font-bold tracking-tight font-sans">
            <Sparkles className="w-5 h-5 text-primary" /> Model Deep-Dive Hub
          </DialogTitle>
          <p className="text-sm text-muted-foreground mt-2">
            Explore capabilities, context windows, and specializations across supported providers.
          </p>
        </DialogHeader>

        <div className="px-6 py-3 border-b bg-muted/10 shrink-0 flex items-center gap-2 overflow-x-auto scrollbar-none select-none">
          <button
            type="button"
            onClick={() => onSelectProvider("all")}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border cursor-pointer",
              activeProvider === "all"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-muted/40 hover:bg-muted text-muted-foreground border-border/40"
            )}
          >
            All Providers
          </button>
          {PROVIDERS.map((prov) => {
            const count = getModelsForProvider(prov.id).length;
            return (
              <button
                key={prov.id}
                type="button"
                onClick={() => onSelectProvider(prov.id)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border flex items-center gap-1.5 cursor-pointer tabular-nums",
                  activeProvider === prov.id
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-muted/40 hover:bg-muted text-muted-foreground border-border/40"
                )}
              >
                <span>{prov.name}</span>
                <span className="opacity-75 font-mono text-[11px]">· {count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {Object.entries(MODEL_DETAILS)
            .filter(([id]) => {
              if (activeProvider === "all") return true;
              const modelObj = getModelById(id);
              return modelObj?.provider === activeProvider;
            })
            .map(([id, info]) => {
              const modelName = getModelDisplayName(id);
              return (
                <div
                  key={id}
                  className="relative group border border-border/60 rounded-2xl p-5 bg-card/50 hover:bg-muted/20 transition-colors"
                >
                  <div className="flex items-start justify-between mb-3 flex-col sm:flex-row sm:items-center gap-3">
                    <div>
                      <h3 className="text-base font-bold tracking-tight font-sans text-foreground">
                        {modelName}
                      </h3>
                      <div className="text-[11px] font-mono text-muted-foreground mt-0.5">
                        {info.tags.join(" · ")}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[11px] font-mono tabular-nums whitespace-nowrap text-muted-foreground">
                        {info.context} tokens
                      </span>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button
                              type="button"
                              aria-label={`Copy model ID ${id}`}
                              onClick={() => onCopyModelId(id)}
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-border/50 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                            >
                              <Terminal className="w-3.5 h-3.5" />
                            </button>
                          }
                        />
                        <TooltipContent>Copy ID ({id})</TooltipContent>
                      </Tooltip>
                    </div>
                  </div>
                  <p className="text-sm text-foreground/90 mb-3 leading-relaxed font-sans">
                    {info.desc}
                  </p>
                  <div className="text-xs text-muted-foreground font-sans border-t border-border/40 pt-2.5">
                    <strong className="text-foreground font-semibold">Best For: </strong>
                    {info.bestFor}
                  </div>
                </div>
              );
            })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
