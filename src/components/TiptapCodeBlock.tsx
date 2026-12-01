import { useState, useEffect, useMemo, useRef } from 'react';
import { NodeViewContent, NodeViewWrapper } from '@tiptap/react';
import { Button } from "@/components/ui/button";
import {
  AlertTriangle,
  Check,
  Copy,
  EyeOff,
  GitPullRequest,
  GripVertical,
  Loader2,
  Play,
  Sparkles,
  Terminal,
  X,
  Zap,
} from "lucide-react";
import {
  buildPythonSelfHealPrompt,
  buildWebArtifactSrcdoc,
  classifyCodeLanguage,
} from "@/lib/codeBlockActions";
import type { PythonExecutionResult } from "@/lib/pythonRunner";
import { copyToClipboard as copyTextToClipboard } from "@/lib/utils";
import { toast } from "sonner";

export const TiptapCodeBlock = (props: any) => {
  const language = (props.node.attrs.language || "").trim();
  const code = props.node.textContent || "";
  const { langLower, isPython, isWebArtifact, isNodeOrShell } = useMemo(
    () => classifyCodeLanguage(language),
    [language]
  );

  const [hasCopied, setHasCopied] = useState(false);
  const [showInlinePreview, setShowInlinePreview] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Python Execution Sandbox State
  const [isExecuting, setIsExecuting] = useState(false);
  const [execStatus, setExecStatus] = useState<string>("");
  const [execResult, setExecResult] = useState<PythonExecutionResult | null>(null);
  const [execDurationMs, setExecDurationMs] = useState<number | null>(null);
  const [isOutputDrawerOpen, setIsOutputDrawerOpen] = useState(false);

  const lineCount = useMemo(() => (code ? code.split('\n').length : 0), [code]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const copyToClipboard = async () => {
    const ok = await copyTextToClipboard(code);
    if (!ok) {
      toast.error("Clipboard access denied by browser.");
      return;
    }
    setHasCopied(true);
    toast.success("Code copied to clipboard");
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setHasCopied(false), 2000);
  };

  const reviewDiff = () => {
    window.dispatchEvent(new CustomEvent('open-diff', {
      detail: { code, language }
    }));
  };

  const runArtifact = () => {
    window.dispatchEvent(new CustomEvent('open-artifact', {
      detail: { code, language }
    }));
  };

  const handleExecutePython = async () => {
    if (isExecuting) return;
    setIsExecuting(true);
    setIsOutputDrawerOpen(true);
    setExecStatus("Initializing Pyodide WASM worker...");
    setExecResult(null);
    const start = performance.now();

    try {
      const { runPythonCode } = await import("@/lib/pythonRunner");
      const result = await runPythonCode(code, (status) => {
        setExecStatus(status);
      });
      const duration = Math.round(performance.now() - start);
      setExecDurationMs(duration);
      setExecResult(result);
      if (result.stderr && !result.stdout) {
        toast.error("Python execution completed with error");
      } else {
        toast.success(`Executed Python in ${duration}ms`);
      }
    } catch (err: any) {
      setExecResult({
        stdout: "",
        stderr: err?.message || String(err),
        result: "",
      });
      toast.error("Python execution failed");
    } finally {
      setIsExecuting(false);
      setExecStatus("");
    }
  };

  const handleSelfHealPrompt = () => {
    if (!execResult?.stderr) return;
    const prompt = buildPythonSelfHealPrompt(code, execResult.stderr);
    window.dispatchEvent(new CustomEvent('inject-prompt', { detail: { prompt } }));
  };

  useEffect(() => {
    if (!showInlinePreview || !iframeRef.current || !isWebArtifact) return;
    iframeRef.current.srcdoc = buildWebArtifactSrcdoc(code, langLower);
  }, [showInlinePreview, code, isWebArtifact, langLower]);

  return (
    <NodeViewWrapper className="relative group/code my-4 border border-border/40 rounded-xl overflow-hidden shadow-xs bg-zinc-950">
      {/* Code Block Top Action Bar */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-900/90 border-b border-border/30 text-xs select-none">
        <div className="flex items-center gap-2">
          <div data-drag-handle className="cursor-grab hover:bg-zinc-800 rounded flex items-center justify-center p-0.5 text-zinc-400 hover:text-zinc-100 transition-colors">
            <GripVertical className="w-3.5 h-3.5" />
          </div>
          <span className="text-[11px] font-mono font-medium text-zinc-300">
            {language || 'text'}
          </span>
          {lineCount > 0 && (
            <span className="text-[11px] font-mono tabular-nums text-zinc-400">
              · {lineCount} {lineCount === 1 ? 'line' : 'lines'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {/* Python Sandbox Runner */}
          {isPython && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isExecuting}
              className="h-6 text-[11px] px-2 gap-1 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              onClick={handleExecutePython}
              title="Execute Python in Pyodide WASM sandbox worker"
            >
              {isExecuting ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin text-emerald-400" />
                  <span>Running...</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3 text-emerald-400 fill-emerald-400/20" />
                  <span>Run</span>
                </>
              )}
            </Button>
          )}

          {/* Web Artifacts Previewer */}
          {isWebArtifact && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 text-[11px] px-2 gap-1 text-amber-400 hover:text-amber-300 hover:bg-amber-500/10 whitespace-nowrap shrink-0 cursor-pointer"
              onClick={runArtifact}
              title="Open artifact in interactive preview panel"
            >
              <Zap className="w-3 h-3 text-amber-400 fill-amber-400/20" />
              <span>Preview</span>
            </Button>
          )}

          {/* Inline Web Widget Toggle */}
          {isWebArtifact && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 text-[11px] px-2 gap-1 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
              onClick={() => setShowInlinePreview(!showInlinePreview)}
              title="Toggle inline live preview"
            >
              {showInlinePreview ? (
                <>
                  <EyeOff className="w-3 h-3" />
                  <span>Hide</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3" />
                  <span>Inline</span>
                </>
              )}
            </Button>
          )}

          {/* Node/Shell Runner via WebContainer */}
          {isNodeOrShell && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 text-[11px] px-2 gap-1 text-sky-400 hover:text-sky-300 hover:bg-sky-500/10 whitespace-nowrap shrink-0 cursor-pointer"
              onClick={runArtifact}
              title="Send to WebContainer Terminal sandbox"
            >
              <Terminal className="w-3 h-3 text-sky-400" />
              <span>Terminal</span>
            </Button>
          )}

          {/* Diff & Patch Review Modal Trigger */}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 text-[11px] px-2 gap-1 text-zinc-300 hover:text-white hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
            onClick={reviewDiff}
            title="Review diff and compare changes against active workspace draft"
          >
            <GitPullRequest className="w-3 h-3 text-primary" />
            <span>Diff</span>
          </Button>

          {/* Copy Code Button with Checkmark */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-zinc-300 hover:text-white hover:bg-zinc-800 shrink-0 cursor-pointer"
            onClick={copyToClipboard}
            title="Copy code to clipboard"
            aria-label="Copy code to clipboard"
          >
            {hasCopied ? (
              <Check className="w-3 h-3 text-emerald-400" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
          </Button>
        </div>
      </div>

      {/* Code Text Content */}
      <pre className="p-4 bg-zinc-950 overflow-x-auto text-[13px] font-mono leading-relaxed select-text text-zinc-100">
        <code className={language ? `language-${language}` : ''}>
          <NodeViewContent />
        </code>
      </pre>

      {/* Inline Web Widget Drawer */}
      {showInlinePreview && isWebArtifact && (
        <div className="border-t border-border/40 bg-background flex flex-col p-3 space-y-2 animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Executing Live Widget Sandbox
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowInlinePreview(false)}
              className="h-5 text-[11px] px-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Close
            </Button>
          </div>
          <div className="w-full h-[300px] border border-border/60 rounded-lg overflow-hidden bg-white">
            <iframe
              ref={iframeRef}
              className="w-full h-full border-0 bg-white"
              sandbox="allow-scripts allow-forms allow-popups allow-modals"
              title="Inline Code Widget Preview"
            />
          </div>
        </div>
      )}

      {/* Inline Python Execution Console Drawer */}
      {isPython && isOutputDrawerOpen && (
        <div className="border-t border-border/40 bg-zinc-900/95 flex flex-col p-3 space-y-2 animate-in fade-in slide-in-from-top-1 duration-150">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
            <div className="flex items-center gap-2">
              {isExecuting ? (
                <Loader2 className="w-3 h-3 animate-spin text-amber-400 shrink-0" />
              ) : (
                <span
                  className={`w-2 h-2 rounded-full ${
                    execResult?.stderr && !execResult.stdout
                      ? "bg-rose-500"
                      : "bg-emerald-500"
                  }`}
                />
              )}
              <span className="text-[11px] font-medium font-mono text-zinc-200">
                Pyodide Python WASM Console
              </span>
              {execDurationMs !== null && !isExecuting && (
                <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                  · {execDurationMs}ms
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {execResult?.stderr && !isExecuting && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-5 text-[11px] px-2 text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer flex items-center gap-1 font-semibold whitespace-nowrap"
                  onClick={handleSelfHealPrompt}
                  title="Dispatch diagnostic reflection prompt to AI chat"
                >
                  <AlertTriangle className="w-2.5 h-2.5" />
                  <span>Self-Heal</span>
                </Button>
              )}
              {execResult && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-5 px-1.5 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                  onClick={async () => {
                    const text = [execResult.stdout, execResult.stderr, execResult.result].filter(Boolean).join('\n');
                    const ok = await copyTextToClipboard(text);
                    if (ok) {
                      toast.success("Console output copied");
                    } else {
                      toast.error("Clipboard access denied by browser.");
                    }
                  }}
                  title="Copy console output"
                  aria-label="Copy console output"
                >
                  <Copy className="w-2.5 h-2.5" />
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-5 px-1.5 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                onClick={() => setIsOutputDrawerOpen(false)}
                title="Close console output"
                aria-label="Close console output"
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          </div>

          <div className="font-mono text-xs leading-relaxed max-h-[220px] overflow-y-auto select-text p-1">
            {isExecuting ? (
              <div className="flex items-center gap-2 text-amber-400/90 py-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="text-[11px] italic">{execStatus || "Executing code..."}</span>
              </div>
            ) : execResult ? (
              <div className="space-y-1.5">
                {execResult.stdout && (
                  <pre className="text-emerald-400 whitespace-pre-wrap">{execResult.stdout}</pre>
                )}
                {execResult.result && !execResult.stdout && (
                  <pre className="text-zinc-200 whitespace-pre-wrap">{execResult.result}</pre>
                )}
                {execResult.stderr && (
                  <pre className="text-rose-400 whitespace-pre-wrap bg-rose-950/20 p-2 rounded-lg border border-rose-900/30">
                    {execResult.stderr}
                  </pre>
                )}
                {!execResult.stdout && !execResult.stderr && !execResult.result && (
                  <span className="text-zinc-400 italic text-[11px]">
                    Process finished with exit code 0 (no standard output produced).
                  </span>
                )}
              </div>
            ) : (
              <span className="text-zinc-400 text-[11px]">No output.</span>
            )}
          </div>
        </div>
      )}
    </NodeViewWrapper>
  );
};
