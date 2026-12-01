/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import "mafs/core.css";
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Coordinates, Line, Mafs, MovablePoint, Plot, Point, Polygon, Text, Theme } from "mafs";
import {
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RotateCcw,
  Table2,
  Target,
  Trash2,
  TrendingUp,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import {
  compileGraphEvaluator,
  estimateDerivativeAt,
  evaluateGraphValueTable,
  extractCurveIntersections,
  extractGraphKeyPoints,
  sampleDefiniteIntegralPolygon,
  type CompiledGraphCurve,
  type DefiniteIntegralOverlay,
  type GraphExpressionSpec,
  type GraphKeyPoint,
} from "@/lib/mathSolver";
import { cn } from "@/lib/utils";

const LazyGeogebra = lazy(() => import("react-geogebra"));

const CURVE_PALETTE = [
  Theme.blue,
  Theme.violet,
  Theme.green,
  Theme.orange,
  Theme.pink,
  Theme.indigo,
];

interface MathGraphCanvasProps {
  expressions: GraphExpressionSpec[];
  onChangeExpressions?: (next: GraphExpressionSpec[]) => void;
  title?: string;
  initialEngine?: "plotter" | "geogebra";
  initialBounds?: { xMin?: number; xMax?: number; yMin?: number; yMax?: number };
  integralOverlay?: DefiniteIntegralOverlay | null;
  height?: number;
  editable?: boolean;
  hideSolutionPoints?: boolean;
  showKeyPointsDefault?: boolean;
  className?: string;
}

export function MathGraphCanvas({
  expressions,
  onChangeExpressions,
  title,
  initialEngine = "plotter",
  initialBounds,
  integralOverlay = null,
  height = 420,
  editable = true,
  hideSolutionPoints = false,
  showKeyPointsDefault = true,
  className,
}: MathGraphCanvasProps) {
  const [engine, setEngine] = useState<"plotter" | "geogebra">(initialEngine);
  const [ggbAppName, setGgbAppName] = useState<"graphing" | "geometry" | "classic">("graphing");
  const [newExprInput, setNewExprInput] = useState("");
  const [ggbLoaded, setGgbLoaded] = useState(false);
  const [showKeyPoints, setShowKeyPoints] = useState(showKeyPointsDefault);
  const [showTangentLine, setShowTangentLine] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [tableStep, setTableStep] = useState<0.5 | 1 | 2>(1);
  const [revealRoots, setRevealRoots] = useState(false);
  const ggbIdRef = useRef(`uaw-ggb-${Math.random().toString(36).slice(2, 8)}`);

  const defaultBounds = useMemo(() => {
    const xMin = Number.isFinite(initialBounds?.xMin) ? Number(initialBounds?.xMin) : -8;
    const xMax = Number.isFinite(initialBounds?.xMax) ? Number(initialBounds?.xMax) : 8;
    const yMin = Number.isFinite(initialBounds?.yMin) ? Number(initialBounds?.yMin) : -6;
    const yMax = Number.isFinite(initialBounds?.yMax) ? Number(initialBounds?.yMax) : 6;
    return {
      x: [Math.min(xMin, xMax - 2), Math.max(xMax, xMin + 2)] as [number, number],
      y: [Math.min(yMin, yMax - 2), Math.max(yMax, yMin + 2)] as [number, number],
    };
  }, [initialBounds?.xMax, initialBounds?.xMin, initialBounds?.yMax, initialBounds?.yMin]);

  const [viewBox, setViewBox] = useState<{ x: [number, number]; y: [number, number] }>(defaultBounds);
  const [probeX, setProbeX] = useState<number>(1);

  useEffect(() => {
    setViewBox(defaultBounds);
  }, [defaultBounds]);

  useEffect(() => {
    setEngine(initialEngine);
  }, [initialEngine]);

  const compiledCurves = useMemo(() => {
    return expressions.map((item, idx) => {
      const color = item.color || CURVE_PALETTE[idx % CURVE_PALETTE.length];
      const visible = item.visible !== false;
      const compiled: CompiledGraphCurve = compileGraphEvaluator(
        item.expression,
        item.label
      );
      return { item, idx, color, visible, compiled };
    });
  }, [expressions]);

  const primaryFnCurve = useMemo(
    () => compiledCurves.find((c) => c.visible && c.compiled.ok && c.compiled.kind === "ofX" && c.compiled.fn),
    [compiledCurves]
  );

  const probeY = useMemo(() => {
    if (!primaryFnCurve?.compiled.fn) return null;
    const val = primaryFnCurve.compiled.fn(probeX);
    return Number.isFinite(val) ? val : null;
  }, [primaryFnCurve, probeX]);

  const tangentSlope = useMemo(() => {
    if (!primaryFnCurve?.compiled.fn) return null;
    return estimateDerivativeAt(primaryFnCurve.compiled.fn, probeX);
  }, [primaryFnCurve, probeX]);

  const integralPolygonPoints = useMemo(() => {
    if (
      engine !== "plotter" ||
      !integralOverlay ||
      !primaryFnCurve?.compiled.fn ||
      !primaryFnCurve.visible
    ) {
      return [] as [number, number][];
    }
    return sampleDefiniteIntegralPolygon(
      primaryFnCurve.compiled.fn,
      integralOverlay.lower,
      integralOverlay.upper,
      72
    );
  }, [engine, integralOverlay, primaryFnCurve]);

  useEffect(() => {
    setRevealRoots(false);
  }, [hideSolutionPoints, expressions]);

  const valueTableRows = useMemo(() => {
    if (!showTable || engine !== "plotter" || !primaryFnCurve) return [];
    return evaluateGraphValueTable(primaryFnCurve.item.expression, -5, 5, tableStep, 41);
  }, [engine, primaryFnCurve, showTable, tableStep]);

  const { visibleKeyPoints, hiddenRootsCount } = useMemo(() => {
    if (!showKeyPoints || engine !== "plotter") {
      return { visibleKeyPoints: [] as { color: string; point: GraphKeyPoint }[], hiddenRootsCount: 0 };
    }
    const visible: { color: string; point: GraphKeyPoint }[] = [];
    let hiddenRoots = 0;
    const ofXCurves = compiledCurves.filter(
      (curve) =>
        curve.visible &&
        curve.compiled.ok &&
        curve.compiled.kind === "ofX" &&
        typeof curve.compiled.fn === "function"
    );

    ofXCurves.forEach((curve) => {
      const pts = extractGraphKeyPoints(curve.compiled.fn!, viewBox.x[0], viewBox.x[1]);
      pts.forEach((point) => {
        if (point.y < viewBox.y[0] - 0.5 || point.y > viewBox.y[1] + 0.5) return;
        if (hideSolutionPoints && !revealRoots && point.kind === "root") {
          hiddenRoots += 1;
          return;
        }
        visible.push({ color: curve.color, point });
      });
    });

    for (let i = 0; i < ofXCurves.length; i++) {
      for (let j = i + 1; j < ofXCurves.length; j++) {
        const intersections = extractCurveIntersections(
          ofXCurves[i].compiled.fn!,
          ofXCurves[j].compiled.fn!,
          viewBox.x[0],
          viewBox.x[1]
        );
        intersections.forEach((point) => {
          if (point.y < viewBox.y[0] - 0.5 || point.y > viewBox.y[1] + 0.5) return;
          if (hideSolutionPoints && !revealRoots) {
            hiddenRoots += 1;
            return;
          }
          visible.push({ color: "#f59e0b", point });
        });
      }
    }

    return {
      visibleKeyPoints: visible.slice(0, 14),
      hiddenRootsCount: hiddenRoots,
    };
  }, [compiledCurves, engine, hideSolutionPoints, revealRoots, showKeyPoints, viewBox]);

  const pushExpressionsToGeogebra = useCallback(() => {
    const app = (window as any)[ggbIdRef.current];
    if (!app || typeof app.evalCommand !== "function") return;
    try {
      if (typeof app.reset === "function") {
        app.reset();
      }
      compiledCurves.forEach((curve, i) => {
        if (!curve.visible) return;
        const raw = curve.item.expression.trim();
        if (!raw) return;
        const normalized = curve.compiled.normalizedExpr || raw;
        const geoClean = (s: string) =>
          s
            .replace(/\\cdot|\\times/g, "*")
            .replace(/\\pi\b/g, "pi")
            .replace(/\\sin\b/g, "sin")
            .replace(/\\cos\b/g, "cos")
            .replace(/\\tan\b/g, "tan")
            .replace(/\\le\b|\\leq\b/g, "<=")
            .replace(/\\ge\b|\\geq\b/g, ">=");
        const cmd =
          curve.compiled.kind === "inequality" ||
          curve.compiled.kind === "vertical" ||
          Boolean(curve.compiled.conicInfo)
            ? raw
            : curve.compiled.kind === "parametric" &&
                curve.compiled.parametricXTex &&
                curve.compiled.parametricYTex
              ? `Curve(${geoClean(curve.compiled.parametricXTex)}, ${geoClean(curve.compiled.parametricYTex)}, t, ${curve.compiled.tDomain?.[0] ?? 0}, ${curve.compiled.tDomain?.[1] ?? 6.2831853})`
              : `f_${i + 1}(x) = ${normalized}`;
        app.evalCommand(geoClean(cmd));
      });
    } catch {
      // Ignore unsupported GeoGebra command formats
    }
  }, [compiledCurves]);

  useEffect(() => {
    if (engine === "geogebra" && ggbLoaded) {
      pushExpressionsToGeogebra();
    }
  }, [engine, ggbLoaded, pushExpressionsToGeogebra]);

  const handleZoom = (factor: number) => {
    setViewBox((prev) => {
      const cx = (prev.x[0] + prev.x[1]) / 2;
      const cy = (prev.y[0] + prev.y[1]) / 2;
      const hw = Math.max(0.5, Math.min(500, ((prev.x[1] - prev.x[0]) / 2) * factor));
      const hh = Math.max(0.5, Math.min(500, ((prev.y[1] - prev.y[0]) / 2) * factor));
      return {
        x: [cx - hw, cx + hw],
        y: [cy - hh, cy + hh],
      };
    });
  };

  const handleAddCurve = () => {
    const trimmed = newExprInput.trim();
    if (!trimmed || !onChangeExpressions) return;
    const nextColor = CURVE_PALETTE[expressions.length % CURVE_PALETTE.length];
    onChangeExpressions([
      ...expressions,
      {
        id: `curve-${Date.now()}-${expressions.length}`,
        expression: trimmed,
        color: nextColor,
        visible: true,
      },
    ]);
    setNewExprInput("");
  };

  return (
    <div className={cn("flex flex-col border border-border/50 rounded-xl bg-card overflow-hidden", className)}>
      {/* Graph Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-border/40 bg-muted/15">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-foreground truncate">
            {title || "Interactive Function Graph"}
          </span>
          {probeY !== null && engine === "plotter" && (
            <span className="text-[11px] font-mono tabular-nums text-muted-foreground hidden sm:inline">
              ({probeX.toFixed(2)}, {probeY.toFixed(2)})
              {showTangentLine && tangentSlope !== null && (
                <>
                  {" "}
                  · f&apos;(x) = {tangentSlope.toFixed(2).replace(/\.?0+$/, "") || "0"}
                </>
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center rounded-lg border border-border/50 bg-background/70 p-0.5">
            <button
              type="button"
              onClick={() => setEngine("plotter")}
              className={cn(
                "px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0",
                engine === "plotter"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Plotter
            </button>
            <button
              type="button"
              onClick={() => setEngine("geogebra")}
              className={cn(
                "px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0",
                engine === "geogebra"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              GeoGebra
            </button>
          </div>

          {engine === "plotter" ? (
            <div className="flex items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Toggle values table"
                aria-pressed={showTable}
                title={showTable ? "Hide (x, f(x)) table" : "Show (x, f(x)) values table"}
                onClick={() => setShowTable((v) => !v)}
                className={cn(
                  "h-7 w-7",
                  showTable ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Table2 className="w-3.5 h-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Toggle tangent line"
                aria-pressed={showTangentLine}
                title={showTangentLine ? "Hide tangent line & slope" : "Show tangent line & f'(x) slope at probe x"}
                onClick={() => setShowTangentLine((v) => !v)}
                className={cn(
                  "h-7 w-7",
                  showTangentLine ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <TrendingUp className="w-3.5 h-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Toggle key points"
                aria-pressed={showKeyPoints}
                title={showKeyPoints ? "Hide intercepts & extrema" : "Show intercepts & extrema"}
                onClick={() => setShowKeyPoints((v) => !v)}
                className={cn(
                  "h-7 w-7",
                  showKeyPoints ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Target className="w-3.5 h-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Zoom in graph"
                onClick={() => handleZoom(0.75)}
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Zoom out graph"
                onClick={() => handleZoom(1.35)}
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Reset graph viewport"
                onClick={() => {
                  setViewBox(defaultBounds);
                  setProbeX(1);
                }}
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </Button>
            </div>
          ) : (
            <div className="inline-flex items-center rounded-lg border border-border/50 bg-background/70 p-0.5">
              {(["graphing", "geometry", "classic"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setGgbLoaded(false);
                    setGgbAppName(mode);
                  }}
                  className={cn(
                    "px-2 py-0.5 text-[11px] font-medium rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap",
                    ggbAppName === mode
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {mode}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Plot Area */}
      <div className="uaw-mafs-container relative w-full bg-card" style={{ height }}>
        {engine === "plotter" ? (
          <Mafs
            height={height}
            viewBox={viewBox}
            pan={true}
            zoom={{ min: 0.15, max: 12 }}
            preserveAspectRatio={false}
          >
            <Coordinates.Cartesian subdivisions={4} />
            {integralOverlay && integralPolygonPoints.length > 2 && primaryFnCurve && (
              <>
                <Polygon
                  points={integralPolygonPoints}
                  color={primaryFnCurve.color}
                  fillOpacity={0.22}
                  strokeOpacity={0.45}
                  weight={1.5}
                />
                {(() => {
                  const yLo = primaryFnCurve.compiled.fn?.(integralOverlay.lower);
                  const yHi = primaryFnCurve.compiled.fn?.(integralOverlay.upper);
                  return (
                    <>
                      {typeof yLo === "number" && Number.isFinite(yLo) && (
                        <Line.Segment
                          point1={[integralOverlay.lower, 0]}
                          point2={[integralOverlay.lower, yLo]}
                          color={primaryFnCurve.color}
                          style="dashed"
                          opacity={0.6}
                          weight={1.5}
                        />
                      )}
                      {typeof yHi === "number" && Number.isFinite(yHi) && (
                        <Line.Segment
                          point1={[integralOverlay.upper, 0]}
                          point2={[integralOverlay.upper, yHi]}
                          color={primaryFnCurve.color}
                          style="dashed"
                          opacity={0.6}
                          weight={1.5}
                        />
                      )}
                    </>
                  );
                })()}
              </>
            )}
            {compiledCurves.map(({ idx, color, visible, compiled }) => {
              if (!visible || !compiled.ok) return null;
              if (compiled.kind === "inequality" && compiled.inequalityOp) {
                if (compiled.inequalityAxis === "y" && compiled.fn) {
                  return (
                    <Plot.Inequality
                      key={`ineq-y-${idx}`}
                      y={{ [compiled.inequalityOp]: compiled.fn }}
                      color={color}
                      weight={2.5}
                    />
                  );
                }
                if (compiled.inequalityAxis === "x" && typeof compiled.constantX === "number") {
                  const xConst = compiled.constantX;
                  return (
                    <Plot.Inequality
                      key={`ineq-x-${idx}`}
                      x={{ [compiled.inequalityOp]: () => xConst }}
                      color={color}
                      weight={2.5}
                    />
                  );
                }
              }
              if (compiled.kind === "vertical" && typeof compiled.constantX === "number") {
                return (
                  <Line.Segment
                    key={`vert-${idx}`}
                    point1={[compiled.constantX, -500]}
                    point2={[compiled.constantX, 500]}
                    color={color}
                    weight={2.5}
                  />
                );
              }
              if (compiled.kind === "parametric" && compiled.xyFn) {
                return (
                  <Plot.Parametric
                    key={`param-${idx}`}
                    xy={compiled.xyFn}
                    domain={compiled.tDomain || [0, 2 * Math.PI]}
                    color={color}
                    weight={2.5}
                  />
                );
              }
              if (compiled.kind === "ofX" && compiled.fn) {
                return (
                  <Plot.OfX
                    key={`curve-${idx}`}
                    y={compiled.fn}
                    color={color}
                    weight={2.5}
                  />
                );
              }
              return null;
            })}

            {visibleKeyPoints.map(({ color, point }, kpIdx) => (
              <React.Fragment key={`kp-${kpIdx}-${point.kind}-${point.x}-${point.y}`}>
                <Point x={point.x} y={point.y} color={color} />
                <Text
                  x={point.x}
                  y={point.y}
                  attach="ne"
                  attachDistance={10}
                  size={11}
                  color={color}
                >
                  {point.label}
                </Text>
              </React.Fragment>
            ))}

            {showTangentLine &&
              primaryFnCurve?.compiled.fn &&
              probeY !== null &&
              tangentSlope !== null && (
                <Line.Segment
                  point1={[
                    viewBox.x[0] - 2,
                    probeY + tangentSlope * (viewBox.x[0] - 2 - probeX),
                  ]}
                  point2={[
                    viewBox.x[1] + 2,
                    probeY + tangentSlope * (viewBox.x[1] + 2 - probeX),
                  ]}
                  color="#f59e0b"
                  style="dashed"
                  weight={2}
                  opacity={0.9}
                />
              )}

            {primaryFnCurve?.compiled.fn && probeY !== null && (
              <MovablePoint
                point={[probeX, probeY]}
                color={primaryFnCurve.color}
                constrain={([nx]) => {
                  const ny = primaryFnCurve.compiled.fn!(nx);
                  return [nx, Number.isFinite(ny) ? ny : probeY];
                }}
                onMove={([nx]) => setProbeX(nx)}
              />
            )}
          </Mafs>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-background">
            <Suspense
              fallback={
                <div className="flex flex-col items-center gap-2 text-xs text-muted-foreground p-6">
                  <Loader2 className="w-4 h-4 animate-spin text-primary" />
                  <span>Loading GeoGebra Graphing Calculator...</span>
                </div>
              }
            >
              <LazyGeogebra
                key={ggbAppName}
                id={ggbIdRef.current}
                appName={ggbAppName}
                width="100%"
                height={height}
                showToolBar={true}
                showAlgebraInput={true}
                showMenuBar={ggbAppName === "classic"}
                showResetIcon={true}
                appletOnLoad={() => {
                  setGgbLoaded(true);
                  pushExpressionsToGeogebra();
                }}
              />
            </Suspense>
          </div>
        )}
      </div>

      {/* Key Landmarks & Integral Region Readout Strip */}
      {engine === "plotter" &&
        ((showKeyPoints &&
          (visibleKeyPoints.length > 0 ||
            hiddenRootsCount > 0 ||
            (hideSolutionPoints && revealRoots))) ||
          (integralOverlay && integralPolygonPoints.length > 2)) && (
          <div className="border-t border-border/30 bg-muted/5 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums min-w-0">
              {integralOverlay && integralPolygonPoints.length > 2 && (
                <>
                  <span className="font-sans font-medium text-primary">
                    Shaded area: [{integralOverlay.lowerLatex}, {integralOverlay.upperLatex}]
                  </span>
                  {showKeyPoints && visibleKeyPoints.length > 0 && (
                    <span aria-hidden="true">·</span>
                  )}
                </>
              )}
              {showKeyPoints && (
                <>
                  <span className="font-sans font-medium text-foreground/80">Key points:</span>
                  {visibleKeyPoints.length > 0 ? (
                    visibleKeyPoints.slice(0, 6).map(({ point }, idx) => (
                      <React.Fragment key={`kp-txt-${idx}`}>
                        {idx > 0 && <span aria-hidden="true">·</span>}
                        <span>{point.label}</span>
                      </React.Fragment>
                    ))
                  ) : (
                    <span className="font-sans">Intercepts hidden in Learning Mode</span>
                  )}
                </>
              )}
            </div>
            {showKeyPoints && hideSolutionPoints && (hiddenRootsCount > 0 || revealRoots) && (
              <button
                type="button"
                onClick={() => setRevealRoots((r) => !r)}
                className="text-[11px] font-medium text-primary hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                {revealRoots ? "Hide Roots" : `Reveal Roots (${hiddenRootsCount})`}
              </button>
            )}
          </div>
        )}

      {/* Collapsible Probe Slider & (x, f(x)) Values Table */}
      {engine === "plotter" && (showTable || showTangentLine) && (
        <div className="border-t border-border/30 bg-muted/5 px-3 py-2 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            {showTable ? (
              <div className="flex items-center gap-2">
                <span className="font-medium text-foreground">Values Table</span>
                <div className="inline-flex items-center rounded border border-border/50 bg-background p-0.5">
                  {([0.5, 1, 2] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setTableStep(s)}
                      className={cn(
                        "px-1.5 py-0.5 rounded font-mono tabular-nums cursor-pointer transition-colors",
                        tableStep === s
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      Δ{s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <span className="font-medium text-foreground">Tangent Slope Inspector</span>
            )}

            <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
              <label
                htmlFor={`${ggbIdRef.current}-probe-x`}
                className="font-medium text-foreground/80 whitespace-nowrap"
              >
                Probe x
              </label>
              {primaryFnCurve && (
                <div className="w-24 sm:w-28 flex items-center">
                  <Slider
                    aria-label="Scrub probe x value"
                    min={Math.round(viewBox.x[0] * 10) / 10}
                    max={Math.round(viewBox.x[1] * 10) / 10}
                    step={0.1}
                    value={[
                      Math.max(
                        Math.round(viewBox.x[0] * 10) / 10,
                        Math.min(Math.round(viewBox.x[1] * 10) / 10, probeX)
                      ),
                    ]}
                    onValueChange={(vals) => {
                      const next = Array.isArray(vals) ? vals[0] : vals;
                      if (typeof next === "number" && Number.isFinite(next)) {
                        setProbeX(Math.round(next * 100) / 100);
                      }
                    }}
                  />
                </div>
              )}
              <input
                id={`${ggbIdRef.current}-probe-x`}
                type="number"
                step="0.25"
                value={Number.isFinite(probeX) ? probeX : 0}
                aria-label="Probe x value"
                onChange={(e) => {
                  const parsed = parseFloat(e.target.value);
                  if (Number.isFinite(parsed)) {
                    setProbeX(Math.max(-500, Math.min(500, parsed)));
                  }
                }}
                className="w-16 h-6 rounded border border-border/50 bg-background px-1.5 font-mono tabular-nums text-[11px] text-foreground outline-none focus-visible:border-primary/50"
              />
              {probeY !== null && (
                <span className="font-mono tabular-nums text-foreground">
                  y = {probeY.toFixed(3).replace(/\.?0+$/, "") || "0"}
                </span>
              )}
              {showTangentLine && tangentSlope !== null && (
                <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  · f&apos;(x) = {tangentSlope.toFixed(3).replace(/\.?0+$/, "") || "0"}
                </span>
              )}
            </div>
          </div>

          {showTable && (
            valueTableRows.length > 0 ? (
              <div className="max-h-36 overflow-y-auto scrollbar-custom rounded-lg border border-border/40 bg-background">
                <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-border/30 bg-muted/20 text-muted-foreground">
                      <th className="py-1 px-2.5 font-medium">x</th>
                      <th className="py-1 px-2.5 font-medium">f(x)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {valueTableRows.map((row) => {
                      const isMaskedRoot =
                        hideSolutionPoints &&
                        !revealRoots &&
                        row.valid &&
                        row.y !== null &&
                        Math.abs(row.y) < 1e-6;
                      return (
                        <tr
                          key={row.x}
                          className="border-b border-border/20 last:border-b-0 hover:bg-muted/20"
                        >
                          <td className="py-1 px-2.5 text-muted-foreground">{row.x}</td>
                          <td className="py-1 px-2.5 text-foreground">
                            {isMaskedRoot
                              ? "Hidden root"
                              : row.valid && row.y !== null
                                ? row.y
                                : "undefined"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-[11px] text-muted-foreground">
                Add a y = f(x) curve to inspect its value table.
              </div>
            )
          )}
        </div>
      )}

      {/* Expression List & Controls */}
      <div className="border-t border-border/40 bg-muted/10 p-2.5 space-y-1.5">
        {compiledCurves.length === 0 ? (
          <div className="text-xs text-muted-foreground px-1 py-1">
            No expressions plotted yet. Add a function below (e.g. x^2 - 4, sin(x), x^2 + y^2 = 9, (2cos(t), sin(t))).
          </div>
        ) : (
          compiledCurves.map(({ item, idx, color, visible, compiled }) => {
            const isSyncedCurve = Boolean(item.id?.startsWith("problem-"));
            return (
              <div
                key={item.id || `${item.expression}-${idx}`}
                className="flex items-center gap-2 rounded-lg border border-border/40 bg-background/80 px-2.5 py-1.5"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                />
                {editable && onChangeExpressions && !isSyncedCurve ? (
                  <Input
                    value={item.expression}
                    aria-label={`Curve expression ${idx + 1}`}
                    onChange={(e) => {
                      const next = expressions.map((cur, i) =>
                        i === idx ? { ...cur, expression: e.target.value } : cur
                      );
                      onChangeExpressions(next);
                    }}
                    className="h-7 text-xs font-mono border-0 bg-transparent px-1 focus-visible:ring-0 shadow-none"
                  />
                ) : (
                  <span className="text-xs font-mono text-foreground flex-1 truncate">
                    {item.label || item.expression}
                  </span>
                )}

                {!compiled.ok && (
                  <span className="text-[11px] text-destructive truncate max-w-[160px]" title={compiled.error}>
                    {compiled.error || "Invalid"}
                  </span>
                )}

                {onChangeExpressions && (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={visible ? "Hide curve" : "Show curve"}
                      onClick={() => {
                        const next = expressions.map((cur, i) =>
                          i === idx ? { ...cur, visible: !visible } : cur
                        );
                        onChangeExpressions(next);
                      }}
                      className="h-6 w-6 text-muted-foreground hover:text-foreground shrink-0"
                    >
                      {visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </Button>
                    {!isSyncedCurve && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove curve ${idx + 1}`}
                        onClick={() => {
                          onChangeExpressions(expressions.filter((_, i) => i !== idx));
                        }}
                        className="h-6 w-6 text-muted-foreground hover:text-destructive shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </>
                )}
              </div>
            );
          })
        )}

        {editable && onChangeExpressions && (
          <div className="flex items-center gap-1.5 pt-1">
            <Input
              value={newExprInput}
              onChange={(e) => setNewExprInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCurve();
                }
              }}
              placeholder="Add curve (e.g. x^2 - 4, x^2 + y^2 = 9, (2cos(t), sin(t)))"
              aria-label="Add curve expression"
              className="h-8 text-xs font-mono focus-visible:ring-0 focus-visible:border-primary/50"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddCurve}
              disabled={!newExprInput.trim()}
              className="h-8 px-3 text-xs gap-1 shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Plot
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
