/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo } from "react";
import { cn } from "@/lib/utils";
import type { TickPosition } from "@/hooks/useWorkspaceShell";

export interface WorkspaceScrollTrackProps {
  customThumbRef: React.RefObject<HTMLDivElement | null>;
  tickPositions: TickPosition[];
  activeMessageId: string | null;
  onTrackClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  onThumbPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
}

export const WorkspaceScrollTrack = memo(function WorkspaceScrollTrack({
  customThumbRef,
  tickPositions,
  activeMessageId,
  onTrackClick,
  onThumbPointerDown,
}: WorkspaceScrollTrackProps) {
  return (
    <>
      {/* Custom Drag-to-Scroll Scrollbar Track */}
      <div
        id="uaw-custom-scroll-track"
        onClick={onTrackClick}
        className="absolute right-2 top-2 bottom-2 w-[10px] rounded-full bg-muted/5 hover:bg-muted/15 dark:bg-muted/10 dark:hover:bg-muted/20 pointer-events-auto cursor-pointer z-40 hidden md:block transition-colors duration-200"
      >
        <div
          ref={customThumbRef}
          onPointerDown={onThumbPointerDown}
          className="absolute left-[1px] right-[1px] rounded-full bg-muted-foreground/30 hover:bg-muted-foreground/55 transition-colors duration-150 cursor-grab active:cursor-grabbing"
          style={{ minHeight: "32px" }}
        />
      </div>

      {/* Scrollbar Turn Tick Marks */}
      {tickPositions.length > 0 && (
        <div className="absolute right-[22px] top-2 bottom-2 w-[28px] pointer-events-none z-30 hidden md:flex flex-col select-none">
          <div className="relative w-full h-full">
            {tickPositions.map((pos) => {
              const isVisible = pos.id === activeMessageId;
              return (
                <button
                  key={pos.id}
                  type="button"
                  aria-label={`Jump to ${pos.isUser ? "user prompt" : "model response"}`}
                  onClick={() => {
                    document
                      .getElementById(`msg-${pos.id}`)
                      ?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }}
                  style={{ top: `${Math.max(0.5, Math.min(99.5, pos.top))}%` }}
                  className={cn(
                    "absolute right-0 w-[28px] h-[14px] flex items-center justify-end pointer-events-auto group/tick cursor-pointer focus-visible:outline-none -translate-y-1/2 select-none",
                    isVisible ? "z-40" : pos.isUser ? "z-20" : "z-10"
                  )}
                >
                  <div
                    className={cn(
                      "h-[2px] rounded-l-[2px] transition-all duration-200",
                      isVisible
                        ? "bg-primary w-[20px] h-[3.5px] shadow-[0_0_8px_rgba(var(--primary),0.6)]"
                        : pos.isUser
                          ? "bg-primary/55 w-[8px] group-hover/tick:bg-primary group-hover/tick:w-[20px] group-hover/tick:h-[3px]"
                          : "bg-muted-foreground/35 w-[8px] group-hover/tick:bg-muted-foreground group-hover/tick:w-[20px] group-hover/tick:h-[3px]"
                    )}
                  />

                  <div className="opacity-0 scale-95 translate-x-3 pointer-events-none group-hover/tick:opacity-100 group-hover/tick:scale-100 group-hover/tick:translate-x-0 absolute right-8 top-1/2 -translate-y-1/2 bg-popover/95 dark:bg-card/95 backdrop-blur-md text-foreground text-[11px] p-3 rounded-xl border border-border/60 shadow-lg transition-all duration-200 w-72 md:w-80 text-left z-50 flex flex-col gap-1.5 select-none font-sans">
                    <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground border-b border-border/40 pb-1.5">
                      <span
                        className={
                          pos.isUser ? "text-primary" : "text-emerald-600 dark:text-emerald-400"
                        }
                      >
                        {pos.isUser ? "User prompt" : "Model response"}
                      </span>
                      <span className="text-[11px] text-muted-foreground/75 font-mono">
                        Click to jump
                      </span>
                    </div>
                    <p className="line-clamp-4 leading-relaxed text-foreground/90 font-sans my-0.5 whitespace-normal">
                      &ldquo;{pos.preview || "No preview content text available."}&rdquo;
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
});
WorkspaceScrollTrack.displayName = "WorkspaceScrollTrack";
