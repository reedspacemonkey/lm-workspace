/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ComputeEngine,
  compile,
  expand,
  factor,
  N,
  simplify,
  type Expression,
} from "@cortex-js/compute-engine";
import { simplifyExpression, solveEquation } from "@taskbase/mathsteps";

function extractSolveExpressions(
  rawSols: unknown,
  primaryVar: string
): Expression[] {
  if (!rawSols) return [];
  if (Array.isArray(rawSols)) {
    return rawSols as Expression[];
  }
  if (typeof rawSols === "object") {
    const rec = rawSols as Record<string, Expression>;
    if (rec[primaryVar]) return [rec[primaryVar]];
    return Object.values(rec).filter(Boolean);
  }
  return [];
}

export type MathSubject =
  | "auto"
  | "basic"
  | "prealgebra"
  | "algebra"
  | "trigonometry"
  | "precalculus"
  | "calculus";

export type MathSolveAction =
  | "auto"
  | "solve"
  | "simplify"
  | "factor"
  | "expand"
  | "diff"
  | "integrate"
  | "eval";

export type MathProblemKind =
  | "incomplete"
  | "arithmetic"
  | "equation"
  | "system"
  | "inequality"
  | "algebraic"
  | "trigonometric"
  | "derivative"
  | "integral"
  | "limit"
  | "matrix";

export interface MathProblemAnalysis {
  valid: boolean;
  validationError?: string;
  cleanedLatex: string;
  normalizedAscii: string;
  kind: MathProblemKind;
  kindLabel: string;
  primaryVariable: string;
  variables: string[];
  recommendedAction: Exclude<MathSolveAction, "auto">;
  suggestedActions: {
    action: Exclude<MathSolveAction, "auto">;
    label: string;
    description: string;
  }[];
  conceptTitle: string;
  strategySummary: string;
  plottableExpressions: string[];
}

export interface MathStepItem {
  title: string;
  detail: string;
  latex?: string;
  ascii?: string;
}

export interface MathSolveResult {
  ok: boolean;
  error?: string;
  action: Exclude<MathSolveAction, "auto">;
  actionLabel: string;
  analysis: MathProblemAnalysis;
  resultLatex: string;
  resultText: string;
  numericApprox?: string;
  steps: MathStepItem[];
  hints: string[];
  engine: "compute-engine" | "mathsteps" | "sympy" | "error";
}

export interface StepCheckResult {
  valid: boolean;
  isCorrect: boolean;
  isEquivalent: boolean;
  feedback: string;
}

export type InequalityOperator = ">" | ">=" | "<" | "<=";

export interface CompiledGraphCurve {
  ok: boolean;
  kind: "ofX" | "vertical" | "inequality" | "parametric" | "invalid";
  fn?: (x: number) => number;
  xyFn?: (t: number) => [number, number];
  tDomain?: [number, number];
  parametricXTex?: string;
  parametricYTex?: string;
  conicInfo?: {
    shape: "circle" | "ellipse";
    cx: number;
    cy: number;
    rx: number;
    ry: number;
  };
  constantX?: number;
  inequalityAxis?: "y" | "x";
  inequalityOp?: InequalityOperator;
  normalizedExpr: string;
  label: string;
  error?: string;
}

export interface GraphKeyPoint {
  x: number;
  y: number;
  kind: "root" | "y-intercept" | "extremum" | "intersection";
  label: string;
}

export interface GraphExpressionSpec {
  id?: string;
  expression: string;
  label?: string;
  color?: string;
  visible?: boolean;
}

export interface GraphArtifactPayload {
  title?: string;
  expressions: GraphExpressionSpec[];
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
  engine?: "plotter" | "geogebra";
}

export interface GraphTableRow {
  x: number;
  y: number | null;
  valid: boolean;
}

export interface DefiniteIntegralOverlay {
  lower: number;
  upper: number;
  lowerLatex: string;
  upperLatex: string;
  expression: string;
  variable: string;
}

let sharedCe: ComputeEngine | null = null;

export function getSharedComputeEngine(): ComputeEngine {
  if (!sharedCe) {
    sharedCe = new ComputeEngine();
    try {
      sharedCe.declare("x", "real");
    } catch {
      // Ignore duplicate declaration diagnostics
    }
  }
  return sharedCe;
}

export function cleanMathInput(raw: string): string {
  let out = String(raw ?? "").trim();
  if (!out) return "";
  for (let i = 0; i < 4; i++) {
    const next = out.replace(/\\placeholder(?:\[[^\]]*\])?\{([^{}]*)\}/g, "$1");
    if (next === out) break;
    out = next;
  }
  out = out
    .replace(/\\placeholder\b(?:\[[^\]]*\])?/g, "")
    .replace(/\\left/g, "")
    .replace(/\\right/g, "")
    .replace(/^\$+|\$+$/g, "")
    .trim();
  return out;
}

export function validateMathInput(rawLatex: string): {
  valid: boolean;
  cleaned: string;
  message?: string;
} {
  const cleaned = cleanMathInput(rawLatex);
  if (!cleaned) {
    return {
      valid: false,
      cleaned: "",
      message: "Enter a math expression or equation first.",
    };
  }

  // Check balanced delimiters
  let curly = 0;
  let paren = 0;
  let bracket = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (cleaned[i - 1] === "\\") continue;
    if (ch === "{") curly++;
    else if (ch === "}") curly--;
    else if (ch === "(") paren++;
    else if (ch === ")") paren--;
    else if (ch === "[") bracket++;
    else if (ch === "]") bracket--;
    if (curly < 0 || paren < 0 || bracket < 0) {
      return {
        valid: false,
        cleaned,
        message: "Unmatched closing bracket or parenthesis. Check your grouping.",
      };
    }
  }
  if (curly !== 0 || paren !== 0 || bracket !== 0) {
    return {
      valid: false,
      cleaned,
      message: "Finish closing all parentheses, brackets, or braces before solving.",
    };
  }

  // Detect empty fraction/root numerator/denominator placeholders
  if (/\\frac\s*\{\s*\}\s*\{|\{\s*\}\s*\}$/.test(cleaned) && /\\frac/.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      message: "Fill in both the numerator and denominator of the fraction.",
    };
  }

  // Detect trailing dangling operators cleanly
  const asciiPreview = latexToReadableAscii(cleaned);
  if (/[+\-*/^=(]$/.test(asciiPreview) || /\\(?:cdot|times|div|pm)\s*$/.test(cleaned)) {
    return {
      valid: false,
      cleaned,
      message: `Incomplete expression: finish typing after "${asciiPreview.slice(-1)}".`,
    };
  }
  if (/^[*/^=]/.test(asciiPreview)) {
    return {
      valid: false,
      cleaned,
      message: `Expression cannot start with "${asciiPreview[0]}".`,
    };
  }

  return { valid: true, cleaned };
}

export function latexToReadableAscii(rawLatex: string): string {
  let expr = cleanMathInput(rawLatex);
  if (!expr) return "";

  expr = expr
    .replace(/\\cdot|\\times/g, "*")
    .replace(/\\div/g, "/")
    .replace(/\\pi\b/g, "pi")
    .replace(/\\theta\b/g, "theta")
    .replace(/\\le\b|\\leq\b/g, "<=")
    .replace(/\\ge\b|\\geq\b/g, ">=")
    .replace(/\\ne\b|\\neq\b/g, "!=")
    .replace(/\\ln\b/g, "log")
    .replace(/\\log\b/g, "log")
    .replace(/\\sin\b/g, "sin")
    .replace(/\\cos\b/g, "cos")
    .replace(/\\tan\b/g, "tan")
    .replace(/\\sec\b/g, "sec")
    .replace(/\\csc\b/g, "csc")
    .replace(/\\cot\b/g, "cot")
    .replace(/\\arcsin\b/g, "asin")
    .replace(/\\arccos\b/g, "acos")
    .replace(/\\arctan\b/g, "atan")
    .replace(/\\abs\b/g, "abs")
    .replace(/\\operatorname\{([^{}]+)\}/g, "$1")
    .replace(/\\mathrm\{([^{}]+)\}/g, "$1");

  for (let i = 0; i < 6; i++) {
    const prev = expr;
    expr = expr
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "(($1)/($2))")
      .replace(/\\sqrt\[([^{}]+)\]\{([^{}]+)\}/g, "(($2)^(1/($1)))")
      .replace(/\\sqrt\{([^{}]+)\}/g, "sqrt($1)");
    if (expr === prev) break;
  }

  expr = expr
    .replace(/\^\{([^{}]+)\}/g, "^($1)")
    .replace(/\{/g, "(")
    .replace(/\}/g, ")");

  return expr.replace(/\s+/g, " ").trim();
}

const KNOWN_VARIABLES_PRIORITY = ["x", "t", "y", "z", "n", "a", "b"];

function extractVariables(expr: any): string[] {
  try {
    const unknowns: unknown = expr?.unknowns;
    if (Array.isArray(unknowns)) {
      return unknowns.filter((u): u is string => typeof u === "string" && u.length > 0);
    }
  } catch {
    // ignore
  }
  return [];
}

function pickPrimaryVariable(variables: string[], latex: string): string {
  if (variables.length === 0) {
    const match = latex.match(/\b([a-zA-Z])\b/);
    return match && !["d", "e", "i"].includes(match[1].toLowerCase()) ? match[1] : "x";
  }
  for (const preferred of KNOWN_VARIABLES_PRIORITY) {
    if (variables.includes(preferred)) return preferred;
  }
  return variables[0];
}

export function splitTopLevelMathList(raw: string): string[] {
  const cleaned = cleanMathInput(raw);
  if (!cleaned) return [];
  const parts: string[] = [];
  let current = "";
  let paren = 0;
  let bracket = 0;
  let curly = 0;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const escaped = i > 0 && cleaned[i - 1] === "\\";
    if (!escaped) {
      if (ch === "(") paren++;
      else if (ch === ")" && paren > 0) paren--;
      else if (ch === "[") bracket++;
      else if (ch === "]" && bracket > 0) bracket--;
      else if (ch === "{") curly++;
      else if (ch === "}" && curly > 0) curly--;
    }

    const atTopLevel = paren === 0 && bracket === 0 && curly === 0;
    if (atTopLevel && (ch === ";" || ch === "\n" || ch === "\r")) {
      const trimmed = current.trim();
      if (trimmed) parts.push(trimmed);
      current = "";
    } else {
      current += ch;
    }
  }
  const tail = current.trim();
  if (tail) parts.push(tail);
  return parts;
}

export interface DefiniteIntegralSpec {
  lowerLatex: string;
  upperLatex: string;
  bodyLatex: string;
  variable: string;
}

function readLatexScriptArg(
  source: string,
  startIdx: number
): { value: string; nextIdx: number } | null {
  let idx = startIdx;
  while (idx < source.length && /\s/.test(source[idx])) idx++;
  if (idx >= source.length) return null;

  if (source[idx] === "{") {
    let depth = 0;
    const contentStart = idx + 1;
    for (let i = idx; i < source.length; i++) {
      const ch = source[i];
      const escaped = i > 0 && source[i - 1] === "\\";
      if (!escaped) {
        if (ch === "{") depth++;
        else if (ch === "}") {
          depth--;
          if (depth === 0) {
            return {
              value: source.slice(contentStart, i).trim(),
              nextIdx: i + 1,
            };
          }
        }
      }
    }
    return null;
  }

  if (source[idx] === "\\") {
    const cmdMatch = source.slice(idx).match(/^\\[a-zA-Z]+/);
    if (cmdMatch) {
      return {
        value: cmdMatch[0],
        nextIdx: idx + cmdMatch[0].length,
      };
    }
  }

  if (source[idx] === "-") {
    const negNumMatch = source.slice(idx).match(/^-\d+(?:\.\d+)?/);
    if (negNumMatch) {
      return { value: negNumMatch[0], nextIdx: idx + negNumMatch[0].length };
    }
    if (idx + 1 < source.length) {
      return { value: source.slice(idx, idx + 2), nextIdx: idx + 2 };
    }
  }

  const numMatch = source.slice(idx).match(/^\d+(?:\.\d+)?/);
  if (numMatch) {
    return { value: numMatch[0], nextIdx: idx + numMatch[0].length };
  }

  return { value: source[idx], nextIdx: idx + 1 };
}

function stripTrailingDifferential(rawBody: string): {
  bodyLatex: string;
  variable: string;
} {
  const trimmed = rawBody.trim();
  const spacedMatch = trimmed.match(
    /^(.*?)(?:\\[,;:!]\s*|\s+)(?:\\mathrm\{d\}|d)([a-zA-Z])\s*$/
  );
  if (spacedMatch && spacedMatch[1].trim()) {
    return {
      bodyLatex: spacedMatch[1].trim(),
      variable: spacedMatch[2],
    };
  }
  const tightMatch = trimmed.match(
    /^(.*[\d\)\}])(?:\\mathrm\{d\}|d)([a-zA-Z])\s*$/
  );
  if (tightMatch && tightMatch[1].trim()) {
    return {
      bodyLatex: tightMatch[1].trim(),
      variable: tightMatch[2],
    };
  }
  return { bodyLatex: trimmed, variable: "x" };
}

export function parseDefiniteIntegralSpec(
  cleanedLatex: string
): DefiniteIntegralSpec | null {
  const trimmed = cleanMathInput(cleanedLatex);
  const headMatch = trimmed.match(/^\\int(?:\s*\\limits)?\s*/);
  if (!headMatch) return null;

  let cursor = headMatch[0].length;
  let lowerLatex: string | null = null;
  let upperLatex: string | null = null;

  for (let pass = 0; pass < 2; pass++) {
    while (cursor < trimmed.length && /\s/.test(trimmed[cursor])) cursor++;
    const marker = trimmed[cursor];
    if (marker === "_" && lowerLatex === null) {
      const arg = readLatexScriptArg(trimmed, cursor + 1);
      if (!arg) return null;
      lowerLatex = arg.value;
      cursor = arg.nextIdx;
    } else if (marker === "^" && upperLatex === null) {
      const arg = readLatexScriptArg(trimmed, cursor + 1);
      if (!arg) return null;
      upperLatex = arg.value;
      cursor = arg.nextIdx;
    } else {
      break;
    }
  }

  if (!lowerLatex || !upperLatex) return null;
  const rest = trimmed.slice(cursor).trim();
  if (!rest) return null;

  const { bodyLatex, variable } = stripTrailingDifferential(rest);
  if (!bodyLatex) return null;
  return {
    lowerLatex,
    upperLatex,
    bodyLatex,
    variable,
  };
}

export function extractDefiniteIntegralOverlay(
  rawLatex: string
): DefiniteIntegralOverlay | null {
  const cleaned = cleanMathInput(rawLatex);
  const spec = parseDefiniteIntegralSpec(cleaned);
  if (!spec) return null;
  const ce = getSharedComputeEngine();
  try {
    const lowerNum = Number(N(ce.parse(spec.lowerLatex)).valueOf());
    const upperNum = Number(N(ce.parse(spec.upperLatex)).valueOf());
    if (
      !Number.isFinite(lowerNum) ||
      !Number.isFinite(upperNum) ||
      Math.abs(lowerNum) > 1e4 ||
      Math.abs(upperNum) > 1e4 ||
      Math.abs(upperNum - lowerNum) < 1e-9
    ) {
      return null;
    }
    return {
      lower: Math.min(lowerNum, upperNum),
      upper: Math.max(lowerNum, upperNum),
      lowerLatex: spec.lowerLatex,
      upperLatex: spec.upperLatex,
      expression: spec.bodyLatex,
      variable: spec.variable,
    };
  } catch {
    return null;
  }
}

export function sampleDefiniteIntegralPolygon(
  fn: (x: number) => number,
  a: number,
  b: number,
  samples = 72
): [number, number][] {
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(b - a) < 1e-9) {
    return [];
  }
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const count = Math.max(12, Math.min(180, Math.floor(samples)));
  const dx = (hi - lo) / count;
  const pts: [number, number][] = [[lo, 0]];
  for (let i = 0; i <= count; i++) {
    const x = lo + i * dx;
    let y = NaN;
    try {
      y = fn(x);
    } catch {
      y = NaN;
    }
    if (!Number.isFinite(y) || Math.abs(y) > 1e5) {
      return [];
    }
    pts.push([x, y]);
  }
  pts.push([hi, 0]);
  return pts;
}

interface ParametricTupleSpec {
  xTex: string;
  yTex: string;
  isTrig: boolean;
}

function parseParametricTupleLatex(cleanedLatex: string): ParametricTupleSpec | null {
  const s = cleanMathInput(cleanedLatex);
  if (!s) return null;
  const open = s[0];
  const close = s[s.length - 1];
  if (!((open === "(" && close === ")") || (open === "[" && close === "]"))) {
    return null;
  }

  let paren = 0;
  let bracket = 0;
  let curly = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const escaped = i > 0 && s[i - 1] === "\\";
    if (!escaped) {
      if (ch === "(") paren++;
      else if (ch === ")") paren--;
      else if (ch === "[") bracket++;
      else if (ch === "]") bracket--;
      else if (ch === "{") curly++;
      else if (ch === "}") curly--;
    }
    if (i < s.length - 1 && paren === 0 && bracket === 0 && curly === 0) {
      return null;
    }
  }
  if (paren !== 0 || bracket !== 0 || curly !== 0) return null;

  const inner = s.slice(1, -1).trim();
  if (!inner || /(?:<=|>=|<|>|=|\\le\b|\\ge\b)/.test(inner)) return null;

  const commaIndices: number[] = [];
  paren = 0;
  bracket = 0;
  curly = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    const escaped = i > 0 && inner[i - 1] === "\\";
    if (!escaped) {
      if (ch === "(") paren++;
      else if (ch === ")" && paren > 0) paren--;
      else if (ch === "[") bracket++;
      else if (ch === "]" && bracket > 0) bracket--;
      else if (ch === "{") curly++;
      else if (ch === "}" && curly > 0) curly--;
      else if (ch === "," && paren === 0 && bracket === 0 && curly === 0) {
        commaIndices.push(i);
      }
    }
  }
  if (commaIndices.length !== 1) return null;
  const xTex = inner.slice(0, commaIndices[0]).trim();
  const yTex = inner.slice(commaIndices[0] + 1).trim();
  if (!xTex || !yTex) return null;

  const hasParamT = /(?<![a-zA-Z\\])t(?![a-zA-Z])/.test(inner);
  const hasXY = /(?<![a-zA-Z\\])[xy](?![a-zA-Z])/.test(inner);
  if (!hasParamT || hasXY) return null;

  const isTrig = /\\(?:sin|cos|tan|sec|csc|cot)\b|\b(?:sin|cos|tan|sec|csc|cot)\s*\(/i.test(
    inner
  );
  return { xTex, yTex, isTrig };
}

interface ImplicitConicSpec {
  shape: "circle" | "ellipse";
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

function tryParseImplicitConic(
  cleanedLatex: string,
  ce: ComputeEngine = getSharedComputeEngine()
): ImplicitConicSpec | null {
  const s = cleanMathInput(cleanedLatex);
  if (
    !s ||
    !s.includes("=") ||
    /(?:<=|>=|<|>|\\le\b|\\ge\b|\\leq\b|\\geq\b|;|\\begin\{)/.test(s) ||
    /\\(?:sin|cos|tan|sec|csc|cot|ln|log|int|lim|det)\b|\be\^/i.test(s)
  ) {
    return null;
  }

  const eqParts = s.split("=");
  if (eqParts.length !== 2) return null;
  const lhs = eqParts[0].trim();
  const rhs = eqParts[1].trim();
  if (!lhs || !rhs) return null;
  if (/^(?:y|x|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\))$/i.test(lhs)) return null;
  if (/^(?:y|x|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\))$/i.test(rhs)) return null;
  if (
    !/(?<![a-zA-Z\\])x(?![a-zA-Z])/.test(s) ||
    !/(?<![a-zA-Z\\])y(?![a-zA-Z])/.test(s)
  ) {
    return null;
  }

  try {
    const lhsExpr = ce.parse(lhs);
    const rhsExpr = ce.parse(rhs);
    const diffExpr = lhsExpr.sub(rhsExpr);
    const vars = extractVariables(diffExpr);
    if (vars.some((v) => v !== "x" && v !== "y")) return null;

    const compiled = compile(diffExpr);
    if (!compiled?.success || typeof compiled.run !== "function") return null;
    const f = (x: number, y: number): number => Number(compiled.run({ x, y }));

    const k = f(0, 0);
    const f10 = f(1, 0);
    const fm10 = f(-1, 0);
    const f01 = f(0, 1);
    const f0m1 = f(0, -1);
    const f11 = f(1, 1);
    if (![k, f10, fm10, f01, f0m1, f11].every(Number.isFinite)) return null;

    let A = (f10 + fm10 - 2 * k) / 2;
    let D = (f10 - fm10) / 2;
    let C = (f01 + f0m1 - 2 * k) / 2;
    let E = (f01 - f0m1) / 2;
    const B = f11 - (A + C + D + E + k);
    let K = k;

    if (Math.abs(B) > 1e-8 || A * C <= 1e-12) return null;

    // Verify exact degree <= 2 polynomial at 4 off-grid points
    const testPts: [number, number][] = [
      [2, 3],
      [-2, 1.5],
      [0.5, -2.5],
      [-1.5, -1],
    ];
    for (const [px, py] of testPts) {
      const actual = f(px, py);
      const expected = A * px * px + B * px * py + C * py * py + D * px + E * py + K;
      if (!Number.isFinite(actual) || Math.abs(actual - expected) > 1e-6) {
        return null;
      }
    }

    if (A < 0) {
      A = -A;
      C = -C;
      D = -D;
      E = -E;
      K = -K;
    }

    const rawCx = -D / (2 * A);
    const rawCy = -E / (2 * C);
    const rhsVal = (D * D) / (4 * A) + (E * E) / (4 * C) - K;
    if (!Number.isFinite(rhsVal) || rhsVal <= 1e-9) return null;

    const cleanScalar = (val: number): number => {
      const snapped = Number(val.toPrecision(12));
      return Object.is(snapped, -0) || Math.abs(snapped) < 1e-12 ? 0 : snapped;
    };
    const rx = cleanScalar(Math.sqrt(rhsVal / A));
    const ry = cleanScalar(Math.sqrt(rhsVal / C));
    if (!Number.isFinite(rx) || !Number.isFinite(ry) || rx <= 0 || ry <= 0) {
      return null;
    }

    const cx = cleanScalar(rawCx);
    const cy = cleanScalar(rawCy);
    return {
      shape: Math.abs(rx - ry) < 1e-6 ? "circle" : "ellipse",
      cx,
      cy,
      rx,
      ry,
    };
  } catch {
    return null;
  }
}

function solveEquationForYLatex(cleanedEquation: string): string | null {
  if (
    !/(?<![a-zA-Z\\])y(?![a-zA-Z])/.test(cleanedEquation) ||
    !/(?<![a-zA-Z\\])x(?![a-zA-Z])/.test(cleanedEquation)
  ) {
    return null;
  }
  try {
    const ce = getSharedComputeEngine();
    const sols = extractSolveExpressions(ce.parse(cleanedEquation).solve("y"), "y");
    if (sols.length > 0 && sols[0]?.latex) {
      return sols[0].latex;
    }
  } catch {
    // ignore
  }
  return null;
}

function extractSinglePlottableExpression(
  cleanedLatex: string,
  kind: MathProblemKind
): string[] {
  if (!cleanedLatex) return [];
  if (kind === "matrix" || kind === "incomplete") return [];

  if (parseParametricTupleLatex(cleanedLatex)) {
    return [cleanedLatex];
  }

  // Strip calculus operators if plotting integrand or inner expression
  const derivMatch = cleanedLatex.match(/^\\frac\{d\}\{d[a-zA-Z]\}\s*\(?(.+?)\)?$/);
  if (derivMatch) {
    return [derivMatch[1].trim()];
  }
  const defIntSpec = parseDefiniteIntegralSpec(cleanedLatex);
  if (defIntSpec) {
    return [defIntSpec.bodyLatex];
  }
  const intMatch = cleanedLatex.match(/^\\int\s*(.+?)(?:\\,?\s*d[a-zA-Z])?$/);
  if (intMatch) {
    return [intMatch[1].trim()];
  }
  const limMatch = cleanedLatex.match(/^\\lim_\{[^{}]+\}\s*(.+)$/);
  if (limMatch) {
    return [limMatch[1].trim()];
  }

  // Keep explicit 2D inequalities (y > ..., y <= ..., x >= ...) intact for Plot.Inequality
  if (
    /^(?:y|x|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\)|h\s*\(\s*x\s*\))\s*(?:<=|>=|<|>|\\le\b|\\ge\b|\\leq\b|\\geq\b)/i.test(
      cleanedLatex
    )
  ) {
    return [cleanedLatex];
  }

  if (
    kind === "inequality" ||
    /(?:<=|>=|<|>|\\le\b|\\ge\b|\\leq\b|\\geq\b)/.test(cleanedLatex)
  ) {
    const ineqMatch = cleanedLatex.match(
      /^(.+?)(<=|>=|<|>|\\le\b|\\ge\b|\\leq\b|\\geq\b)(.+)$/
    );
    if (ineqMatch) {
      const lhs = ineqMatch[1].trim();
      const rhs = ineqMatch[3].trim();
      if (rhs === "0") return [lhs];
      if (lhs === "0") return [rhs];
      if (lhs && rhs) return [`${lhs} - (${rhs})`];
    }
  }

  if (cleanedLatex.includes("=")) {
    const [lhsRaw, rhsRaw] = cleanedLatex.split("=", 2);
    const lhs = (lhsRaw || "").trim();
    const rhs = (rhsRaw || "").trim();
    if (/^(?:y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\))$/i.test(lhs)) {
      return rhs ? [rhs] : [];
    }
    if (/^(?:y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\))$/i.test(rhs)) {
      return lhs ? [lhs] : [];
    }
    if (tryParseImplicitConic(cleanedLatex, getSharedComputeEngine())) {
      return [cleanedLatex];
    }
    const solvedY = solveEquationForYLatex(cleanedLatex);
    if (solvedY) {
      return [solvedY];
    }
    if (lhs && rhs) {
      if (rhs === "0") return [lhs];
      if (lhs === "0") return [rhs];
      return [`${lhs} - (${rhs})`];
    }
  }

  return [cleanedLatex];
}

function extractPlottableExpressions(cleanedLatex: string, kind: MathProblemKind): string[] {
  if (!cleanedLatex) return [];
  if (kind === "matrix" || kind === "incomplete") return [];

  const parts = splitTopLevelMathList(cleanedLatex);
  if (parts.length > 1) {
    const out: string[] = [];
    for (const part of parts) {
      for (const expr of extractSinglePlottableExpression(part, kind)) {
        if (expr && !out.includes(expr)) {
          out.push(expr);
        }
      }
    }
    return out;
  }

  return extractSinglePlottableExpression(cleanedLatex, kind);
}

export function analyzeMathProblem(
  rawLatex: string,
  subject: MathSubject = "auto"
): MathProblemAnalysis {
  const validation = validateMathInput(rawLatex);
  const cleaned = validation.cleaned;
  const ascii = latexToReadableAscii(cleaned);

  if (!validation.valid) {
    return {
      valid: false,
      validationError: validation.message,
      cleanedLatex: cleaned,
      normalizedAscii: ascii,
      kind: "incomplete",
      kindLabel: "Incomplete Input",
      primaryVariable: "x",
      variables: [],
      recommendedAction: "simplify",
      suggestedActions: [
        { action: "simplify", label: "Simplify", description: "Simplify the expression" },
      ],
      conceptTitle: "Check Expression Syntax",
      strategySummary: validation.message || "Finish typing a valid math expression.",
      plottableExpressions: [],
    };
  }

  const ce = getSharedComputeEngine();
  let ceExpr: any = null;
  let astJson: any = null;
  let variables: string[] = [];
  try {
    ceExpr = ce.parse(cleaned);
    astJson = ceExpr?.json;
    variables = extractVariables(ceExpr);
  } catch {
    // Fall back to pattern inspection
  }

  const topParts = splitTopLevelMathList(cleaned);
  const isEquationSystem =
    topParts.length >= 2 &&
    topParts.every(
      (part) =>
        part.includes("=") && !/(?:<=|>=|<|>|\\le|\\ge|\\leq|\\geq)/.test(part)
    );
  if (isEquationSystem) {
    const mergedVars = new Set<string>(variables);
    for (const part of topParts) {
      try {
        for (const v of extractVariables(ce.parse(part))) {
          mergedVars.add(v);
        }
      } catch {
        // ignore single malformed part
      }
    }
    if (mergedVars.size > 0) {
      variables = Array.from(mergedVars);
    }
  }

  const primaryVar = pickPrimaryVariable(variables, cleaned);
  const head = Array.isArray(astJson) ? String(astJson[0]) : "";

  let kind: MathProblemKind = "arithmetic";
  let kindLabel = "Arithmetic Expression";
  let recommendedAction: Exclude<MathSolveAction, "auto"> = "eval";
  let conceptTitle = "Order of Operations & Exact Arithmetic";
  let strategySummary =
    "Evaluate parentheses, exponents, multiplication/division, and addition/subtraction in order.";

  const hasTrig = /\\(?:sin|cos|tan|sec|csc|cot|arcsin|arccos|arctan)\b|\b(?:sin|cos|tan)\s*\(/i.test(
    cleaned
  );
  const hasIntegral = /\\int\b/.test(cleaned) || head === "Integrate";
  const hasDefiniteIntegral = Boolean(parseDefiniteIntegralSpec(cleaned));
  const hasDerivative =
    /\\frac\{d\}\{d[a-zA-Z]\}|\\partial\b/.test(cleaned) ||
    head === "D" ||
    head === "Derivative";
  const hasLimit = /\\lim\b/.test(cleaned) || head === "Limit";
  const hasMatrix = /\\begin\{[pbv]?matrix\}|\\begin\{pmatrix\}|\\begin\{bmatrix\}/.test(cleaned);
  const hasInequality =
    !isEquationSystem &&
    (head === "Less" ||
      head === "Greater" ||
      head === "LessEqual" ||
      head === "GreaterEqual" ||
      /(?:<=|>=|<|>|\\le|\\ge|\\leq|\\geq)/.test(cleaned));
  const hasEquals = head === "Equal" || cleaned.includes("=");

  const conicSpec =
    hasEquals && !isEquationSystem && !hasInequality
      ? tryParseImplicitConic(cleaned, ce)
      : null;
  const paramSpec =
    !hasEquals && !hasInequality && !hasMatrix
      ? parseParametricTupleLatex(cleaned)
      : null;

  if (hasMatrix) {
    kind = "matrix";
    if (/\\det\b|\\begin\{vmatrix\}/.test(cleaned)) {
      kindLabel = "Matrix Determinant";
      recommendedAction = "eval";
      conceptTitle = "Matrix Determinant";
      strategySummary =
        "For 2×2 matrices compute ad − bc; for larger square matrices apply cofactor expansion or Gaussian elimination.";
    } else if (/\^\{\s*-1\s*\}|\^-1\b|\\operatorname\{inv\}/i.test(cleaned)) {
      kindLabel = "Matrix Inverse";
      recommendedAction = "eval";
      conceptTitle = "Matrix Inverse";
      strategySummary =
        "Verify det(A) ≠ 0 first, then apply the 2×2 adjugate formula (1/det)[d, -b; -c, a] or Gauss-Jordan elimination [A | I] → [I | A⁻¹].";
    } else if (/\^\{\s*(?:\\mathsf\{T\}|\\top|T)\s*\}|\^T\b/.test(cleaned)) {
      kindLabel = "Matrix Transpose";
      recommendedAction = "eval";
      conceptTitle = "Matrix Transpose";
      strategySummary =
        "Reflect entries across the main diagonal so row i, column j moves to row j, column i.";
    } else if (/\\(?:operatorname|text|mathrm)\{rref\}/i.test(cleaned)) {
      kindLabel = "Matrix RREF";
      recommendedAction = "eval";
      conceptTitle = "Reduced Row Echelon Form";
      strategySummary =
        "Use elementary row operations (swap, scale, row-add) to produce leading 1s with zeros above and below each pivot.";
    } else {
      kindLabel = "Matrix / Linear Algebra";
      recommendedAction = "eval";
      conceptTitle = "Matrix Operations";
      strategySummary =
        "Verify matching dimensions for addition/subtraction or matching inner dimensions for matrix multiplication.";
    }
  } else if (isEquationSystem) {
    kind = "system";
    kindLabel = "System of Equations";
    recommendedAction = "solve";
    conceptTitle = "Solving Systems of Equations";
    strategySummary =
      topParts.length >= 3 || variables.length >= 3
        ? "Write the augmented matrix [A | b] and apply Gauss-Jordan row reduction to isolate every variable."
        : "Use linear elimination (add or subtract scaled equations) or substitution to eliminate one variable, solve for the remaining unknown, then back-substitute.";
  } else if (hasDerivative || (subject === "calculus" && /^d\/d[a-zA-Z]/.test(ascii))) {
    kind = "derivative";
    kindLabel = "Derivative (Calculus)";
    recommendedAction = "diff";
    conceptTitle = "Differentiation Rules";
    strategySummary =
      "Identify whether to apply the power rule, product/quotient rule, or chain rule on outer and inner functions.";
  } else if (hasIntegral) {
    kind = "integral";
    kindLabel = hasDefiniteIntegral
      ? "Definite Integral (Calculus)"
      : "Integral (Calculus)";
    recommendedAction = "integrate";
    conceptTitle = hasDefiniteIntegral
      ? "Fundamental Theorem of Calculus"
      : "Antiderivative & Substitution";
    strategySummary = hasDefiniteIntegral
      ? "Find an antiderivative F(x), evaluate F(b) − F(a) at the upper and lower limits, and omit + C."
      : "Match basic antiderivative forms first, or look for a u-substitution or integration by parts.";
  } else if (hasLimit) {
    kind = "limit";
    kindLabel = "Limit";
    recommendedAction = "eval";
    conceptTitle = "Limit Evaluation";
    strategySummary =
      "Test direct substitution first; if indeterminate (0/0), factor, rationalize, or apply L'Hopital's rule.";
  } else if (hasInequality) {
    kind = "inequality";
    kindLabel = "Inequality";
    recommendedAction = "solve";
    conceptTitle = "Solving Inequalities";
    strategySummary =
      "Isolate the variable like an equation, remembering to flip the inequality sign if multiplying or dividing by a negative number.";
  } else if (paramSpec) {
    kind = paramSpec.isTrig ? "trigonometric" : "algebraic";
    kindLabel = "Parametric Curve (2D)";
    recommendedAction = "simplify";
    conceptTitle = "Parametric Equations (x(t), y(t))";
    strategySummary =
      "Trace points (x(t), y(t)) across the parameter domain t; eliminate t if needed to reveal the Cartesian curve.";
  } else if (conicSpec) {
    kind = "equation";
    kindLabel =
      conicSpec.shape === "circle"
        ? "Circle Equation (Conic)"
        : "Ellipse Equation (Conic)";
    recommendedAction = "simplify";
    conceptTitle =
      conicSpec.shape === "circle"
        ? "Circle Standard Form"
        : "Ellipse Standard Form";
    strategySummary =
      "Complete the square in x and y to match (x − h)²/a² + (y − k)²/b² = 1, then read center (h, k) and radii.";
  } else if (hasEquals) {
    kind = "equation";
    const isFunctionDef = /^(?:y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\))\s*=/.test(cleaned);
    if (isFunctionDef) {
      kind = "algebraic";
      kindLabel = hasTrig ? "Trigonometric Function" : "Function Definition";
      recommendedAction = "simplify";
      conceptTitle = "Analyzing Functions";
      strategySummary =
        "Check domain, intercepts (set f(x)=0 or x=0), and end behavior or derivative slopes.";
    } else {
      const isQuadratic = /\^2|\^\{2\}/.test(cleaned);
      kindLabel = isQuadratic
        ? "Quadratic / Polynomial Equation"
        : hasTrig
          ? "Trigonometric Equation"
          : "Algebraic Equation";
      recommendedAction = "solve";
      conceptTitle = isQuadratic
        ? "Solving Quadratic Equations"
        : "Isolating the Unknown Variable";
      strategySummary = isQuadratic
        ? "Move all terms to one side (= 0), check if it factors cleanly, or apply the quadratic formula (−b ± √(b² − 4ac)) / 2a."
        : `Combine like terms on each side, then undo addition/subtraction before multiplication/division to isolate ${primaryVar}.`;
    }
  } else if (variables.length > 0 || hasTrig) {
    kind = hasTrig ? "trigonometric" : "algebraic";
    kindLabel = hasTrig ? "Trigonometric Expression" : "Algebraic Expression";
    const hasPower = /\^[2-9]|\^\{[2-9]/.test(cleaned);
    recommendedAction = hasPower ? "factor" : "simplify";
    conceptTitle = hasPower ? "Factoring & Simplifying Polynomials" : "Simplifying Expressions";
    strategySummary = hasPower
      ? "Check for a greatest common factor (GCF), difference of squares, or trinomial factoring."
      : "Distribute parentheses first, then combine like terms with matching variable powers.";
  }

  const actionsMap: Record<
    Exclude<MathSolveAction, "auto">,
    { action: Exclude<MathSolveAction, "auto">; label: string; description: string }
  > = {
    solve: {
      action: "solve",
      label: kind === "system" ? "Solve System" : `Solve for ${primaryVar}`,
      description:
        kind === "system"
          ? "Find exact values satisfying all equations"
          : `Find exact values of ${primaryVar}`,
    },
    simplify: {
      action: "simplify",
      label: "Simplify",
      description: "Combine like terms & reduce",
    },
    factor: {
      action: "factor",
      label: "Factor",
      description: "Factor into irreducible parts",
    },
    expand: {
      action: "expand",
      label: "Expand",
      description: "Multiply out products & powers",
    },
    diff: {
      action: "diff",
      label: `Derivative d/d${primaryVar}`,
      description: `Differentiate with respect to ${primaryVar}`,
    },
    integrate: {
      action: "integrate",
      label: `Integral ∫ d${primaryVar}`,
      description: `Find antiderivative in ${primaryVar}`,
    },
    eval: {
      action: "eval",
      label: "Evaluate",
      description: "Compute exact & decimal value",
    },
  };

  let order: Exclude<MathSolveAction, "auto">[] = [
    "simplify",
    "eval",
    "factor",
    "expand",
    "solve",
    "diff",
    "integrate",
  ];
  if (kind === "matrix") {
    order = ["eval", "simplify"];
  } else if (kind === "system") {
    order = ["solve", "simplify"];
  } else if (kind === "equation" || kind === "inequality") {
    order = ["solve", "simplify", "factor", "expand", "eval"];
  } else if (kind === "derivative") {
    order = ["diff", "simplify", "eval"];
  } else if (kind === "integral") {
    order = ["integrate", "simplify", "eval"];
  } else if (kind === "algebraic" || kind === "trigonometric") {
    order = [recommendedAction, "simplify", "factor", "expand", "diff", "integrate", "solve"];
  } else if (kind === "arithmetic") {
    order = ["eval", "simplify", "factor"];
  }

  const uniqueOrder = Array.from(new Set(order));

  return {
    valid: true,
    cleanedLatex: cleaned,
    normalizedAscii: ascii,
    kind,
    kindLabel,
    primaryVariable: primaryVar,
    variables,
    recommendedAction,
    suggestedActions: uniqueOrder.map((a) => actionsMap[a]),
    conceptTitle,
    strategySummary,
    plottableExpressions: extractPlottableExpressions(cleaned, kind),
  };
}

const MATHSTEPS_CHANGE_LABELS: Record<string, string> = {
  NO_CHANGE: "Expression stays the same",
  SIMPLIFY_ARITHMETIC: "Simplify arithmetic",
  DIVISION_BY_NEGATIVE_ONE: "Divide by -1",
  DIVISION_BY_ONE: "Simplify division by 1",
  MULTIPLY_BY_ZERO: "Multiply by zero",
  MULTIPLY_BY_ONE: "Simplify multiplication by 1",
  ADD_TO_BOTH_SIDES: "Add the same term to both sides",
  SUBTRACT_FROM_BOTH_SIDES: "Subtract the same term from both sides",
  MULTIPLY_TO_BOTH_SIDES: "Multiply both sides by the same factor",
  MULTIPLY_BOTH_SIDES_BY_NEGATIVE_ONE: "Multiply both sides by -1",
  MULTIPLY_BOTH_SIDES_BY_INVERSE_FRACTION: "Multiply both sides by the reciprocal fraction",
  DIVIDE_FROM_BOTH_SIDES: "Divide both sides by the coefficient",
  SIMPLIFY_LEFT_SIDE: "Simplify the left side",
  SIMPLIFY_RIGHT_SIDE: "Simplify the right side",
  SIMPLIFY_FRACTION: "Reduce the fraction",
  CANCEL_TERMS: "Cancel matching terms",
  COLLECT_AND_COMBINE_LIKE_TERMS: "Combine like terms",
  DISTRIBUTE: "Distribute across parentheses",
  EXPAND_EXPONENT: "Expand the exponent",
  REMOVE_ADDING_ZERO: "Drop + 0 identity",
  SWAP_SIDES: "Swap sides so the variable stays on the left",
  STATEMENT_IS_TRUE: "Identity holds for all real numbers",
  STATEMENT_IS_FALSE: "Contradiction — no solution",
};

function formatChangeTypeLabel(changeType: string): string {
  if (MATHSTEPS_CHANGE_LABELS[changeType]) {
    return MATHSTEPS_CHANGE_LABELS[changeType];
  }
  return changeType
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase());
}

function buildAlgebraStepsFromMathsteps(
  ascii: string,
  isRelation: boolean
): MathStepItem[] {
  try {
    if (!ascii) return [];
    // mathsteps supports =, <, <=, >, >=; block only LaTeX remnants and !=
    if (/\\/.test(ascii) || /!=/.test(ascii)) return [];

    const hasRelationOp = /(?:<=|>=|=|<|>)/.test(ascii);
    if (isRelation && hasRelationOp) {
      const steps = solveEquation(ascii);
      if (!Array.isArray(steps) || steps.length === 0) return [];
      return steps.slice(0, 24).map((s: any) => ({
        title: formatChangeTypeLabel(String(s.changeType || "STEP")),
        detail: `${s.oldEquation?.ascii?.() || ""} -> ${s.newEquation?.ascii?.() || ""}`,
        ascii: s.newEquation?.ascii?.() || "",
      }));
    }

    if (!isRelation && !hasRelationOp) {
      const steps = simplifyExpression(ascii);
      if (!Array.isArray(steps) || steps.length === 0) return [];
      return steps.slice(0, 24).map((s: any) => ({
        title: formatChangeTypeLabel(String(s.changeType || "STEP")),
        detail: `${s.oldNode?.toString?.() || ""} -> ${s.newNode?.toString?.() || ""}`,
        ascii: s.newNode?.toString?.() || "",
      }));
    }
  } catch {
    // Graceful fallback when expression uses syntax beyond mathsteps grammar
  }
  return [];
}

function sanitizeSympyError(rawErr: string): string {
  const txt = String(rawErr || "").trim();
  if (!txt) return "Could not evaluate expression cleanly.";
  const lines = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const last = lines[lines.length - 1] || txt;
  if (/SyntaxError/i.test(txt)) {
    return "Syntax issue in the math expression. Check operators, exponents, and parentheses.";
  }
  if (/ZeroDivisionError/i.test(txt)) {
    return "Cannot divide by zero in this expression.";
  }
  return last.slice(0, 220);
}

function buildLearningHints(
  analysis: MathProblemAnalysis,
  steps: MathStepItem[]
): string[] {
  const hints: string[] = [analysis.strategySummary];

  for (const step of steps.slice(0, 4)) {
    if (step.title && !hints.includes(step.title)) {
      hints.push(`Next move: ${step.title}`);
    }
  }

  if (hints.length === 1) {
    if (analysis.kind === "equation") {
      hints.push(`Look at all terms containing "${analysis.primaryVariable}" and gather them on one side.`);
      hints.push(`Move constant numbers to the opposite side using inverse operations.`);
    } else if (analysis.kind === "derivative") {
      hints.push(`Break the expression into additive terms first, then differentiate each term.`);
      hints.push(`Check if an inner function requires multiplying by the chain-rule derivative.`);
    } else if (analysis.kind === "integral") {
      hints.push(`Look for power-rule terms (x^n -> x^(n+1)/(n+1)) or try u-substitution on composite terms.`);
    } else if (analysis.kind === "arithmetic") {
      hints.push(`Evaluate inside grouping parentheses and powers before multiplying or adding.`);
    } else {
      hints.push(`Expand brackets or look for common factors shared across every term.`);
    }
  }

  return hints;
}

const UNRESOLVED_CALC_HEADS = new Set([
  "D",
  "Derivative",
  "Integrate",
  "Limit",
  "Error",
  "Hold",
]);

function hasAstHead(node: unknown, targets: Set<string>, depth = 0): boolean {
  if (depth > 24 || node === null || node === undefined) return false;
  if (Array.isArray(node)) {
    if (typeof node[0] === "string" && targets.has(node[0])) {
      return true;
    }
    return node.some((child) => hasAstHead(child, targets, depth + 1));
  }
  if (typeof node === "object" && "fn" in (node as Record<string, unknown>)) {
    const fnList = (node as { fn?: unknown }).fn;
    return hasAstHead(fnList, targets, depth + 1);
  }
  return false;
}

function parseLimitSpec(cleanedLatex: string): {
  variable: string;
  targetLatex: string;
  bodyLatex: string;
} | null {
  const m = cleanedLatex.match(
    /^\\lim_\{([a-zA-Z])\s*(?:\\to|\\rightarrow|->)\s*([^}]+)\}\s*(.+)$/
  );
  if (!m) return null;
  return {
    variable: m[1].trim() || "x",
    targetLatex: m[2].trim(),
    bodyLatex: m[3].trim(),
  };
}

function stripArbitraryConstantC(latex: string): string {
  return cleanMathInput(latex)
    .replace(/\s*[+-]\s*[Cc]\s*$/, "")
    .trim();
}

export function buildCalculusSteps(
  mode: "diff" | "integrate" | "definite-integrate" | "limit",
  bodyLatex: string,
  variable: string,
  resultLatex: string,
  limitOrBounds?:
    | string
    | { lowerLatex: string; upperLatex: string; antiderivativeLatex?: string; usedNumeric?: boolean }
): MathStepItem[] {
  const steps: MathStepItem[] = [];
  const v = variable || "x";
  const body = cleanMathInput(bodyLatex);
  const hasMultipleTerms = /[+-]/.test(
    body.replace(/^[+-]/, "").replace(/\^\{[^{}]*\}/g, "")
  );
  const hasPower = new RegExp(`(?:\\b${v}\\b|${v}\\s*\\^)`).test(body);
  const hasTrigOrExp =
    /\\(?:sin|cos|tan|sec|csc|cot|ln|log)\b|\be\^|\\exponentialE/.test(body);

  if (mode === "diff") {
    steps.push({
      title: "Set Up Differentiation",
      detail: `Differentiate with respect to ${v}.`,
      latex: `\\frac{d}{d${v}}\\left(${body}\\right)`,
    });
    if (hasMultipleTerms) {
      steps.push({
        title: "Sum & Constant Multiple Rules",
        detail: `Differentiate each additive term separately and keep constant coefficients out front.`,
      });
    }
    if (hasPower) {
      steps.push({
        title: "Apply the Power Rule",
        detail: `Use d/d${v} (${v}^n) = n·${v}^(n - 1), and remember constants differentiate to 0.`,
        latex: `\\frac{d}{d${v}}(${v}^n) = n${v}^{n-1}`,
      });
    }
    if (hasTrigOrExp) {
      steps.push({
        title: "Trig, Exponential & Chain Rules",
        detail: `Apply standard derivatives (sin -> cos, cos -> -sin, e^u -> e^u·u', ln(u) -> u'/u).`,
      });
    }
    steps.push({
      title: "Simplified Derivative",
      detail: `Combine resulting terms into final form.`,
      latex: resultLatex,
    });
    return steps;
  }

  if (mode === "definite-integrate") {
    const bounds =
      typeof limitOrBounds === "object" && limitOrBounds
        ? limitOrBounds
        : { lowerLatex: "a", upperLatex: "b" };
    steps.push({
      title: "Set Up Definite Integral",
      detail: `Integrate with respect to ${v} from ${bounds.lowerLatex} to ${bounds.upperLatex}.`,
      latex: `\\int_{${bounds.lowerLatex}}^{${bounds.upperLatex}} \\left(${body}\\right)\\,d${v}`,
    });
    if (bounds.usedNumeric) {
      steps.push({
        title: "Composite Simpson Quadrature",
        detail: `No elementary closed-form antiderivative was needed; approximated accurately using Composite Simpson's Rule across 128 subintervals.`,
      });
    } else {
      steps.push({
        title: "Find an Antiderivative F(x)",
        detail: `Compute F(${v}) first using reverse power and standard integration rules.`,
        latex: bounds.antiderivativeLatex
          ? `F(${v}) = ${bounds.antiderivativeLatex}`
          : undefined,
      });
      steps.push({
        title: "Apply the Fundamental Theorem of Calculus",
        detail: `Evaluate F(${bounds.upperLatex}) − F(${bounds.lowerLatex}); definite bounds cancel out + C.`,
        latex: bounds.antiderivativeLatex
          ? `\\left[${bounds.antiderivativeLatex}\\right]_{${bounds.lowerLatex}}^{${bounds.upperLatex}} = ${resultLatex}`
          : undefined,
      });
    }
    steps.push({
      title: "Exact Definite Value",
      detail: `Result represents the signed net area under the curve on [${bounds.lowerLatex}, ${bounds.upperLatex}].`,
      latex: resultLatex,
    });
    return steps;
  }

  if (mode === "integrate") {
    steps.push({
      title: "Set Up Antiderivative",
      detail: `Find the indefinite integral with respect to ${v}.`,
      latex: `\\int \\left(${body}\\right)\\,d${v}`,
    });
    if (hasMultipleTerms) {
      steps.push({
        title: "Sum & Constant Multiple Rules",
        detail: `Integrate each term independently and pull constant multipliers outside the integral.`,
      });
    }
    if (hasPower) {
      steps.push({
        title: "Apply the Reverse Power Rule",
        detail: `Increase each power by 1 and divide by the new exponent: ∫ ${v}^n d${v} = ${v}^(n+1)/(n+1) (for n ≠ -1; if n = -1 use ln|${v}|).`,
        latex: `\\int ${v}^n\\,d${v} = \\frac{${v}^{n+1}}{n+1} + C`,
      });
    }
    if (hasTrigOrExp) {
      steps.push({
        title: "Standard Transcendental Forms",
        detail: `Match elementary antiderivatives (cos -> sin, sin -> -cos, e^${v} -> e^${v}, 1/${v} -> ln|${v}|).`,
      });
    }
    steps.push({
      title: "Add Constant of Integration (+ C)",
      detail: `Every antiderivative includes an arbitrary constant C representing vertical shifts.`,
      latex: resultLatex,
    });
    return steps;
  }

  const limitTargetLatex =
    typeof limitOrBounds === "string" ? limitOrBounds : "a";
  steps.push({
    title: "Set Up Limit Evaluation",
    detail: `Inspect behavior as ${v} approaches ${limitTargetLatex || "a"}.`,
    latex: `\\lim_{${v} \\to ${limitTargetLatex || "a"}} ${body}`,
  });
  steps.push({
    title: "Evaluate Direct Substitution or Indeterminate Form",
    detail: `Simplify common factors or apply asymptotic dominant-term growth if substitution gives 0/0 or ∞/∞.`,
  });
  steps.push({
    title: "Exact Limit Value",
    detail: `Conclude the limiting value.`,
    latex: resultLatex,
  });
  return steps;
}

function simpsonNumericDefiniteIntegral(
  fn: (t: number) => number,
  a: number,
  b: number,
  intervals = 128
): number | null {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (Math.abs(a - b) < 1e-12) return 0;
  const sign = b < a ? -1 : 1;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const n = intervals % 2 === 0 ? intervals : intervals + 1;
  const h = (hi - lo) / n;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const x = lo + i * h;
    const y = fn(x);
    if (!Number.isFinite(y) || Math.abs(y) > 1e12) return null;
    const weight = i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2;
    sum += weight * y;
  }
  const value = sign * (h / 3) * sum;
  return Number.isFinite(value) ? value : null;
}

function tryOfflineComputeEngineCalculus(
  ce: ComputeEngine,
  cleanedLatex: string,
  action: Exclude<MathSolveAction, "auto">,
  kind: MathProblemKind,
  primaryVar: string
): {
  ok: true;
  mode: "diff" | "integrate" | "definite-integrate" | "limit";
  resultLatex: string;
  resultText: string;
  numericApprox?: string;
  steps: MathStepItem[];
} | null {
  try {
    if (action === "diff" || kind === "derivative") {
      const innerLatex = stripWrapperCommandForSympy(cleanedLatex, "diff", primaryVar);
      const innerExpr = ce.parse(innerLatex);
      const raw = ce.box(["D", innerExpr, primaryVar]).evaluate();
      if (hasAstHead(raw.json, UNRESOLVED_CALC_HEADS)) return null;
      const simplified = simplify(raw);
      if (hasAstHead(simplified.json, UNRESOLVED_CALC_HEADS)) return null;
      const outLatex = simplified.latex;
      if (!outLatex) return null;
      return {
        ok: true,
        mode: "diff",
        resultLatex: outLatex,
        resultText: simplified.toString(),
        steps: buildCalculusSteps("diff", innerLatex, primaryVar, outLatex),
      };
    }

    if (action === "integrate" || kind === "integral") {
      const defSpec = parseDefiniteIntegralSpec(cleanedLatex);
      if (defSpec) {
        const v = defSpec.variable || primaryVar || "x";
        const bodyExpr = ce.parse(defSpec.bodyLatex);
        const lowerExpr = ce.parse(defSpec.lowerLatex);
        const upperExpr = ce.parse(defSpec.upperLatex);

        let antiderivativeLatex: string | undefined;
        let exactExpr: Expression | null = null;

        try {
          const anti = ce.box(["Integrate", bodyExpr, v]).evaluate();
          if (!hasAstHead(anti.json, UNRESOLVED_CALC_HEADS)) {
            const simplifiedAnti = simplify(anti);
            if (!hasAstHead(simplifiedAnti.json, UNRESOLVED_CALC_HEADS)) {
              antiderivativeLatex = simplifiedAnti.latex;
              const upperVal = simplifiedAnti.subs({ [v]: upperExpr });
              const lowerVal = simplifiedAnti.subs({ [v]: lowerExpr });
              const diffExpr = simplify(upperVal.sub(lowerVal).evaluate());
              if (!hasAstHead(diffExpr.json, UNRESOLVED_CALC_HEADS)) {
                exactExpr = diffExpr;
              }
            }
          }
        } catch {
          // Fall through to direct Integrate with Limits or Simpson quadrature
        }

        if (!exactExpr) {
          try {
            const direct = ce
              .box(["Integrate", bodyExpr, ["Limits", v, lowerExpr, upperExpr]])
              .evaluate();
            if (!hasAstHead(direct.json, UNRESOLVED_CALC_HEADS)) {
              const simplifiedDirect = simplify(direct);
              if (!hasAstHead(simplifiedDirect.json, UNRESOLVED_CALC_HEADS)) {
                exactExpr = simplifiedDirect;
              }
            }
          } catch {
            // Fall through to Simpson quadrature
          }
        }

        if (exactExpr && exactExpr.latex) {
          let numericApprox: string | undefined;
          try {
            const numVal = Number(N(exactExpr).valueOf());
            if (Number.isFinite(numVal) && !Number.isInteger(numVal)) {
              numericApprox = numVal.toFixed(6).replace(/\.?0+$/, "");
            }
          } catch {
            // optional
          }
          return {
            ok: true,
            mode: "definite-integrate",
            resultLatex: exactExpr.latex,
            resultText: exactExpr.toString(),
            numericApprox,
            steps: buildCalculusSteps(
              "definite-integrate",
              defSpec.bodyLatex,
              v,
              exactExpr.latex,
              {
                lowerLatex: defSpec.lowerLatex,
                upperLatex: defSpec.upperLatex,
                antiderivativeLatex,
              }
            ),
          };
        }

        // Composite Simpson numeric quadrature fallback for non-elementary definite integrals (e.g. e^{-x^2})
        const lowerNum = Number(N(lowerExpr).valueOf());
        const upperNum = Number(N(upperExpr).valueOf());
        const compiled = compile(bodyExpr);
        if (
          Number.isFinite(lowerNum) &&
          Number.isFinite(upperNum) &&
          compiled?.success &&
          typeof compiled.run === "function"
        ) {
          const run = compiled.run;
          const quad = simpsonNumericDefiniteIntegral(
            (t) => Number(run({ [v]: t })),
            lowerNum,
            upperNum
          );
          if (quad !== null) {
            const rounded =
              Math.abs(quad - Math.round(quad)) < 1e-8
                ? String(Math.round(quad))
                : quad.toFixed(6).replace(/\.?0+$/, "");
            return {
              ok: true,
              mode: "definite-integrate",
              resultLatex: rounded,
              resultText: rounded,
              steps: buildCalculusSteps(
                "definite-integrate",
                defSpec.bodyLatex,
                v,
                rounded,
                {
                  lowerLatex: defSpec.lowerLatex,
                  upperLatex: defSpec.upperLatex,
                  usedNumeric: true,
                }
              ),
            };
          }
        }
        return null;
      }

      const innerLatex = stripWrapperCommandForSympy(
        cleanedLatex,
        "integrate",
        primaryVar
      );
      const innerExpr = ce.parse(innerLatex);
      const raw = ce.box(["Integrate", innerExpr, primaryVar]).evaluate();
      if (hasAstHead(raw.json, UNRESOLVED_CALC_HEADS)) return null;
      const simplified = simplify(raw);
      if (hasAstHead(simplified.json, UNRESOLVED_CALC_HEADS)) return null;
      const baseLatex = simplified.latex;
      if (!baseLatex) return null;
      const outLatex = `${baseLatex} + C`;
      return {
        ok: true,
        mode: "integrate",
        resultLatex: outLatex,
        resultText: `${simplified.toString()} + C`,
        steps: buildCalculusSteps("integrate", innerLatex, primaryVar, outLatex),
      };
    }

    if (kind === "limit") {
      const limSpec = parseLimitSpec(cleanedLatex);
      let raw = ce.parse(cleanedLatex).evaluate();
      if (hasAstHead(raw.json, UNRESOLVED_CALC_HEADS) && limSpec) {
        const target = /^(?:\\infty|\+?infty|infinity)$/i.test(limSpec.targetLatex)
          ? "PositiveInfinity"
          : /^(?:-\\infty|-infinity)$/i.test(limSpec.targetLatex)
            ? "NegativeInfinity"
            : ce.parse(limSpec.targetLatex);
        raw = ce
          .box([
            "Limit",
            ["Function", ce.parse(limSpec.bodyLatex), limSpec.variable],
            target,
          ])
          .evaluate();
      }
      if (hasAstHead(raw.json, UNRESOLVED_CALC_HEADS)) return null;
      const simplified = simplify(raw);
      const outLatex = simplified.latex;
      if (!outLatex) return null;
      let numericApprox: string | undefined;
      try {
        const n = Number(N(simplified).valueOf());
        if (Number.isFinite(n) && !Number.isInteger(n)) {
          numericApprox = n.toFixed(4).replace(/\.?0+$/, "");
        }
      } catch {
        // optional
      }
      return {
        ok: true,
        mode: "limit",
        resultLatex: outLatex,
        resultText: simplified.toString(),
        numericApprox,
        steps: buildCalculusSteps(
          "limit",
          limSpec?.bodyLatex || cleanedLatex,
          limSpec?.variable || primaryVar,
          outLatex,
          limSpec?.targetLatex
        ),
      };
    }
  } catch {
    // Graceful fallthrough to SymPy
  }
  return null;
}

interface MatrixParseMatch {
  env: string;
  rows: number[][];
  start: number;
  end: number;
}

function parseScalarCellNumber(rawCell: string, ce: ComputeEngine): number | null {
  const cleaned = cleanMathInput(rawCell);
  if (!cleaned) return null;
  if (/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  const fracMatch = cleaned.match(/^(-?)\\frac\{(-?\d+(?:\.\d+)?)\}\{(-?\d+(?:\.\d+)?)\}$/);
  if (fracMatch) {
    const sign = fracMatch[1] === "-" ? -1 : 1;
    const num = Number(fracMatch[2]);
    const den = Number(fracMatch[3]);
    if (Number.isFinite(num) && Number.isFinite(den) && Math.abs(den) > 1e-12) {
      return (sign * num) / den;
    }
  }
  const slashMatch = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)$/);
  if (slashMatch) {
    const num = Number(slashMatch[1]);
    const den = Number(slashMatch[2]);
    if (Number.isFinite(num) && Number.isFinite(den) && Math.abs(den) > 1e-12) {
      return num / den;
    }
  }
  try {
    const n = Number(N(ce.parse(cleaned)).valueOf());
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function extractLatexMatrices(
  source: string,
  ce: ComputeEngine
): MatrixParseMatch[] {
  const regex =
    /\\begin\{(bmatrix|pmatrix|vmatrix|matrix)\}([\s\S]*?)\\end\{\1\}/g;
  const matches: MatrixParseMatch[] = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(source)) !== null) {
    const env = m[1];
    const body = m[2].trim();
    const rawRows = body
      .split(/\\\\/)
      .map((r) => r.trim())
      .filter((r) => r.length > 0);
    if (rawRows.length === 0 || rawRows.length > 6) return [];
    const rows: number[][] = [];
    let expectedCols = -1;
    for (const rawRow of rawRows) {
      const cells = rawRow.split("&").map((c) => c.trim());
      if (cells.length === 0 || cells.length > 6) return [];
      if (expectedCols === -1) expectedCols = cells.length;
      else if (cells.length !== expectedCols) return [];
      const numericRow: number[] = [];
      for (const cell of cells) {
        const val = parseScalarCellNumber(cell, ce);
        if (val === null) return [];
        numericRow.push(val);
      }
      rows.push(numericRow);
    }
    matches.push({
      env,
      rows,
      start: m.index,
      end: m.index + m[0].length,
    });
  }
  return matches;
}

function gcdPositive(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y > 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function approximateFraction(val: number): { num: number; den: number } | null {
  if (!Number.isFinite(val)) return null;
  if (Math.abs(val) < 1e-10) return { num: 0, den: 1 };
  const sign = val < 0 ? -1 : 1;
  const abs = Math.abs(val);
  if (Math.abs(abs - Math.round(abs)) < 1e-9) {
    return { num: sign * Math.round(abs), den: 1 };
  }
  let bestNum = 0;
  let bestDen = 1;
  let bestErr = Infinity;
  for (let den = 2; den <= 240; den++) {
    const num = Math.round(abs * den);
    const err = Math.abs(abs - num / den);
    if (err < bestErr) {
      bestErr = err;
      bestNum = num;
      bestDen = den;
    }
    if (err < 1e-9) break;
  }
  if (bestErr < 1e-7 && bestNum > 0) {
    const g = gcdPositive(bestNum, bestDen);
    return { num: sign * (bestNum / g), den: bestDen / g };
  }
  return null;
}

export function formatMatrixScalarLatex(val: number): string {
  const cleanZero = Math.abs(val) < 1e-10 ? 0 : val;
  const frac = approximateFraction(cleanZero);
  if (frac) {
    if (frac.den === 1) return String(frac.num);
    if (frac.num < 0) return `-\\frac{${Math.abs(frac.num)}}{${frac.den}}`;
    return `\\frac{${frac.num}}{${frac.den}}`;
  }
  return cleanZero.toFixed(4).replace(/\.?0+$/, "");
}

function formatMatrixScalarText(val: number): string {
  const cleanZero = Math.abs(val) < 1e-10 ? 0 : val;
  const frac = approximateFraction(cleanZero);
  if (frac) {
    if (frac.den === 1) return String(frac.num);
    return `${frac.num}/${frac.den}`;
  }
  return cleanZero.toFixed(4).replace(/\.?0+$/, "");
}

export function formatLatexMatrix(
  rows: number[][],
  env: "bmatrix" | "pmatrix" = "bmatrix"
): string {
  const rowTex = rows
    .map((row) => row.map((v) => formatMatrixScalarLatex(v)).join(" & "))
    .join(" \\\\ ");
  return `\\begin{${env}} ${rowTex} \\end{${env}}`;
}

function formatTextMatrix(rows: number[][]): string {
  return `[${rows.map((r) => `[${r.map(formatMatrixScalarText).join(", ")}]`).join(", ")}]`;
}

function computeMatrixDeterminant(matrix: number[][]): number {
  const n = matrix.length;
  if (n === 1) return matrix[0][0];
  if (n === 2) {
    return matrix[0][0] * matrix[1][1] - matrix[0][1] * matrix[1][0];
  }
  const work = matrix.map((r) => [...r]);
  let detSign = 1;
  let prod = 1;
  for (let i = 0; i < n; i++) {
    let pivotRow = i;
    let bestAbs = Math.abs(work[i][i]);
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(work[r][i]) > bestAbs) {
        bestAbs = Math.abs(work[r][i]);
        pivotRow = r;
      }
    }
    if (bestAbs < 1e-11) return 0;
    if (pivotRow !== i) {
      [work[i], work[pivotRow]] = [work[pivotRow], work[i]];
      detSign *= -1;
    }
    const pivot = work[i][i];
    prod *= pivot;
    for (let r = i + 1; r < n; r++) {
      const factorVal = work[r][i] / pivot;
      for (let c = i; c < n; c++) {
        work[r][c] -= factorVal * work[i][c];
      }
    }
  }
  return detSign * prod;
}

function invertSquareMatrix(matrix: number[][]): number[][] | null {
  const n = matrix.length;
  const aug = matrix.map((row, r) => [
    ...row,
    ...Array.from({ length: n }, (_, c) => (r === c ? 1 : 0)),
  ]);
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let bestAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > bestAbs) {
        bestAbs = Math.abs(aug[r][col]);
        pivotRow = r;
      }
    }
    if (bestAbs < 1e-10) return null;
    if (pivotRow !== col) {
      [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];
    }
    const pivot = aug[col][col];
    for (let j = 0; j < 2 * n; j++) {
      aug[col][j] /= pivot;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factorVal = aug[r][col];
      if (Math.abs(factorVal) < 1e-12) continue;
      for (let j = 0; j < 2 * n; j++) {
        aug[r][j] -= factorVal * aug[col][j];
      }
    }
  }
  return aug.map((row) => row.slice(n));
}

function computeMatrixRref(matrix: number[][]): {
  rref: number[][];
  pivotCols: number[];
} {
  const rows = matrix.length;
  const cols = matrix[0]?.length || 0;
  const work = matrix.map((r) => [...r]);
  const pivotCols: number[] = [];
  let r = 0;
  for (let c = 0; c < cols && r < rows; c++) {
    let pivotRow = r;
    let bestAbs = Math.abs(work[r][c]);
    for (let i = r + 1; i < rows; i++) {
      if (Math.abs(work[i][c]) > bestAbs) {
        bestAbs = Math.abs(work[i][c]);
        pivotRow = i;
      }
    }
    if (bestAbs < 1e-10) continue;
    if (pivotRow !== r) {
      [work[r], work[pivotRow]] = [work[pivotRow], work[r]];
    }
    const pivot = work[r][c];
    for (let j = c; j < cols; j++) {
      work[r][j] /= pivot;
    }
    for (let i = 0; i < rows; i++) {
      if (i === r) continue;
      const factorVal = work[i][c];
      if (Math.abs(factorVal) < 1e-12) continue;
      for (let j = c; j < cols; j++) {
        work[i][j] -= factorVal * work[r][j];
      }
    }
    pivotCols.push(c);
    r++;
  }
  return { rref: work, pivotCols };
}

export interface MatrixSolveOutcome {
  ok: boolean;
  error?: string;
  actionLabel: string;
  resultLatex: string;
  resultText: string;
  numericApprox?: string;
  isScalarResult: boolean;
  scalarValue?: number;
  matrixValue?: number[][];
  steps: MathStepItem[];
}

export function tryOfflineMatrixSolve(
  cleanedLatex: string,
  ce: ComputeEngine = getSharedComputeEngine()
): MatrixSolveOutcome | null {
  const matrices = extractLatexMatrices(cleanedLatex, ce);
  if (matrices.length === 0) return null;

  const outEnv: "bmatrix" | "pmatrix" =
    matrices[0].env === "pmatrix" ? "pmatrix" : "bmatrix";

  if (matrices.length === 1) {
    const m = matrices[0];
    const rows = m.rows;
    const rCount = rows.length;
    const cCount = rows[0].length;
    const prefix = cleanedLatex.slice(0, m.start).trim();
    const suffix = cleanedLatex.slice(m.end).trim();

    // 1. Determinant (\det or \begin{vmatrix})
    const wantsDet =
      m.env === "vmatrix" || /^\\det(?:\s*\()?\s*$/.test(prefix);
    if (wantsDet) {
      if (rCount !== cCount) {
        return {
          ok: false,
          error: `Determinant requires a square matrix (got ${rCount}×${cCount}).`,
          actionLabel: "Determinant",
          resultLatex: "",
          resultText: "",
          isScalarResult: true,
          steps: [],
        };
      }
      const detVal = computeMatrixDeterminant(rows);
      const detLatex = formatMatrixScalarLatex(detVal);
      const detText = formatMatrixScalarText(detVal);
      const steps: MathStepItem[] = [
        {
          title: "Identify Square Matrix",
          detail: `Compute the determinant of the ${rCount}×${cCount} matrix.`,
          latex: `\\det ${formatLatexMatrix(rows, outEnv)}`,
        },
      ];
      if (rCount === 2) {
        const [[a, b], [c, d]] = rows;
        steps.push({
          title: "Apply 2×2 Formula (ad − bc)",
          detail: `Multiply main diagonal entries and subtract off-diagonal product.`,
          latex: `(${formatMatrixScalarLatex(a)})(${formatMatrixScalarLatex(d)}) - (${formatMatrixScalarLatex(b)})(${formatMatrixScalarLatex(c)}) = ${detLatex}`,
        });
      } else if (rCount === 3) {
        const [a00, a01, a02] = rows[0];
        const m0 = rows[1][1] * rows[2][2] - rows[1][2] * rows[2][1];
        const m1 = rows[1][0] * rows[2][2] - rows[1][2] * rows[2][0];
        const m2 = rows[1][0] * rows[2][1] - rows[1][1] * rows[2][0];
        steps.push({
          title: "Cofactor Expansion Along Row 1",
          detail: `Expand across row 1 using alternating (+, −, +) minor determinants.`,
          latex: `(${formatMatrixScalarLatex(a00)})(${formatMatrixScalarLatex(m0)}) - (${formatMatrixScalarLatex(a01)})(${formatMatrixScalarLatex(m1)}) + (${formatMatrixScalarLatex(a02)})(${formatMatrixScalarLatex(m2)}) = ${detLatex}`,
        });
      } else {
        steps.push({
          title: "Gaussian Elimination Product",
          detail: `Reduce to upper-triangular form while tracking row-swap sign changes, then multiply diagonal pivots.`,
          latex: `\\det = ${detLatex}`,
        });
      }
      return {
        ok: true,
        actionLabel: "Determinant",
        resultLatex: detLatex,
        resultText: detText,
        isScalarResult: true,
        scalarValue: detVal,
        steps,
      };
    }

    // 2. Inverse (A^{-1} or \operatorname{inv}(A))
    const wantsInverse =
      /^\^\{?\s*-1\s*\}?$/.test(suffix) ||
      /^\\(?:operatorname|text|mathrm)\{inv\}\s*\(?$/.test(prefix);
    if (wantsInverse) {
      if (rCount !== cCount) {
        return {
          ok: false,
          error: `Matrix inverse requires a square matrix (got ${rCount}×${cCount}).`,
          actionLabel: "Matrix Inverse",
          resultLatex: "",
          resultText: "",
          isScalarResult: false,
          steps: [],
        };
      }
      const detVal = computeMatrixDeterminant(rows);
      if (Math.abs(detVal) < 1e-10) {
        return {
          ok: false,
          error: "Matrix is singular (determinant = 0) and has no inverse.",
          actionLabel: "Matrix Inverse",
          resultLatex: "",
          resultText: "",
          isScalarResult: false,
          steps: [
            {
              title: "Check Determinant",
              detail: "A matrix is invertible if and only if det(A) ≠ 0.",
              latex: `\\det ${formatLatexMatrix(rows, outEnv)} = 0`,
            },
          ],
        };
      }
      const inv = invertSquareMatrix(rows);
      if (!inv) return null;
      const invLatex = formatLatexMatrix(inv, outEnv);
      const detLatex = formatMatrixScalarLatex(detVal);
      const steps: MathStepItem[] = [
        {
          title: "Compute Determinant",
          detail: "Verify the matrix is non-singular (det ≠ 0).",
          latex: `\\det = ${detLatex}`,
        },
      ];
      if (rCount === 2) {
        const [[a, b], [c, d]] = rows;
        steps.push({
          title: "Apply 2×2 Adjugate Formula",
          detail: "Swap main diagonal entries, negate off-diagonal entries, and scale by 1/det.",
          latex: `\\frac{1}{${detLatex}} \\begin{${outEnv}} ${formatMatrixScalarLatex(d)} & ${formatMatrixScalarLatex(-b)} \\\\ ${formatMatrixScalarLatex(-c)} & ${formatMatrixScalarLatex(a)} \\end{${outEnv}} = ${invLatex}`,
        });
      } else {
        steps.push({
          title: "Gauss-Jordan Elimination [A | I] → [I | A⁻¹]",
          detail: `Row-reduce the ${rCount}×${rCount} augmented matrix to isolate the inverse.`,
          latex: invLatex,
        });
      }
      return {
        ok: true,
        actionLabel: "Matrix Inverse",
        resultLatex: invLatex,
        resultText: formatTextMatrix(inv),
        isScalarResult: false,
        matrixValue: inv,
        steps,
      };
    }

    // 3. Transpose (A^T)
    const wantsTranspose =
      /^\^\{\s*(?:\\mathsf\{T\}|\\top|T)\s*\}$|^\^T$/.test(suffix);
    if (wantsTranspose) {
      const transposed: number[][] = Array.from({ length: cCount }, (_, c) =>
        Array.from({ length: rCount }, (__, r) => rows[r][c])
      );
      const tLatex = formatLatexMatrix(transposed, outEnv);
      return {
        ok: true,
        actionLabel: "Matrix Transpose",
        resultLatex: tLatex,
        resultText: formatTextMatrix(transposed),
        isScalarResult: false,
        matrixValue: transposed,
        steps: [
          {
            title: "Swap Rows and Columns",
            detail: `Convert the ${rCount}×${cCount} matrix into a ${cCount}×${rCount} matrix where (Aᵀ)ᵢⱼ = Aⱼᵢ.`,
            latex: `${formatLatexMatrix(rows, outEnv)}^{T} = ${tLatex}`,
          },
        ],
      };
    }

    // 4. Trace (\operatorname{tr})
    if (/^\\(?:operatorname|text|mathrm)\{tr\}\s*\(?$/i.test(prefix)) {
      if (rCount !== cCount) {
        return {
          ok: false,
          error: `Matrix trace requires a square matrix (got ${rCount}×${cCount}).`,
          actionLabel: "Matrix Trace",
          resultLatex: "",
          resultText: "",
          isScalarResult: true,
          steps: [],
        };
      }
      const diag = rows.map((row, idx) => row[idx]);
      const sum = diag.reduce((acc, v) => acc + v, 0);
      const sumLatex = formatMatrixScalarLatex(sum);
      return {
        ok: true,
        actionLabel: "Matrix Trace",
        resultLatex: sumLatex,
        resultText: formatMatrixScalarText(sum),
        isScalarResult: true,
        scalarValue: sum,
        steps: [
          {
            title: "Sum Main Diagonal Entries",
            detail: "Add elements a₁₁ + a₂₂ + … + aₙₙ along the principal diagonal.",
            latex: `${diag.map((d) => formatMatrixScalarLatex(d)).join(" + ")} = ${sumLatex}`,
          },
        ],
      };
    }

    // 5. Reduced Row Echelon Form (\operatorname{rref})
    if (/^\\(?:operatorname|text|mathrm)\{rref\}\s*\(?$/i.test(prefix)) {
      const { rref, pivotCols } = computeMatrixRref(rows);
      const rrefLatex = formatLatexMatrix(rref, outEnv);
      return {
        ok: true,
        actionLabel: "Matrix RREF",
        resultLatex: rrefLatex,
        resultText: formatTextMatrix(rref),
        isScalarResult: false,
        matrixValue: rref,
        steps: [
          {
            title: "Apply Gauss-Jordan Row Reduction",
            detail: `Scale pivots to 1 and eliminate entries above and below (${pivotCols.length} pivot column${pivotCols.length === 1 ? "" : "s"}).`,
            latex: rrefLatex,
          },
        ],
      };
    }

    // 6. Scalar multiplication (k * A or k A) or single matrix simplify
    if (!suffix) {
      const cleanPrefix = prefix.replace(/(?:\\cdot|\\times|\*)\s*$/, "").trim();
      const scalar = cleanPrefix ? parseScalarCellNumber(cleanPrefix, ce) : 1;
      if (scalar !== null) {
        const scaled = rows.map((row) => row.map((v) => v * scalar));
        const outLatex = formatLatexMatrix(scaled, outEnv);
        return {
          ok: true,
          actionLabel: cleanPrefix ? "Scalar Matrix Multiplication" : "Evaluate Matrix",
          resultLatex: outLatex,
          resultText: formatTextMatrix(scaled),
          isScalarResult: false,
          matrixValue: scaled,
          steps: [
            {
              title: cleanPrefix ? "Multiply Every Entry by Scalar" : "Canonical Matrix Form",
              detail: cleanPrefix
                ? `Scale all ${rCount}×${cCount} entries by ${formatMatrixScalarText(scalar)}.`
                : `Formatted ${rCount}×${cCount} matrix entries cleanly.`,
              latex: outLatex,
            },
          ],
        };
      }
    }
  }

  if (matrices.length === 2) {
    const [mA, mB] = matrices;
    const prefix = cleanedLatex.slice(0, mA.start).trim();
    const between = cleanedLatex.slice(mA.end, mB.start).trim();
    const suffix = cleanedLatex.slice(mB.end).trim();
    if (prefix || suffix) return null;

    const a = mA.rows;
    const b = mB.rows;
    const rA = a.length;
    const cA = a[0].length;
    const rB = b.length;
    const cB = b[0].length;

    if (between === "+" || between === "-") {
      if (rA !== rB || cA !== cB) {
        return {
          ok: false,
          error: `Matrix dimensions must match for ${between === "+" ? "addition" : "subtraction"} (${rA}×${cA} vs ${rB}×${cB}).`,
          actionLabel: between === "+" ? "Matrix Addition" : "Matrix Subtraction",
          resultLatex: "",
          resultText: "",
          isScalarResult: false,
          steps: [],
        };
      }
      const sign = between === "+" ? 1 : -1;
      const out = a.map((row, r) => row.map((val, c) => val + sign * b[r][c]));
      const outLatex = formatLatexMatrix(out, outEnv);
      return {
        ok: true,
        actionLabel: between === "+" ? "Matrix Addition" : "Matrix Subtraction",
        resultLatex: outLatex,
        resultText: formatTextMatrix(out),
        isScalarResult: false,
        matrixValue: out,
        steps: [
          {
            title:
              between === "+"
                ? "Add Corresponding Entries"
                : "Subtract Corresponding Entries",
            detail: `Combine matching positions (Cᵢⱼ = Aᵢⱼ ${between} Bᵢⱼ) across both ${rA}×${cA} matrices.`,
            latex: `${formatLatexMatrix(a, outEnv)} ${between} ${formatLatexMatrix(b, outEnv)} = ${outLatex}`,
          },
        ],
      };
    }

    if (
      between === "" ||
      between === "*" ||
      between === "\\cdot" ||
      between === "\\times"
    ) {
      if (cA !== rB) {
        return {
          ok: false,
          error: `Cannot multiply ${rA}×${cA} matrix by ${rB}×${cB} matrix (inner dimensions ${cA} and ${rB} must match).`,
          actionLabel: "Matrix Multiplication",
          resultLatex: "",
          resultText: "",
          isScalarResult: false,
          steps: [],
        };
      }
      const out: number[][] = Array.from({ length: rA }, (_, r) =>
        Array.from({ length: cB }, (__, c) => {
          let sum = 0;
          for (let k = 0; k < cA; k++) {
            sum += a[r][k] * b[k][c];
          }
          return sum;
        })
      );
      const outLatex = formatLatexMatrix(out, outEnv);
      return {
        ok: true,
        actionLabel: "Matrix Multiplication",
        resultLatex: outLatex,
        resultText: formatTextMatrix(out),
        isScalarResult: false,
        matrixValue: out,
        steps: [
          {
            title: "Check Matrix Dimensions",
            detail: `(${rA}×${cA}) · (${rB}×${cB}) produces a ${rA}×${cB} result.`,
          },
          {
            title: "Compute Row × Column Dot Products",
            detail: `Each output entry (AB)ᵢⱼ sums Row i of A times Column j of B.`,
            latex: `${formatLatexMatrix(a, outEnv)} \\cdot ${formatLatexMatrix(b, outEnv)} = ${outLatex}`,
          },
        ],
      };
    }
  }

  return null;
}

interface SystemSolveOutcome {
  ok: true;
  variables: string[];
  solutionMap: Record<string, string>;
  solutionLatexMap: Record<string, string>;
  resultLatex: string;
  resultText: string;
  numericApprox?: string;
  steps: MathStepItem[];
}

function solveLinearSystemViaRref(
  parts: string[],
  vars: string[],
  eqExprs: Expression[],
  ce: ComputeEngine
): SystemSolveOutcome | null {
  try {
    const m = eqExprs.length;
    const n = vars.length;
    if (m < 2 || n < 1 || m > 4 || n > 4) return null;

    const zeroMap: Record<string, number> = {};
    for (const v of vars) zeroMap[v] = 0;

    const coeffMatrix: number[][] = [];
    const rhsCol: number[] = [];

    const testPt1: Record<string, number> = {};
    const testPt2: Record<string, number> = {};
    vars.forEach((v, idx) => {
      testPt1[v] = idx + 1;
      testPt2[v] = idx % 2 === 0 ? -(idx + 0.5) : idx + 1.5;
    });

    for (let r = 0; r < m; r++) {
      const expr = eqExprs[r];
      const rowCoeffs: number[] = [];
      for (let c = 0; c < n; c++) {
        const p = simplify(ce.box(["D", expr, vars[c]]).evaluate());
        if (extractVariables(p).some((u) => vars.includes(u))) {
          return null;
        }
        const val = Number(N(p).valueOf());
        if (!Number.isFinite(val)) return null;
        rowCoeffs.push(val);
      }

      const constVal = Number(N(expr.subs(zeroMap)).valueOf());
      if (!Number.isFinite(constVal)) return null;

      // Spot-check linearity across all variables
      for (const pt of [testPt1, testPt2]) {
        const evalVal = Number(N(expr.subs(pt)).valueOf());
        const expectedVal =
          constVal + vars.reduce((acc, v, c) => acc + rowCoeffs[c] * pt[v], 0);
        if (!Number.isFinite(evalVal) || Math.abs(evalVal - expectedVal) > 1e-6) {
          return null;
        }
      }

      coeffMatrix.push(rowCoeffs);
      rhsCol.push(-constVal);
    }

    const augmented = coeffMatrix.map((row, r) => [...row, rhsCol[r]]);
    const { rref, pivotCols } = computeMatrixRref(augmented);

    const hasInconsistentRow = rref.some((row) => {
      const allCoeffsZero = row.slice(0, n).every((v) => Math.abs(v) < 1e-8);
      return allCoeffsZero && Math.abs(row[n]) > 1e-7;
    });

    const systemLatex = `\\begin{cases} ${parts.join(" \\\\ ")} \\end{cases}`;
    const augLatex = formatLatexMatrix(augmented, "bmatrix");
    const rrefLatex = formatLatexMatrix(rref, "bmatrix");

    if (pivotCols.includes(n) || hasInconsistentRow) {
      return {
        ok: true,
        variables: vars,
        solutionMap: {},
        solutionLatexMap: {},
        resultLatex: "\\text{No solution (inconsistent system)}",
        resultText: "No solution",
        steps: [
          {
            title: `${m}×${n} System of Linear Equations`,
            detail: `Arrange variables (${vars.join(", ")}) and form the augmented matrix [A | b].`,
            latex: `${systemLatex} \\implies ${augLatex}`,
          },
          {
            title: "Gauss-Jordan Row Reduction",
            detail: "Row-reducing produces a contradiction row [0 … 0 | c] with c ≠ 0.",
            latex: `${rrefLatex} \\implies \\text{No solution}`,
          },
        ],
      };
    }

    if (pivotCols.length < n) {
      return {
        ok: true,
        variables: vars,
        solutionMap: {},
        solutionLatexMap: {},
        resultLatex: "\\text{Infinitely many solutions (dependent system)}",
        resultText: "Infinitely many solutions",
        steps: [
          {
            title: `${m}×${n} System of Linear Equations`,
            detail: `Arrange variables (${vars.join(", ")}) and form the augmented matrix [A | b].`,
            latex: `${systemLatex} \\implies ${augLatex}`,
          },
          {
            title: "Gauss-Jordan Row Reduction",
            detail: `Matrix rank is ${pivotCols.length} < ${n} unknowns, leaving at least one free parameter.`,
            latex: `${rrefLatex} \\implies \\text{Infinitely many solutions}`,
          },
        ],
      };
    }

    const solutionMap: Record<string, string> = {};
    const solutionLatexMap: Record<string, string> = {};
    const approxList: string[] = [];

    for (let j = 0; j < n; j++) {
      const v = vars[j];
      const rawVal = Math.abs(rref[j][n]) < 1e-10 ? 0 : rref[j][n];
      solutionMap[v] = formatMatrixScalarText(rawVal);
      solutionLatexMap[v] = formatMatrixScalarLatex(rawVal);
      const roundedCheck = Math.round(rawVal * 1e9) / 1e9;
      if (Number.isFinite(rawVal) && !Number.isInteger(roundedCheck)) {
        approxList.push(`${v} ≈ ${rawVal.toFixed(4).replace(/\.?0+$/, "") || "0"}`);
      }
    }

    const resultLatex = vars.map((v) => `${v} = ${solutionLatexMap[v]}`).join(",\\ ");
    const resultText = vars.map((v) => `${v} = ${solutionMap[v]}`).join(", ");

    return {
      ok: true,
      variables: vars,
      solutionMap,
      solutionLatexMap,
      resultLatex,
      resultText,
      numericApprox: approxList.length > 0 ? approxList.join(", ") : undefined,
      steps: [
        {
          title: `Form ${m}×${n} Augmented Matrix [A | b]`,
          detail: `Align coefficients for (${vars.join(", ")}) across all ${m} linear equations.`,
          latex: `${systemLatex} \\implies ${augLatex}`,
        },
        {
          title: "Gauss-Jordan Row Reduction (RREF)",
          detail: `Eliminate entries above and below each leading 1 pivot until [I | x] is reached.`,
          latex: `${augLatex} \\longrightarrow ${rrefLatex}`,
        },
        {
          title: "Read Unique Solution Vector",
          detail: `Read each isolated variable directly from the reduced right-hand column.`,
          latex: resultLatex,
        },
      ],
    };
  } catch {
    return null;
  }
}

function solveSystemOfEquationsOffline(
  parts: string[],
  ce: ComputeEngine
): SystemSolveOutcome | null {
  if (parts.length < 2 || parts.length > 4) return null;
  try {
    const varSet = new Set<string>();
    const eqExprs: Expression[] = [];

    for (const part of parts) {
      const eqParts = part.split("=");
      if (eqParts.length !== 2) return null;
      const lhs = eqParts[0].trim();
      const rhs = eqParts[1].trim();
      if (!lhs || !rhs) return null;
      const lhsExpr = ce.parse(lhs);
      const rhsExpr = ce.parse(rhs);
      for (const v of extractVariables(lhsExpr)) varSet.add(v);
      for (const v of extractVariables(rhsExpr)) varSet.add(v);
      eqExprs.push(simplify(lhsExpr.sub(rhsExpr).evaluate()));
    }

    const orderedVars = Array.from(varSet).sort((a, b) => {
      const ia = KNOWN_VARIABLES_PRIORITY.indexOf(a);
      const ib = KNOWN_VARIABLES_PRIORITY.indexOf(b);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return a.localeCompare(b);
    });

    if (orderedVars.length === 0 || orderedVars.length > 4) return null;
    if (parts.length > 2 || orderedVars.length > 2) {
      return solveLinearSystemViaRref(parts, orderedVars, eqExprs, ce);
    }

    const v1 = orderedVars[0];
    const v2 =
      orderedVars[1] ||
      (v1 === "y" ? "x" : "y");

    const [e1, e2] = eqExprs;
    const a1 = simplify(ce.box(["D", e1, v1]).evaluate());
    const b1 = simplify(ce.box(["D", e1, v2]).evaluate());
    const a2 = simplify(ce.box(["D", e2, v1]).evaluate());
    const b2 = simplify(ce.box(["D", e2, v2]).evaluate());

    // Ensure constant linear coefficients (no remaining x/y in partial derivatives)
    for (const coeff of [a1, b1, a2, b2]) {
      if (extractVariables(coeff).some((v) => v === v1 || v === v2)) {
        return null;
      }
      if (!Number.isFinite(Number(N(coeff).valueOf()))) {
        return null;
      }
    }

    const c1 = simplify(e1.subs({ [v1]: 0, [v2]: 0 }).evaluate());
    const c2 = simplify(e2.subs({ [v1]: 0, [v2]: 0 }).evaluate());
    const d1 = simplify(c1.neg().evaluate());
    const d2 = simplify(c2.neg().evaluate());

    // Spot-check linearity at (1, 2)
    const test1 = Number(N(e1.subs({ [v1]: 1, [v2]: 2 })).valueOf());
    const expectedTest1 =
      Number(N(c1).valueOf()) +
      Number(N(a1).valueOf()) * 1 +
      Number(N(b1).valueOf()) * 2;
    const test2 = Number(N(e2.subs({ [v1]: 1, [v2]: 2 })).valueOf());
    const expectedTest2 =
      Number(N(c2).valueOf()) +
      Number(N(a2).valueOf()) * 1 +
      Number(N(b2).valueOf()) * 2;
    if (
      !Number.isFinite(test1) ||
      !Number.isFinite(test2) ||
      Math.abs(test1 - expectedTest1) > 1e-6 ||
      Math.abs(test2 - expectedTest2) > 1e-6
    ) {
      return null;
    }

    const detExpr = simplify(a1.mul(b2).sub(a2.mul(b1)).evaluate());
    const detNum = Number(N(detExpr).valueOf());
    if (!Number.isFinite(detNum)) return null;

    if (Math.abs(detNum) < 1e-10) {
      const numX = Number(N(d1.mul(b2).sub(d2.mul(b1))).valueOf());
      const numY = Number(N(a1.mul(d2).sub(a2.mul(d1))).valueOf());
      const isCoincident =
        Math.abs(numX) < 1e-10 && Math.abs(numY) < 1e-10;
      const msg = isCoincident
        ? "\\text{Infinitely many solutions (coincident lines)}"
        : "\\text{No solution (parallel lines)}";
      return {
        ok: true,
        variables: [v1, v2],
        solutionMap: {},
        solutionLatexMap: {},
        resultLatex: msg,
        resultText: isCoincident
          ? "Infinitely many solutions"
          : "No solution",
        steps: [
          {
            title: "System of Linear Equations",
            detail: "Write both equations in standard linear form.",
            latex: `${parts[0]},\\quad ${parts[1]}`,
          },
          {
            title: "Check Determinant / Slope Match",
            detail: isCoincident
              ? "Both equations represent the exact same line (determinant = 0 and constants align)."
              : "Both equations have identical slopes with distinct intercepts (determinant = 0), so the lines never intersect.",
            latex: msg,
          },
        ],
      };
    }

    const xSol = simplify(d1.mul(b2).sub(d2.mul(b1)).div(detExpr).evaluate());
    const ySol = simplify(a1.mul(d2).sub(a2.mul(d1)).div(detExpr).evaluate());

    const approxList: string[] = [];
    const xNum = Number(N(xSol).valueOf());
    const yNum = Number(N(ySol).valueOf());
    if (
      (Number.isFinite(xNum) && !Number.isInteger(xNum)) ||
      (Number.isFinite(yNum) && !Number.isInteger(yNum))
    ) {
      approxList.push(
        `${v1} ≈ ${xNum.toFixed(4).replace(/\.?0+$/, "")}`,
        `${v2} ≈ ${yNum.toFixed(4).replace(/\.?0+$/, "")}`
      );
    }

    const steps: MathStepItem[] = [
      {
        title: "System of Linear Equations",
        detail: `Align variables (${v1}, ${v2}) across both equations.`,
        latex: `\\begin{cases} ${parts[0]} \\\\ ${parts[1]} \\end{cases}`,
      },
      {
        title: `Eliminate ${v2} to Isolate ${v1}`,
        detail: `Combine scaled equations (${b2.toString()}·Eq₁ − ${b1.toString()}·Eq₂) so the ${v2} terms cancel.`,
        latex: `\\left(${detExpr.latex}\\right)${v1} = ${simplify(d1.mul(b2).sub(d2.mul(b1)).evaluate()).latex}`,
      },
      {
        title: `Solve for ${v1}`,
        detail: `Divide by the coefficient of ${v1}.`,
        latex: `${v1} = ${xSol.latex}`,
      },
      {
        title: `Back-Substitute to Find ${v2}`,
        detail: `Substitute ${v1} = ${xSol.toString()} into an original equation and solve for ${v2}.`,
        latex: `${v2} = ${ySol.latex}`,
      },
    ];

    return {
      ok: true,
      variables: [v1, v2],
      solutionMap: {
        [v1]: xSol.toString(),
        [v2]: ySol.toString(),
      },
      solutionLatexMap: {
        [v1]: xSol.latex,
        [v2]: ySol.latex,
      },
      resultLatex: `${v1} = ${xSol.latex},\\ ${v2} = ${ySol.latex}`,
      resultText: `${v1} = ${xSol.toString()}, ${v2} = ${ySol.toString()}`,
      numericApprox: approxList.length > 0 ? approxList.join(", ") : undefined,
      steps,
    };
  } catch {
    return null;
  }
}

export function simplifyIntegerRadical(n: number): { coef: number; rad: number } {
  const absN = Math.floor(Math.abs(n));
  if (absN === 0) return { coef: 0, rad: 1 };
  let coef = 1;
  let rem = absN;
  for (let p = 2; p * p <= rem; p++) {
    while (rem % (p * p) === 0) {
      coef *= p;
      rem = Math.floor(rem / (p * p));
    }
  }
  return { coef, rad: rem };
}

function formatReducedFractionLatex(num: number, den: number): string {
  if (num === 0) return "0";
  const g = gcdPositive(Math.abs(num), Math.abs(den));
  const sign = (num < 0 ? -1 : 1) * (den < 0 ? -1 : 1);
  const rn = Math.abs(num) / g;
  const rd = Math.abs(den) / g;
  if (rd === 1) return sign < 0 ? `-${rn}` : String(rn);
  return sign < 0 ? `-\\frac{${rn}}{${rd}}` : `\\frac{${rn}}{${rd}}`;
}

function formatReducedFractionText(num: number, den: number): string {
  if (num === 0) return "0";
  const g = gcdPositive(Math.abs(num), Math.abs(den));
  const sign = (num < 0 ? -1 : 1) * (den < 0 ? -1 : 1);
  const rn = Math.abs(num) / g;
  const rd = Math.abs(den) / g;
  if (rd === 1) return sign < 0 ? `-${rn}` : String(rn);
  return sign < 0 ? `-${rn}/${rd}` : `${rn}/${rd}`;
}

function formatQuadraticRadicalRoot(
  numTerm: number,
  radCoef: number,
  rad: number,
  den: number,
  isImaginary: boolean,
  sign: -1 | 1,
  forText = false
): string {
  const g = gcdPositive(gcdPositive(Math.abs(numTerm), radCoef), den);
  const rn = numTerm / g;
  const rk = radCoef / g;
  const rd = den / g;

  let radPart: string;
  if (rad === 1) {
    radPart = isImaginary ? (rk === 1 ? "i" : `${rk}i`) : String(rk);
  } else if (forText) {
    const sq = `sqrt(${rad})`;
    radPart = isImaginary
      ? rk === 1
        ? `i*${sq}`
        : `${rk}i*${sq}`
      : rk === 1
        ? sq
        : `${rk}*${sq}`;
  } else {
    const sq = `\\sqrt{${rad}}`;
    radPart = isImaginary
      ? rk === 1
        ? `i${sq}`
        : `${rk}i${sq}`
      : rk === 1
        ? sq
        : `${rk}${sq}`;
  }

  if (rn === 0) {
    if (rd === 1) return sign < 0 ? `-${radPart}` : radPart;
    if (forText) return sign < 0 ? `-${radPart}/${rd}` : `${radPart}/${rd}`;
    return sign < 0 ? `-\\frac{${radPart}}{${rd}}` : `\\frac{${radPart}}{${rd}}`;
  }

  const numer = `${rn} ${sign < 0 ? "-" : "+"} ${radPart}`;
  if (rd === 1) return numer;
  if (forText) return `(${numer})/${rd}`;
  return `\\frac{${numer}}{${rd}}`;
}

function formatStandardQuadraticTerm(
  a: number,
  b: number,
  c: number,
  v: string
): string {
  const parts: string[] = [];
  if (a === 1) parts.push(`${v}^2`);
  else if (a === -1) parts.push(`-${v}^2`);
  else parts.push(`${formatMatrixScalarLatex(a)}${v}^2`);

  if (Math.abs(b) > 1e-10) {
    const absB = Math.abs(b);
    const bCoef = Math.abs(absB - 1) < 1e-10 ? "" : formatMatrixScalarLatex(absB);
    parts.push(`${b > 0 ? "+" : "-"} ${bCoef}${v}`);
  }
  if (Math.abs(c) > 1e-10) {
    parts.push(`${c > 0 ? "+" : "-"} ${formatMatrixScalarLatex(Math.abs(c))}`);
  }
  return `${parts.join(" ")} = 0`;
}

export function trySolveQuadraticOffline(
  cleanedLatex: string,
  variable: string,
  ce: ComputeEngine = getSharedComputeEngine()
): {
  ok: true;
  rootsLatex: string[];
  resultLatex: string;
  resultText: string;
  numericApprox?: string;
  steps: MathStepItem[];
} | null {
  if (
    !cleanedLatex ||
    !cleanedLatex.includes("=") ||
    /;|\\(?:sin|cos|tan|sec|csc|cot|ln|log|int|lim|det|begin)\b|(?:<=|>=|<|>|\\le|\\ge)/i.test(
      cleanedLatex
    )
  ) {
    return null;
  }

  const eqParts = cleanedLatex.split("=");
  if (eqParts.length !== 2) return null;
  const lhs = eqParts[0].trim();
  const rhs = eqParts[1].trim();
  if (!lhs || !rhs) return null;

  try {
    const diffExpr = simplify(ce.parse(lhs).sub(ce.parse(rhs)).evaluate());
    const vars = extractVariables(diffExpr);
    if (vars.length > 1 || (vars.length === 1 && vars[0] !== variable)) {
      return null;
    }

    const d1 = simplify(ce.box(["D", diffExpr, variable]).evaluate());
    const d2 = simplify(ce.box(["D", d1, variable]).evaluate());
    if (extractVariables(d2).length > 0) return null;

    const a2 = Number(N(d2).valueOf());
    const rawC = Number(N(diffExpr.subs({ [variable]: 0 })).valueOf());
    const rawB = Number(N(d1.subs({ [variable]: 0 })).valueOf());
    if (
      !Number.isFinite(a2) ||
      !Number.isFinite(rawB) ||
      !Number.isFinite(rawC)
    ) {
      return null;
    }

    let a = a2 / 2;
    let b = rawB;
    let c = rawC;
    if (Math.abs(a) < 1e-10) return null;

    // Spot-check exact quadratic degree (reject cubic, rational, or root equations)
    for (const pt of [-1.5, 1, 2.5]) {
      const actual = Number(N(diffExpr.subs({ [variable]: pt })).valueOf());
      const expected = a * pt * pt + b * pt + c;
      if (!Number.isFinite(actual) || Math.abs(actual - expected) > 1e-6) {
        return null;
      }
    }

    if (a < 0) {
      a = -a;
      b = -b;
      c = -c;
    }

    const fa = approximateFraction(a);
    const fb = approximateFraction(b);
    const fc = approximateFraction(c);

    if (fa && fb && fc) {
      const lcm12 = (fa.den * fb.den) / gcdPositive(fa.den, fb.den);
      const scale = (lcm12 * fc.den) / gcdPositive(lcm12, fc.den);
      let ia = Math.round((fa.num * scale) / fa.den);
      let ib = Math.round((fb.num * scale) / fb.den);
      let ic = Math.round((fc.num * scale) / fc.den);
      const commonG = gcdPositive(gcdPositive(Math.abs(ia), Math.abs(ib)), Math.abs(ic));
      if (commonG > 1) {
        ia = ia / commonG;
        ib = ib / commonG;
        ic = ic / commonG;
      }

      const disc = ib * ib - 4 * ia * ic;
      const denom = 2 * ia;
      const stdForm = formatStandardQuadraticTerm(ia, ib, ic, variable);
      const discLatex = `\\Delta = (${ib})^2 - 4(${ia})(${ic}) = ${ib * ib} - ${4 * ia * ic} = ${disc}`;

      const steps: MathStepItem[] = [
        {
          title: "Write in Standard Form (ax² + bx + c = 0)",
          detail: `Identify integer coefficients a = ${ia}, b = ${ib}, c = ${ic}.`,
          latex: stdForm,
        },
        {
          title: "Evaluate the Discriminant (Δ = b² − 4ac)",
          detail:
            disc > 0
              ? "Since Δ > 0, the quadratic has two distinct real roots."
              : disc === 0
                ? "Since Δ = 0, the quadratic has one repeated real root."
                : "Since Δ < 0, the quadratic has two complex conjugate roots (±i).",
          latex: discLatex,
        },
      ];

      if (disc === 0) {
        const rootTex = formatReducedFractionLatex(-ib, denom);
        const rootText = formatReducedFractionText(-ib, denom);
        const rootNum = -ib / denom;
        steps.push(
          {
            title: "Apply Quadratic Formula",
            detail: "Substitute a, b, and Δ = 0 into (−b ± √Δ) / (2a).",
            latex: `${variable} = \\frac{${-ib} \\pm \\sqrt{0}}{${denom}}`,
          },
          {
            title: "Simplify Repeated Root",
            detail: "Reduce fraction to lowest terms.",
            latex: `${variable} = ${rootTex}`,
          }
        );
        return {
          ok: true,
          rootsLatex: [rootTex],
          resultLatex: `${variable} = ${rootTex}`,
          resultText: `${variable} = ${rootText}`,
          numericApprox: Number.isInteger(rootNum)
            ? undefined
            : rootNum.toFixed(4).replace(/\.?0+$/, ""),
          steps,
        };
      }

      const absD = Math.abs(disc);
      const { coef: radCoef, rad } = simplifyIntegerRadical(absD);
      const isComplex = disc < 0;

      if (!isComplex && rad === 1) {
        const r1 = formatReducedFractionLatex(-ib - radCoef, denom);
        const r2 = formatReducedFractionLatex(-ib + radCoef, denom);
        const t1 = formatReducedFractionText(-ib - radCoef, denom);
        const t2 = formatReducedFractionText(-ib + radCoef, denom);
        const n1 = (-ib - radCoef) / denom;
        const n2 = (-ib + radCoef) / denom;
        const approxVals = [n1, n2]
          .filter((v) => !Number.isInteger(v))
          .map((v) => v.toFixed(4).replace(/\.?0+$/, ""));

        steps.push(
          {
            title: "Apply Quadratic Formula (√Δ Is an Exact Integer)",
            detail: `Evaluate √${disc} = ${radCoef} and split into − and + branches.`,
            latex: `${variable} = \\frac{${-ib} \\pm ${radCoef}}{${denom}}`,
          },
          {
            title: "Simplify Rational Roots",
            detail: "Reduce each root to lowest terms.",
            latex: `${variable} = ${r1},\\ ${r2}`,
          }
        );
        return {
          ok: true,
          rootsLatex: [r1, r2],
          resultLatex: `${variable} = ${r1},\\ ${r2}`,
          resultText: `${variable} = ${t1}, ${variable} = ${t2}`,
          numericApprox: approxVals.length > 0 ? approxVals.join(", ") : undefined,
          steps,
        };
      }

      const r1 = formatQuadraticRadicalRoot(-ib, radCoef, rad, denom, isComplex, -1, false);
      const r2 = formatQuadraticRadicalRoot(-ib, radCoef, rad, denom, isComplex, 1, false);
      const t1 = formatQuadraticRadicalRoot(-ib, radCoef, rad, denom, isComplex, -1, true);
      const t2 = formatQuadraticRadicalRoot(-ib, radCoef, rad, denom, isComplex, 1, true);

      const radicalDisplay = isComplex
        ? rad === 1
          ? `${radCoef}i`
          : radCoef === 1
            ? `i\\sqrt{${rad}}`
            : `${radCoef}i\\sqrt{${rad}}`
        : radCoef === 1
          ? `\\sqrt{${rad}}`
          : `${radCoef}\\sqrt{${rad}}`;

      steps.push(
        {
          title: isComplex
            ? "Factor Out i = √(−1) & Simplify Radical"
            : radCoef > 1
              ? `Simplify Radical (√${absD} = ${radCoef}√${rad})`
              : "Apply Quadratic Formula",
          detail: isComplex
            ? `Rewrite √(${disc}) as ${radicalDisplay.replace(/\\/g, "")} and substitute into (−b ± √Δ) / (2a).`
            : "Substitute into (−b ± √Δ) / (2a) and reduce common integer factors.",
          latex: `${variable} = \\frac{${-ib} \\pm ${radicalDisplay}}{${denom}}`,
        },
        {
          title: isComplex ? "Complex Conjugate Roots" : "Simplified Irrational Roots",
          detail: isComplex
            ? "Divide both real and imaginary parts by common factors."
            : "Write both reduced exact radical roots.",
          latex: `${variable} = ${r1},\\ ${r2}`,
        }
      );

      let numericApprox: string | undefined;
      if (!isComplex) {
        const sq = Math.sqrt(disc);
        const n1 = (-ib - sq) / denom;
        const n2 = (-ib + sq) / denom;
        numericApprox = `${n1.toFixed(4).replace(/\.?0+$/, "")}, ${n2.toFixed(4).replace(/\.?0+$/, "")}`;
      }

      return {
        ok: true,
        rootsLatex: [r1, r2],
        resultLatex: `${variable} = ${r1},\\ ${r2}`,
        resultText: `${variable} = ${t1}, ${variable} = ${t2}`,
        numericApprox,
        steps,
      };
    }

    // Float fallback for non-rational real coefficients (e.g., pi or decimals)
    const discF = b * b - 4 * a * c;
    const stdFormF = formatStandardQuadraticTerm(a, b, c, variable);
    if (discF >= 0) {
      const sq = Math.sqrt(discF);
      const r1 = (-b - sq) / (2 * a);
      const r2 = (-b + sq) / (2 * a);
      const l1 = formatMatrixScalarLatex(r1);
      const l2 = formatMatrixScalarLatex(r2);
      const isSingle = Math.abs(r1 - r2) < 1e-10;
      const resultLatex = isSingle ? `${variable} = ${l1}` : `${variable} = ${l1},\\ ${l2}`;
      return {
        ok: true,
        rootsLatex: isSingle ? [l1] : [l1, l2],
        resultLatex,
        resultText: isSingle
          ? `${variable} = ${formatMatrixScalarText(r1)}`
          : `${variable} = ${formatMatrixScalarText(r1)}, ${variable} = ${formatMatrixScalarText(r2)}`,
        steps: [
          {
            title: "Write in Standard Form (ax² + bx + c = 0)",
            detail: "Collect all terms on one side.",
            latex: stdFormF,
          },
          {
            title: "Evaluate Discriminant & Quadratic Formula",
            detail: `Compute Δ = ${discF.toFixed(4).replace(/\.?0+$/, "")} and substitute into (−b ± √Δ)/(2a).`,
            latex: resultLatex,
          },
        ],
      };
    } else {
      const realPart = -b / (2 * a);
      const imagPart = Math.sqrt(-discF) / (2 * a);
      const rTex = formatMatrixScalarLatex(realPart);
      const iTex = formatMatrixScalarLatex(imagPart);
      const rootMinus = Math.abs(realPart) < 1e-10 ? `-${iTex}i` : `${rTex} - ${iTex}i`;
      const rootPlus = Math.abs(realPart) < 1e-10 ? `${iTex}i` : `${rTex} + ${iTex}i`;
      return {
        ok: true,
        rootsLatex: [rootMinus, rootPlus],
        resultLatex: `${variable} = ${rootMinus},\\ ${rootPlus}`,
        resultText: `${variable} = ${rootMinus}, ${variable} = ${rootPlus}`,
        steps: [
          {
            title: "Write in Standard Form (ax² + bx + c = 0)",
            detail: "Collect all terms on one side.",
            latex: stdFormF,
          },
          {
            title: "Complex Conjugate Roots (Δ < 0)",
            detail: "Compute real and imaginary parts from (−b ± i√|Δ|)/(2a).",
            latex: `${variable} = ${rootMinus},\\ ${rootPlus}`,
          },
        ],
      };
    }
  } catch {
    return null;
  }
}

export async function solveMathProblem(
  rawLatex: string,
  requestedAction: MathSolveAction = "auto",
  options?: { subject?: MathSubject; useSympyFallback?: boolean }
): Promise<MathSolveResult> {
  const subject = options?.subject || "auto";
  const analysis = analyzeMathProblem(rawLatex, subject);
  const resolvedAction =
    requestedAction === "auto" ? analysis.recommendedAction : requestedAction;

  const actionLabelMap: Record<Exclude<MathSolveAction, "auto">, string> = {
    solve: `Solve for ${analysis.primaryVariable}`,
    simplify: "Simplify",
    factor: "Factor",
    expand: "Expand",
    diff: `Derivative d/d${analysis.primaryVariable}`,
    integrate: `Integral ∫ d${analysis.primaryVariable}`,
    eval: "Evaluate",
  };

  if (!analysis.valid) {
    return {
      ok: false,
      error: analysis.validationError || "Incomplete math input.",
      action: resolvedAction,
      actionLabel: actionLabelMap[resolvedAction],
      analysis,
      resultLatex: "",
      resultText: "",
      steps: [],
      hints: buildLearningHints(analysis, []),
      engine: "error",
    };
  }

  const ce = getSharedComputeEngine();

  if (analysis.kind === "matrix") {
    const matrixRes = tryOfflineMatrixSolve(analysis.cleanedLatex, ce);
    if (matrixRes) {
      if (!matrixRes.ok) {
        return {
          ok: false,
          error: matrixRes.error || "Unable to evaluate matrix expression.",
          action: resolvedAction,
          actionLabel: matrixRes.actionLabel,
          analysis,
          resultLatex: "",
          resultText: "",
          steps: matrixRes.steps,
          hints: buildLearningHints(analysis, matrixRes.steps),
          engine: "error",
        };
      }
      return {
        ok: true,
        action: resolvedAction,
        actionLabel: matrixRes.actionLabel,
        analysis,
        resultLatex: matrixRes.resultLatex,
        resultText: matrixRes.resultText,
        numericApprox: matrixRes.numericApprox,
        steps: matrixRes.steps,
        hints: buildLearningHints(analysis, matrixRes.steps),
        engine: "compute-engine",
      };
    }
  }

  if (analysis.kind === "system") {
    const sysParts = splitTopLevelMathList(analysis.cleanedLatex);
    const sysRes = solveSystemOfEquationsOffline(sysParts, ce);
    if (sysRes) {
      return {
        ok: true,
        action: resolvedAction,
        actionLabel: "Solve System",
        analysis,
        resultLatex: sysRes.resultLatex,
        resultText: sysRes.resultText,
        numericApprox: sysRes.numericApprox,
        steps: sysRes.steps,
        hints: buildLearningHints(analysis, sysRes.steps),
        engine: "compute-engine",
      };
    }
  }

  const paramSpec = parseParametricTupleLatex(analysis.cleanedLatex);
  if (paramSpec && resolvedAction !== "diff" && resolvedAction !== "integrate") {
    const domainLatex = paramSpec.isTrig ? "[0, 2\\pi]" : "[-4, 4]";
    const paramSteps: MathStepItem[] = [
      {
        title: "Identify Parametric Components",
        detail: "Separate horizontal coordinate x(t) and vertical coordinate y(t).",
        latex: `x(t) = ${paramSpec.xTex},\\quad y(t) = ${paramSpec.yTex}`,
      },
      {
        title: "Parameter Sampling Domain",
        detail: "Evaluate points (x(t), y(t)) continuously across the plotting interval.",
        latex: `t \\in ${domainLatex}`,
      },
    ];
    return {
      ok: true,
      action: resolvedAction,
      actionLabel: "Parametric Curve",
      analysis,
      resultLatex: `\\left(${paramSpec.xTex},\\ ${paramSpec.yTex}\\right)`,
      resultText: `(${paramSpec.xTex}, ${paramSpec.yTex})`,
      steps: paramSteps,
      hints: buildLearningHints(analysis, paramSteps),
      engine: "compute-engine",
    };
  }

  const conicSpec = tryParseImplicitConic(analysis.cleanedLatex, ce);
  if (conicSpec && (resolvedAction === "simplify" || resolvedAction === "solve")) {
    const hTex = formatMatrixScalarLatex(conicSpec.cx);
    const kTex = formatMatrixScalarLatex(conicSpec.cy);
    const rxTex = formatMatrixScalarLatex(conicSpec.rx);
    const ryTex = formatMatrixScalarLatex(conicSpec.ry);
    const xShift =
      conicSpec.cx === 0
        ? "x^2"
        : conicSpec.cx > 0
          ? `(x - ${hTex})^2`
          : `(x + ${formatMatrixScalarLatex(-conicSpec.cx)})^2`;
    const yShift =
      conicSpec.cy === 0
        ? "y^2"
        : conicSpec.cy > 0
          ? `(y - ${kTex})^2`
          : `(y + ${formatMatrixScalarLatex(-conicSpec.cy)})^2`;
    const stdConicLatex =
      conicSpec.shape === "circle"
        ? `${xShift} + ${yShift} = ${formatMatrixScalarLatex(conicSpec.rx * conicSpec.rx)}`
        : `\\frac{${xShift}}{${formatMatrixScalarLatex(conicSpec.rx * conicSpec.rx)}} + \\frac{${yShift}}{${formatMatrixScalarLatex(conicSpec.ry * conicSpec.ry)}} = 1`;
    const summaryLatex =
      conicSpec.shape === "circle"
        ? `\\text{Center } (${hTex},\\ ${kTex}),\\ r = ${rxTex}`
        : `\\text{Center } (${hTex},\\ ${kTex}),\\ a = ${rxTex},\\ b = ${ryTex}`;
    const conicSteps: MathStepItem[] = [
      {
        title: "Rewrite in Conic Standard Form",
        detail: "Complete the square in x and y to center the conic section.",
        latex: stdConicLatex,
      },
      {
        title:
          conicSpec.shape === "circle"
            ? "Identify Center & Radius"
            : "Identify Center & Semi-Axes",
        detail:
          conicSpec.shape === "circle"
            ? `Read center (h, k) = (${formatMatrixScalarText(conicSpec.cx)}, ${formatMatrixScalarText(conicSpec.cy)}) and radius r = ${formatMatrixScalarText(conicSpec.rx)}.`
            : `Read center (h, k) = (${formatMatrixScalarText(conicSpec.cx)}, ${formatMatrixScalarText(conicSpec.cy)}) with horizontal semi-axis a = ${formatMatrixScalarText(conicSpec.rx)} and vertical semi-axis b = ${formatMatrixScalarText(conicSpec.ry)}.`,
        latex: summaryLatex,
      },
    ];
    return {
      ok: true,
      action: resolvedAction,
      actionLabel: conicSpec.shape === "circle" ? "Circle Geometry" : "Ellipse Geometry",
      analysis,
      resultLatex: summaryLatex,
      resultText:
        conicSpec.shape === "circle"
          ? `Center (${formatMatrixScalarText(conicSpec.cx)}, ${formatMatrixScalarText(conicSpec.cy)}), r = ${formatMatrixScalarText(conicSpec.rx)}`
          : `Center (${formatMatrixScalarText(conicSpec.cx)}, ${formatMatrixScalarText(conicSpec.cy)}), a = ${formatMatrixScalarText(conicSpec.rx)}, b = ${formatMatrixScalarText(conicSpec.ry)}`,
      steps: conicSteps,
      hints: buildLearningHints(analysis, conicSteps),
      engine: "compute-engine",
    };
  }

  const isEquationOrInequality =
    analysis.cleanedLatex.includes("=") || analysis.kind === "inequality";
  const steps = buildAlgebraStepsFromMathsteps(
    analysis.normalizedAscii,
    isEquationOrInequality
  );

  // If mathsteps solved an inequality cleanly (final step is x < c, x >= c, etc.), return immediately offline!
  if (analysis.kind === "inequality" && steps.length > 0 && resolvedAction === "solve") {
    const finalAscii = steps[steps.length - 1]?.ascii?.trim() || "";
    const ineqFinalMatch = finalAscii.match(
      new RegExp(`^(?:${analysis.primaryVariable}|[a-zA-Z])\\s*(<=|>=|<|>)\\s*.+$`)
    );
    if (ineqFinalMatch) {
      const latexForm = finalAscii
        .replace(/<=/g, " \\le ")
        .replace(/>=/g, " \\ge ")
        .replace(/\s+/g, " ")
        .trim();
      return {
        ok: true,
        action: resolvedAction,
        actionLabel: actionLabelMap[resolvedAction],
        analysis,
        resultLatex: latexForm,
        resultText: finalAscii,
        steps,
        hints: buildLearningHints(analysis, steps),
        engine: "mathsteps",
      };
    }
  }

  if (analysis.kind === "equation" && resolvedAction === "solve") {
    const quadRes = trySolveQuadraticOffline(
      analysis.cleanedLatex,
      analysis.primaryVariable,
      ce
    );
    if (quadRes) {
      return {
        ok: true,
        action: resolvedAction,
        actionLabel: actionLabelMap[resolvedAction],
        analysis,
        resultLatex: quadRes.resultLatex,
        resultText: quadRes.resultText,
        numericApprox: quadRes.numericApprox,
        steps: quadRes.steps,
        hints: buildLearningHints(analysis, quadRes.steps),
        engine: "compute-engine",
      };
    }
  }

  // Try instant offline ComputeEngine calculus first (diff / integrate / limit), then SymPy if unresolved
  const isCalculusOp =
    resolvedAction === "diff" ||
    resolvedAction === "integrate" ||
    analysis.kind === "derivative" ||
    analysis.kind === "integral" ||
    analysis.kind === "limit";

  if (isCalculusOp) {
    const offlineCalc = tryOfflineComputeEngineCalculus(
      ce,
      analysis.cleanedLatex,
      resolvedAction,
      analysis.kind,
      analysis.primaryVariable
    );
    if (offlineCalc) {
      return {
        ok: true,
        action: resolvedAction,
        actionLabel: actionLabelMap[resolvedAction],
        analysis,
        resultLatex: offlineCalc.resultLatex,
        resultText: offlineCalc.resultText,
        numericApprox: offlineCalc.numericApprox,
        steps: offlineCalc.steps,
        hints: buildLearningHints(analysis, offlineCalc.steps),
        engine: "compute-engine",
      };
    }
  }

  if (!isCalculusOp) {
    try {
      const parsed = ce.parse(analysis.cleanedLatex);
      let outLatex = "";
      let outText = "";
      let numericApprox: string | undefined;

      if (resolvedAction === "solve") {
        const sols = extractSolveExpressions(
          parsed.solve(analysis.primaryVariable),
          analysis.primaryVariable
        );
        if (sols.length > 0) {
          outLatex =
            sols.length === 1
              ? `${analysis.primaryVariable} = ${sols[0].latex}`
              : `${analysis.primaryVariable} = ${sols.map((s) => s.latex).join(", ")}`;
          outText = sols.map((s) => `${analysis.primaryVariable} = ${s.toString()}`).join(", ");
          const approxVals = sols
            .map((s) => {
              try {
                const n = Number(N(s).valueOf());
                return Number.isFinite(n) && !Number.isInteger(n) ? n.toFixed(4).replace(/\.?0+$/, "") : null;
              } catch {
                return null;
              }
            })
            .filter(Boolean);
          if (approxVals.length > 0) {
            numericApprox = approxVals.join(", ");
          }
        }
      } else if (resolvedAction === "simplify") {
        const res = simplify(parsed);
        outLatex = res.latex;
        outText = res.toString();
      } else if (resolvedAction === "factor") {
        const res = factor(parsed);
        outLatex = res.latex;
        outText = res.toString();
      } else if (resolvedAction === "expand") {
        const res = expand(parsed);
        outLatex = res.latex;
        outText = res.toString();
      } else if (resolvedAction === "eval") {
        const exact = parsed.evaluate();
        const num = N(parsed);
        outLatex = exact.latex;
        outText = exact.toString();
        const numLatex = num.latex;
        if (numLatex && numLatex !== outLatex) {
          numericApprox = numLatex;
        }
      }

      if (outLatex) {
        return {
          ok: true,
          action: resolvedAction,
          actionLabel: actionLabelMap[resolvedAction],
          analysis,
          resultLatex: outLatex,
          resultText: outText,
          numericApprox,
          steps,
          hints: buildLearningHints(analysis, steps),
          engine: steps.length > 0 ? "mathsteps" : "compute-engine",
        };
      }
    } catch {
      // Fall through cleanly to SymPy fallback when enabled
    }
  }

  if (options?.useSympyFallback === false) {
    return {
      ok: false,
      error: "Symbolic step could not be resolved by the lightweight engine.",
      action: resolvedAction,
      actionLabel: actionLabelMap[resolvedAction],
      analysis,
      resultLatex: "",
      resultText: "",
      steps,
      hints: buildLearningHints(analysis, steps),
      engine: "error",
    };
  }

  try {
    const { evaluateSymbolicMath } = await import("./pythonRunner");
    const sympyOp =
      resolvedAction === "expand" ? "simplify" : resolvedAction;
    const targetLatex = stripWrapperCommandForSympy(
      analysis.cleanedLatex,
      resolvedAction,
      analysis.primaryVariable
    );
    const sympyRes = await evaluateSymbolicMath(
      targetLatex,
      sympyOp,
      analysis.primaryVariable
    );
    if (!sympyRes.ok) {
      return {
        ok: false,
        error: sanitizeSympyError(sympyRes.error || ""),
        action: resolvedAction,
        actionLabel: actionLabelMap[resolvedAction],
        analysis,
        resultLatex: "",
        resultText: "",
        steps,
        hints: buildLearningHints(analysis, steps),
        engine: "error",
      };
    }

    return {
      ok: true,
      action: resolvedAction,
      actionLabel: actionLabelMap[resolvedAction],
      analysis,
      resultLatex:
        resolvedAction === "solve" && !sympyRes.latex.includes("=")
          ? `${analysis.primaryVariable} = ${sympyRes.latex}`
          : sympyRes.latex,
      resultText: sympyRes.text,
      steps,
      hints: buildLearningHints(analysis, steps),
      engine: "sympy",
    };
  } catch (err: any) {
    return {
      ok: false,
      error: sanitizeSympyError(err?.message || "Solver failed."),
      action: resolvedAction,
      actionLabel: actionLabelMap[resolvedAction],
      analysis,
      resultLatex: "",
      resultText: "",
      steps,
      hints: buildLearningHints(analysis, steps),
      engine: "error",
    };
  }
}

function stripWrapperCommandForSympy(
  cleanedLatex: string,
  action: Exclude<MathSolveAction, "auto">,
  variable: string
): string {
  if (action === "diff") {
    const m = cleanedLatex.match(/^\\frac\{d\}\{d[a-zA-Z]\}\s*\(?(.+?)\)?$/);
    if (m) return m[1].trim();
  }
  if (action === "integrate") {
    const m = cleanedLatex.match(
      new RegExp(`^\\\\int\\s*(.+?)(?:\\\\,?\\s*d${variable})?$`)
    );
    if (m) return m[1].trim();
  }
  return cleanedLatex;
}

function flipInequalityOp(op: InequalityOperator): InequalityOperator {
  if (op === ">") return "<";
  if (op === ">=") return "<=";
  if (op === "<") return ">";
  return ">=";
}

function parseSimpleInequality(
  rawLatex: string,
  primaryVar: string
): { variable: string; op: InequalityOperator; rhsTex: string } | null {
  const cleaned = cleanMathInput(rawLatex);
  const m = cleaned.match(
    /^(.+?)(<=|>=|<|>|\\le\b|\\ge\b|\\leq\b|\\geq\b)(.+)$/
  );
  if (!m) return null;
  const lhs = m[1].trim();
  const op = normalizeInequalityOp(m[2]);
  const rhs = m[3].trim();
  if (!op || !lhs || !rhs) return null;
  const varRe = new RegExp(`^${primaryVar}$|^[a-zA-Z]$`);
  if (varRe.test(lhs)) {
    return { variable: lhs, op, rhsTex: rhs };
  }
  if (varRe.test(rhs)) {
    return { variable: rhs, op: flipInequalityOp(op), rhsTex: lhs };
  }
  return null;
}

export function checkStudentMathStep(
  problemLatex: string,
  studentInputLatex: string,
  action: Exclude<MathSolveAction, "auto"> = "solve",
  expectedAnswerLatex?: string
): StepCheckResult {
  const studentCheck = validateMathInput(studentInputLatex);
  if (!studentCheck.valid) {
    return {
      valid: false,
      isCorrect: false,
      isEquivalent: false,
      feedback: studentCheck.message || "Enter a valid step or answer to check.",
    };
  }

  const ce = getSharedComputeEngine();
  const analysis = analyzeMathProblem(problemLatex);

  try {
    const evalLinearComplex = (tex: string): { re: number; im: number } | null => {
      try {
        const parsed = ce.parse(cleanMathInput(tex));
        const comp = compile(parsed);
        if (!comp?.success || typeof comp.run !== "function") {
          const val = Number(N(parsed).valueOf());
          return Number.isFinite(val) ? { re: val, im: 0 } : null;
        }
        const y0 = Number(comp.run({ i: 0 }));
        const y1 = Number(comp.run({ i: 1 }));
        const y2 = Number(comp.run({ i: 2 }));
        if (![y0, y1, y2].every(Number.isFinite)) return null;
        const im = y1 - y0;
        if (Math.abs(y2 - y0 - 2 * im) > 1e-6) return null;
        return { re: y0, im };
      } catch {
        return null;
      }
    };

    const checkExpressionsMatch = (aTex: string, bTex: string): boolean => {
      const a = ce.parse(aTex);
      const b = ce.parse(bTex);
      if (a.isEqual(b)) return true;
      if (simplify(a).isEqual(simplify(b))) return true;
      if (/(?<![a-zA-Z\\])i(?![a-zA-Z])/.test(aTex) || /(?<![a-zA-Z\\])i(?![a-zA-Z])/.test(bTex)) {
        const ca = evalLinearComplex(aTex);
        const cb = evalLinearComplex(bTex);
        if (ca && cb) {
          return Math.abs(ca.re - cb.re) < 1e-6 && Math.abs(ca.im - cb.im) < 1e-6;
        }
      }
      const samples = [-2.5, -1, 0.5, 2, 4.25];
      const v = analysis.primaryVariable || "x";
      const compiledA = compile(a);
      const compiledB = compile(b);
      if (compiledA?.success && compiledB?.success && compiledA.run && compiledB.run) {
        let matched = 0;
        for (const pt of samples) {
          const va = Number(compiledA.run({ [v]: pt }));
          const vb = Number(compiledB.run({ [v]: pt }));
          if (Number.isFinite(va) && Number.isFinite(vb)) {
            if (Math.abs(va - vb) > 1e-6) return false;
            matched++;
          }
        }
        return matched >= 3;
      }
      return false;
    };

    // Dedicated offline 1D Inequality verification
    if (analysis.valid && analysis.kind === "inequality") {
      let expectedIneqLatex = expectedAnswerLatex
        ? cleanMathInput(expectedAnswerLatex)
        : "";
      if (!expectedIneqLatex) {
        const solvedSteps = buildAlgebraStepsFromMathsteps(analysis.normalizedAscii, true);
        if (solvedSteps.length > 0) {
          expectedIneqLatex = solvedSteps[solvedSteps.length - 1]?.ascii || "";
        }
      }
      const expectedParsed = parseSimpleInequality(
        expectedIneqLatex,
        analysis.primaryVariable
      );
      const studentParsed = parseSimpleInequality(
        studentCheck.cleaned,
        analysis.primaryVariable
      );

      if (expectedParsed && studentParsed && expectedParsed.variable === studentParsed.variable) {
        const rhsMatches = checkExpressionsMatch(
          studentParsed.rhsTex,
          expectedParsed.rhsTex
        );
        if (rhsMatches && studentParsed.op === expectedParsed.op) {
          return {
            valid: true,
            isCorrect: true,
            isEquivalent: true,
            feedback: "Correct! Your inequality solution matches.",
          };
        }
        if (rhsMatches && studentParsed.op !== expectedParsed.op) {
          return {
            valid: true,
            isCorrect: false,
            isEquivalent: false,
            feedback:
              "Sign check: boundary value matches, but re-check the inequality direction (flip the sign when multiplying or dividing by a negative number).",
          };
        }
      }

      // Check intermediate inequality step via @taskbase/mathsteps
      if (expectedParsed) {
        const stuAscii = latexToReadableAscii(studentCheck.cleaned);
        const stuSteps = buildAlgebraStepsFromMathsteps(stuAscii, true);
        const stuFinal = stuSteps[stuSteps.length - 1]?.ascii || stuAscii;
        const stuFinalParsed = parseSimpleInequality(
          stuFinal,
          analysis.primaryVariable
        );
        if (
          stuFinalParsed &&
          stuFinalParsed.variable === expectedParsed.variable &&
          stuFinalParsed.op === expectedParsed.op &&
          checkExpressionsMatch(stuFinalParsed.rhsTex, expectedParsed.rhsTex)
        ) {
          return {
            valid: true,
            isCorrect: false,
            isEquivalent: true,
            feedback: `Valid intermediate step! Your inequality stays equivalent — keep isolating ${analysis.primaryVariable}.`,
          };
        }
      }

      return {
        valid: true,
        isCorrect: false,
        isEquivalent: false,
        feedback: "Not quite yet. Re-check inverse operations and inequality sign direction.",
      };
    }

    // Dedicated offline N×N System of Equations verification (2×2 through 4×4)
    if (analysis.valid && analysis.kind === "system") {
      const sysParts = splitTopLevelMathList(analysis.cleanedLatex);
      const sysRes = solveSystemOfEquationsOffline(sysParts, ce);
      const expectedMap: Record<string, string> = {};

      if (sysRes && Object.keys(sysRes.solutionLatexMap).length >= 2) {
        Object.assign(expectedMap, sysRes.solutionLatexMap);
      } else if (expectedAnswerLatex) {
        const cleanedExp = cleanMathInput(expectedAnswerLatex).replace(/\\[,;\s]+/g, " ");
        for (const chunk of cleanedExp.split(/[,;]/)) {
          const m = chunk.trim().match(/^([a-zA-Z])\s*=\s*(.+)$/);
          if (m) expectedMap[m[1]] = m[2].trim();
        }
      }

      const expKeys = Object.keys(expectedMap);
      if (expKeys.length >= 2) {
        const stuCleaned = studentCheck.cleaned
          .replace(/\\(?:quad|qquad|,|;|:)\s*/g, " ")
          .trim();

        // Format A: explicit assignments ("x = 2, y = 1" or "x = 1, y = 2, z = 3")
        const stuAssignments: Record<string, string> = {};
        const rawSegments = stuCleaned.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
        let allAssigns = rawSegments.length > 0;
        for (const seg of rawSegments) {
          const m = seg.match(/^([a-zA-Z])\s*=\s*(.+)$/);
          if (m) {
            stuAssignments[m[1]] = m[2].trim();
          } else {
            allAssigns = false;
          }
        }

        if (allAssigns && Object.keys(stuAssignments).length === expKeys.length) {
          const matchedAll = expKeys.every(
            (k) => stuAssignments[k] && checkExpressionsMatch(stuAssignments[k], expectedMap[k])
          );
          if (matchedAll) {
            return {
              valid: true,
              isCorrect: true,
              isEquivalent: true,
              feedback: "Correct! Your ordered solution satisfies every equation in the system.",
            };
          }
          const matchedSome = expKeys.some(
            (k) => stuAssignments[k] && checkExpressionsMatch(stuAssignments[k], expectedMap[k])
          );
          if (matchedSome) {
            return {
              valid: true,
              isCorrect: false,
              isEquivalent: false,
              feedback:
                expKeys.length > 2
                  ? "Some variable values match, but re-check your row reduction or back-substitution for the remaining variables."
                  : "One variable value is right, but re-check your back-substitution for the other.",
            };
          }
        }

        // Format B: Ordered n-tuple ("(1, 2, 3)" or "1, 2, 3") matching primary ordered variables
        const strippedPair = stuCleaned.replace(/^\((.*)\)$/, "$1").trim();
        const pairSegments = strippedPair.split(",").map((s) => s.trim()).filter(Boolean);
        if (
          pairSegments.length === expKeys.length &&
          pairSegments.every((seg) => !seg.includes("="))
        ) {
          const allTupleMatch = expKeys.every((k, idx) =>
            checkExpressionsMatch(pairSegments[idx], expectedMap[k])
          );
          if (allTupleMatch) {
            return {
              valid: true,
              isCorrect: true,
              isEquivalent: true,
              feedback: `Correct! (${pairSegments.join(", ")}) solves the system.`,
            };
          }
        }

        // Format C: Partial-variable milestone or valid intermediate linear step
        if (allAssigns && Object.keys(stuAssignments).length > 0 && Object.keys(stuAssignments).length < expKeys.length) {
          const enteredKeys = Object.keys(stuAssignments);
          const allEnteredValid = enteredKeys.every(
            (k) => expectedMap[k] && checkExpressionsMatch(stuAssignments[k], expectedMap[k])
          );
          if (allEnteredValid) {
            const remaining = expKeys.filter((k) => !(k in stuAssignments));
            return {
              valid: true,
              isCorrect: false,
              isEquivalent: true,
              feedback: `Good progress! ${enteredKeys.map((k) => `${k} = ${stuAssignments[k]}`).join(", ")} is correct — now solve for ${remaining.join(", ")}.`,
            };
          }
        }

        if (stuCleaned.includes("=") && rawSegments.length === 1) {
          // Check whether student's intermediate equation holds true at the system solution
          const [lhsRaw, rhsRaw] = stuCleaned.split("=", 2);
          if (lhsRaw?.trim() && rhsRaw?.trim()) {
            const subMap: Record<string, Expression> = {};
            for (const k of expKeys) {
              subMap[k] = ce.parse(expectedMap[k]);
            }
            const diffAtSol = Number(
              N(ce.parse(lhsRaw.trim()).sub(ce.parse(rhsRaw.trim())).subs(subMap)).valueOf()
            );
            if (Number.isFinite(diffAtSol) && Math.abs(diffAtSol) < 1e-6) {
              return {
                valid: true,
                isCorrect: false,
                isEquivalent: true,
                feedback:
                  "Valid intermediate equation! It stays consistent with the system — keep eliminating variables.",
              };
            }
          }
        }

        return {
          valid: true,
          isCorrect: false,
          isEquivalent: false,
          feedback: `Not quite yet. Enter all values (e.g. ${expKeys.map((k) => `${k} = …`).join(", ")}) or check elimination arithmetic.`,
        };
      }
    }

    // Dedicated offline Matrix / Linear Algebra verification
    if (analysis.valid && analysis.kind === "matrix") {
      const matRes = tryOfflineMatrixSolve(analysis.cleanedLatex, ce);
      if (matRes && matRes.ok) {
        if (matRes.isScalarResult && typeof matRes.scalarValue === "number") {
          const stuVal = parseScalarCellNumber(studentCheck.cleaned, ce);
          if (stuVal !== null && Math.abs(stuVal - matRes.scalarValue) < 1e-6) {
            return {
              valid: true,
              isCorrect: true,
              isEquivalent: true,
              feedback: "Correct! Your scalar result matches the matrix calculation.",
            };
          }
          return {
            valid: true,
            isCorrect: false,
            isEquivalent: false,
            feedback: "Not quite yet — double-check signs along minor diagonals and cofactors.",
          };
        }

        if (matRes.matrixValue) {
          const expectedRows = matRes.matrixValue;
          let stuRows: number[][] | null = null;
          const latexMats = extractLatexMatrices(studentCheck.cleaned, ce);
          if (latexMats.length === 1) {
            stuRows = latexMats[0].rows;
          } else {
            // Also support bracketed shorthand like [[1, 2], [3, 4]] or [1 2; 3 4]
            const stripped = studentCheck.cleaned.trim();
            if (stripped.startsWith("[") && stripped.endsWith("]")) {
              const inner = stripped.slice(1, -1).trim();
              if (inner.includes(";")) {
                const rawR = inner.split(";").map((r) => r.trim()).filter(Boolean);
                const parsedRows = rawR.map((r) =>
                  r.split(/[,\s]+/).filter(Boolean).map((c) => parseScalarCellNumber(c, ce))
                );
                if (parsedRows.every((r) => r.length > 0 && r.every((v) => v !== null))) {
                  stuRows = parsedRows as number[][];
                }
              }
            }
          }

          if (stuRows) {
            const sameDims =
              stuRows.length === expectedRows.length &&
              stuRows.every((r, ri) => r.length === expectedRows[ri].length);
            if (!sameDims) {
              return {
                valid: true,
                isCorrect: false,
                isEquivalent: false,
                feedback: `Dimension check: expected a ${expectedRows.length}×${expectedRows[0].length} matrix, got ${stuRows.length}×${stuRows[0]?.length || 0}.`,
              };
            }
            const allMatch = expectedRows.every((row, ri) =>
              row.every((val, ci) => Math.abs(val - stuRows![ri][ci]) < 1e-6)
            );
            if (allMatch) {
              return {
                valid: true,
                isCorrect: true,
                isEquivalent: true,
                feedback: "Correct! Every entry in your matrix matches.",
              };
            }
          }

          return {
            valid: true,
            isCorrect: false,
            isEquivalent: false,
            feedback: "Not quite yet. Recheck your matrix entry arithmetic or row-column dot products.",
          };
        }
      }
    }

    const isDefiniteIntegralTarget = Boolean(
      parseDefiniteIntegralSpec(analysis.cleanedLatex)
    );
    const isIndefiniteIntegralTarget =
      (action === "integrate" || analysis.kind === "integral") &&
      !isDefiniteIntegralTarget;

    let targetExpected = expectedAnswerLatex ? cleanMathInput(expectedAnswerLatex) : "";
    if (!targetExpected && analysis.valid) {
      if (
        action === "diff" ||
        action === "integrate" ||
        analysis.kind === "derivative" ||
        analysis.kind === "integral" ||
        analysis.kind === "limit"
      ) {
        const offlineCalc = tryOfflineComputeEngineCalculus(
          ce,
          analysis.cleanedLatex,
          action,
          analysis.kind,
          analysis.primaryVariable
        );
        if (offlineCalc) {
          targetExpected = offlineCalc.resultLatex;
        }
      } else {
        const quadCheck =
          analysis.kind === "equation" && action === "solve"
            ? trySolveQuadraticOffline(analysis.cleanedLatex, analysis.primaryVariable, ce)
            : null;
        if (quadCheck) {
          targetExpected = quadCheck.resultLatex;
        } else {
          const parsedProb = ce.parse(analysis.cleanedLatex);
          if (action === "solve") {
            const sols = extractSolveExpressions(
              parsedProb.solve(analysis.primaryVariable),
              analysis.primaryVariable
            );
            if (sols.length > 0) {
              targetExpected = sols.map((s) => s.latex).join(", ");
            }
          } else if (action === "factor") {
            targetExpected = factor(parsedProb).latex;
          } else if (action === "expand") {
            targetExpected = expand(parsedProb).latex;
          } else {
            targetExpected = simplify(parsedProb).latex;
          }
        }
      }
    }

    if (!targetExpected) {
      return {
        valid: true,
        isCorrect: false,
        isEquivalent: false,
        feedback: "Unable to auto-verify this form locally — try asking the AI Tutor for feedback.",
      };
    }

    // Normalize both sides (strip "x =", "+ C" on indefinite integrals, and expand ± into [-, +] branches)
    const normalizeCandidate = (s: string): string => {
      let cleaned = cleanMathInput(s);
      if (isIndefiniteIntegralTarget) {
        cleaned = stripArbitraryConstantC(cleaned);
      }
      const m = cleaned.match(/^[a-zA-Z]\s*=\s*(.+)$/);
      return m ? m[1].trim() : cleaned;
    };

    const expandPlusMinusBranches = (parts: string[]): string[] => {
      const out: string[] = [];
      for (const part of parts) {
        if (/(?:\\pm\b|±)/.test(part)) {
          out.push(part.replace(/\\pm\b|±/g, "-").trim());
          out.push(part.replace(/\\pm\b|±/g, "+").trim());
        } else {
          out.push(part);
        }
      }
      return out;
    };

    const studentNorm = normalizeCandidate(studentCheck.cleaned);
    const expectedParts = expandPlusMinusBranches(
      targetExpected.split(",").map((p) => normalizeCandidate(p)).filter(Boolean)
    );
    const studentParts = expandPlusMinusBranches(
      studentNorm.split(",").map((p) => normalizeCandidate(p)).filter(Boolean)
    );

    // Match full answer set or single expected expression
    let isCorrect = false;
    if (expectedParts.length === studentParts.length) {
      isCorrect =
        expectedParts.every((expPart) =>
          studentParts.some((stuPart) => checkExpressionsMatch(stuPart, expPart))
        ) &&
        studentParts.every((stuPart) =>
          expectedParts.some((expPart) => checkExpressionsMatch(stuPart, expPart))
        );
    }

    if (isCorrect) {
      return {
        valid: true,
        isCorrect: true,
        isEquivalent: true,
        feedback: "Correct! Your solution matches algebraically.",
      };
    }

    // For equations: check if student's intermediate equation preserves the same solution!
    if (analysis.valid && analysis.kind === "equation" && studentCheck.cleaned.includes("=")) {
      const studentQuad = trySolveQuadraticOffline(
        studentCheck.cleaned,
        analysis.primaryVariable,
        ce
      );
      let studentRootList: string[] = [];
      if (studentQuad) {
        studentRootList = studentQuad.rootsLatex;
      } else {
        const studentEq = ce.parse(studentCheck.cleaned);
        studentRootList = extractSolveExpressions(
          studentEq.solve(analysis.primaryVariable),
          analysis.primaryVariable
        ).map((s) => s.latex);
      }
      if (
        studentRootList.length === expectedParts.length &&
        expectedParts.every((expPart) =>
          studentRootList.some((s) => checkExpressionsMatch(s, expPart))
        )
      ) {
        return {
          valid: true,
          isCorrect: false,
          isEquivalent: true,
          feedback: `Valid intermediate step! Your equation stays equivalent — keep isolating ${analysis.primaryVariable}.`,
        };
      }
    }

    // For non-calculus algebraic expressions: check if intermediate form is equivalent to original expression
    if (
      analysis.valid &&
      !analysis.cleanedLatex.includes("=") &&
      analysis.kind !== "derivative" &&
      analysis.kind !== "integral" &&
      analysis.kind !== "limit" &&
      action !== "diff" &&
      action !== "integrate"
    ) {
      if (checkExpressionsMatch(studentCheck.cleaned, analysis.cleanedLatex)) {
        return {
          valid: true,
          isCorrect: false,
          isEquivalent: true,
          feedback:
            "Equivalent step! You kept the expression's value unchanged — check if it can be simplified further.",
        };
      }
    }

    return {
      valid: true,
      isCorrect: false,
      isEquivalent: false,
      feedback: "Not quite yet. Re-check signs, coefficients, or operations on both sides.",
    };
  } catch {
    return {
      valid: false,
      isCorrect: false,
      isEquivalent: false,
      feedback: "Could not parse your step cleanly — verify parentheses and operators.",
    };
  }
}

function normalizeInequalityOp(rawOp: string): InequalityOperator | null {
  const op = rawOp.trim();
  if (op === ">" || op === "<") return op;
  if (op === ">=" || op === "\\ge" || op === "\\geq") return ">=";
  if (op === "<=" || op === "\\le" || op === "\\leq") return "<=";
  return null;
}

export function compileGraphEvaluator(
  rawExpression: string,
  customLabel?: string
): CompiledGraphCurve {
  const cleaned = cleanMathInput(rawExpression);
  if (!cleaned) {
    return {
      ok: false,
      kind: "invalid",
      normalizedExpr: "",
      label: customLabel || "",
      error: "Empty expression",
    };
  }

  const ce = getSharedComputeEngine();
  try {
    let targetLatex = cleaned;

    // Handle 2D inequalities: y > ..., f(x) <= ..., or x >= constant
    const yIneqMatch = cleaned.match(
      /^(?:y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\)|h\s*\(\s*x\s*\))\s*(<=|>=|<|>|\\le\b|\\ge\b|\\leq\b|\\geq\b)\s*(.+)$/i
    );
    if (yIneqMatch) {
      const op = normalizeInequalityOp(yIneqMatch[1]);
      const rhs = yIneqMatch[2].trim();
      if (op && rhs) {
        const parsed = ce.parse(rhs);
        const compiled = compile(parsed);
        if (compiled?.success && typeof compiled.run === "function") {
          const run = compiled.run;
          return {
            ok: true,
            kind: "inequality",
            inequalityAxis: "y",
            inequalityOp: op,
            fn: (x: number) => {
              try {
                const val = Number(run({ x }));
                return Number.isFinite(val) ? val : NaN;
              } catch {
                return NaN;
              }
            },
            normalizedExpr: rhs,
            label: customLabel || cleaned,
          };
        }
        const constVal = Number(N(parsed).valueOf());
        if (Number.isFinite(constVal)) {
          return {
            ok: true,
            kind: "inequality",
            inequalityAxis: "y",
            inequalityOp: op,
            fn: () => constVal,
            normalizedExpr: rhs,
            label: customLabel || cleaned,
          };
        }
      }
    }

    const xIneqMatch = cleaned.match(
      /^x\s*(<=|>=|<|>|\\le\b|\\ge\b|\\leq\b|\\geq\b)\s*(.+)$/i
    );
    if (xIneqMatch) {
      const op = normalizeInequalityOp(xIneqMatch[1]);
      const rhsVal = Number(N(ce.parse(xIneqMatch[2].trim())).valueOf());
      if (op && Number.isFinite(rhsVal)) {
        return {
          ok: true,
          kind: "inequality",
          inequalityAxis: "x",
          inequalityOp: op,
          constantX: rhsVal,
          normalizedExpr: cleaned,
          label: customLabel || cleaned,
        };
      }
    }

    // Handle explicit parametric curves: (x(t), y(t)) or [x(t), y(t)]
    const paramSpec = parseParametricTupleLatex(cleaned);
    if (paramSpec) {
      const px = ce.parse(paramSpec.xTex);
      const py = ce.parse(paramSpec.yTex);
      const cx = compile(px);
      const cy = compile(py);
      const xConst =
        !cx?.success || typeof cx.run !== "function"
          ? Number(N(px).valueOf())
          : NaN;
      const yConst =
        !cy?.success || typeof cy.run !== "function"
          ? Number(N(py).valueOf())
          : NaN;
      const hasXFn = Boolean(cx?.success && typeof cx.run === "function") || Number.isFinite(xConst);
      const hasYFn = Boolean(cy?.success && typeof cy.run === "function") || Number.isFinite(yConst);
      if (hasXFn && hasYFn) {
        const tDomain: [number, number] = paramSpec.isTrig
          ? [0, 2 * Math.PI]
          : [-4, 4];
        return {
          ok: true,
          kind: "parametric",
          tDomain,
          parametricXTex: paramSpec.xTex,
          parametricYTex: paramSpec.yTex,
          xyFn: (t: number): [number, number] => {
            try {
              const xv =
                cx?.success && typeof cx.run === "function"
                  ? Number(cx.run({ t }))
                  : xConst;
              const yv =
                cy?.success && typeof cy.run === "function"
                  ? Number(cy.run({ t }))
                  : yConst;
              return [
                Number.isFinite(xv) ? xv : NaN,
                Number.isFinite(yv) ? yv : NaN,
              ];
            } catch {
              return [NaN, NaN];
            }
          },
          normalizedExpr: cleaned,
          label: customLabel || cleaned,
        };
      }
    }

    // Handle implicit circles & ellipses: x^2 + y^2 = r^2, (x-h)^2/a^2 + (y-k)^2/b^2 = 1
    const conicSpec = tryParseImplicitConic(cleaned, ce);
    if (conicSpec) {
      return {
        ok: true,
        kind: "parametric",
        tDomain: [0, 2 * Math.PI],
        conicInfo: conicSpec,
        xyFn: (t: number): [number, number] => [
          conicSpec.cx + conicSpec.rx * Math.cos(t),
          conicSpec.cy + conicSpec.ry * Math.sin(t),
        ],
        normalizedExpr: cleaned,
        label: customLabel || cleaned,
      };
    }

    // Handle explicit vertical lines like x = 3
    const vertMatch = cleaned.match(/^x\s*=\s*(.+)$/i);
    if (vertMatch) {
      const rhsVal = Number(N(ce.parse(vertMatch[1].trim())).valueOf());
      if (Number.isFinite(rhsVal)) {
        return {
          ok: true,
          kind: "vertical",
          constantX: rhsVal,
          normalizedExpr: cleaned,
          label: customLabel || cleaned,
        };
      }
    }

    // Strip y = ..., f(x) = ..., or solve implicit linear/relational equation ax + by = c for y
    if (cleaned.includes("=")) {
      const [lhsRaw, rhsRaw] = cleaned.split("=", 2);
      const lhs = (lhsRaw || "").trim();
      const rhs = (rhsRaw || "").trim();
      if (/^(?:y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\)|h\s*\(\s*x\s*\))$/i.test(lhs)) {
        targetLatex = rhs;
      } else if (/^(?:y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\)|h\s*\(\s*x\s*\))$/i.test(rhs)) {
        targetLatex = lhs;
      } else {
        const solvedY = solveEquationForYLatex(cleaned);
        if (solvedY) {
          targetLatex = solvedY;
        } else if (rhs === "0") {
          targetLatex = lhs;
        } else if (lhs === "0") {
          targetLatex = rhs;
        } else {
          targetLatex = `${lhs} - (${rhs})`;
        }
      }
    }

    const parsed = ce.parse(targetLatex);
    const compiled = compile(parsed);
    if (compiled?.success && typeof compiled.run === "function") {
      const run = compiled.run;
      return {
        ok: true,
        kind: "ofX",
        fn: (x: number) => {
          try {
            const val = Number(run({ x }));
            return Number.isFinite(val) ? val : NaN;
          } catch {
            return NaN;
          }
        },
        normalizedExpr: targetLatex,
        label: customLabel || cleaned,
      };
    }

    // Pure numeric constant fallback (e.g. y = 4 or 2^3)
    const constVal = Number(N(parsed).valueOf());
    if (Number.isFinite(constVal)) {
      return {
        ok: true,
        kind: "ofX",
        fn: () => constVal,
        normalizedExpr: targetLatex,
        label: customLabel || cleaned,
      };
    }

    return {
      ok: false,
      kind: "invalid",
      normalizedExpr: targetLatex,
      label: customLabel || cleaned,
      error: "Expression uses symbols beyond 2D y = f(x) plotting.",
    };
  } catch (err: any) {
    return {
      ok: false,
      kind: "invalid",
      normalizedExpr: cleaned,
      label: customLabel || cleaned,
      error: err?.message || "Invalid expression for plotting.",
    };
  }
}

function roundPointCoord(n: number): number {
  const rounded = Math.round(n * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function formatPointLabel(x: number, y: number, prefix: string): string {
  const rx = roundPointCoord(x);
  const ry = roundPointCoord(y);
  return `${prefix} (${rx}, ${ry})`;
}

export function extractGraphKeyPoints(
  fn: (x: number) => number,
  xMin: number,
  xMax: number
): GraphKeyPoint[] {
  if (!Number.isFinite(xMin) || !Number.isFinite(xMax) || xMax <= xMin) return [];
  const points: GraphKeyPoint[] = [];
  const samples = 220;
  const span = xMax - xMin;
  const dx = span / samples;

  const evalSafe = (x: number): number => {
    try {
      const y = fn(x);
      return Number.isFinite(y) && Math.abs(y) < 1e6 ? y : NaN;
    } catch {
      return NaN;
    }
  };

  // y-intercept at x = 0 if visible in viewport
  if (xMin <= 0 && xMax >= 0) {
    const y0 = evalSafe(0);
    if (Number.isFinite(y0)) {
      points.push({
        x: 0,
        y: roundPointCoord(y0),
        kind: "y-intercept",
        label: formatPointLabel(0, y0, "y-int"),
      });
    }
  }

  const bisectRoot = (a: number, b: number): number | null => {
    let lo = a;
    let hi = b;
    let flo = evalSafe(lo);
    if (!Number.isFinite(flo)) return null;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      const fmid = evalSafe(mid);
      if (!Number.isFinite(fmid)) return null;
      if (Math.abs(fmid) < 1e-7) return mid;
      if ((flo < 0 && fmid < 0) || (flo > 0 && fmid > 0)) {
        lo = mid;
        flo = fmid;
      } else {
        hi = mid;
      }
    }
    return (lo + hi) / 2;
  };

  const pushUnique = (pt: GraphKeyPoint) => {
    const duplicate = points.some(
      (existing) => Math.abs(existing.x - pt.x) < span * 0.015 && Math.abs(existing.y - pt.y) < 0.08
    );
    if (!duplicate && points.length < 10) {
      points.push(pt);
    }
  };

  let prevX = xMin;
  let prevY = evalSafe(prevX);
  let prevSlope: number | null = null;

  for (let i = 1; i <= samples; i++) {
    const curX = xMin + i * dx;
    const curY = evalSafe(curX);
    if (Number.isFinite(prevY) && Number.isFinite(curY)) {
      if (Math.abs(curY) < 1e-5) {
        pushUnique({
          x: roundPointCoord(curX),
          y: 0,
          kind: "root",
          label: formatPointLabel(curX, 0, "Root"),
        });
      } else if ((prevY < 0 && curY > 0) || (prevY > 0 && curY < 0)) {
        // Guard against vertical asymptotes (huge jumps across sign change)
        if (Math.abs(curY - prevY) < Math.max(50, span * 20)) {
          const r = bisectRoot(prevX, curX);
          if (r !== null) {
            const verify = evalSafe(r);
            if (Number.isFinite(verify) && Math.abs(verify) < 0.1) {
              pushUnique({
                x: roundPointCoord(r),
                y: 0,
                kind: "root",
                label: formatPointLabel(r, 0, "Root"),
              });
            }
          }
        }
      }

      const slope = (curY - prevY) / dx;
      if (
        prevSlope !== null &&
        Math.abs(slope) < 1e3 &&
        Math.abs(prevSlope) < 1e3 &&
        ((prevSlope < -1e-4 && slope > 1e-4) || (prevSlope > 1e-4 && slope < -1e-4))
      ) {
        // Refine local extremum inside [prevX - dx, curX]
        const extX = roundPointCoord((prevX - dx / 2 + curX - dx / 2) / 2);
        const extY = evalSafe(extX);
        if (Number.isFinite(extY)) {
          if (Math.abs(extY) < 1e-3) {
            pushUnique({
              x: extX,
              y: 0,
              kind: "root",
              label: formatPointLabel(extX, 0, "Root"),
            });
          } else {
            pushUnique({
              x: extX,
              y: roundPointCoord(extY),
              kind: "extremum",
              label: formatPointLabel(extX, extY, prevSlope < 0 ? "Min" : "Max"),
            });
          }
        }
      }
      prevSlope = slope;
    } else {
      prevSlope = null;
    }
    prevX = curX;
    prevY = curY;
  }

  return points;
}

export function extractCurveIntersections(
  fnA: (x: number) => number,
  fnB: (x: number) => number,
  xMin: number,
  xMax: number
): GraphKeyPoint[] {
  if (!Number.isFinite(xMin) || !Number.isFinite(xMax) || xMax <= xMin) return [];
  const points: GraphKeyPoint[] = [];
  const samples = 240;
  const span = xMax - xMin;
  const dx = span / samples;

  const evalDiff = (x: number): number => {
    try {
      const ya = fnA(x);
      const yb = fnB(x);
      if (
        !Number.isFinite(ya) ||
        !Number.isFinite(yb) ||
        Math.abs(ya) > 1e6 ||
        Math.abs(yb) > 1e6
      ) {
        return NaN;
      }
      return ya - yb;
    } catch {
      return NaN;
    }
  };

  const bisectZero = (a: number, b: number): number | null => {
    let lo = a;
    let hi = b;
    let flo = evalDiff(lo);
    if (!Number.isFinite(flo)) return null;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      const fmid = evalDiff(mid);
      if (!Number.isFinite(fmid)) return null;
      if (Math.abs(fmid) < 1e-7) return mid;
      if ((flo < 0 && fmid < 0) || (flo > 0 && fmid > 0)) {
        lo = mid;
        flo = fmid;
      } else {
        hi = mid;
      }
    }
    return (lo + hi) / 2;
  };

  const pushUnique = (x: number, y: number) => {
    const rx = roundPointCoord(x);
    const ry = roundPointCoord(y);
    const dup = points.some(
      (p) => Math.abs(p.x - rx) < span * 0.015 && Math.abs(p.y - ry) < 0.08
    );
    if (!dup && points.length < 6) {
      points.push({
        x: rx,
        y: ry,
        kind: "intersection",
        label: formatPointLabel(rx, ry, "Int"),
      });
    }
  };

  let prevX = xMin;
  let prevDiff = evalDiff(prevX);

  for (let i = 1; i <= samples; i++) {
    const curX = xMin + i * dx;
    const curDiff = evalDiff(curX);
    if (Number.isFinite(prevDiff) && Number.isFinite(curDiff)) {
      if (Math.abs(curDiff) < 1e-5) {
        const y = (fnA(curX) + fnB(curX)) / 2;
        if (Number.isFinite(y)) pushUnique(curX, y);
      } else if ((prevDiff < 0 && curDiff > 0) || (prevDiff > 0 && curDiff < 0)) {
        if (Math.abs(curDiff - prevDiff) < Math.max(80, span * 25)) {
          const hitX = bisectZero(prevX, curX);
          if (hitX !== null) {
            const checkDiff = evalDiff(hitX);
            if (Number.isFinite(checkDiff) && Math.abs(checkDiff) < 0.05) {
              const y = (fnA(hitX) + fnB(hitX)) / 2;
              if (Number.isFinite(y)) pushUnique(hitX, y);
            }
          }
        }
      }
    }
    prevX = curX;
    prevDiff = curDiff;
  }

  return points;
}

export function estimateDerivativeAt(
  fn: (x: number) => number,
  x: number
): number | null {
  if (!Number.isFinite(x)) return null;
  const h = 1e-4;
  try {
    const yPlus = fn(x + h);
    const yMinus = fn(x - h);
    const yMid = fn(x);
    if (!Number.isFinite(yPlus) || !Number.isFinite(yMinus) || !Number.isFinite(yMid)) {
      return null;
    }
    const leftSlope = (yMid - yMinus) / h;
    const rightSlope = (yPlus - yMid) / h;
    const central = (yPlus - yMinus) / (2 * h);
    if (!Number.isFinite(central) || Math.abs(central) > 1e5) return null;
    if (Math.abs(leftSlope - rightSlope) > Math.max(50, Math.abs(central) * 2)) {
      return null;
    }
    return Math.abs(central) < 1e-9 ? 0 : Math.round(central * 1e6) / 1e6;
  } catch {
    return null;
  }
}

const PRACTICE_PROBLEMS_BY_SUBJECT: Record<MathSubject, string[]> = {
  auto: [
    "3x - 7 = 14",
    "x^2 - 7x + 12 = 0",
    "2x + y = 5; x - y = 1",
    "2x + 5 > 13",
    "\\frac{d}{dx}(x^4 - 3x^2)",
    "\\int (4x^3 + 2x)\\,dx",
    "\\int_{0}^{2} 3x^2\\,dx",
    "\\frac{2}{5} + \\frac{3}{10}",
  ],
  basic: [
    "\\frac{1}{3} + \\frac{1}{6}",
    "\\frac{3}{4} - \\frac{1}{8}",
    "2^5 - 3 \\cdot 4",
    "\\sqrt{144} + 5",
    "(18 - 6) \\div 3 + 2^3",
  ],
  prealgebra: [
    "3(x + 4) = 21",
    "2x + 3x - 7",
    "\\frac{x}{4} + 2 = 5",
    "4x - 9 = 15",
    "5x - 3 \\le 17",
  ],
  algebra: [
    "2x + 5 = 13",
    "2x + y = 5; x - y = 1",
    "x + y + z = 6; 2x - y + z = 3; x + 2y - z = 2",
    "x^2 - 5x + 6 = 0",
    "x^2 + 2x + 5 = 0",
    "\\det\\begin{bmatrix} 3 & 1 \\\\ 2 & 4 \\end{bmatrix}",
    "x^2 - 9",
    "3x - 4 > 11",
    "(x + 3)(x - 5)",
    "2x^2 + 7x + 3 = 0",
  ],
  trigonometry: [
    "y = \\sin(x)",
    "(2\\cos(t), \\sin(t))",
    "2\\sin(x) - 1 = 0",
    "\\sin^2(x) + \\cos^2(x)",
    "y = 2\\cos(x) + 1",
  ],
  precalculus: [
    "(x + 2)^3",
    "y = x^2 - 4",
    "x^2 + y^2 = 9",
    "\\frac{(x - 1)^2}{4} + \\frac{(y + 2)^2}{9} = 1",
    "\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix}^{-1}",
    "\\begin{bmatrix} 1 & 2 \\\\ 0 & 3 \\end{bmatrix} \\cdot \\begin{bmatrix} 2 & -1 \\\\ 1 & 4 \\end{bmatrix}",
    "\\ln(x^2)",
    "y \\ge x^2 - 3",
    "x^3 - 4x",
  ],
  calculus: [
    "\\frac{d}{dx}(x^3 + 2x)",
    "\\int (3x^2 - 1)\\,dx",
    "\\int_{0}^{2} 3x^2\\,dx",
    "\\frac{d}{dx}\\sin(x^2)",
    "\\frac{d}{dx}(e^{2x} + x^2)",
    "\\int_{0}^{1} e^{-x^2}\\,dx",
  ],
};

export function getPracticeProblem(subject: MathSubject = "auto", currentLatex?: string): string {
  const pool = PRACTICE_PROBLEMS_BY_SUBJECT[subject] || PRACTICE_PROBLEMS_BY_SUBJECT.auto;
  const cleanedCur = cleanMathInput(currentLatex || "");
  const idx = pool.findIndex((item) => cleanMathInput(item) === cleanedCur);
  if (idx >= 0) {
    return pool[(idx + 1) % pool.length];
  }
  return pool[0];
}

export function evaluateGraphValueTable(
  rawExpression: string,
  xStart = -4,
  xEnd = 4,
  step = 1,
  maxRows = 41
): GraphTableRow[] {
  if (
    !Number.isFinite(xStart) ||
    !Number.isFinite(xEnd) ||
    !Number.isFinite(step) ||
    step <= 0 ||
    xEnd < xStart
  ) {
    return [];
  }
  const compiled = compileGraphEvaluator(rawExpression);
  if (!compiled.ok || compiled.kind !== "ofX" || !compiled.fn) {
    return [];
  }

  const boundedMax = Math.max(1, Math.min(41, Math.floor(maxRows)));
  const rows: GraphTableRow[] = [];
  for (let i = 0; i < boundedMax; i++) {
    const rawX = xStart + i * step;
    if (rawX > xEnd + step * 1e-6) break;
    const x = roundPointCoord(rawX);
    let yVal = NaN;
    try {
      yVal = compiled.fn(x);
    } catch {
      yVal = NaN;
    }
    if (Number.isFinite(yVal) && Math.abs(yVal) < 1e9) {
      rows.push({ x, y: roundPointCoord(yVal), valid: true });
    } else {
      rows.push({ x, y: null, valid: false });
    }
  }
  return rows;
}

