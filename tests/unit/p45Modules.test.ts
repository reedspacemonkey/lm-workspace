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
  estimateDerivativeAt,
  extractCurveIntersections,
  parseDefiniteIntegralSpec,
  solveMathProblem,
} from "../../src/lib/mathSolver";

const ROOT = path.resolve(__dirname, "../..");

describe("P45 Definite Integrals, 2x2 Systems, Curve Intersections & Tangent Slope", () => {
  it("parses and evaluates definite integrals symbolically and via Simpson quadrature without + C", async () => {
    const spec = parseDefiniteIntegralSpec("\\int_{0}^{2} 3x^2\\,dx");
    expect(spec).toEqual({
      lowerLatex: "0",
      upperLatex: "2",
      bodyLatex: "3x^2",
      variable: "x",
    });

    const exact = await solveMathProblem("\\int_{0}^{2} 3x^2\\,dx", "auto", {
      useSympyFallback: false,
    });
    expect(exact.ok).toBe(true);
    expect(exact.engine).toBe("compute-engine");
    expect(exact.resultLatex).not.toContain("+ C");
    expect(Number(exact.resultText)).toBeCloseTo(8, 5);
    expect(
      exact.steps.some((s) => s.title.includes("Fundamental Theorem of Calculus"))
    ).toBe(true);

    const reversed = await solveMathProblem("\\int_{2}^{0} 3x^2\\,dx", "auto", {
      useSympyFallback: false,
    });
    expect(reversed.ok).toBe(true);
    expect(Number(reversed.resultText)).toBeCloseTo(-8, 5);

    const gaussian = await solveMathProblem("\\int_{0}^{1} e^{-x^2}\\,dx", "auto", {
      useSympyFallback: false,
    });
    expect(gaussian.ok).toBe(true);
    expect(gaussian.resultLatex).not.toContain("+ C");
    expect(gaussian.resultLatex).toContain("Erf");
    expect(Number(gaussian.numericApprox)).toBeCloseTo(0.746824, 4);

    const elliptic = await solveMathProblem("\\int_{0}^{1} \\sqrt{1 + x^4}\\,dx", "auto", {
      useSympyFallback: false,
    });
    expect(elliptic.ok).toBe(true);
    expect(elliptic.resultLatex).not.toContain("+ C");
    expect(Number(elliptic.resultText)).toBeCloseTo(1.089429, 4);
    expect(
      elliptic.steps.some((s) => s.title.includes("Composite Simpson Quadrature"))
    ).toBe(true);
  });

  it("classifies, plots, and solves 2x2 linear systems offline", async () => {
    const sysAnalysis = analyzeMathProblem("2x + y = 5; x - y = 1");
    expect(sysAnalysis.valid).toBe(true);
    expect(sysAnalysis.kind).toBe("system");
    expect(sysAnalysis.kindLabel).toBe("System of Equations");
    expect(sysAnalysis.recommendedAction).toBe("solve");
    expect(sysAnalysis.plottableExpressions.length).toBe(2);

    const curveA = compileGraphEvaluator(sysAnalysis.plottableExpressions[0]);
    const curveB = compileGraphEvaluator(sysAnalysis.plottableExpressions[1]);
    expect(curveA.ok && curveA.kind === "ofX").toBe(true);
    expect(curveB.ok && curveB.kind === "ofX").toBe(true);
    expect(curveA.fn!(2)).toBeCloseTo(1, 5);
    expect(curveB.fn!(2)).toBeCloseTo(1, 5);

    const solved = await solveMathProblem("2x + y = 5; x - y = 1", "auto", {
      useSympyFallback: false,
    });
    expect(solved.ok).toBe(true);
    expect(solved.engine).toBe("compute-engine");
    expect(solved.resultText).toContain("x = 2");
    expect(solved.resultText).toContain("y = 1");
    expect(solved.steps.length).toBeGreaterThanOrEqual(4);

    const parallel = await solveMathProblem("y = 2x + 1; y = 2x - 3", "auto", {
      useSympyFallback: false,
    });
    expect(parallel.ok).toBe(true);
    expect(parallel.resultText.toLowerCase()).toContain("no solution");
  });

  it("detects curve intersections and estimates numerical tangent slopes accurately", () => {
    const l1 = compileGraphEvaluator("2x + 1").fn!;
    const l2 = compileGraphEvaluator("-x + 4").fn!;
    const linearInts = extractCurveIntersections(l1, l2, -5, 5);
    expect(linearInts.length).toBe(1);
    expect(linearInts[0].kind).toBe("intersection");
    expect(linearInts[0].x).toBeCloseTo(1, 2);
    expect(linearInts[0].y).toBeCloseTo(3, 2);

    const parab = compileGraphEvaluator("x^2 - 2").fn!;
    const line = compileGraphEvaluator("x").fn!;
    const quadInts = extractCurveIntersections(parab, line, -4, 4).sort(
      (a, b) => a.x - b.x
    );
    expect(quadInts.length).toBe(2);
    expect(quadInts[0].x).toBeCloseTo(-1, 2);
    expect(quadInts[0].y).toBeCloseTo(-1, 2);
    expect(quadInts[1].x).toBeCloseTo(2, 2);
    expect(quadInts[1].y).toBeCloseTo(2, 2);

    const sq = compileGraphEvaluator("x^2").fn!;
    expect(estimateDerivativeAt(sq, 3)).toBeCloseTo(6, 4);
    const sine = compileGraphEvaluator("\\sin(x)").fn!;
    expect(estimateDerivativeAt(sine, 0)).toBeCloseTo(1, 4);
  });

  it("verifies student answers and milestones for 2x2 systems and definite integrals", () => {
    const sysExact = checkStudentMathStep(
      "2x + y = 5; x - y = 1",
      "x = 2, y = 1",
      "solve"
    );
    expect(sysExact.isCorrect).toBe(true);

    const sysReversed = checkStudentMathStep(
      "2x + y = 5; x - y = 1",
      "y = 1; x = 2",
      "solve"
    );
    expect(sysReversed.isCorrect).toBe(true);

    const sysPair = checkStudentMathStep(
      "2x + y = 5; x - y = 1",
      "(2, 1)",
      "solve"
    );
    expect(sysPair.isCorrect).toBe(true);

    const sysHalf = checkStudentMathStep(
      "2x + y = 5; x - y = 1",
      "x = 2",
      "solve"
    );
    expect(sysHalf.isCorrect).toBe(false);
    expect(sysHalf.isEquivalent).toBe(true);

    const sysWrong = checkStudentMathStep(
      "2x + y = 5; x - y = 1",
      "x = 3, y = 1",
      "solve"
    );
    expect(sysWrong.isCorrect).toBe(false);

    const defOk = checkStudentMathStep("\\int_{0}^{2} 3x^2\\,dx", "8", "integrate");
    expect(defOk.isCorrect).toBe(true);

    const defWithC = checkStudentMathStep(
      "\\int_{0}^{2} 3x^2\\,dx",
      "8 + C",
      "integrate"
    );
    expect(defWithC.isCorrect).toBe(false);
  });

  it("enforces P45 source invariants across MathGraphCanvas and MathModeView", () => {
    const graphSrc = fs.readFileSync(
      path.join(ROOT, "src/components/MathGraphCanvas.tsx"),
      "utf8"
    );
    const mathViewSrc = fs.readFileSync(
      path.join(ROOT, "src/components/MathModeView.tsx"),
      "utf8"
    );

    expect(graphSrc).toContain('aria-label="Toggle tangent line"');
    expect(graphSrc).toContain('aria-label="Scrub probe x value"');
    expect(graphSrc).toContain("extractCurveIntersections");
    expect(graphSrc).toContain("estimateDerivativeAt");
    expect(graphSrc).toContain("Line.Segment");

    expect(mathViewSrc).toContain('aria-label="Copy solution steps"');
    expect(mathViewSrc).toContain("2x + y = 5; x - y = 1");
    expect(mathViewSrc).toContain("\\int_{0}^{2} x^2\\,dx");

    expect(graphSrc).not.toContain("ring-3");
    expect(graphSrc).not.toContain("text-[10px]");
    expect(mathViewSrc).not.toContain("ring-3");
    expect(mathViewSrc).not.toContain("text-[10px]");
  });
});
