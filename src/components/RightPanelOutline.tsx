import React, { memo, useEffect, useMemo, useRef } from "react";
import { FileText, Image as ImageIcon, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { BespokeTOCIcon } from "@/components/CustomIcons";
import type { Message } from "@/services/geminiService";
import { stripArtifactTagsForPreview } from "@/lib/docWorkstation";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export interface RightPanelOutlineProps {
  messages: Message[];
  outlineSearchQuery: string;
  setOutlineSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  activeMessageId: string | null;
}

export const RightPanelOutline: React.FC<RightPanelOutlineProps> = memo(
  ({ messages, outlineSearchQuery, setOutlineSearchQuery, activeMessageId }) => {
    const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const highlightedElRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
      return () => {
        if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
        if (highlightedElRef.current) {
          highlightedElRef.current.classList.remove("border-primary/40", "bg-primary/5");
          highlightedElRef.current = null;
        }
      };
    }, []);

    const filtered = useMemo(() => {
      const query = outlineSearchQuery.trim().toLowerCase();
      return messages
        .map((msg, idx) => ({ msg, idx }))
        .filter(({ msg, idx }) => {
          if (!query) return true;
          const isUser = msg.role === "user";
          const label = isUser
            ? `user prompt ${Math.floor(idx / 2) + 1}`
            : "response";
          const matchesLabel = label.toLowerCase().includes(query);
          const matchesContent = msg.content.toLowerCase().includes(query);
          const matchesFiles =
            msg.files?.some((f) => f.name.toLowerCase().includes(query)) || false;
          return matchesLabel || matchesContent || matchesFiles;
        });
    }, [messages, outlineSearchQuery]);

    return (
      <div className="space-y-3 pb-6 flex flex-col h-full min-h-0 font-sans px-4 flex-1">
        <div className="border-b border-border/40 pb-2 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5">
            <BespokeTOCIcon className="w-3.5 h-3.5 text-primary" />
            <h3 className="text-xs font-semibold text-muted-foreground">
              Chat Outline
            </h3>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-muted-foreground font-medium">
            {messages.length} items
          </span>
        </div>

        {messages.length > 0 && (
          <div className="relative shrink-0 select-none pb-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground opacity-45" />
            <Input
              placeholder="Filter outline topics/keys..."
              className="pl-8 pr-8 h-8 text-[11px] bg-muted/20 border-border/30 focus-visible:ring-0 focus-visible:border-primary/50 rounded-xl text-left font-sans"
              value={outlineSearchQuery}
              onChange={(e) => setOutlineSearchQuery(e.target.value)}
            />
            {outlineSearchQuery && (
              <button
                type="button"
                aria-label="Clear outline search"
                onClick={() => setOutlineSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground opacity-60 hover:opacity-100 transition-all p-0.5 rounded hover:bg-muted cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {messages.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-muted-foreground/70 text-xs">
            No messages in active session to outline.
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-muted-foreground/60 text-xs">
            No outline matches found for &quot;{outlineSearchQuery}&quot;.
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 min-h-0 scrollbar-custom">
            {filtered.map(({ msg, idx }) => {
              const isUser = msg.role === "user";
              const hasFiles = msg.files && msg.files.length > 0;
              const wordCount = msg.content.trim().split(/\s+/).filter(Boolean).length;
              const isCurrentScrollFocus =
                (msg.id || String(idx)) === activeMessageId;

              return (
                <button
                  type="button"
                  key={msg.id || idx}
                  onClick={() => {
                    const bubbleEl = document.getElementById(`msg-${msg.id || idx}`);
                    if (bubbleEl) {
                      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
                      if (highlightedElRef.current && highlightedElRef.current !== bubbleEl) {
                        highlightedElRef.current.classList.remove("border-primary/40", "bg-primary/5");
                      }
                      bubbleEl.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                      });
                      bubbleEl.classList.add("border-primary/40", "bg-primary/5");
                      highlightedElRef.current = bubbleEl;
                      highlightTimerRef.current = setTimeout(() => {
                        bubbleEl.classList.remove("border-primary/40", "bg-primary/5");
                        if (highlightedElRef.current === bubbleEl) {
                          highlightedElRef.current = null;
                        }
                      }, 1500);
                    } else {
                      toast.error("Turn cannot be focused in viewport context.");
                    }
                  }}
                  className={cn(
                    "w-full p-3 rounded-xl border transition-colors text-left cursor-pointer group relative duration-150",
                    isCurrentScrollFocus
                      ? "bg-primary/[0.04] border-primary/45"
                      : isUser
                        ? "bg-muted/10 hover:bg-muted/25 border-border/25 hover:border-primary/30"
                        : "bg-muted/5 hover:bg-muted/20 border-border/20 hover:border-primary/30"
                  )}
                >
                  <div className="flex items-center justify-between gap-2 mb-1 shrink-0">
                    <div className="flex items-center gap-1.5 font-sans">
                      <span
                        className={cn(
                          "text-[11px] font-semibold tracking-wide px-1.5 py-0.5 rounded",
                          isUser
                            ? "bg-muted text-muted-foreground"
                            : "bg-primary/10 text-primary"
                        )}
                      >
                        {isUser
                          ? `Prompt ${Math.floor(idx / 2) + 1}`
                          : "Response"}
                      </span>
                      <span className="text-muted-foreground/70 text-[11px] font-mono tabular-nums">
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <span className="text-[11px] text-muted-foreground/75 font-mono tabular-nums">
                      {wordCount}w
                    </span>
                  </div>

                  <p className="text-[11px] text-foreground/85 font-normal line-clamp-2 leading-relaxed mb-1 font-sans">
                    {stripArtifactTagsForPreview(msg.content) || "Empty content draft."}
                  </p>

                  {hasFiles && (
                    <div className="flex flex-wrap gap-1.5 mt-1 shrink-0">
                      {msg.files?.map((f, fidx) => (
                        <div
                          key={fidx}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-background/80 border border-border/40 text-[11px] text-muted-foreground max-w-full truncate"
                          title={f.name}
                        >
                          {f.mimeType?.startsWith("image/") ? (
                            <ImageIcon className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <FileText className="w-3 h-3 text-primary shrink-0" />
                          )}
                          <span className="truncate max-w-[120px] font-mono">
                            {f.name}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }
);
RightPanelOutline.displayName = "RightPanelOutline";
