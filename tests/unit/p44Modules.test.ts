import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  analyzeMathProblem,
  buildCalculusSteps,
  checkStudentMathStep,
  evaluateGraphValueTable,
  solveMathProblem,
  splitTopLevelMathList,
} from "../../src/lib/mathSolver";

const ROOT = path.resolve(__dirname, "../..");

describe("P44 Offline Calculus, Step Verification, Value Tables & Math UX", () => {
  it("evaluates derivatives, integrals (+ C), and limits offline via ComputeEngine with step derivations", async () => {
    const deriv = await solveMathProblem("\\frac{d}{dx}(x^3 + 2x)", "auto", {
      useSympyFallback: false,
    });
    expect(deriv.ok).toBe(true);
    expect(deriv.engine).toBe("compute-engine");
    expect(deriv.resultText).toContain("3");
    expect(deriv.steps.some((s) => s.title.includes("Power Rule"))).toBe(true);
    expect(deriv.steps.some((s) => Boolean(s.latex))).toBe(true);

    const integral = await solveMathProblem("\\int (3x^2 - 1)\\,dx", "auto", {
      useSympyFallback: false,
    });
    expect(integral.ok).toBe(true);
    expect(integral.engine).toBe("compute-engine");
    expect(integral.resultLatex).toContain("+ C");
    expect(integral.steps.some((s) => s.title.includes("Constant of Integration"))).toBe(true);

    const lim = await solveMathProblem("\\lim_{x\\to 2}\\frac{x^2 - 4}{x - 2}", "auto", {
      useSympyFallback: false,
    });
    expect(lim.ok).toBe(true);
    expect(lim.engine).toBe("compute-engine");
    expect(lim.resultText.trim()).toBe("4");

    const manualSteps = buildCalculusSteps("diff", "x^2 + \\sin(x)", "x", "2x + \\cos(x)");
    expect(manualSteps.length).toBeGreaterThanOrEqual(4);
    expect(manualSteps[0].latex).toContain("\\frac{d}{dx}");
  });

  it("verifies 1D inequality steps, sign-flip errors, and calculus answers (with or without + C)", () => {
    const exactIneq = checkStudentMathStep("2x + 5 > 13", "x > 4", "solve");
    expect(exactIneq.valid).toBe(true);
    expect(exactIneq.isCorrect).toBe(true);

    const swappedIneq = checkStudentMathStep("2x + 5 > 13", "4 < x", "solve");
    expect(swappedIneq.isCorrect).toBe(true);

    const midIneq = checkStudentMathStep("2x + 5 > 13", "2x > 8", "solve");
    expect(midIneq.isCorrect).toBe(false);
    expect(midIneq.isEquivalent).toBe(true);

    const flippedSign = checkStudentMathStep("2x + 5 > 13", "x < 4", "solve");
    expect(flippedSign.isCorrect).toBe(false);
    expect(flippedSign.feedback.toLowerCase()).toContain("sign");

    const derivCheck = checkStudentMathStep("\\frac{d}{dx}(x^3 + 2x)", "3x^2 + 2", "diff");
    expect(derivCheck.isCorrect).toBe(true);

    const intWithC = checkStudentMathStep("\\int (3x^2 - 1)\\,dx", "x^3 - x + C", "integrate");
    const intWithoutC = checkStudentMathStep("\\int (3x^2 - 1)\\,dx", "x^3 - x", "integrate");
    expect(intWithC.isCorrect).toBe(true);
    expect(intWithoutC.isCorrect).toBe(true);
  });

  it("splits top-level expression lists cleanly without breaking grouped brackets", () => {
    const parts = splitTopLevelMathList("y = 2x + 1; y = -x + 4\nf(x) = sin(x)");
    expect(parts).toEqual(["y = 2x + 1", "y = -x + 4", "f(x) = sin(x)"]);

    const grouped = splitTopLevelMathList("(a; b) + {c; d}; x^2");
    expect(grouped).toEqual(["(a; b) + {c; d}", "x^2"]);

    const sys = analyzeMathProblem("y = 2x + 1; y = -x + 4");
    expect(sys.valid).toBe(true);
    expect(sys.plottableExpressions).toEqual(["2x + 1", "-x + 4"]);
  });

  it("evaluates bounded graph value tables and flags vertical asymptotes cleanly", () => {
    const quad = evaluateGraphValueTable("x^2 - 4", -2, 2, 1, 10);
    expect(quad).toEqual([
      { x: -2, y: 0, valid: true },
      { x: -1, y: -3, valid: true },
      { x: 0, y: -4, valid: true },
      { x: 1, y: -3, valid: true },
      { x: 2, y: 0, valid: true },
    ]);

    const recip = evaluateGraphValueTable("1/x", -1, 1, 1, 10);
    expect(recip.find((r) => r.x === 0)).toEqual({ x: 0, y: null, valid: false });

    const capped = evaluateGraphValueTable("x", -100, 100, 1, 41);
    expect(capped.length).toBe(41);
  });

  it("enforces P44 UX upgrades across MathGraphCanvas, MathModeView, and EquationEditor", () => {
    const graphSrc = fs.readFileSync(
      path.join(ROOT, "src/components/MathGraphCanvas.tsx"),
      "utf8"
    );
    const mathViewSrc = fs.readFileSync(
      path.join(ROOT, "src/components/MathModeView.tsx"),
      "utf8"
    );
    const eqSrc = fs.readFileSync(
      path.join(ROOT, "src/components/EquationEditor.tsx"),
      "utf8"
    );

    expect(graphSrc).toContain('aria-label="Toggle values table"');
    expect(graphSrc).toContain('aria-label="Probe x value"');
    expect(graphSrc).toContain('(["graphing", "geometry", "classic"] as const)');
    expect(graphSrc).toContain("evaluateGraphValueTable");

    expect(mathViewSrc).toContain("uaw-math-history");
    expect(mathViewSrc).toContain("Overlay f'(x) slope curve");
    expect(mathViewSrc).toContain('aria-label="Copy solution LaTeX"');
    expect(mathViewSrc).toContain("step.latex");

    expect(eqSrc).toContain("handleOpenInMathMode");
    expect(eqSrc).toMatch(/>\s*Steps\s*</);
    expect(eqSrc).toContain('aria-label="Dismiss SymPy result"');

    expect(graphSrc).not.toContain("ring-3");
    expect(mathViewSrc).not.toContain("text-[10px]");
  });
});
