import { memo, useEffect, useMemo, useRef, lazy, Suspense } from "react";
import { buildWebArtifactSrcdoc, classifyCodeLanguage } from "@/lib/codeBlockActions";
import type { GraphArtifactPayload, GraphExpressionSpec } from "@/lib/mathSolver";

const WebContainerPanel = lazy(() =>
  import("./WebContainerPanel").then((m) => ({ default: m.WebContainerPanel }))
);
const MathGraphCanvas = lazy(() =>
  import("./MathGraphCanvas").then((m) => ({ default: m.MathGraphCanvas }))
);

export interface Artifact {
  code: string;
  language: string;
  title?: string;
  identifier?: string;
}

export function formatArtifactExtension(language: string): string {
  const rawExt =
    language === "react" ? "jsx" : language === "graph" ? "json" : language || "txt";
  return rawExt.replace(/[^a-zA-Z0-9_-]/g, "") || "txt";
}

export function parseGraphPayload(raw: string): GraphArtifactPayload | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const rawList = Array.isArray(parsed.expressions) ? parsed.expressions : [];
    const expressions: GraphExpressionSpec[] = rawList
      .map((item: any, idx: number) => {
        if (typeof item === "string" && item.trim()) {
          return { id: `graph-${idx}`, expression: item.trim(), visible: true };
        }
        if (
          item &&
          typeof item === "object" &&
          typeof item.expression === "string" &&
          item.expression.trim()
        ) {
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

export interface ArtifactPreviewSurfaceProps {
  code: string;
  language: string;
  mode: "preview" | "terminal";
  isEditable?: boolean;
  onChangeCode?: (nextCode: string) => void;
  title?: string;
}

/**
 * Unified sandbox preview surface for interactive HTML/JSX/React/SVG/Mermaid/Python apps,
 * interactive MathGraphCanvas JSON graphs, and Node/Shell WebContainer execution inside DocBuilder.
 */
export const ArtifactPreviewSurface = memo(function ArtifactPreviewSurface({
  code,
  language,
  mode,
  isEditable = false,
  onChangeCode,
  title = "Artifact Preview",
}: ArtifactPreviewSurfaceProps) {
  const { langLower, isPython, isWebArtifact: isBrowserWebArtifact } =
    classifyCodeLanguage(language);
  const isGraphArtifact = langLower === "graph";
  const isWebArtifact = isBrowserWebArtifact || isPython;
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const parsedGraph = useMemo(
    () => (isGraphArtifact ? parseGraphPayload(code) : null),
    [code, isGraphArtifact]
  );

  useEffect(() => {
    if (mode !== "preview" || !isWebArtifact || !iframeRef.current) return;
    const applySrcdoc = () => {
      if (iframeRef.current) {
        iframeRef.current.srcdoc = buildWebArtifactSrcdoc(code, langLower);
      }
    };
    if (!isEditable) {
      applySrcdoc();
      return;
    }
    const timer = window.setTimeout(applySrcdoc, 250);
    return () => window.clearTimeout(timer);
  }, [code, langLower, mode, isWebArtifact, isEditable]);

  const handleGraphExpressionsChange = (nextExpressions: GraphExpressionSpec[]) => {
    if (!onChangeCode) return;
    const base = parsedGraph || { title: "Interactive Function Graph", expressions: [] };
    onChangeCode(JSON.stringify({ ...base, expressions: nextExpressions }, null, 2));
  };

  if (mode === "terminal") {
    return (
      <div className="w-full h-full min-h-[280px] flex flex-col bg-background overflow-hidden rounded-xl border border-border/50">
        <Suspense
          fallback={
            <div className="flex items-center justify-center h-full text-xs text-muted-foreground p-6">
              Loading sandbox terminal...
            </div>
          }
        >
          <WebContainerPanel code={code} language={language} />
        </Suspense>
      </div>
    );
  }

  if (isGraphArtifact) {
    return (
      <div className="w-full h-full overflow-y-auto p-3 bg-background scrollbar-custom rounded-xl border border-border/50">
        <Suspense
          fallback={
            <div className="flex items-center justify-center h-full text-xs text-muted-foreground p-6">
              Loading graphing canvas...
            </div>
          }
        >
          <MathGraphCanvas
            expressions={parsedGraph?.expressions || []}
            onChangeExpressions={isEditable && onChangeCode ? handleGraphExpressionsChange : undefined}
            title={parsedGraph?.title || title}
            initialEngine={parsedGraph?.engine}
            initialBounds={{
              xMin: parsedGraph?.xMin,
              xMax: parsedGraph?.xMax,
              yMin: parsedGraph?.yMin,
              yMax: parsedGraph?.yMax,
            }}
            height={420}
          />
        </Suspense>
      </div>
    );
  }

  if (isWebArtifact) {
    return (
      <div className="w-full h-full min-h-[300px] flex flex-col bg-white dark:bg-zinc-950 border border-border/60 rounded-xl overflow-hidden shadow-xs">
        <iframe
          ref={iframeRef}
          className="w-full h-full flex-1 border-0 bg-white"
          sandbox="allow-scripts allow-forms allow-popups allow-modals"
          title={title}
        />
      </div>
    );
  }

  return (
    <div className="w-full h-full p-3.5 rounded-xl border border-border/50 bg-zinc-950 text-zinc-100 overflow-auto scrollbar-custom">
      <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap break-words m-0">
        <code>{code}</code>
      </pre>
    </div>
  );
});
