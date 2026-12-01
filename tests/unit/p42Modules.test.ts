/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  analyzeMathProblem,
  checkStudentMathStep,
  compileGraphEvaluator,
  solveMathProblem,
  validateMathInput,
} from "../../src/lib/mathSolver";
import { normalizeAppSettings } from "../../src/constants/settings";
import { executeSingleAgentToolCall, type ToolExecutionContext } from "../../src/lib/toolExecutor";

describe("P42 Math Mode Workbench, Auto-Detect Solver, Learning Mode & Graphing Canvas", () => {
  it("validateMathInput blocks incomplete expressions and avoids Python tracebacks", () => {
    expect(validateMathInput("")).toMatchObject({ valid: false });
    expect(validateMathInput("2^2+")).toMatchObject({
      valid: false,
      message: expect.stringContaining("Incomplete expression"),
    });
    expect(validateMathInput("(x + 1")).toMatchObject({
      valid: false,
      message: expect.stringContaining("parenthes"),
    });
    expect(validateMathInput("\\frac{}{}")).toMatchObject({
      valid: false,
      message: expect.stringContaining("numerator and denominator"),
    });
    expect(validateMathInput("2x + 5 = 13")).toMatchObject({ valid: true });
  });

  it("analyzeMathProblem auto-detects problem kinds, actions, and plottable expressions", () => {
    const eq = analyzeMathProblem("2x + 5 = 13");
    expect(eq.valid).toBe(true);
    expect(eq.kind).toBe("equation");
    expect(eq.recommendedAction).toBe("solve");
    expect(eq.primaryVariable).toBe("x");
    expect(eq.plottableExpressions.length).toBeGreaterThan(0);

    const deriv = analyzeMathProblem("\\frac{d}{dx}(x^3 + 2x)");
    expect(deriv.kind).toBe("derivative");
    expect(deriv.recommendedAction).toBe("diff");

    const integ = analyzeMathProblem("\\int (3x^2 - 1)\\,dx");
    expect(integ.kind).toBe("integral");
    expect(integ.recommendedAction).toBe("integrate");

    const trig = analyzeMathProblem("\\sin(x)^2 + \\cos(x)^2");
    expect(trig.kind).toBe("trigonometric");

    const arith = analyzeMathProblem("\\frac{1}{3} + \\frac{1}{6}");
    expect(arith.kind).toBe("arithmetic");
    expect(arith.recommendedAction).toBe("eval");
  });

  it("solveMathProblem solves equations, simplifies, factors, expands, and derives steps without SymPy", async () => {
    const linear = await solveMathProblem("2x + 5 = 13", "auto", { useSympyFallback: false });
    expect(linear.ok).toBe(true);
    expect(linear.resultLatex).toContain("4");
    expect(linear.steps.length).toBeGreaterThan(0);

    const quad = await solveMathProblem("x^2 - 5x + 6 = 0", "solve", { useSympyFallback: false });
    expect(quad.ok).toBe(true);
    expect(quad.resultText).toContain("2");
    expect(quad.resultText).toContain("3");

    const factored = await solveMathProblem("x^2 - 9", "factor", { useSympyFallback: false });
    expect(factored.ok).toBe(true);
    expect(factored.resultLatex).toMatch(/x.*3/);

    const expanded = await solveMathProblem("(x + 2)^2", "expand", { useSympyFallback: false });
    expect(expanded.ok).toBe(true);
    expect(expanded.resultLatex).toContain("4x");

    const bad = await solveMathProblem("2^2+", "auto", { useSympyFallback: false });
    expect(bad.ok).toBe(false);
    expect(bad.error).not.toContain("Traceback");
  });

  it("checkStudentMathStep validates exact answers, equivalent intermediate steps, and mistakes", () => {
    const correct = checkStudentMathStep("2x + 5 = 13", "x = 4", "solve");
    expect(correct.valid).toBe(true);
    expect(correct.isCorrect).toBe(true);

    const intermediate = checkStudentMathStep("2x + 5 = 13", "2x = 8", "solve");
    expect(intermediate.valid).toBe(true);
    expect(intermediate.isCorrect).toBe(false);
    expect(intermediate.isEquivalent).toBe(true);

    const wrong = checkStudentMathStep("2x + 5 = 13", "x = 9", "solve");
    expect(wrong.valid).toBe(true);
    expect(wrong.isCorrect).toBe(false);
    expect(wrong.isEquivalent).toBe(false);

    const algStep = checkStudentMathStep("(x + 1)^2", "x^2 + 2x + 1", "expand");
    expect(algStep.isCorrect).toBe(true);
  });

  it("compileGraphEvaluator compiles 2D functions and vertical lines cleanly", () => {
    const parabola = compileGraphEvaluator("y = x^2 - 4");
    expect(parabola.ok).toBe(true);
    expect(parabola.kind).toBe("ofX");
    expect(parabola.fn?.(2)).toBeCloseTo(0);
    expect(parabola.fn?.(0)).toBeCloseTo(-4);

    const trig = compileGraphEvaluator("\\sin(x)");
    expect(trig.ok).toBe(true);
    expect(trig.fn?.(Math.PI / 2)).toBeCloseTo(1);

    const vert = compileGraphEvaluator("x = 3");
    expect(vert.ok).toBe(true);
    expect(vert.kind).toBe("vertical");
    expect(vert.constantX).toBe(3);
  });

  it("executes graph_math_expression tool calls and respects permissionGraphingCanvas gate", async () => {
    const dispatchOpenArtifact = vi.fn();
    const ctx: ToolExecutionContext = {
      sessions: [],
      knowledge: [],
      appSettings: {
        customApiAddons: [],
        mcpServers: [],
        permissionGraphingCanvas: true,
      },
      selfHealTracker: { attempts: 0, maxAttempts: 3 },
      requestToolApproval: async () => true,
      deps: { dispatchOpenArtifact },
    };

    const res = await executeSingleAgentToolCall(
      {
        name: "graph_math_expression",
        args: {
          title: "Quadratic Roots",
          expressions: ["x^2 - 4", { expression: "2x + 1", label: "Tangent" }],
          engine: "plotter",
        },
      },
      ctx
    );

    expect(res.success).toBe(true);
    expect(res.plottedCount).toBe(2);
    expect(dispatchOpenArtifact).toHaveBeenCalledTimes(1);
    const dispatched = dispatchOpenArtifact.mock.calls[0][0];
    expect(dispatched.language).toBe("graph");
    expect(JSON.parse(dispatched.code)).toMatchObject({
      title: "Quadratic Roots",
      engine: "plotter",
    });

    const blockedCtx: ToolExecutionContext = {
      ...ctx,
      appSettings: {
        ...ctx.appSettings,
        permissionGraphingCanvas: false,
      },
    };
    const blocked = await executeSingleAgentToolCall(
      { name: "graph_math_expression", args: { expression: "x^2" } },
      blockedCtx
    );
    expect(blocked.success).toBe(false);
    expect(String(blocked.error || "")).toContain("disabled");
  });

  it("normalizeAppSettings defaults Math Learning Mode ON and Graphing permissions ON", () => {
    const defaults = normalizeAppSettings(null);
    expect(defaults.mathLearningMode).toBe(true);
    expect(defaults.mathSubject).toBe("auto");
    expect(defaults.permissionGraphingCanvas).toBe(true);
    expect(defaults.enableGraphingTool).toBe(true);

    const disabled = normalizeAppSettings({
      mathLearningMode: false,
      mathSubject: "calculus",
      permissionGraphingCanvas: false,
    });
    expect(disabled.mathLearningMode).toBe(false);
    expect(disabled.mathSubject).toBe("calculus");
    expect(disabled.permissionGraphingCanvas).toBe(false);

    // Ensure Math Mode + GeoGebra wiring invariants exist in key source files
    const root = path.resolve(__dirname, "../..");
    const serverSrc = fs.readFileSync(path.join(root, "server.ts"), "utf8");
    const settingsIntSrc = fs.readFileSync(
      path.join(root, "src/components/SettingsIntegrations.tsx"),
      "utf8"
    );
    const graphCanvasSrc = fs.readFileSync(
      path.join(root, "src/components/MathGraphCanvas.tsx"),
      "utf8"
    );

    expect(serverSrc).toContain("graph_math_expression");
    expect(settingsIntSrc).toContain("GeoGebra MCP");
    expect(graphCanvasSrc).toContain("react-geogebra");
  });
});
