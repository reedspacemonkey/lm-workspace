import { memo, useState, useEffect, useMemo, useRef, lazy, Suspense } from "react";
import { X, Code2, Play, Download, Terminal, GitPullRequest, Columns2, Check, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { buildWebArtifactSrcdoc, classifyCodeLanguage } from "@/lib/codeBlockActions";
import { triggerBlobDownload } from "@/lib/workspaceArchive";
import type { GraphArtifactPayload, GraphExpressionSpec } from "@/lib/mathSolver";
import { toast } from "sonner";

const WebContainerPanel = lazy(() =>
  import("./WebContainerPanel").then((m) => ({ default: m.WebContainerPanel }))
);
const DiffReviewModal = lazy(() =>
  import("./DiffReviewModal").then((m) => ({ default: m.DiffReviewModal }))
);
const MathGraphCanvas = lazy(() =>
  import("./MathGraphCanvas").then((m) => ({ default: m.MathGraphCanvas }))
);

export interface Artifact {
  code: string;
  language: string;
}

interface ArtifactRendererProps {
  artifact: Artifact;
  onClose: () => void;
  activeDraft?: string;
  onApplyDraft?: (newContent: string) => void;
}

function parseGraphPayload(raw: string): GraphArtifactPayload | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const rawList = Array.isArray(parsed.expressions) ? parsed.expressions : [];
    const expressions: GraphExpressionSpec[] = rawList
      .map((item: any, idx: number) => {
        if (typeof item === "string" && item.trim()) {
          return { id: `graph-${idx}`, expression: item.trim(), visible: true };
        }
        if (item && typeof item === "object" && typeof item.expression === "string" && item.expression.trim()) {
          return {
            id: typeof item.id === "string" ? item.id : `graph-${idx}`,
            expression: item.expression.trim(),
            label: typeof item.label === "string" ? item.label : undefined,
            color: typeof item.color === "string" ? item.color : undefined,
            visible: item.visible !== false,
          };
        }
        return null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    return {
      title: typeof parsed.title === "string" ? parsed.title : "Interactive Function Graph",
      expressions,
      xMin: typeof parsed.xMin === "number" ? parsed.xMin : undefined,
      xMax: typeof parsed.xMax === "number" ? parsed.xMax : undefined,
      yMin: typeof parsed.yMin === "number" ? parsed.yMin : undefined,
      yMax: typeof parsed.yMax === "number" ? parsed.yMax : undefined,
      engine: parsed.engine === "geogebra" ? "geogebra" : "plotter",
    };
  } catch {
    return null;
  }
}

export const ArtifactRenderer = memo(function ArtifactRenderer({
  artifact,
  onClose,
  activeDraft,
  onApplyDraft,
}: ArtifactRendererProps) {
  const [isDiffOpen, setIsDiffOpen] = useState(false);
  const [editableCode, setEditableCode] = useState(artifact.code);
  const { langLower, isPython, isWebArtifact: isBrowserWebArtifact } =
    classifyCodeLanguage(artifact.language);
  const isGraphArtifact = langLower === "graph";
  const isWebArtifact = isBrowserWebArtifact || isPython;
  const hasPreviewSurface = isWebArtifact || isGraphArtifact;
  const isNodeArtifact = ["javascript", "js", "typescript", "ts", "node"].includes(langLower);

  const [activeTab, setActiveTab] = useState<"preview" | "split" | "code" | "terminal">(
    hasPreviewSurface ? "preview" : isNodeArtifact ? "terminal" : "code"
  );
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    setEditableCode(artifact.code);
  }, [artifact.code]);

  useEffect(() => {
    setActiveTab(hasPreviewSurface ? "preview" : isNodeArtifact ? "terminal" : "code");
  }, [artifact.language, hasPreviewSurface, isNodeArtifact]);

  const parsedGraph = useMemo(
    () => (isGraphArtifact ? parseGraphPayload(editableCode) : null),
    [editableCode, isGraphArtifact]
  );

  useEffect(() => {
    if (activeTab === "terminal" && isNodeArtifact) {
      return;
    }
    if ((activeTab !== "preview" && activeTab !== "split") || !isWebArtifact || !iframeRef.current) return;
    const applySrcdoc = () => {
      if (iframeRef.current) {
        iframeRef.current.srcdoc = buildWebArtifactSrcdoc(editableCode, langLower);
      }
    };
    if (activeTab === "preview") {
      applySrcdoc();
      return;
    }
    const timer = window.setTimeout(applySrcdoc, 250);
    return () => window.clearTimeout(timer);
  }, [editableCode, langLower, activeTab, isWebArtifact, isNodeArtifact]);

  const isEdited = editableCode !== artifact.code;

  const handleDownload = () => {
    const rawExt = artifact.language === "react" ? "jsx" : artifact.language === "graph" ? "json" : artifact.language;
    const ext = rawExt.replace(/[^a-zA-Z0-9_-]/g, "") || "txt";
    triggerBlobDownload(new Blob([editableCode], { type: "text/plain" }), `artifact.${ext}`);
  };

  const handleGraphExpressionsChange = (nextExpressions: GraphExpressionSpec[]) => {
    const base = parsedGraph || { title: "Interactive Function Graph", expressions: [] };
    setEditableCode(JSON.stringify({ ...base, expressions: nextExpressions }, null, 2));
  };

  return (
    <div className="@container flex flex-col h-full bg-background relative overflow-hidden">
      <div className="flex flex-wrap items-center justify-between p-2 border-b border-border/50 shrink-0 bg-muted/10 gap-1.5 min-w-0">
        <div className="flex items-center gap-0.5 bg-muted/30 p-0.5 rounded-lg border border-border/40 min-w-0 overflow-x-auto scrollbar-none">
          {hasPreviewSurface && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab("preview")}
                className={`px-2 py-1 text-xs font-medium rounded-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer ${activeTab === "preview" ? "bg-background shadow-xs text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                <span className="flex items-center gap-1.5"><Play className="w-3 h-3" /> {isGraphArtifact ? "Graph" : "Preview"}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("split")}
                className={`px-2 py-1 text-xs font-medium rounded-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer ${activeTab === "split" ? "bg-background shadow-xs text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                <span className="flex items-center gap-1.5"><Columns2 className="w-3 h-3" /> Split</span>
              </button>
            </>
          )}
          {isNodeArtifact && (
            <button
              type="button"
              onClick={() => setActiveTab("terminal")}
              className={`px-2 py-1 text-xs font-medium rounded-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer ${activeTab === "terminal" ? "bg-background shadow-xs text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              <span className="flex items-center gap-1.5"><Terminal className="w-3 h-3" /> Terminal</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab("code")}
            className={`px-2 py-1 text-xs font-medium rounded-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer ${activeTab === "code" || (!hasPreviewSurface && !isNodeArtifact) ? "bg-background shadow-xs text-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            <span className="flex items-center gap-1.5"><Code2 className="w-3 h-3" /> {isGraphArtifact ? "JSON" : "Code"}</span>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0 ml-auto">
          {isEdited && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Revert local artifact edits"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    onClick={() => setEditableCode(artifact.code)}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </Button>
                }
              />
              <TooltipContent>Revert local artifact edits</TooltipContent>
            </Tooltip>
          )}

          {onApplyDraft && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label="Apply to Draft"
                    className="h-7 text-xs gap-1 px-2 whitespace-nowrap shrink-0 bg-background/50 hover:bg-background border-border/50 text-foreground"
                    onClick={() => {
                      onApplyDraft(editableCode);
                      toast.success("Artifact applied to active workspace draft");
                    }}
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span className="hidden @[480px]:inline">Apply to Draft</span>
                  </Button>
                }
              />
              <TooltipContent>Apply current artifact code to active workspace draft</TooltipContent>
            </Tooltip>
          )}

          {activeDraft !== undefined && onApplyDraft && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label="Review Diff"
                    className="h-7 text-xs gap-1.5 px-2 whitespace-nowrap shrink-0 bg-background/50 hover:bg-background border-primary/30 text-foreground"
                    onClick={() => setIsDiffOpen(true)}
                  >
                    <GitPullRequest className="w-3.5 h-3.5 text-primary" />
                    <span className="hidden @[540px]:inline">Review Diff</span>
                  </Button>
                }
              />
              <TooltipContent>Compare and apply changes to active workspace draft</TooltipContent>
            </Tooltip>
          )}

          <Tooltip>
            <TooltipTrigger render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Download artifact"
                className="h-7 w-7"
                onClick={handleDownload}
              >
                <Download className="w-3.5 h-3.5" />
              </Button>
            } />
            <TooltipContent>Download</TooltipContent>
          </Tooltip>
          <div className="w-[1px] h-4 bg-border mx-1" />
          <Tooltip>
            <TooltipTrigger render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close artifact panel"
                className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-destructive/10 hover:text-destructive"
                onClick={onClose}
              >
                <X className="w-4 h-4" />
              </Button>
            } />
            <TooltipContent>Close</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="flex-1 overflow-hidden bg-white dark:bg-zinc-950/50">
        {activeTab === "split" && hasPreviewSurface ? (
          <div className="grid grid-cols-1 md:grid-cols-2 h-full divide-y md:divide-y-0 md:divide-x divide-border/50">
            <textarea
              value={editableCode}
              onChange={(e) => setEditableCode(e.target.value)}
              spellCheck={false}
              aria-label="Edit artifact source code"
              className="w-full h-full p-4 text-xs font-mono bg-zinc-950 text-zinc-100 border-0 resize-none focus:outline-none focus-visible:ring-0 leading-relaxed scrollbar-custom"
            />
            {isGraphArtifact ? (
              <div className="h-full overflow-y-auto p-3 bg-background scrollbar-custom">
                <Suspense fallback={<div className="flex items-center justify-center h-full text-xs text-muted-foreground">Loading graphing canvas...</div>}>
                  <MathGraphCanvas
                    expressions={parsedGraph?.expressions || []}
                    onChangeExpressions={handleGraphExpressionsChange}
                    title={parsedGraph?.title}
                    initialEngine={parsedGraph?.engine}
                    initialBounds={{
                      xMin: parsedGraph?.xMin,
                      xMax: parsedGraph?.xMax,
                      yMin: parsedGraph?.yMin,
                      yMax: parsedGraph?.yMax,
                    }}
                  />
                </Suspense>
              </div>
            ) : (
              <iframe
                ref={iframeRef}
                className="w-full h-full border-0 bg-white"
                sandbox="allow-scripts allow-forms allow-popups allow-modals"
                title="Artifact Live Split Preview"
              />
            )}
          </div>
        ) : activeTab === "preview" && isGraphArtifact ? (
          <div className="h-full overflow-y-auto p-4 bg-background scrollbar-custom">
            <Suspense fallback={<div className="flex items-center justify-center h-full text-xs text-muted-foreground">Loading graphing canvas...</div>}>
              <MathGraphCanvas
                expressions={parsedGraph?.expressions || []}
                onChangeExpressions={handleGraphExpressionsChange}
                title={parsedGraph?.title}
                initialEngine={parsedGraph?.engine}
                initialBounds={{
                  xMin: parsedGraph?.xMin,
                  xMax: parsedGraph?.xMax,
                  yMin: parsedGraph?.yMin,
                  yMax: parsedGraph?.yMax,
                }}
                height={460}
              />
            </Suspense>
          </div>
        ) : activeTab === "preview" && isWebArtifact ? (
          <iframe
            ref={iframeRef}
            className="w-full h-full border-0 bg-white"
            sandbox="allow-scripts allow-forms allow-popups allow-modals"
            title="Artifact Preview"
          />
        ) : activeTab === "terminal" ? (
          <Suspense fallback={<div className="flex items-center justify-center h-full text-xs text-muted-foreground">Loading sandbox terminal...</div>}>
            <WebContainerPanel code={editableCode} language={artifact.language} />
          </Suspense>
        ) : (
          <textarea
            value={editableCode}
            onChange={(e) => setEditableCode(e.target.value)}
            spellCheck={false}
            aria-label="Edit artifact source code"
            className="w-full h-full p-4 text-xs font-mono bg-zinc-950 text-zinc-100 border-0 resize-none focus:outline-none focus-visible:ring-0 leading-relaxed scrollbar-custom"
          />
        )}
      </div>

      {isDiffOpen && (
        <Suspense fallback={null}>
          <DiffReviewModal
            isOpen={isDiffOpen}
            onClose={() => setIsDiffOpen(false)}
            originalContent={activeDraft || ""}
            modifiedContent={editableCode}
            title="Compare Artifact with Document Draft"
            fileTitle="Active Workspace Document"
            onAccept={(newContent) => {
              onApplyDraft?.(newContent);
              setIsDiffOpen(false);
            }}
          />
        </Suspense>
      )}
    </div>
  );
});
