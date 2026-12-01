import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface GenerationTimerProps {
  isGenerating: boolean;
  lastMessageRole?: "user" | "model";
  lastTiming?: {
    ttft?: number;
    total?: number;
  };
}

/**
 * Isolated generation timer that owns the requestAnimationFrame loop locally
 * so parent workspace trees do not re-render 60 times per second during streaming.
 */
export function GenerationTimer({
  isGenerating,
  lastMessageRole,
  lastTiming,
}: GenerationTimerProps) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!isGenerating) return;

    let rafId = 0;
    const startTime = performance.now();
    let lastUpdate = 0;
    setElapsedMs(0);

    const tick = (now: number) => {
      // Update displayed tenths-of-a-second smoothly without excessive state churn
      if (now - lastUpdate >= 60) {
        setElapsedMs(now - startTime);
        lastUpdate = now;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isGenerating]);

  const displayedTotalMs = isGenerating
    ? elapsedMs
    : lastTiming?.total ?? elapsedMs;

  if (!isGenerating && (displayedTotalMs <= 0 || lastMessageRole !== "model")) {
    return null;
  }

  return (
    <div className="text-[11px] font-mono tabular-nums text-muted-foreground bg-muted/60 border border-border/40 px-2 py-1 rounded flex items-center gap-1.5 h-7 select-none">
      <span
        className={cn(
          "w-1.5 h-1.5 rounded-full shrink-0",
          isGenerating ? "bg-emerald-500 animate-pulse" : "bg-muted-foreground/70"
        )}
      />
      {lastTiming?.ttft ? (
        <>
          <span>TTFT {(lastTiming.ttft / 1000).toFixed(1)}s</span>
          <span aria-hidden="true">·</span>
          <span>{(displayedTotalMs / 1000).toFixed(1)}s total</span>
        </>
      ) : (
        <span>{(displayedTotalMs / 1000).toFixed(1)}s</span>
      )}
    </div>
  );
}
