import React, { memo, useMemo } from "react";
import { Code2, Sigma, FileText, Terminal, ArrowUpRight } from "lucide-react";
import { BenchmarkingIcon } from "@/components/CustomIcons";
import { cn } from "@/lib/utils";
import { pickWelcomeHeading, type WelcomeGreetingStyle } from "@/lib/workspaceHelpers";

interface WorkspaceWelcomeSurfaceProps {
  isBenchmarking: boolean;
  simpleMode?: boolean;
  hideStarters?: boolean;
  welcomeSeed?: number;
  greetingStyle?: WelcomeGreetingStyle;
  displayName?: string;
  activeProjectName?: string;
  activeModelName: string;
  indexedChunkCount: number;
  onSelectStarter: (prompt: string) => void;
  composerSlot: React.ReactNode;
}

const STARTER_PROMPTS = [
  {
    id: "arch",
    title: "System Architecture Review",
    subtitle: "Audit interfaces, bottlenecks & TypeScript types",
    icon: Code2,
    prompt:
      "Review this TypeScript module design for concurrency edge cases, memory retention, and clean modular boundaries. Propose concrete refactored signatures:",
  },
  {
    id: "python",
    title: "Python Sandbox Computation",
    subtitle: "Run quantitative analysis in Pyodide WASM",
    icon: Terminal,
    prompt:
      "Write a self-contained Python script using standard library or NumPy-style math to simulate and summarize convergence rates, then explain the output:",
  },
  {
    id: "math",
    title: "Formal Proof & Derivation",
    subtitle: "Step-by-step LaTeX verification",
    icon: Sigma,
    prompt:
      "Derive the closed-form solution step by step using clear LaTeX equations, stating all boundary assumptions and checking edge cases:",
  },
  {
    id: "synth",
    title: "Technical Brief Synthesis",
    subtitle: "Structure dense notes into an executive spec",
    icon: FileText,
    prompt:
      "Distill the following engineering notes into a structured specification with goals, non-goals, tradeoffs, and concrete verification criteria:",
  },
];

export const WorkspaceWelcomeSurface: React.FC<WorkspaceWelcomeSurfaceProps> = memo(({
  isBenchmarking,
  simpleMode = false,
  hideStarters = false,
  welcomeSeed = 0,
  greetingStyle = "playful",
  displayName,
  activeProjectName,
  activeModelName,
  indexedChunkCount,
  onSelectStarter,
  composerSlot,
}) => {
  const heading = useMemo(
    () =>
      isBenchmarking
        ? "Multi-Model Benchmarking Lab"
        : pickWelcomeHeading({
            seed: welcomeSeed,
            style: greetingStyle,
            displayName,
          }),
    [isBenchmarking, welcomeSeed, greetingStyle, displayName]
  );

  return (
    <div className="flex-1 flex flex-col items-center justify-start pt-[clamp(2.25rem,9vh,5rem)] pb-14 px-4 sm:px-6 w-full max-w-3xl mx-auto select-none">
      <div className="w-full flex flex-col items-center text-center space-y-2.5 mb-6 animate-in fade-in duration-200">
        {isBenchmarking && (
          <BenchmarkingIcon className="w-7 h-7 text-primary fill-current mb-1" />
        )}

        {heading && (
          <h1 className="text-2xl sm:text-[30px] font-semibold font-sans tracking-tight text-foreground text-balance">
            {heading}
          </h1>
        )}

        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-muted-foreground font-sans">
          <span>{activeProjectName || "Global Workspace"}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[11px] text-foreground/80">
            {activeModelName}
          </span>
          {!isBenchmarking && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[11px]">
                {indexedChunkCount} indexed RAG chunks
              </span>
            </>
          )}
        </div>
      </div>

      <div className="w-full text-left">{composerSlot}</div>

      {!isBenchmarking && !simpleMode && !hideStarters && (
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-5">
          {STARTER_PROMPTS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectStarter(item.prompt)}
                className={cn(
                  "group text-left p-3.5 rounded-xl border border-border/50 bg-card/50 hover:bg-muted/40 hover:border-border transition-all cursor-pointer",
                  "flex items-start gap-3 focus-visible:outline-none focus-visible:border-primary/50"
                )}
              >
                <Icon className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground truncate">
                      {item.title}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground/50 group-hover:text-primary transition-colors shrink-0" />
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-snug line-clamp-1">
                    {item.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});
WorkspaceWelcomeSurface.displayName = "WorkspaceWelcomeSurface";
