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
  extractDefiniteIntegralOverlay,
  formatLatexMatrix,
  sampleDefiniteIntegralPolygon,
  solveMathProblem,
  tryOfflineMatrixSolve,
} from "../../src/lib/mathSolver";

const ROOT = path.resolve(__dirname, "../..");

describe("P46 Definite Integral Shaded Region & Offline Matrix Linear Algebra Engine", () => {
  it("extracts definite integral graph overlays and samples closed area polygons safely", () => {
    const quadOverlay = extractDefiniteIntegralOverlay("\\int_{0}^{2} x^2\\,dx");
    expect(quadOverlay).not.toBeNull();
    expect(quadOverlay?.lower).toBeCloseTo(0, 6);
    expect(quadOverlay?.upper).toBeCloseTo(2, 6);
    expect(quadOverlay?.expression).toBe("x^2");

    const piOverlay = extractDefiniteIntegralOverlay("\\int_{0}^{\\pi} \\sin(x)\\,dx");
    expect(piOverlay).not.toBeNull();
    expect(piOverlay?.upper).toBeCloseTo(Math.PI, 4);

    const pts = sampleDefiniteIntegralPolygon((x) => x * x, 0, 2, 24);
    expect(pts.length).toBe(27);
    expect(pts[0]).toEqual([0, 0]);
    expect(pts[pts.length - 1]).toEqual([2, 0]);
    expect(pts[pts.length - 2][1]).toBeCloseTo(4, 6);

    // Guard against pole singularities inside integration interval
    const singularPts = sampleDefiniteIntegralPolygon((x) => 1 / x, -1, 1, 20);
    expect(singularPts).toEqual([]);
  });

  it("computes matrix determinants offline across 2x2, vmatrix, and 3x3 cofactor expansion", async () => {
    const analysis = analyzeMathProblem("\\det\\begin{bmatrix} 3 & 1 \\\\ 2 & 4 \\end{bmatrix}");
    expect(analysis.valid).toBe(true);
    expect(analysis.kind).toBe("matrix");
    expect(analysis.kindLabel).toBe("Matrix Determinant");

    const det2 = await solveMathProblem("\\det\\begin{bmatrix} 3 & 1 \\\\ 2 & 4 \\end{bmatrix}", "auto", {
      useSympyFallback: false,
    });
    expect(det2.ok).toBe(true);
    expect(det2.engine).toBe("compute-engine");
    expect(det2.resultText).toBe("10");
    expect(det2.steps.some((s) => s.title.includes("2×2 Formula"))).toBe(true);

    const vmat = await solveMathProblem("\\begin{vmatrix} 1 & 2 & 3 \\\\ 0 & 4 & 5 \\\\ 1 & 0 & 6 \\end{vmatrix}", "auto", {
      useSympyFallback: false,
    });
    expect(vmat.ok).toBe(true);
    expect(vmat.resultText).toBe("22");
    expect(vmat.steps.some((s) => s.title.includes("Cofactor Expansion"))).toBe(true);

    const nonSquare = await solveMathProblem("\\det\\begin{bmatrix} 1 & 2 & 3 \\\\ 4 & 5 & 6 \\end{bmatrix}", "auto", {
      useSympyFallback: false,
    });
    expect(nonSquare.ok).toBe(false);
    expect(nonSquare.error).toContain("square matrix");
  });

  it("computes matrix inverse, transpose, trace, and RREF offline with exact rational fractions", async () => {
    const invRes = await solveMathProblem("\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix}^{-1}", "auto", {
      useSympyFallback: false,
    });
    expect(invRes.ok).toBe(true);
    expect(invRes.resultLatex).toBe(
      "\\begin{bmatrix} -2 & 1 \\\\ \\frac{3}{2} & -\\frac{1}{2} \\end{bmatrix}"
    );
    expect(invRes.steps.some((s) => s.title.includes("Adjugate Formula"))).toBe(true);

    const singular = await solveMathProblem("\\begin{bmatrix} 1 & 2 \\\\ 2 & 4 \\end{bmatrix}^{-1}", "auto", {
      useSympyFallback: false,
    });
    expect(singular.ok).toBe(false);
    expect(singular.error).toContain("singular");

    const transRes = tryOfflineMatrixSolve("\\begin{bmatrix} 1 & 2 & 3 \\\\ 4 & 5 & 6 \\end{bmatrix}^{T}");
    expect(transRes?.ok).toBe(true);
    expect(transRes?.matrixValue).toEqual([
      [1, 4],
      [2, 5],
      [3, 6],
    ]);

    const traceRes = tryOfflineMatrixSolve("\\operatorname{tr}(\\begin{bmatrix} 5 & 2 \\\\ -1 & 7 \\end{bmatrix})");
    expect(traceRes?.ok).toBe(true);
    expect(traceRes?.scalarValue).toBeCloseTo(12, 6);

    const rrefRes = tryOfflineMatrixSolve("\\operatorname{rref}(\\begin{bmatrix} 1 & 2 & 5 \\\\ 2 & 4 & 10 \\end{bmatrix})");
    expect(rrefRes?.ok).toBe(true);
    expect(rrefRes?.matrixValue).toEqual([
      [1, 2, 5],
      [0, 0, 0],
    ]);
  });

  it("evaluates binary matrix addition, subtraction, scalar scaling, and matrix multiplication", () => {
    const scaled = tryOfflineMatrixSolve("3\\begin{bmatrix} 1 & -2 \\\\ 0 & 4 \\end{bmatrix}");
    expect(scaled?.ok).toBe(true);
    expect(scaled?.matrixValue).toEqual([
      [3, -6],
      [0, 12],
    ]);

    const added = tryOfflineMatrixSolve(
      "\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix} + \\begin{bmatrix} 5 & -1 \\\\ 0 & 2 \\end{bmatrix}"
    );
    expect(added?.ok).toBe(true);
    expect(added?.matrixValue).toEqual([
      [6, 1],
      [3, 6],
    ]);

    const mult = tryOfflineMatrixSolve(
      "\\begin{bmatrix} 1 & 2 \\\\ 0 & 3 \\end{bmatrix} \\cdot \\begin{bmatrix} 2 & -1 \\\\ 1 & 4 \\end{bmatrix}"
    );
    expect(mult?.ok).toBe(true);
    expect(mult?.resultLatex).toBe(
      formatLatexMatrix([
        [4, 7],
        [3, 12],
      ])
    );

    const badMult = tryOfflineMatrixSolve(
      "\\begin{bmatrix} 1 & 2 & 3 \\\\ 4 & 5 & 6 \\end{bmatrix} \\cdot \\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix}"
    );
    expect(badMult?.ok).toBe(false);
    expect(badMult?.error).toContain("inner dimensions");
  });

  it("verifies matrix steps/answers and preserves integral shading, curve locks & UI invariants", () => {
    const detCheck = checkStudentMathStep(
      "\\det\\begin{bmatrix} 3 & 1 \\\\ 2 & 4 \\end{bmatrix}",
      "10",
      "eval"
    );
    expect(detCheck.isCorrect).toBe(true);

    const matCheck = checkStudentMathStep(
      "\\begin{bmatrix} 1 & 2 \\\\ 0 & 3 \\end{bmatrix} \\cdot \\begin{bmatrix} 2 & -1 \\\\ 1 & 4 \\end{bmatrix}",
      "[4 7; 3 12]",
      "eval"
    );
    expect(matCheck.isCorrect).toBe(true);

    const dimCheck = checkStudentMathStep(
      "\\begin{bmatrix} 1 & 2 \\\\ 0 & 3 \\end{bmatrix} \\cdot \\begin{bmatrix} 2 & -1 \\\\ 1 & 4 \\end{bmatrix}",
      "[4 7 0; 3 12 0]",
      "eval"
    );
    expect(dimCheck.isCorrect).toBe(false);
    expect(dimCheck.feedback).toContain("Dimension check");

    const canvasSrc = fs.readFileSync(
      path.join(ROOT, "src/components/MathGraphCanvas.tsx"),
      "utf8"
    );
    expect(canvasSrc).toContain("<Polygon");
    expect(canvasSrc).toContain("integralOverlay");
    expect(canvasSrc).toContain('item.id?.startsWith("problem-")');

    const viewSrc = fs.readFileSync(
      path.join(ROOT, "src/components/MathModeView.tsx"),
      "utf8"
    );
    expect(viewSrc).toContain("extractDefiniteIntegralOverlay");
    expect(viewSrc).toContain("hiddenCurveIds");

    for (const src of [canvasSrc, viewSrc]) {
      expect(src).not.toMatch(/ring-3|text-\[10px\]|focus:ring-[1-9]|window\.open\(/);
    }
  });
});
