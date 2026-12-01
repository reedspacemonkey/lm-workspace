/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyzeMathProblem,
  compileGraphEvaluator,
  extractGraphKeyPoints,
  getPracticeProblem,
  solveMathProblem,
} from "../../src/lib/mathSolver";

describe("P43 Math Mode Inequalities, Key Points, Practice Cycler & Editor Polish", () => {
  it("solveMathProblem resolves 1D inequalities offline via mathsteps", async () => {
    const ineq = await solveMathProblem("2x + 5 > 13", "auto", {
      useSympyFallback: false,
    });
    expect(ineq.ok).toBe(true);
    expect(ineq.engine).toBe("mathsteps");
    expect(ineq.resultText.replace(/\s+/g, " ").trim()).toContain("x > 4");
    expect(ineq.steps.length).toBeGreaterThan(0);

    const leq = await solveMathProblem("5x - 3 \\le 17", "solve", {
      useSympyFallback: false,
    });
    expect(leq.ok).toBe(true);
    expect(leq.resultLatex).toContain("\\le");
  });

  it("compileGraphEvaluator compiles 2D y- and x-inequalities cleanly", () => {
    const yIneq = compileGraphEvaluator("y > x^2 - 4");
    expect(yIneq.ok).toBe(true);
    expect(yIneq.kind).toBe("inequality");
    expect(yIneq.inequalityAxis).toBe("y");
    expect(yIneq.inequalityOp).toBe(">");
    expect(yIneq.fn?.(2)).toBeCloseTo(0);

    const fIneq = compileGraphEvaluator("f(x) \\le 2x + 1");
    expect(fIneq.ok).toBe(true);
    expect(fIneq.kind).toBe("inequality");
    expect(fIneq.inequalityAxis).toBe("y");
    expect(fIneq.inequalityOp).toBe("<=");

    const xIneq = compileGraphEvaluator("x \\ge 3");
    expect(xIneq.ok).toBe(true);
    expect(xIneq.kind).toBe("inequality");
    expect(xIneq.inequalityAxis).toBe("x");
    expect(xIneq.inequalityOp).toBe(">=");
    expect(xIneq.constantX).toBe(3);

    const analysis = analyzeMathProblem("y > x^2 - 4");
    expect(analysis.kind).toBe("inequality");
    expect(analysis.plottableExpressions).toEqual(["y > x^2 - 4"]);
  });

  it("extractGraphKeyPoints locates y-intercept, roots, and extrema accurately", () => {
    const parabola = compileGraphEvaluator("x^2 - 4");
    expect(parabola.fn).toBeTypeOf("function");
    const pts = extractGraphKeyPoints(parabola.fn!, -6, 6);

    const yInt = pts.find((p) => p.kind === "y-intercept");
    expect(yInt).toBeDefined();
    expect(yInt!.x).toBe(0);
    expect(yInt!.y).toBeCloseTo(-4, 2);

    const roots = pts.filter((p) => p.kind === "root").map((p) => p.x).sort((a, b) => a - b);
    expect(roots.length).toBe(2);
    expect(roots[0]).toBeCloseTo(-2, 2);
    expect(roots[1]).toBeCloseTo(2, 2);

    const shifted = compileGraphEvaluator("(x - 2)^2 - 1");
    const shiftedPts = extractGraphKeyPoints(shifted.fn!, -4, 6);
    const minPt = shiftedPts.find((p) => p.kind === "extremum");
    expect(minPt).toBeDefined();
    expect(minPt!.x).toBeCloseTo(2, 1);
    expect(minPt!.y).toBeCloseTo(-1, 1);
  });

  it("getPracticeProblem cycles cleanly across all math subjects", () => {
    const first = getPracticeProblem("algebra");
    expect(first.length).toBeGreaterThan(0);
    const second = getPracticeProblem("algebra", first);
    expect(second).not.toBe(first);

    const calc = getPracticeProblem("calculus");
    expect(calc).toMatch(/\\frac\{d\}|\\int/);
  });

  it("enforces P43 source invariants across MathGraphCanvas, MathModeView, and EquationEditor", () => {
    const root = path.resolve(__dirname, "../..");
    const graphSrc = fs.readFileSync(
      path.join(root, "src/components/MathGraphCanvas.tsx"),
      "utf8"
    );
    const mathViewSrc = fs.readFileSync(
      path.join(root, "src/components/MathModeView.tsx"),
      "utf8"
    );
    const eqEditorSrc = fs.readFileSync(
      path.join(root, "src/components/EquationEditor.tsx"),
      "utf8"
    );

    expect(graphSrc).toContain("Plot.Inequality");
    expect(graphSrc).toContain("extractGraphKeyPoints");
    expect(graphSrc).not.toContain("animate-pulse");

    expect(mathViewSrc).toContain("permissionGraphingCanvas");
    expect(mathViewSrc).toContain("attemptHistory");
    expect(mathViewSrc).toContain("getPracticeProblem");
    expect(mathViewSrc).not.toContain('mf.placeholder = "\\\\text{');

    expect(eqEditorSrc).toContain("Auto-Detect:");
    expect(eqEditorSrc).not.toContain('placeholder = "\\\\text{math}"');
    expect(eqEditorSrc).not.toContain('placeholder={"\\\\text{math}"}');
  });
});
