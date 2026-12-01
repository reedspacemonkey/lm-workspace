// Sandbox Python Execution in Browser using Pyodide in an Isolated Web Worker
// Includes heap memory monitoring, post-run gc.collect() hygiene, and automatic worker recycling.

export interface PythonExecutionResult {
  stdout: string;
  stderr: string;
  result: any;
  memoryUsedMb?: number;
  workerRecycled?: boolean;
}

export type PythonStatusCallback = (status: string) => void;

const MAX_RUNS_BEFORE_RECYCLE = 25;
const MAX_HEAP_MB = 512;

let workerInstance: Worker | null = null;
let workerRunCount = 0;
let currentPendingId: string | null = null;
let currentReject: ((err: any) => void) | null = null;
let currentTimeoutHandle: any = null;
let currentStatusCallback: PythonStatusCallback | null = null;

const WORKER_SCRIPT = `
let pyodideInstance = null;
const loadedWorkerPackages = new Set();

function sampleMemoryMb() {
  try {
    if (self.performance && self.performance.memory && self.performance.memory.usedJSHeapSize) {
      return Math.round(self.performance.memory.usedJSHeapSize / (1024 * 1024));
    }
  } catch {}
  return undefined;
}

self.onmessage = async (e) => {
  const { id, type, code, packages } = e.data;
  
  if (type === "PING") {
    self.postMessage({ id, type: "PONG", memoryUsedMb: sampleMemoryMb() });
    return;
  }

  if (type === "RUN") {
    let stdout = "";
    let stderr = "";

    try {
      if (!pyodideInstance) {
        self.postMessage({ id, type: "STATUS", status: "Initializing Pyodide Python WASM kernel..." });
        importScripts("https://cdn.jsdelivr.net/pyodide/v0.25.0/full/pyodide.js");
        pyodideInstance = await self.loadPyodide({
          indexURL: "https://cdn.jsdelivr.net/pyodide/v0.25.0/full/",
        });
      }

      if (Array.isArray(packages) && packages.length > 0) {
        const toLoad = packages.filter((p) => typeof p === "string" && p && !loadedWorkerPackages.has(p));
        if (toLoad.length > 0) {
          self.postMessage({ id, type: "STATUS", status: "Loading Python package(s): " + toLoad.join(", ") + "..." });
          await pyodideInstance.loadPackage(toLoad);
          toLoad.forEach((p) => loadedWorkerPackages.add(p));
        }
      }

      pyodideInstance.setStdout({
        batched: (text) => {
          stdout += text + "\\n";
        },
      });
      pyodideInstance.setStderr({
        batched: (text) => {
          stderr += text + "\\n";
        },
      });

      self.postMessage({ id, type: "STATUS", status: "Executing Python code..." });
      const rawResult = await pyodideInstance.runPythonAsync(code);
      const result = rawResult !== undefined && rawResult !== null ? String(rawResult) : "";

      // Trigger Python GC after execution to minimize WASM heap retention across runs
      try {
        await pyodideInstance.runPythonAsync("import gc; gc.collect()");
      } catch {}

      self.postMessage({
        id,
        type: "SUCCESS",
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        result,
        memoryUsedMb: sampleMemoryMb(),
      });
    } catch (err) {
      try {
        if (pyodideInstance) {
          await pyodideInstance.runPythonAsync("import gc; gc.collect()");
        }
      } catch {}

      self.postMessage({
        id,
        type: "ERROR",
        stdout: stdout.trim(),
        stderr: (stderr + "\\n" + (err && err.message ? err.message : String(err))).trim(),
        result: "",
        memoryUsedMb: sampleMemoryMb(),
      });
    }
  }
};
`;

function getOrCreateWorker(): Worker {
  if (!workerInstance) {
    const blob = new Blob([WORKER_SCRIPT], { type: "application/javascript" });
    const workerUrl = URL.createObjectURL(blob);
    workerInstance = new Worker(workerUrl);
    URL.revokeObjectURL(workerUrl);
    workerRunCount = 0;

    workerInstance.onmessage = (e: MessageEvent) => {
      if (!e.data || typeof e.data !== "object") return;
      const { id, type, status } = e.data;
      if (id !== currentPendingId) return;

      if (type === "STATUS") {
        if (currentStatusCallback) {
          currentStatusCallback(status);
        }
      } else if (type === "SUCCESS" || type === "ERROR") {
        if (currentTimeoutHandle) {
          clearTimeout(currentTimeoutHandle);
          currentTimeoutHandle = null;
        }
        currentPendingId = null;
        currentStatusCallback = null;
      }
    };

    workerInstance.onerror = (err) => {
      console.error("[Pyodide Worker Error]", err);
      const rejectFn = currentReject;
      currentReject = null;
      terminatePythonExecution();
      if (rejectFn) {
        rejectFn(new Error("Python Sandbox Worker crashed or encountered an error."));
      }
    };
  }
  return workerInstance;
}

export function isPythonRunning(): boolean {
  return currentPendingId !== null;
}

export function getPythonWorkerStats(): { active: boolean; runCount: number; maxRunsBeforeRecycle: number; maxHeapMb: number } {
  return {
    active: workerInstance !== null,
    runCount: workerRunCount,
    maxRunsBeforeRecycle: MAX_RUNS_BEFORE_RECYCLE,
    maxHeapMb: MAX_HEAP_MB,
  };
}

export function recyclePythonWorker(): void {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
  workerRunCount = 0;
}

export function terminatePythonExecution(): void {
  if (currentTimeoutHandle) {
    clearTimeout(currentTimeoutHandle);
    currentTimeoutHandle = null;
  }
  recyclePythonWorker();
  if (currentReject) {
    currentReject(new Error("Python execution was stopped."));
    currentReject = null;
  }
  currentPendingId = null;
  currentStatusCallback = null;
}

export async function runPythonCode(
  code: string,
  onStatus?: PythonStatusCallback,
  timeoutMs: number = 60000,
  packages?: string[]
): Promise<PythonExecutionResult> {
  // If a previous execution is still running, terminate it first
  if (currentPendingId) {
    terminatePythonExecution();
  }

  // Graceful fallback if Worker is unavailable
  if (typeof Worker === "undefined") {
    return runPythonMainThreadFallback(code, packages);
  }

  const worker = getOrCreateWorker();
  const requestId = "py-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
  currentPendingId = requestId;
  currentStatusCallback = onStatus || null;

  return new Promise<PythonExecutionResult>((resolve, reject) => {
    currentReject = reject;

    const messageHandler = (e: MessageEvent) => {
      if (!e.data || typeof e.data !== "object") return;
      const { id, type, stdout, stderr, result, memoryUsedMb } = e.data;
      if (id !== requestId) return;

      if (type === "SUCCESS" || type === "ERROR") {
        worker.removeEventListener("message", messageHandler);
        if (currentTimeoutHandle) {
          clearTimeout(currentTimeoutHandle);
          currentTimeoutHandle = null;
        }
        currentPendingId = null;
        currentReject = null;
        currentStatusCallback = null;

        workerRunCount += 1;
        let recycled = false;
        if (
          workerRunCount >= MAX_RUNS_BEFORE_RECYCLE ||
          (typeof memoryUsedMb === "number" && memoryUsedMb >= MAX_HEAP_MB)
        ) {
          recyclePythonWorker();
          recycled = true;
        }

        resolve({
          stdout: stdout || "",
          stderr: stderr || "",
          result: result || "",
          memoryUsedMb: typeof memoryUsedMb === "number" ? memoryUsedMb : undefined,
          workerRecycled: recycled,
        });
      }
    };

    worker.addEventListener("message", messageHandler);

    // Timeout watchdog: clear currentReject before recycling so caller receives structured timeout result
    currentTimeoutHandle = setTimeout(() => {
      worker.removeEventListener("message", messageHandler);
      currentTimeoutHandle = null;
      currentReject = null;
      currentPendingId = null;
      currentStatusCallback = null;
      recyclePythonWorker();
      resolve({
        stdout: "",
        stderr: `Python execution timed out after ${Math.round(timeoutMs / 1000)}s. Sandbox worker was safely terminated.`,
        result: "",
        workerRecycled: true,
      });
    }, timeoutMs);

    // Post code payload to worker
    try {
      worker.postMessage({
        id: requestId,
        type: "RUN",
        code,
        packages,
      });
    } catch (postErr: any) {
      worker.removeEventListener("message", messageHandler);
      if (currentTimeoutHandle) {
        clearTimeout(currentTimeoutHandle);
        currentTimeoutHandle = null;
      }
      currentPendingId = null;
      currentReject = null;
      currentStatusCallback = null;
      reject(new Error(postErr?.message || "Failed to dispatch Python payload to sandbox worker."));
    }
  });
}

// Fallback in case Web Workers are blocked in hostile iframe environments
let mainThreadPyodide: any = null;
let mainThreadPyodidePromise: Promise<any> | null = null;
async function ensureMainThreadPyodide(): Promise<any> {
  if (mainThreadPyodide) return mainThreadPyodide;
  if (!mainThreadPyodidePromise) {
    mainThreadPyodidePromise = (async () => {
      if (!(window as any).loadPyodide) {
        await new Promise<void>((res, rej) => {
          const existing = document.querySelector<HTMLScriptElement>(
            'script[data-pyodide-loader="true"]'
          );
          if (existing) {
            if ((window as any).loadPyodide) {
              res();
              return;
            }
            existing.addEventListener("load", () => res(), { once: true });
            existing.addEventListener(
              "error",
              () => rej(new Error("Failed to load Pyodide CDN")),
              { once: true }
            );
            return;
          }
          const script = document.createElement("script");
          script.src = "https://cdn.jsdelivr.net/pyodide/v0.25.0/full/pyodide.js";
          script.dataset.pyodideLoader = "true";
          script.onload = () => res();
          script.onerror = () => rej(new Error("Failed to load Pyodide CDN"));
          document.head.appendChild(script);
        });
      }
      const loader = (window as any).loadPyodide;
      mainThreadPyodide = await loader({
        indexURL: "https://cdn.jsdelivr.net/pyodide/v0.25.0/full/",
      });
      return mainThreadPyodide;
    })().catch((err) => {
      mainThreadPyodidePromise = null;
      throw err;
    });
  }
  return mainThreadPyodidePromise;
}

async function runPythonMainThreadFallback(
  code: string,
  packages?: string[]
): Promise<PythonExecutionResult> {
  if (!mainThreadPyodide) {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return {
        stdout: "",
        stderr: "Pyodide Web Worker unavailable in non-browser environment.",
        result: "",
      };
    }
    await ensureMainThreadPyodide();
  }

  if (Array.isArray(packages) && packages.length > 0) {
    await mainThreadPyodide.loadPackage(packages);
  }

  let stdout = "";
  let stderr = "";
  mainThreadPyodide.setStdout({ batched: (t: string) => { stdout += t + "\n"; } });
  mainThreadPyodide.setStderr({ batched: (t: string) => { stderr += t + "\n"; } });

  try {
    const raw = await mainThreadPyodide.runPythonAsync(code);
    return {
      stdout: stdout.trim(),
      stderr: stderr.trim(),
      result: raw !== undefined && raw !== null ? String(raw) : "",
    };
  } catch (err: any) {
    return {
      stdout: stdout.trim(),
      stderr: (stderr + "\n" + (err?.message || String(err))).trim(),
      result: "",
    };
  }
}

export type SymbolicMathOperation = "simplify" | "solve" | "diff" | "integrate" | "factor" | "eval";

export interface SymbolicMathResult {
  ok: boolean;
  latex: string;
  text: string;
  operation: SymbolicMathOperation;
  variable: string;
  normalizedExpr: string;
  engine: "sympy" | "error";
  error?: string;
}

/**
 * Translates common LaTeX equation syntax from MathLive into clean SymPy-parseable Python expressions.
 */
export function normalizeLatexToSympyInput(rawLatex: string): string {
  if (!rawLatex) return "";
  let expr = rawLatex
    .replace(/\$\$/g, "")
    .replace(/\$/g, "")
    .replace(/\\placeholder(?:\[[^\]]*\])?\{([^{}]*)\}/g, "$1")
    .replace(/\\placeholder\b(?:\[[^\]]*\])?/g, "")
    .replace(/\\left\s*\(/g, "(")
    .replace(/\\right\s*\)/g, ")")
    .replace(/\\left\s*\[/g, "(")
    .replace(/\\right\s*\]/g, ")")
    .replace(/\\left\s*\|/g, "Abs(")
    .replace(/\\right\s*\|/g, ")")
    .replace(/\\cdot/g, "*")
    .replace(/\\times/g, "*")
    .replace(/\\div/g, "/")
    .replace(/\\infty/g, "oo")
    .replace(/\\pi\b/g, "pi")
    .replace(/\\theta\b/g, "theta")
    .replace(/\\alpha\b/g, "alpha")
    .replace(/\\beta\b/g, "beta")
    .replace(/\\gamma\b/g, "gamma")
    .replace(/\\lambda\b/g, "lamda")
    .replace(/\\ln\b/g, "log")
    .replace(/\\(sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|log|exp)\b/g, "$1")
    .replace(/\\quad|\\qquad|\\,|\\;|\\!/g, " ")
    .trim();

  // Iteratively expand nested \frac{a}{b} and \sqrt{a}
  for (let i = 0; i < 6; i++) {
    const prev = expr;
    expr = expr
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "(($1)/($2))")
      .replace(/\\sqrt\[([^{}]+)\]\{([^{}]+)\}/g, "(($2)**(1/($1)))")
      .replace(/\\sqrt\{([^{}]+)\}/g, "sqrt($1)");
    if (expr === prev) break;
  }

  // Convert ^{...} and ^char to **
  expr = expr.replace(/\^\{([^{}]+)\}/g, "**($1)").replace(/\^([a-zA-Z0-9])/g, "**$1");
  // Convert remaining { and } to parentheses when used for grouping
  expr = expr.replace(/\{/g, "(").replace(/\}/g, ")");

  // Detect differential prefix like d/dx or \frac{d}{dx} already expanded
  expr = expr.replace(/^\(\(d\)\/\(d([a-zA-Z])\)\)\s*/, "");

  return expr.replace(/\s+/g, " ").trim();
}

export function buildSymbolicMathScript(
  rawLatexOrExpr: string,
  operation: SymbolicMathOperation,
  variable = "x"
): string {
  const normalized = normalizeLatexToSympyInput(rawLatexOrExpr);
  const safeVar = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(variable.trim()) ? variable.trim() : "x";
  return `import json
import sympy as sp
from sympy.parsing.sympy_parser import parse_expr, standard_transformations, implicit_multiplication_application, convert_xor

expr_str = ${JSON.stringify(normalized)}
var_name = ${JSON.stringify(safeVar)}
op = ${JSON.stringify(operation)}
transformations = standard_transformations + (implicit_multiplication_application, convert_xor)

sym = sp.Symbol(var_name)
local_dict = {
    var_name: sym,
    "x": sp.Symbol("x"),
    "y": sp.Symbol("y"),
    "z": sp.Symbol("z"),
    "t": sp.Symbol("t"),
    "n": sp.Symbol("n"),
    "theta": sp.Symbol("theta"),
    "pi": sp.pi,
    "e": sp.E,
    "E": sp.E,
    "I": sp.I,
    "i": sp.I,
    "oo": sp.oo,
    "Abs": sp.Abs,
    "sqrt": sp.sqrt,
    "sin": sp.sin,
    "cos": sp.cos,
    "tan": sp.tan,
    "log": sp.log,
    "exp": sp.exp,
}

if "=" in expr_str:
    lhs_s, rhs_s = expr_str.split("=", 1)
    lhs = parse_expr(lhs_s.strip(), local_dict=local_dict, transformations=transformations)
    rhs = parse_expr(rhs_s.strip(), local_dict=local_dict, transformations=transformations)
    expr_obj = lhs - rhs if op == "solve" else sp.Eq(lhs, rhs)
else:
    expr_obj = parse_expr(expr_str, local_dict=local_dict, transformations=transformations)

if op == "simplify":
    res = sp.simplify(expr_obj)
elif op == "factor":
    res = sp.factor(expr_obj)
elif op == "diff":
    res = sp.diff(expr_obj, sym)
elif op == "integrate":
    res = sp.integrate(expr_obj, sym)
elif op == "solve":
    res = sp.solve(expr_obj, sym)
elif op == "eval":
    res = sp.N(expr_obj)
else:
    res = sp.simplify(expr_obj)

print(json.dumps({"ok": True, "latex": sp.latex(res), "text": str(res)}))
`;
}

export async function evaluateSymbolicMath(
  rawLatexOrExpr: string,
  operation: SymbolicMathOperation = "simplify",
  variable = "x",
  onStatus?: PythonStatusCallback
): Promise<SymbolicMathResult> {
  const normalizedExpr = normalizeLatexToSympyInput(rawLatexOrExpr);
  if (!normalizedExpr) {
    return {
      ok: false,
      latex: "",
      text: "",
      operation,
      variable,
      normalizedExpr: "",
      engine: "error",
      error: "Equation is empty.",
    };
  }

  const script = buildSymbolicMathScript(rawLatexOrExpr, operation, variable);
  const res = await runPythonCode(script, onStatus, 60000, ["sympy"]);
  if (res.stderr && !res.stdout) {
    return {
      ok: false,
      latex: "",
      text: "",
      operation,
      variable,
      normalizedExpr,
      engine: "error",
      error: res.stderr,
    };
  }

  try {
    const lines = res.stdout.trim().split(/\r?\n/).filter(Boolean);
    const parsed = JSON.parse(lines[lines.length - 1] || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      if (parsed.ok) {
        return {
          ok: true,
          latex: String(parsed.latex || ""),
          text: String(parsed.text || ""),
          operation,
          variable,
          normalizedExpr,
          engine: "sympy",
        };
      }
      if (typeof parsed.error === "string" && parsed.error.trim()) {
        return {
          ok: false,
          latex: "",
          text: "",
          operation,
          variable,
          normalizedExpr,
          engine: "error",
          error: parsed.error,
        };
      }
    }
  } catch (e: any) {
    return {
      ok: false,
      latex: "",
      text: "",
      operation,
      variable,
      normalizedExpr,
      engine: "error",
      error: res.stderr || e?.message || "Failed to parse SymPy result.",
    };
  }

  return {
    ok: false,
    latex: "",
    text: "",
    operation,
    variable,
    normalizedExpr,
    engine: "error",
    error: res.stderr || "SymPy did not return a result.",
  };
}
