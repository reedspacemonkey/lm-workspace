/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyzeMathProblem,
  checkStudentMathStep,
  compileGraphEvaluator,
  simplifyIntegerRadical,
  solveMathProblem,
  trySolveQuadraticOffline,
} from "../../src/lib/mathSolver";

const ROOT = path.resolve(__dirname, "../..");

describe("P47 Quadratic Formula, N×N RREF Systems & Parametric / Conic Plotting", () => {
  it("simplifies integer radicals and solves real, irrational, repeated & complex quadratics with 4-step derivations", async () => {
    expect(simplifyIntegerRadical(12)).toEqual({ coef: 2, rad: 3 });
    expect(simplifyIntegerRadical(72)).toEqual({ coef: 6, rad: 2 });
    expect(simplifyIntegerRadical(16)).toEqual({ coef: 4, rad: 1 });
    expect(simplifyIntegerRadical(5)).toEqual({ coef: 1, rad: 5 });

    const rationalQuad = await solveMathProblem("2x^2 + 7x + 3 = 0", "auto", {
      useSympyFallback: false,
    });
    expect(rationalQuad.ok).toBe(true);
    expect(rationalQuad.engine).toBe("compute-engine");
    expect(rationalQuad.resultLatex).toBe("x = -3,\\ -\\frac{1}{2}");
    expect(rationalQuad.steps.length).toBe(4);

    const irrationalQuad = trySolveQuadraticOffline("x^2 - 4x + 1 = 0", "x");
    expect(irrationalQuad?.ok).toBe(true);
    expect(irrationalQuad?.rootsLatex).toEqual(["2 - \\sqrt{3}", "2 + \\sqrt{3}"]);
    expect(irrationalQuad?.steps.some((s) => s.title.includes("√12 = 2√3"))).toBe(true);

    const repeatedQuad = trySolveQuadraticOffline("x^2 - 6x + 9 = 0", "x");
    expect(repeatedQuad?.ok).toBe(true);
    expect(repeatedQuad?.rootsLatex).toEqual(["3"]);

    const complexQuad = await solveMathProblem("x^2 + 2x + 5 = 0", "auto", {
      useSympyFallback: false,
    });
    expect(complexQuad.ok).toBe(true);
    expect(complexQuad.resultLatex).toBe("x = -1 - 2i,\\ -1 + 2i");
    expect(complexQuad.steps.length).toBe(4);
    expect(complexQuad.steps.some((s) => s.title.includes("Complex Conjugate"))).toBe(true);

    // Verify complex pair, ± shorthand, and intermediate quadratic step checking
    expect(checkStudentMathStep("x^2 + 2x + 5 = 0", "-1 + 2i, -1 - 2i", "solve").isCorrect).toBe(true);
    expect(checkStudentMathStep("x^2 + 2x + 5 = 0", "-1 \\pm 2i", "solve").isCorrect).toBe(true);
    const interStep = checkStudentMathStep("x^2 + 2x + 5 = 0", "x^2 + 2x = -5", "solve");
    expect(interStep.isEquivalent).toBe(true);
    expect(interStep.isCorrect).toBe(false);
  });

  it("solves 3×3 and 4×4 linear systems offline via augmented [A | b] RREF and classifies singular systems", async () => {
    const sys3 = "x + y + z = 6; 2x - y + z = 3; x + 2y - z = 2";
    const analysis3 = analyzeMathProblem(sys3);
    expect(analysis3.valid).toBe(true);
    expect(analysis3.kind).toBe("system");

    const res3 = await solveMathProblem(sys3, "auto", { useSympyFallback: false });
    expect(res3.ok).toBe(true);
    expect(res3.engine).toBe("compute-engine");
    expect(res3.resultLatex).toBe("x = 1,\\ y = 2,\\ z = 3");
    expect(res3.steps.some((s) => s.title.includes("RREF"))).toBe(true);

    const sys4 = "x + y + z + a = 10; x - y + z - a = -2; 2x + y - z + a = 5; x + y - z + 2a = 8";
    const res4 = await solveMathProblem(sys4, "auto", { useSympyFallback: false });
    expect(res4.ok).toBe(true);
    expect(res4.resultLatex).toBe("x = 1,\\ y = 2,\\ z = 3,\\ a = 4");

    const inconsistent = await solveMathProblem(
      "x + y + z = 1; x + y + z = 2; x - y + z = 0",
      "auto",
      { useSympyFallback: false }
    );
    expect(inconsistent.ok).toBe(true);
    expect(inconsistent.resultText).toBe("No solution");

    const dependent = await solveMathProblem(
      "x + y + z = 3; 2x + 2y + 2z = 6; x - y + z = 1",
      "auto",
      { useSympyFallback: false }
    );
    expect(dependent.ok).toBe(true);
    expect(dependent.resultText).toBe("Infinitely many solutions");
  });

  it("verifies n-variable system answers, ordered tuples, partial milestones, and intermediate steps", () => {
    const sys3 = "x + y + z = 6; 2x - y + z = 3; x + 2y - z = 2";

    expect(checkStudentMathStep(sys3, "x = 1, y = 2, z = 3", "solve").isCorrect).toBe(true);
    expect(checkStudentMathStep(sys3, "(1, 2, 3)", "solve").isCorrect).toBe(true);

    const partial = checkStudentMathStep(sys3, "x = 1, y = 2", "solve");
    expect(partial.isEquivalent).toBe(true);
    expect(partial.isCorrect).toBe(false);
    expect(partial.feedback).toContain("z");

    const interEq = checkStudentMathStep(sys3, "x + y = 3", "solve");
    expect(interEq.isEquivalent).toBe(true);
    expect(interEq.isCorrect).toBe(false);

    const wrongVar = checkStudentMathStep(sys3, "x = 1, y = 2, z = 9", "solve");
    expect(wrongVar.isCorrect).toBe(false);
    expect(wrongVar.feedback).toContain("Some variable values match");
  });

  it("analyzes and compiles implicit circles, shifted ellipses, and explicit parametric curves", async () => {
    const circleAnalysis = analyzeMathProblem("x^2 + y^2 = 9");
    expect(circleAnalysis.valid).toBe(true);
    expect(circleAnalysis.kindLabel).toContain("Circle");
    expect(circleAnalysis.plottableExpressions).toEqual(["x^2 + y^2 = 9"]);

    const circleSolve = await solveMathProblem("x^2 + y^2 = 9", "auto", {
      useSympyFallback: false,
    });
    expect(circleSolve.ok).toBe(true);
    expect(circleSolve.resultText).toContain("Center (0, 0), r = 3");

    const circleCurve = compileGraphEvaluator("x^2 + y^2 = 9");
    expect(circleCurve.ok).toBe(true);
    expect(circleCurve.kind).toBe("parametric");
    expect(circleCurve.conicInfo).toEqual({ shape: "circle", cx: 0, cy: 0, rx: 3, ry: 3 });
    const [c0x, c0y] = circleCurve.xyFn!(0);
    expect(c0x).toBeCloseTo(3, 6);
    expect(c0y).toBeCloseTo(0, 6);

    const ellipseCurve = compileGraphEvaluator("\\frac{(x - 1)^2}{4} + \\frac{(y + 2)^2}{9} = 1");
    expect(ellipseCurve.ok).toBe(true);
    expect(ellipseCurve.kind).toBe("parametric");
    expect(ellipseCurve.conicInfo).toEqual({ shape: "ellipse", cx: 1, cy: -2, rx: 2, ry: 3 });
    const [topX, topY] = ellipseCurve.xyFn!(Math.PI / 2);
    expect(topX).toBeCloseTo(1, 5);
    expect(topY).toBeCloseTo(1, 5);

    const paramAnalysis = analyzeMathProblem("(2\\cos(t), \\sin(t))");
    expect(paramAnalysis.kindLabel).toContain("Parametric");
    expect(paramAnalysis.plottableExpressions).toEqual(["(2\\cos(t), \\sin(t))"]);

    const paramCurve = compileGraphEvaluator("(2\\cos(t), \\sin(t))");
    expect(paramCurve.ok).toBe(true);
    expect(paramCurve.kind).toBe("parametric");
    expect(paramCurve.tDomain?.[1]).toBeCloseTo(2 * Math.PI, 5);
    expect(paramCurve.xyFn!(0)[0]).toBeCloseTo(2, 5);
    expect(paramCurve.xyFn!(0)[1]).toBeCloseTo(0, 5);
    expect(paramCurve.xyFn!(Math.PI / 2)[1]).toBeCloseTo(1, 5);
  });

  it("renders Plot.Parametric in MathGraphCanvas and keeps MathModeView invariants & samples intact", () => {
    const canvasSrc = fs.readFileSync(
      path.join(ROOT, "src/components/MathGraphCanvas.tsx"),
      "utf8"
    );
    expect(canvasSrc).toContain("<Plot.Parametric");
    expect(canvasSrc).toContain("Curve(");

    const viewSrc = fs.readFileSync(
      path.join(ROOT, "src/components/MathModeView.tsx"),
      "utf8"
    );
    expect(viewSrc).toContain("canOverlayDerivative");
    expect(viewSrc).toContain("3×3 System");
    expect(viewSrc).toContain("x² + 2x + 5 = 0");
    expect(viewSrc).toContain("x² + y² = 9");
    expect(viewSrc).toContain("(2cos t, sin t)");

    for (const src of [canvasSrc, viewSrc]) {
      expect(src).not.toMatch(/ring-3|text-\[10px\]|focus:ring-[1-9]|window\.open\(/);
    }
  });
});
