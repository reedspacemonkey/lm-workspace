import React, { useEffect, useRef, useState } from 'react';
import { Message, ExecutionSpan } from '@/lib/db';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { copyToClipboard } from '@/lib/utils';
import {
  Activity,
  Clock,
  Cpu,
  Zap,
  Terminal,
  Wrench,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  FileCode,
  Layers,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';

interface AgentTraceInspectorProps {
  message: Message | null;
  isOpen: boolean;
  onClose: () => void;
  turnIndex?: number;
}

export const AgentTraceInspector: React.FC<AgentTraceInspectorProps> = ({
  message,
  isOpen,
  onClose,
  turnIndex,
}) => {
  const [activeTab, setActiveTab] = useState<'waterfall' | 'tools' | 'metrics' | 'raw'>('waterfall');
  const [copiedRaw, setCopiedRaw] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const copiedRawTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedSummaryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedRawTimerRef.current) clearTimeout(copiedRawTimerRef.current);
      if (copiedSummaryTimerRef.current) clearTimeout(copiedSummaryTimerRef.current);
    };
  }, []);

  if (!message) return null;

  const timing = message.timing || { ttft: 0, total: 0 };
  const totalMs = Math.max(timing.total || 0, 100);
  const ttftMs = timing.ttft || 0;
  const genMs = Math.max(totalMs - ttftMs, 50);
  const tokenCount = timing.tokens || Math.round(message.content.length / 4);
  const speedTps = genMs > 0 ? ((tokenCount / genMs) * 1000).toFixed(1) : '0.0';
  const modelName = message.modelMetadata?.model || 'gemini-flash-latest';
  const temperature = message.modelMetadata?.temperature ?? 0.7;

  // Build synthesized execution spans if not explicitly stored
  const spans: ExecutionSpan[] = message.timing?.spans && message.timing.spans.length > 0
    ? message.timing.spans
    : (() => {
        const generated: ExecutionSpan[] = [];
        const contextEstMs = Math.min(Math.round(totalMs * 0.05), 45);

        // 1. Context & Prompt Assembly
        generated.push({
          id: 'span-context',
          name: 'Context & Prompt Assembly',
          category: 'context',
          startTimeOffsetMs: 0,
          durationMs: contextEstMs,
          status: 'success',
          details: {
            attachments: message.files?.length || 0,
            hasNotes: (message.notes?.length || 0) > 0,
          },
        });

        // 2. Upstream Prefill & Time to First Token (TTFT)
        generated.push({
          id: 'span-prefill',
          name: 'Model Prefill & TTFT',
          category: 'prefill',
          startTimeOffsetMs: contextEstMs,
          durationMs: Math.max(ttftMs, 10),
          status: 'success',
          details: {
            ttftMs,
            model: modelName,
          },
        });

        // 3. Streaming Generation
        const streamStart = contextEstMs + ttftMs;
        const streamDuration = Math.max(totalMs - streamStart, 50);
        generated.push({
          id: 'span-stream',
          name: 'Token Streaming Generation',
          category: 'stream',
          startTimeOffsetMs: streamStart,
          durationMs: streamDuration,
          status: 'success',
          details: {
            tokens: tokenCount,
            speedTps,
          },
        });

        // 4. Tool Calls (if any)
        if (message.toolCalls && message.toolCalls.length > 0) {
          message.toolCalls.forEach((tool, idx) => {
            const resp = message.toolResponses?.[idx];
            const isError =
              (resp?.exitCode !== undefined && resp.exitCode !== 0) ||
              !!resp?.error ||
              resp?.success === false;
            const preview = resp?.output
              ? String(resp.output).slice(0, 200)
              : resp?.stdout
              ? String(resp.stdout).slice(0, 200)
              : resp?.content
              ? String(resp.content).slice(0, 200)
              : resp?.error
              ? `Error: ${String(resp.error)}`
              : undefined;

            generated.push({
              id: `span-tool-${idx}`,
              name: `Tool: ${tool.name || 'tool_call'}`,
              category: 'tool',
              startTimeOffsetMs: Math.min(streamStart + 40 + idx * 80, totalMs - 20),
              durationMs: resp?.durationMs || 120,
              status: isError ? 'error' : 'success',
              details: {
                args: tool.args,
                exitCode: resp?.exitCode,
                durationMs: resp?.durationMs,
                outputPreview: preview,
              },
            });

            if (resp?.autonomousSelfHeal?.active) {
              generated.push({
                id: `span-reflection-${idx}`,
                name: `Autonomous Self-Healing Reflection (Iter ${resp.autonomousSelfHeal.iteration}/${resp.autonomousSelfHeal.maxIterations})`,
                category: 'reflection',
                startTimeOffsetMs: Math.min(streamStart + 60 + idx * 90, totalMs - 15),
                durationMs: 85,
                status: 'warning',
                details: {
                  instruction: resp.autonomousSelfHeal.instruction,
                  iteration: resp.autonomousSelfHeal.iteration,
                  maxIterations: resp.autonomousSelfHeal.maxIterations,
                },
              });
            }
          });
        }

        return generated;
      })();

  // Construct standard OpenInference / Langfuse compatible trace JSON
  const traceExportData = {
    traceId: `trace-${message.timestamp}-${message.id || 'msg'}`,
    timestamp: new Date(message.timestamp).toISOString(),
    sessionContext: {
      turnIndex: turnIndex ?? 1,
      role: message.role,
    },
    model: {
      name: modelName,
      temperature,
    },
    performance: {
      totalDurationMs: totalMs,
      timeToFirstTokenMs: ttftMs,
      completionTokens: tokenCount,
      estimatedThroughputTokensPerSec: parseFloat(speedTps),
    },
    spans,
    tools: message.toolCalls || [],
  };

  const copyAsJson = async () => {
    const ok = await copyToClipboard(JSON.stringify(traceExportData, null, 2));
    if (!ok) {
      toast.error('Clipboard access denied by browser.');
      return;
    }
    setCopiedRaw(true);
    toast.success('Trace JSON copied to clipboard!');
    if (copiedRawTimerRef.current) clearTimeout(copiedRawTimerRef.current);
    copiedRawTimerRef.current = setTimeout(() => setCopiedRaw(false), 2000);
  };

  const copyAsMarkdown = async () => {
    const md = `### Agent Execution Trace Report
- **Model**: \`${modelName}\` (Temp: ${temperature})
- **Total Latency**: ${(totalMs / 1000).toFixed(2)}s (${totalMs}ms)
- **Time to First Token (TTFT)**: ${(ttftMs / 1000).toFixed(2)}s (${ttftMs}ms)
- **Completion Tokens**: ~${tokenCount} tokens (~${speedTps} tok/s)
- **Tool Invocations**: ${message.toolCalls?.length || 0} calls

#### Execution Spans
${spans
  .map(
    (s) =>
      `- **${s.name}** [${s.category.toUpperCase()}]: ${s.durationMs}ms (Offset: +${s.startTimeOffsetMs}ms, Status: ${s.status || 'ok'})`
  )
  .join('\n')}
`;
    const ok = await copyToClipboard(md);
    if (!ok) {
      toast.error('Clipboard access denied by browser.');
      return;
    }
    setCopiedSummary(true);
    toast.success('Trace markdown summary copied!');
    if (copiedSummaryTimerRef.current) clearTimeout(copiedSummaryTimerRef.current);
    copiedSummaryTimerRef.current = setTimeout(() => setCopiedSummary(false), 2000);
  };

  const getCategoryColor = (category: ExecutionSpan['category']) => {
    switch (category) {
      case 'context':
        return 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/40';
      case 'prefill':
        return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40';
      case 'stream':
        return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40';
      case 'tool':
        return 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/40';
      case 'reflection':
        return 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/40';
      default:
        return 'bg-muted text-muted-foreground border-border';
    }
  };

  const getCategoryBarColor = (category: ExecutionSpan['category']) => {
    switch (category) {
      case 'context':
        return 'bg-blue-500 hover:bg-blue-400';
      case 'prefill':
        return 'bg-amber-500 hover:bg-amber-400';
      case 'stream':
        return 'bg-emerald-500 hover:bg-emerald-400';
      case 'tool':
        return 'bg-purple-500 hover:bg-purple-400';
      case 'reflection':
        return 'bg-rose-500 hover:bg-rose-400';
      default:
        return 'bg-primary';
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl w-full p-0 overflow-hidden bg-background border border-border shadow-lg rounded-2xl flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="p-5 border-b border-border/60 bg-muted/20">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-primary/10 text-primary border border-primary/20">
                <Activity className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold tracking-tight text-foreground flex items-center gap-2">
                  Agent Execution Trace &amp; Waterfall
                  {turnIndex && (
                    <span className="text-xs font-mono tabular-nums text-muted-foreground font-normal">
                      · Turn #{turnIndex}
                    </span>
                  )}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Granular latency decomposition, tool invocations, and token throughput.
                </DialogDescription>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1.5 px-2.5 bg-background/50 hover:bg-background"
                onClick={copyAsMarkdown}
              >
                {copiedSummary ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                Copy Summary
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1.5 px-2.5 bg-background/50 hover:bg-background"
                onClick={copyAsJson}
              >
                {copiedRaw ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <FileCode className="w-3.5 h-3.5" />}
                Export JSON
              </Button>
            </div>
          </div>

          {/* Quick Metrics KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border/50 border border-border/60 rounded-xl bg-background/80 mt-4 overflow-hidden">
            <div className="p-3 flex flex-col">
              <span className="text-[11px] text-muted-foreground font-medium">Total Latency</span>
              <span className="text-sm font-mono tabular-nums font-medium text-foreground mt-0.5 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-primary" />
                {(totalMs / 1000).toFixed(2)}s
              </span>
            </div>
            <div className="p-3 flex flex-col">
              <span className="text-[11px] text-muted-foreground font-medium">Time to First Token</span>
              <span className="text-sm font-mono tabular-nums font-medium text-foreground mt-0.5 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                {ttftMs > 0 ? `${(ttftMs / 1000).toFixed(2)}s` : 'N/A'}
              </span>
            </div>
            <div className="p-3 flex flex-col">
              <span className="text-[11px] text-muted-foreground font-medium">Generation Speed</span>
              <span className="text-sm font-mono tabular-nums font-medium text-foreground mt-0.5 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                {speedTps} tok/s
              </span>
            </div>
            <div className="p-3 flex flex-col min-w-0">
              <span className="text-[11px] text-muted-foreground font-medium">Model Target</span>
              <span className="text-xs font-mono font-medium text-foreground mt-1 truncate" title={modelName}>
                {modelName}
              </span>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1 px-5 border-b border-border/60 bg-muted/10">
          <button
            type="button"
            onClick={() => setActiveTab('waterfall')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'waterfall'
                ? 'border-primary text-foreground font-semibold'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            Waterfall Timeline
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tools')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 tabular-nums ${
              activeTab === 'tools'
                ? 'border-primary text-foreground font-semibold'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            Tool Spans ({message.toolCalls?.length || 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('metrics')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'metrics'
                ? 'border-primary text-foreground font-semibold'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            Metrics &amp; Distribution
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('raw')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'raw'
                ? 'border-primary text-foreground font-semibold'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            OpenInference Raw JSON
          </button>
        </div>

        {/* Tab Content Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'waterfall' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between text-xs text-muted-foreground font-mono tabular-nums">
                <span>0ms (T0)</span>
                <span>{(totalMs / 2).toFixed(0)}ms</span>
                <span>{totalMs}ms (End)</span>
              </div>

              {/* Waterfall chart track */}
              <div className="space-y-3">
                {spans.map((span) => {
                  const leftPct = Math.min(Math.max((span.startTimeOffsetMs / totalMs) * 100, 0), 96);
                  const widthPct = Math.min(Math.max((span.durationMs / totalMs) * 100, 4), 100 - leftPct);

                  return (
                    <div key={span.id} className="p-3 rounded-xl border border-border/50 bg-card/50 space-y-2">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-mono border capitalize font-medium shrink-0 ${getCategoryColor(
                              span.category
                            )}`}
                          >
                            {span.category}
                          </span>
                          <span className="font-medium text-foreground truncate">{span.name}</span>
                          {span.status === 'error' && (
                            <span className="flex items-center gap-0.5 text-[11px] text-rose-600 dark:text-rose-400 font-mono shrink-0">
                              <AlertCircle className="w-3 h-3" /> Error
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 font-mono tabular-nums text-[11px] text-muted-foreground shrink-0">
                          <span>+{span.startTimeOffsetMs}ms</span>
                          <ArrowRight className="w-3 h-3" />
                          <span className="font-semibold text-foreground">{span.durationMs}ms</span>
                        </div>
                      </div>

                      {/* Bar indicator */}
                      <div className="relative h-2 w-full bg-muted/40 rounded-full overflow-hidden">
                        <div
                          className={`absolute top-0 bottom-0 rounded-full transition-all ${getCategoryBarColor(
                            span.category
                          )}`}
                          style={{
                            left: `${leftPct}%`,
                            width: `${widthPct}%`,
                          }}
                        />
                      </div>

                      {/* Details row if present */}
                      {span.details && typeof span.details === 'object' && Object.keys(span.details).length > 0 && (
                        <div className="text-[11px] text-muted-foreground font-mono tabular-nums pt-2 border-t border-border/40 flex flex-wrap gap-x-3 gap-y-1">
                          {Object.entries(span.details).map(([key, val]) => (
                            <span key={key}>
                              <span className="text-muted-foreground/75">{key}:</span>{' '}
                              <span className="text-foreground">{String(val)}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center gap-4 pt-2 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-[2px] bg-blue-500" /> Context Prep
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-[2px] bg-amber-500" /> Model Prefill / TTFT
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-[2px] bg-emerald-500" /> Token Stream
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-[2px] bg-purple-500" /> Tool Calls
                </span>
              </div>
            </div>
          )}

          {activeTab === 'tools' && (
            <div className="space-y-4">
              {!message.toolCalls || message.toolCalls.length === 0 ? (
                <div className="p-8 text-center border border-dashed rounded-xl border-border/60">
                  <Wrench className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
                  <p className="text-xs text-muted-foreground font-medium">No tools were invoked during this generation turn.</p>
                </div>
              ) : (
                message.toolCalls.map((tool, idx) => {
                  const resp = message.toolResponses?.[idx];
                  const isSuccess =
                    (resp?.exitCode === undefined || resp.exitCode === 0) &&
                    !resp?.error &&
                    resp?.success !== false;

                  return (
                    <div
                      key={idx}
                      className="p-4 rounded-xl border border-border/60 bg-card/60 space-y-3 font-mono text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Terminal className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                          <span className="font-semibold text-foreground">{tool.name}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {resp?.durationMs !== undefined && (
                            <span className="text-[11px] text-muted-foreground font-mono tabular-nums">
                              {resp.durationMs}ms
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold font-mono tabular-nums border ${
                              isSuccess
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                            }`}
                          >
                            {isSuccess
                              ? resp?.exitCode !== undefined
                                ? 'Exit 0'
                                : 'Success'
                              : resp?.exitCode !== undefined
                              ? `Exit ${resp.exitCode}`
                              : 'Error'}
                          </span>
                        </div>
                      </div>

                      {/* Tool Args */}
                      <div className="space-y-1">
                        <div className="text-[11px] text-muted-foreground font-sans font-medium">Arguments</div>
                        <pre className="p-2.5 rounded-lg bg-muted/40 text-[11px] overflow-x-auto whitespace-pre-wrap">
                          {JSON.stringify(tool.args, null, 2)}
                        </pre>
                      </div>

                      {/* Tool Output */}
                      {resp && (
                        <div className="space-y-1">
                          <div className="text-[11px] text-muted-foreground font-sans font-medium">Response Payload</div>
                          <pre className="p-2.5 rounded-lg bg-muted/40 text-[11px] overflow-x-auto max-h-48 whitespace-pre-wrap">
                            {resp.output || resp.stdout || resp.content || (resp.error ? `Error: ${resp.error}` : JSON.stringify(resp, null, 2))}
                          </pre>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'metrics' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-border/60 bg-card/60 space-y-2">
                  <div className="text-xs font-semibold text-foreground flex items-center gap-2">
                    <Zap className="w-4 h-4 text-amber-500" /> Latency Breakdown
                  </div>
                  <div className="space-y-2 text-xs font-mono tabular-nums">
                    <div className="flex justify-between py-1 border-b border-border/40">
                      <span className="text-muted-foreground">Time to First Token:</span>
                      <span className="text-foreground">{ttftMs}ms ({(ttftMs / 1000).toFixed(2)}s)</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-border/40">
                      <span className="text-muted-foreground">Streaming Duration:</span>
                      <span className="text-foreground">{genMs}ms ({(genMs / 1000).toFixed(2)}s)</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-border/40">
                      <span className="text-muted-foreground">Total Turn Duration:</span>
                      <span className="text-foreground font-semibold">{totalMs}ms</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-border/60 bg-card/60 space-y-2">
                  <div className="text-xs font-semibold text-foreground flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-emerald-500" /> Token Distribution
                  </div>
                  <div className="space-y-2 text-xs font-mono tabular-nums">
                    <div className="flex justify-between py-1 border-b border-border/40">
                      <span className="text-muted-foreground">Estimated Tokens:</span>
                      <span className="text-foreground">~{tokenCount}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-border/40">
                      <span className="text-muted-foreground">Throughput:</span>
                      <span className="text-foreground font-semibold">{speedTps} tokens/sec</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-border/40">
                      <span className="text-muted-foreground">Characters:</span>
                      <span className="text-foreground">{message.content.length} chars</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Model parameters */}
              <div className="p-4 rounded-xl border border-border/60 bg-card/60 space-y-2">
                <div className="text-xs font-semibold text-foreground flex items-center gap-2">
                  <Layers className="w-4 h-4 text-primary" /> Sampling &amp; Model Configuration
                </div>
                <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums pt-1">
                  <div>
                    <span className="text-muted-foreground text-[11px] font-sans block">Model</span>
                    <span className="text-foreground font-medium">{modelName}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground text-[11px] font-sans block">Temperature</span>
                    <span className="text-foreground font-medium">{temperature}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground text-[11px] font-sans block">Role</span>
                    <span className="text-foreground font-medium capitalize">{message.role}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'raw' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-mono">OpenInference standard trajectory structure</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1.5 px-2 bg-background/50 hover:bg-background"
                  onClick={copyAsJson}
                >
                  {copiedRaw ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  Copy JSON
                </Button>
              </div>
              <pre className="p-4 rounded-xl bg-muted/40 border border-border/50 text-xs font-mono text-foreground overflow-x-auto max-h-[450px] whitespace-pre">
                {JSON.stringify(traceExportData, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
