import React, { useMemo } from "react";
import {
  Clock,
  Copy,
  FileDown,
  FileText,
  Flame,
  Info,
  LineChart,
  Maximize2,
  MessageSquare,
  MoreHorizontal,
  Terminal,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { BenchmarkingIcon } from "@/components/CustomIcons";
import { FastMarkdownView } from "@/components/FastMarkdownView";
import { getModelDisplayName, getModelDocUrl } from "@/constants/models";
import type { GenerationParams } from "@/lib/db";
import { triggerBlobDownload } from "@/lib/workspaceArchive";
import { buildBenchmarkCsv, computeBenchmarkMetrics } from "@/lib/workspaceHelpers";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export interface BenchmarkCompetitor {
  id: string;
  params: GenerationParams;
}

export interface BenchmarkResultEntry {
  content: string;
  timing?: {
    ttft: number;
    total: number;
    tokens?: number;
  };
}

interface BenchmarkLabViewProps {
  competitors: BenchmarkCompetitor[];
  results: Record<string, BenchmarkResultEntry>;
  isGenerating: boolean;
  onExpandOutput: (title: string, output: string) => void;
  onBranchToChat: (modelId: string, output: string) => void;
  onCopyOutput: (content: string) => void;
}

export const BenchmarkLabView: React.FC<BenchmarkLabViewProps> = ({
  competitors,
  results,
  isGenerating,
  onExpandOutput,
  onBranchToChat,
  onCopyOutput,
}) => {
  const analysis = useMemo(() => {
    const validComps = competitors.filter((c) => Boolean(results[c.id]));
    const summary = computeBenchmarkMetrics(
      competitors,
      results,
      (modelId) => getModelDisplayName(modelId)
    );
    return {
      validComps,
      ...summary,
    };
  }, [competitors, results]);

  const handleExportCsv = () => {
    const csv = buildBenchmarkCsv(analysis.metrics);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    triggerBlobDownload(blob, `benchmark_results_${new Date().toISOString().split("T")[0]}.csv`);
    toast.success("Exported benchmark report as CSV.");
  };

  const handleExportMarkdown = () => {
    let report = `# Benchmark Evaluation Report\n`;
    report += `Generated on: ${new Date().toLocaleString()}\n\n`;
    report += `| Competitor | Model Name | Thinking Mode | Latency (TTFT) | Speed (TPS) | Total Size |\n`;
    report += `|:---|:---|:---|:---|:---|:---|\n`;

    analysis.metrics.forEach((m, idx) => {
      const tags: string[] = [];
      if (m.id === analysis.fastestCompId) tags.push("Fastest TTFT");
      if (m.id === analysis.highestTpsCompId) tags.push("Highest Throughput");
      const tagStr = tags.length > 0 ? ` (${tags.join(", ")})` : "";
      report += `| Competitor ${idx + 1}${tagStr} | ${m.modelName} | ${m.thinking} | ${m.ttft.toFixed(2)}s | ${m.tps.toFixed(1)} tok/s | ${Math.round(m.tokens)} tokens |\n`;
    });

    report += `\n\n### Raw Competitor Outputs\n\n`;
    analysis.validComps.forEach((comp, idx) => {
      const modelName = getModelDisplayName(comp.params.model);
      report += `#### Competitor ${idx + 1}: ${modelName}\n`;
      report += `*Thinking parameter: ${comp.params.thinking || "none"}*\n\n`;
      report += `${results[comp.id]?.content || ""}\n\n---\n\n`;
    });

    const blob = new Blob([report], { type: "text/markdown;charset=utf-8;" });
    triggerBlobDownload(blob, `benchmark_report_${new Date().toISOString().split("T")[0]}.md`);
    toast.success("Exported benchmark report as Markdown.");
  };

  return (
    <div className="space-y-8 mt-8">
      {/* Output Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {competitors.map((comp) => {
          const result = results[comp.id];
          const metric = analysis.byId[comp.id];
          if (!result || !metric) return null;
          const tps = metric.tps.toFixed(1);
          const ttft = metric.ttft.toFixed(2);
          const modelName = metric.modelName;

          return (
            <div
              key={comp.id}
              className="flex flex-col gap-2 bg-muted/25 border border-border/60 rounded-xl p-4 relative group/bench"
            >
              <div className="flex items-center justify-between border-b border-border/50 pb-2.5 mb-1">
                <div className="flex flex-col min-w-0 pr-2">
                  <span className="text-sm font-semibold font-sans text-foreground truncate flex items-center gap-2">
                    <span className="truncate">{modelName}</span>
                    <a
                      href={getModelDocUrl(comp.params.model)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-muted-foreground hover:text-primary transition-colors shrink-0"
                      title="View model documentation"
                      aria-label={`View model documentation for ${modelName}`}
                    >
                      <Info className="w-3.5 h-3.5" />
                    </a>
                  </span>
                  <span className="text-[11px] font-mono text-muted-foreground mt-0.5 truncate">
                    {comp.params.thinking !== "none"
                      ? `Thinking: ${comp.params.thinking}`
                      : "Standard mode"}
                  </span>
                </div>

                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <button
                        type="button"
                        aria-label={`Options for ${modelName}`}
                        className="inline-flex items-center justify-center outline-none transition-colors hover:bg-muted hover:text-foreground h-7 w-7 rounded-md cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    }
                  />
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={() => onExpandOutput(modelName, result.content)}
                    >
                      <Maximize2 className="w-4 h-4 mr-2" /> Expand Output
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        onBranchToChat(comp.params.model, result.content)
                      }
                    >
                      <MessageSquare className="w-4 h-4 mr-2" /> Branch to Chat
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              <div className="prose prose-sm dark:prose-invert max-w-none text-xs [&>*:last-child]:mb-0 max-h-[300px] overflow-hidden relative flex-1">
                {result.content ? (
                  <FastMarkdownView content={result.content} />
                ) : (
                  <div className="flex items-center gap-1.5 h-6 text-xs text-muted-foreground font-mono">
                    Streaming response...
                  </div>
                )}
                {result.content && (
                  <div className="sticky bottom-0 left-0 w-full h-10 bg-gradient-to-t from-background/85 to-transparent pointer-events-none" />
                )}
              </div>

              {result.content && !isGenerating && (
                <div className="mt-auto -mx-4 -mb-4 px-3.5 py-2 bg-background/90 border-t border-border/50 rounded-b-xl flex justify-between items-center text-[11px] font-mono tabular-nums text-muted-foreground">
                  <div className="flex items-center gap-2.5">
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            className="flex items-center gap-1 cursor-default border-b border-dashed border-muted-foreground/30 hover:border-muted-foreground/60"
                          >
                            <Clock className="w-3 h-3" /> {metric.totalTime.toFixed(2)}s
                          </button>
                        }
                      />
                      <TooltipContent className="flex flex-col gap-1.5 text-xs font-mono tabular-nums p-3 bg-card border shadow-md rounded-xl text-card-foreground">
                        <div className="flex justify-between gap-4">
                          <span>TTFT:</span>
                          <span>{ttft}s</span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span>Total time:</span>
                          <span>{metric.totalTime.toFixed(2)}s</span>
                        </div>
                        <div className="flex justify-between gap-4 border-t border-border pt-1 mt-1">
                          <span>Tokens:</span>
                          <span>
                            {result.timing?.tokens
                              ? result.timing.tokens
                              : `~${Math.round(metric.tokens)}`}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span>Speed:</span>
                          <span>{tps} tok/s</span>
                        </div>
                      </TooltipContent>
                    </Tooltip>
                    <span className="flex items-center gap-1">
                      <LineChart className="w-3 h-3" /> {tps} tok/s
                    </span>
                    <span className="flex items-center gap-1">
                      <Terminal className="w-3 h-3" />{" "}
                      {result.timing?.tokens
                        ? result.timing.tokens
                        : `~${Math.round(metric.tokens)}`}
                    </span>
                  </div>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          aria-label={`Copy ${modelName} output`}
                          className="h-6 w-6 shrink-0 inline-flex items-center justify-center rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                          onClick={() => onCopyOutput(result.content)}
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      }
                    />
                    <TooltipContent>Copy output</TooltipContent>
                  </Tooltip>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Performance Comparison Matrix */}
      {analysis.validComps.length > 0 && (
        <div className="flex flex-col gap-5 bg-card/60 border border-border/60 rounded-xl p-5 select-none font-sans">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-3.5 border-b border-border/50 gap-3">
            <div className="flex items-center gap-2.5">
              <BenchmarkingIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="flex flex-col">
                <h3 className="text-sm font-semibold text-foreground tracking-tight">
                  Performance Comparison Matrix
                </h3>
                <span className="text-xs text-muted-foreground">
                  Latency (TTFT) and decoding throughput across active competitors
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs px-3 cursor-pointer"
                onClick={handleExportCsv}
              >
                <FileDown className="w-3.5 h-3.5 mr-1.5 shrink-0" /> Export CSV
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs px-3 cursor-pointer"
                onClick={handleExportMarkdown}
              >
                <FileText className="w-3.5 h-3.5 mr-1.5 shrink-0" /> Export Markdown
              </Button>
            </div>
          </div>

          {/* Inline SVG Throughput vs Latency Strip */}
          {analysis.metrics.length > 1 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-4 border-b border-border/40 md:divide-x md:divide-border/40">
              <div className="space-y-2 md:pr-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                  <span>Throughput (tokens/sec)</span>
                  <span className="font-mono tabular-nums">Higher is faster</span>
                </div>
                <svg
                  viewBox={`0 0 320 ${analysis.metrics.length * 26 + 4}`}
                  className="w-full h-auto overflow-visible"
                  role="img"
                  aria-label="Throughput comparison chart"
                >
                  {analysis.metrics.map((m, idx) => {
                    const pct =
                      analysis.maxTps > 0 ? Math.max(0.05, m.tps / analysis.maxTps) : 0.05;
                    const barW = Math.round(pct * 195);
                    const y = idx * 26 + 4;
                    const isBest = m.id === analysis.highestTpsCompId;
                    return (
                      <g key={m.id} transform={`translate(0, ${y})`}>
                        <text
                          x="0"
                          y="13"
                          className="fill-muted-foreground text-[11px] font-sans"
                        >
                          {`C${idx + 1} · ${m.modelName.slice(0, 14)}`}
                        </text>
                        <rect
                          x="110"
                          y="3"
                          width={barW}
                          height="12"
                          rx="2"
                          className={isBest ? "fill-emerald-500" : "fill-primary/50"}
                        />
                        <text
                          x={115 + barW}
                          y="13"
                          className="fill-foreground text-[11px] font-mono [font-variant-numeric:tabular-nums]"
                        >
                          {m.tps.toFixed(1)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="space-y-2 md:pl-6">
                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                  <span>Time to First Token (sec)</span>
                  <span className="font-mono tabular-nums">Lower is faster</span>
                </div>
                <svg
                  viewBox={`0 0 320 ${analysis.metrics.length * 26 + 4}`}
                  className="w-full h-auto overflow-visible"
                  role="img"
                  aria-label="Time to first token comparison chart"
                >
                  {analysis.metrics.map((m, idx) => {
                    const pct =
                      analysis.maxTtft > 0 ? Math.max(0.05, m.ttft / analysis.maxTtft) : 0.05;
                    const barW = Math.round(pct * 195);
                    const y = idx * 26 + 4;
                    const isBest = m.id === analysis.fastestCompId;
                    return (
                      <g key={m.id} transform={`translate(0, ${y})`}>
                        <text
                          x="0"
                          y="13"
                          className="fill-muted-foreground text-[11px] font-sans"
                        >
                          {`C${idx + 1} · ${m.modelName.slice(0, 14)}`}
                        </text>
                        <rect
                          x="110"
                          y="3"
                          width={barW}
                          height="12"
                          rx="2"
                          className={isBest ? "fill-amber-500" : "fill-muted-foreground/40"}
                        />
                        <text
                          x={115 + barW}
                          y="13"
                          className="fill-foreground text-[11px] font-mono [font-variant-numeric:tabular-nums]"
                        >
                          {`${m.ttft.toFixed(2)}s`}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-sans min-w-[640px]">
              <thead>
                <tr className="border-b border-border/50 text-[11px] font-semibold text-muted-foreground">
                  <th className="py-2 px-3">Competitor</th>
                  <th className="py-2 px-3">Latency (TTFT)</th>
                  <th className="py-2 px-3">Avg Speed (TPS)</th>
                  <th className="py-2 px-3">Response Size</th>
                  <th className="py-2 px-3">Relative Throughput</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {analysis.metrics.map((m, idx) => {
                  const isFastest = m.id === analysis.fastestCompId;
                  const isHighestTps = m.id === analysis.highestTpsCompId;
                  const barPct =
                    analysis.maxTps > 0
                      ? Math.min(Math.round((m.tps / analysis.maxTps) * 100), 100)
                      : 0;

                  return (
                    <tr
                      key={m.id}
                      className="hover:bg-muted/15 transition-colors"
                    >
                      <td className="py-3 px-3">
                        <div className="flex flex-col">
                          <span className="font-semibold text-foreground flex items-center gap-1.5">
                            Competitor {idx + 1}
                            <span className="text-[11px] font-normal text-muted-foreground">
                              · {m.modelName}
                            </span>
                          </span>
                          <span className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                            {m.thinking !== "none"
                              ? `Thinking: ${m.thinking}`
                              : "Standard"}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span className="text-xs font-semibold">
                            {m.ttft.toFixed(2)}s
                          </span>
                          {isFastest && (
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 text-[11px] font-sans font-semibold shrink-0">
                              <Zap className="w-3 h-3" /> Fastest
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span className="text-xs font-semibold">
                            {m.tps.toFixed(1)} tok/s
                          </span>
                          {isHighestTps && (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-[11px] font-sans font-semibold shrink-0">
                              <Flame className="w-3 h-3" /> Leader
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-xs text-muted-foreground">
                        {Math.round(m.tokens)} tok · {m.totalTime.toFixed(1)}s
                      </td>
                      <td className="py-3 px-3 w-[200px]">
                        <div className="space-y-1">
                          <div className="w-full bg-muted/40 h-1.5 rounded-sm overflow-hidden flex">
                            <div
                              className={cn(
                                "h-full rounded-sm transition-all duration-500",
                                isHighestTps ? "bg-emerald-500" : "bg-primary/60"
                              )}
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                          <div className="flex justify-between items-center text-[11px] text-muted-foreground font-mono tabular-nums">
                            <span>0</span>
                            <span>{barPct}%</span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
