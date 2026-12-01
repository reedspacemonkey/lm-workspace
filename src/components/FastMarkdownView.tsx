import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  AlertTriangle,
  Check,
  Copy,
  EyeOff,
  GitPullRequest,
  Loader2,
  Play,
  Terminal,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  buildPythonSelfHealPrompt,
  buildWebArtifactSrcdoc,
  classifyCodeLanguage,
} from "@/lib/codeBlockActions";
import { sanitizeMarkdownHref, sanitizeMarkdownImageSrc } from "@/lib/serverSecurity";
import type { PythonExecutionResult } from "@/lib/pythonRunner";
import { cn, copyToClipboard as copyTextToClipboard } from "@/lib/utils";
import { toast } from "sonner";

interface FastMarkdownViewProps {
  content: string;
  onChange?: (newContent: string) => void;
  className?: string;
}

export interface MarkdownBlockData {
  key: string;
  raw: string;
  startLine: number;
  hasUnclosedFence: boolean;
  isMathBlock: boolean;
  isTableBlock: boolean;
}

// Lazy KaTeX loader so non-math chats never parse or bundle math-vendor CSS/JS
let katexModulePromise: Promise<typeof import("katex")["default"]> | null = null;
function loadKatex() {
  if (!katexModulePromise) {
    katexModulePromise = Promise.all([
      import("katex"),
      import("katex/dist/katex.min.css"),
    ]).then(([mod]) => mod.default);
  }
  return katexModulePromise;
}

// Lazy rehype-highlight loader so text-only chats avoid loading syntax-vendor (~180KB) upfront
type RehypePlugin = any;
let cachedRehypeHighlight: RehypePlugin | null = null;
let rehypeHighlightPromise: Promise<RehypePlugin> | null = null;
function loadRehypeHighlight(): Promise<RehypePlugin> {
  if (cachedRehypeHighlight) return Promise.resolve(cachedRehypeHighlight);
  if (!rehypeHighlightPromise) {
    rehypeHighlightPromise = import("rehype-highlight").then((mod) => {
      cachedRehypeHighlight = mod.default;
      return cachedRehypeHighlight;
    });
  }
  return rehypeHighlightPromise;
}

const LazyMathRenderer = memo(
  ({ math, displayMode }: { math: string; displayMode: boolean }) => {
    const [html, setHtml] = useState<string | null>(null);

    useEffect(() => {
      let cancelled = false;
      loadKatex()
        .then((katex) => {
          if (cancelled) return;
          try {
            const rendered = katex.renderToString(math.trim(), {
              displayMode,
              throwOnError: false,
              trust: false,
              maxExpand: 1000,
            });
            setHtml(rendered);
          } catch {
            setHtml(null);
          }
        })
        .catch(() => {
          if (!cancelled) setHtml(null);
        });
      return () => {
        cancelled = true;
      };
    }, [math, displayMode]);

    if (html) {
      return displayMode ? (
        <div
          className="my-3 overflow-x-auto py-1 text-center"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <span
          className="inline-block align-middle mx-0.5"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }

    return displayMode ? (
      <pre className="my-2 p-2.5 rounded-lg bg-muted/40 border border-border/40 font-mono text-xs overflow-x-auto">
        {`$$\n${math}\n$$`}
      </pre>
    ) : (
      <code className="font-mono text-xs bg-muted/50 px-1 py-0.5 rounded">
        ${math}$
      </code>
    );
  }
);
LazyMathRenderer.displayName = "LazyMathRenderer";

const SafeMarkdownLink = ({
  href,
  children,
}: {
  href?: string;
  children?: React.ReactNode;
}) => {
  const safeHref = sanitizeMarkdownHref(href);
  if (!safeHref) {
    return (
      <span className="text-muted-foreground underline decoration-dotted underline-offset-2">
        {children}
      </span>
    );
  }
  return (
    <a
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary underline underline-offset-2 hover:opacity-80"
    >
      {children}
    </a>
  );
};

const SafeMarkdownImage = memo(
  ({
    src,
    alt,
    className,
    ...props
  }: React.ComponentProps<"img">) => {
    const safeSrc = sanitizeMarkdownImageSrc(src);
    if (!safeSrc) {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground bg-muted/40 border border-border/40 px-2 py-1 rounded">
          <AlertTriangle className="size-3 text-amber-500" />
          <span>[Blocked image]</span>
        </span>
      );
    }
    return (
      <img
        src={safeSrc}
        alt={alt || "Image"}
        loading="lazy"
        decoding="async"
        className={cn(
          "max-w-full h-auto rounded-lg border border-border/40 shadow-xs my-2 object-contain",
          className
        )}
        {...props}
      />
    );
  }
);
SafeMarkdownImage.displayName = "SafeMarkdownImage";

const CodeBlockCard = memo(
  ({ language, code }: { language: string; code: string }) => {
    const { langLower, isPython, isWebArtifact, isNodeOrShell } = useMemo(
      () => classifyCodeLanguage(language),
      [language]
    );

    const [hasCopied, setHasCopied] = useState(false);
    const [showInlinePreview, setShowInlinePreview] = useState(false);
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const [isExecuting, setIsExecuting] = useState(false);
    const [execStatus, setExecStatus] = useState("");
    const [execResult, setExecResult] = useState<PythonExecutionResult | null>(null);
    const [execDurationMs, setExecDurationMs] = useState<number | null>(null);
    const [isOutputDrawerOpen, setIsOutputDrawerOpen] = useState(false);

    const lineCount = useMemo(() => (code ? code.split("\n").length : 0), [code]);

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
      window.dispatchEvent(new CustomEvent("open-diff", { detail: { code, language } }));
    };

    const runArtifact = () => {
      window.dispatchEvent(new CustomEvent("open-artifact", { detail: { code, language } }));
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
        const result = await runPythonCode(code, (status) => setExecStatus(status));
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
      window.dispatchEvent(new CustomEvent("inject-prompt", { detail: { prompt } }));
    };

    useEffect(() => {
      if (!showInlinePreview || !iframeRef.current || !isWebArtifact) return;
      iframeRef.current.srcdoc = buildWebArtifactSrcdoc(code, langLower);
    }, [showInlinePreview, code, isWebArtifact, langLower]);

    return (
      <div className="relative group/code my-3 border border-border/50 rounded-xl overflow-hidden bg-zinc-950 not-prose">
        <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-900/90 border-b border-zinc-800 text-xs select-none">
          <div className="flex items-center gap-2 text-zinc-400">
            <span className="text-[11px] font-mono font-medium text-zinc-300">
              {language || "text"}
            </span>
            {lineCount > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                · {lineCount} {lineCount === 1 ? "line" : "lines"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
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

            {isWebArtifact && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 text-[11px] px-2 gap-1 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                onClick={() => setShowInlinePreview((prev) => !prev)}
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

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 text-[11px] px-2 gap-1 text-zinc-300 hover:text-white hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
              onClick={reviewDiff}
              title="Review diff against active workspace draft"
            >
              <GitPullRequest className="w-3 h-3 text-zinc-300" />
              <span>Diff</span>
            </Button>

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

        <pre className="p-3.5 bg-zinc-950 overflow-x-auto text-[13px] font-mono leading-relaxed select-text text-zinc-100 m-0">
          <code className={language ? `hljs language-${language}` : "hljs"}>{code}</code>
        </pre>

        {showInlinePreview && isWebArtifact && (
          <div className="border-t border-zinc-800 bg-background flex flex-col p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-emerald-500">
                Live Widget Sandbox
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

        {isPython && isOutputDrawerOpen && (
          <div className="border-t border-zinc-800 bg-zinc-900/95 flex flex-col p-3 space-y-2">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
              <div className="flex items-center gap-2">
                {isExecuting ? (
                  <Loader2 className="w-3 h-3 animate-spin text-amber-400 shrink-0" />
                ) : (
                  <span
                    className={cn(
                      "w-2 h-2 rounded-full",
                      execResult?.stderr && !execResult.stdout
                        ? "bg-rose-500"
                        : "bg-emerald-500"
                    )}
                  />
                )}
                <span className="text-[11px] font-semibold font-mono text-zinc-200">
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
                  >
                    <AlertTriangle className="w-2.5 h-2.5" />
                    <span>Self-Heal</span>
                  </Button>
                )}
                {execResult && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-5 w-5 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                    onClick={async () => {
                      const text = [execResult.stdout, execResult.stderr, execResult.result]
                        .filter(Boolean)
                        .join("\n");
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
                  size="icon"
                  className="h-5 w-5 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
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
                    <span className="text-zinc-500 italic text-[11px]">
                      Process finished with exit code 0 (no standard output produced).
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-zinc-500 text-[11px]">No output.</span>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
);
CodeBlockCard.displayName = "CodeBlockCard";

function isTableRowLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.includes("|", 1);
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?(\s*:?-{3,}:?\s*\|)+\s*$/.test(trimmed);
}

/**
 * Line-by-line block splitter that respects fenced code blocks, $$ math blocks,
 * and GFM tables so streaming tokens at the tail never cause settled blocks to re-parse.
 */
export function splitMarkdownIntoBlocks(markdown: string): MarkdownBlockData[] {
  if (!markdown) return [];
  const lines = markdown.split("\n");
  const blocks: MarkdownBlockData[] = [];

  let currentLines: string[] = [];
  let blockStartLine = 0;
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;
  let inMathBlock = false;
  let inTableBlock = false;

  const flushBlock = (unclosedFence = false) => {
    if (currentLines.length === 0) return;
    const raw = currentLines.join("\n");
    if (raw.trim().length > 0) {
      blocks.push({
        key: `${blockStartLine}-${blocks.length}`,
        raw,
        startLine: blockStartLine,
        hasUnclosedFence: unclosedFence,
        isMathBlock: raw.trim().startsWith("$$") && raw.trim().endsWith("$$") && raw.trim().length > 4,
        isTableBlock:
          !unclosedFence &&
          currentLines.length >= 2 &&
          isTableRowLine(currentLines[0]) &&
          isTableSeparatorLine(currentLines[1]),
      });
    }
    currentLines = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (inFence) {
      currentLines.push(line);
      const closeMatch = trimmed.match(/^(`{3,}|~{3,})\s*$/);
      if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLen) {
        inFence = false;
        fenceChar = "";
        fenceLen = 0;
        flushBlock(false);
        blockStartLine = i + 1;
      }
      continue;
    }

    if (inMathBlock) {
      currentLines.push(line);
      if (trimmed === "$$" || trimmed.endsWith("$$")) {
        inMathBlock = false;
        flushBlock(false);
        blockStartLine = i + 1;
      }
      continue;
    }

    const fenceOpen = line.match(/^\s{0,3}(`{3,}|~{3,})([^`]*)$/);
    if (fenceOpen) {
      flushBlock(false);
      blockStartLine = i;
      inFence = true;
      fenceChar = fenceOpen[1][0];
      fenceLen = fenceOpen[1].length;
      currentLines.push(line);
      continue;
    }

    if (trimmed === "$$" || (trimmed.startsWith("$$") && !trimmed.endsWith("$$"))) {
      flushBlock(false);
      blockStartLine = i;
      inMathBlock = true;
      currentLines.push(line);
      continue;
    }

    if (inTableBlock) {
      if (isTableRowLine(line)) {
        currentLines.push(line);
        continue;
      }
      inTableBlock = false;
      flushBlock(false);
      blockStartLine = i;
    }

    if (
      currentLines.length === 0 &&
      i + 1 < lines.length &&
      isTableRowLine(line) &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      blockStartLine = i;
      inTableBlock = true;
      currentLines.push(line);
      continue;
    }

    if (trimmed === "") {
      flushBlock(false);
      blockStartLine = i + 1;
    } else {
      if (currentLines.length === 0) {
        blockStartLine = i;
      }
      currentLines.push(line);
    }
  }

  flushBlock(inFence);
  return blocks;
}

function parseTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

const GfmTableBlock = memo(({ raw }: { raw: string }) => {
  const parsed = useMemo(() => {
    const lines = raw.split("\n").filter((l) => l.trim().length > 0);
    if (lines.length < 2) return null;
    return {
      headers: parseTableCells(lines[0]),
      rows: lines.slice(2).map(parseTableCells),
    };
  }, [raw]);

  if (!parsed) return null;
  const { headers, rows } = parsed;

  return (
    <div className="my-3 overflow-x-auto rounded-lg border border-border/50">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="bg-muted/40 border-b border-border/50">
            {headers.map((head, i) => (
              <th key={i} className="px-3 py-2 text-left font-semibold text-foreground">
                <ReactMarkdown
                  components={{
                    a: SafeMarkdownLink,
                    p: ({ children }) => <>{children}</>,
                  }}
                >
                  {head}
                </ReactMarkdown>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rIdx) => (
            <tr key={rIdx} className="border-b border-border/30 last:border-b-0">
              {headers.map((_, cIdx) => (
                <td key={cIdx} className="px-3 py-2 text-foreground/90 align-top">
                  <ReactMarkdown
                    components={{
                      a: SafeMarkdownLink,
                      p: ({ children }) => <>{children}</>,
                    }}
                  >
                    {row[cIdx] ?? ""}
                  </ReactMarkdown>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});
GfmTableBlock.displayName = "GfmTableBlock";

const InlineMathOrText = memo(({ text }: { text: string }) => {
  if (!text.includes("$")) {
    return <>{text}</>;
  }
  const parts = text.split(/(\$[^$\n]+?\$)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.length > 2 && part.startsWith("$") && part.endsWith("$")) {
          return <LazyMathRenderer key={idx} math={part.slice(1, -1)} displayMode={false} />;
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
});
InlineMathOrText.displayName = "InlineMathOrText";

function renderChildrenWithInlineMath(children: React.ReactNode): React.ReactNode {
  return React.Children.map(children, (child) => {
    if (typeof child === "string") {
      return <InlineMathOrText text={child} />;
    }
    return child;
  });
}

interface MarkdownBlockProps {
  block: MarkdownBlockData;
  onToggleCheckbox?: (blockStartLine: number, relativeLineIdx: number) => void;
}

const MarkdownBlock = memo(
  ({ block, onToggleCheckbox }: MarkdownBlockProps) => {
    const hasClosedCodeFence =
      !block.hasUnclosedFence &&
      (block.raw.includes("```") || block.raw.includes("~~~"));

    const [syntaxPlugin, setSyntaxPlugin] = useState<RehypePlugin | null>(() =>
      hasClosedCodeFence ? cachedRehypeHighlight : null
    );

    useEffect(() => {
      if (!hasClosedCodeFence || syntaxPlugin) return;
      let cancelled = false;
      loadRehypeHighlight().then((plugin) => {
        if (!cancelled) setSyntaxPlugin(() => plugin);
      });
      return () => {
        cancelled = true;
      };
    }, [hasClosedCodeFence, syntaxPlugin]);

    const activeRehypePlugins = useMemo(
      () => (syntaxPlugin ? [syntaxPlugin] : undefined),
      [syntaxPlugin]
    );

    // Unclosed trailing code fence during active streaming: lightweight monospace render
    if (block.hasUnclosedFence) {
      const firstNewline = block.raw.indexOf("\n");
      const fenceLine = firstNewline === -1 ? block.raw : block.raw.slice(0, firstNewline);
      const lang = fenceLine.replace(/^\s{0,3}(`{3,}|~{3,})/, "").trim();
      const body = firstNewline === -1 ? "" : block.raw.slice(firstNewline + 1);
      return (
        <div className="my-3 border border-border/50 rounded-xl overflow-hidden bg-zinc-950 not-prose">
          <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-900/90 border-b border-zinc-800 text-xs">
            <span className="text-[11px] font-mono font-medium text-zinc-300">
              {lang || "code"}
            </span>
            <span className="text-[11px] font-mono text-zinc-400">streaming...</span>
          </div>
          <pre className="p-3.5 bg-zinc-950 overflow-x-auto text-[13px] font-mono leading-relaxed text-zinc-100 m-0">
            <code>{body}</code>
          </pre>
        </div>
      );
    }

    if (block.isMathBlock) {
      const clean = block.raw.trim().replace(/^\$\$/, "").replace(/\$\$$/, "").trim();
      return <LazyMathRenderer math={clean} displayMode={true} />;
    }

    if (block.isTableBlock) {
      return <GfmTableBlock raw={block.raw} />;
    }

    // Handle GFM task-list blocks directly so users can toggle checkboxes without loading TipTap
    const lines = block.raw.split("\n");
    const hasTaskItem = lines.some((l) => /^\s*[-*]\s+\[[ xX]\]\s+/.test(l));
    if (hasTaskItem) {
      return (
        <ul className="list-none pl-1 my-2 space-y-1.5 not-prose">
          {lines.map((line, relIdx) => {
            const taskMatch = line.match(/^(\s*)[-*]\s+\[([ xX])\]\s+(.*)$/);
            if (taskMatch) {
              const checked = taskMatch[2].toLowerCase() === "x";
              const label = taskMatch[3];
              return (
                <li key={relIdx} className="flex items-start gap-2 text-sm leading-relaxed">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!onToggleCheckbox}
                    onChange={() => onToggleCheckbox?.(block.startLine, relIdx)}
                    className="mt-1 h-3.5 w-3.5 rounded border-border accent-primary cursor-pointer shrink-0"
                  />
                  <span className={cn(checked && "line-through text-muted-foreground")}>
                    <ReactMarkdown
                      components={{
                        a: SafeMarkdownLink,
                        img: SafeMarkdownImage,
                        p: ({ children }) => <>{renderChildrenWithInlineMath(children)}</>,
                      }}
                    >
                      {label}
                    </ReactMarkdown>
                  </span>
                </li>
              );
            }
            return (
              <li key={relIdx} className="text-sm pl-5">
                <ReactMarkdown
                  components={{
                    a: SafeMarkdownLink,
                    img: SafeMarkdownImage,
                    p: ({ children }) => <>{renderChildrenWithInlineMath(children)}</>,
                  }}
                >
                  {line}
                </ReactMarkdown>
              </li>
            );
          })}
        </ul>
      );
    }

    return (
      <ReactMarkdown
        rehypePlugins={activeRehypePlugins}
        components={{
          a: SafeMarkdownLink,
          img: SafeMarkdownImage,
          p: ({ children }) => <p>{renderChildrenWithInlineMath(children)}</p>,
          li: ({ children }) => <li>{renderChildrenWithInlineMath(children)}</li>,
          pre: ({ children }) => {
            const childArray = React.Children.toArray(children);
            const codeEl = childArray[0];
            if (React.isValidElement<{ className?: string; children?: React.ReactNode }>(codeEl)) {
              const className = codeEl.props.className || "";
              const langMatch = className.match(/language-([^\s]+)/);
              const language = langMatch ? langMatch[1] : "";
              const rawCode = extractPlainText(codeEl.props.children).replace(/\n$/, "");
              return <CodeBlockCard language={language} code={rawCode} />;
            }
            return <pre>{children}</pre>;
          },
          code: ({ className, children, ...props }) => {
            const isBlock = Boolean(className && className.includes("language-"));
            if (!isBlock) {
              return (
                <code
                  className="font-mono text-[0.875em] px-1.5 py-0.5 rounded bg-muted/60 border border-border/30"
                  {...props}
                >
                  {children}
                </code>
              );
            }
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
        }}
      >
        {block.raw}
      </ReactMarkdown>
    );
  },
  (prev, next) =>
    prev.block.raw === next.block.raw &&
    prev.block.hasUnclosedFence === next.block.hasUnclosedFence &&
    prev.block.startLine === next.block.startLine &&
    prev.onToggleCheckbox === next.onToggleCheckbox
);
MarkdownBlock.displayName = "MarkdownBlock";

function extractPlainText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractPlainText).join("");
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractPlainText(node.props.children);
  }
  return "";
}

export const FastMarkdownView = memo(
  ({ content, onChange, className }: FastMarkdownViewProps) => {
    const blocks = useMemo(() => splitMarkdownIntoBlocks(content), [content]);

    const handleToggleCheckbox = useMemo(() => {
      if (!onChange) return undefined;
      return (blockStartLine: number, relativeLineIdx: number) => {
        const lines = content.split("\n");
        const targetIdx = blockStartLine + relativeLineIdx;
        if (targetIdx < 0 || targetIdx >= lines.length) return;
        const line = lines[targetIdx];
        if (/^\s*[-*]\s+\[[ ]\]\s+/.test(line)) {
          lines[targetIdx] = line.replace(/\[ \]/, "[x]");
          onChange(lines.join("\n"));
        } else if (/^\s*[-*]\s+\[[xX]\]\s+/.test(line)) {
          lines[targetIdx] = line.replace(/\[[xX]\]/, "[ ]");
          onChange(lines.join("\n"));
        }
      };
    }, [content, onChange]);

    return (
      <div
        className={cn(
          "prose prose-sm dark:prose-invert max-w-none break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
          className
        )}
      >
        {blocks.map((block) => (
          <MarkdownBlock
            key={block.key}
            block={block}
            onToggleCheckbox={handleToggleCheckbox}
          />
        ))}
      </div>
    );
  }
);
FastMarkdownView.displayName = "FastMarkdownView";
