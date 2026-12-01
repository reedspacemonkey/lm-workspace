/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import "mathlive";
import "mathlive/fonts.css";
import "katex/dist/katex.min.css";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import katex from "katex";
import { MathfieldElement } from "mathlive";
import {
  ArrowLeft,
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Delete,
  Eye,
  GraduationCap,
  HelpCircle,
  History,
  Lightbulb,
  LineChart,
  ListOrdered,
  Loader2,
  MessageSquare,
  RotateCcw,
  Shuffle,
  Sparkles,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MathGraphCanvas } from "./MathGraphCanvas";
import {
  analyzeMathProblem,
  checkStudentMathStep,
  cleanMathInput,
  compileGraphEvaluator,
  extractDefiniteIntegralOverlay,
  getPracticeProblem,
  solveMathProblem,
  type GraphExpressionSpec,
  type MathSolveAction,
  type MathSolveResult,
  type MathSubject,
  type StepCheckResult,
} from "@/lib/mathSolver";
import type { AppSettings } from "@/constants/settings";
import { cn, copyToClipboard } from "@/lib/utils";
import { toast } from "sonner";

MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;

const QUICK_WORK_TOKENS: { label: string; insert: string; title: string }[] = [
  { label: "a/b", insert: "/", title: "Fraction / divide" },
  { label: "x²", insert: "^2", title: "Square" },
  { label: "√", insert: "sqrt()", title: "Square root" },
  { label: "π", insert: "pi", title: "Pi" },
  { label: "≤", insert: " <= ", title: "Less than or equal" },
  { label: "≥", insert: " >= ", title: "Greater than or equal" },
  { label: "=", insert: " = ", title: "Equals" },
  { label: ",", insert: ", ", title: "Separate system solutions" },
];

interface MathModeViewProps {
  appSettings: AppSettings;
  setAppSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  onExitToChat: () => void;
  onSendToTutorChat: (prompt: string) => void;
  initialExpression?: string | null;
  onConsumeInitialExpression?: () => void;
}

const SUBJECT_OPTIONS: { value: MathSubject; label: string }[] = [
  { value: "auto", label: "Auto-Detect Subject" },
  { value: "basic", label: "Basic Math" },
  { value: "prealgebra", label: "Pre-Algebra" },
  { value: "algebra", label: "Algebra" },
  { value: "trigonometry", label: "Trigonometry" },
  { value: "precalculus", label: "Precalculus" },
  { value: "calculus", label: "Calculus" },
];

const SAMPLE_PROBLEMS_BY_SUBJECT: Record<MathSubject, { label: string; latex: string }[]> = {
  auto: [
    { label: "2x + 5 = 13", latex: "2x + 5 = 13" },
    { label: "2x+y=5; x-y=1", latex: "2x + y = 5; x - y = 1" },
    { label: "x² + y² = 9", latex: "x^2 + y^2 = 9" },
    { label: "det [3 1; 2 4]", latex: "\\det\\begin{bmatrix} 3 & 1 \\\\ 2 & 4 \\end{bmatrix}" },
    { label: "d/dx (x³ + 2x)", latex: "\\frac{d}{dx}(x^3 + 2x)" },
    { label: "∫₀² x² dx", latex: "\\int_{0}^{2} x^2\\,dx" },
  ],
  basic: [
    { label: "1/3 + 1/6", latex: "\\frac{1}{3} + \\frac{1}{6}" },
    { label: "2^5 - 3 · 4", latex: "2^5 - 3 \\cdot 4" },
    { label: "√144 + 5", latex: "\\sqrt{144} + 5" },
  ],
  prealgebra: [
    { label: "3(x + 4) = 21", latex: "3(x + 4) = 21" },
    { label: "2x + 3x - 7", latex: "2x + 3x - 7" },
    { label: "x / 4 + 2 = 5", latex: "\\frac{x}{4} + 2 = 5" },
  ],
  algebra: [
    { label: "2x + 5 = 13", latex: "2x + 5 = 13" },
    { label: "3×3 System", latex: "x + y + z = 6; 2x - y + z = 3; x + 2y - z = 2" },
    { label: "x² - 5x + 6 = 0", latex: "x^2 - 5x + 6 = 0" },
    { label: "x² + 2x + 5 = 0", latex: "x^2 + 2x + 5 = 0" },
    { label: "det [3 1; 2 4]", latex: "\\det\\begin{bmatrix} 3 & 1 \\\\ 2 & 4 \\end{bmatrix}" },
  ],
  trigonometry: [
    { label: "sin(x)", latex: "y = \\sin(x)" },
    { label: "(2cos t, sin t)", latex: "(2\\cos(t), \\sin(t))" },
    { label: "2 sin(x) - 1 = 0", latex: "2\\sin(x) - 1 = 0" },
    { label: "sin²(x) + cos²(x)", latex: "\\sin^2(x) + \\cos^2(x)" },
  ],
  precalculus: [
    { label: "x² + y² = 9", latex: "x^2 + y^2 = 9" },
    { label: "Ellipse", latex: "\\frac{(x - 1)^2}{4} + \\frac{(y + 2)^2}{9} = 1" },
    { label: "y = x² - 4", latex: "y = x^2 - 4" },
    { label: "A⁻¹ (2×2)", latex: "\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix}^{-1}" },
  ],
  calculus: [
    { label: "d/dx (x³ + 2x)", latex: "\\frac{d}{dx}(x^3 + 2x)" },
    { label: "∫ (3x² - 1) dx", latex: "\\int (3x^2 - 1)\\,dx" },
    { label: "∫₀² x² dx", latex: "\\int_{0}^{2} x^2\\,dx" },
    { label: "d/dx sin(x²)", latex: "\\frac{d}{dx}\\sin(x^2)" },
  ],
};

const KEYPAD_KEYS: { label: string; insert: string; title?: string }[] = [
  { label: "(", insert: "(", title: "Left parenthesis" },
  { label: ")", insert: ")", title: "Right parenthesis" },
  { label: "x", insert: "x", title: "Variable x" },
  { label: "y", insert: "y", title: "Variable y" },
  { label: "a/b", insert: "\\frac{#0}{#?}", title: "Fraction" },
  { label: "xⁿ", insert: "^{#?}", title: "Exponent" },
  { label: "√", insert: "\\sqrt{#0}", title: "Square root" },
  { label: "=", insert: "=", title: "Equals" },
  { label: "7", insert: "7" },
  { label: "8", insert: "8" },
  { label: "9", insert: "9" },
  { label: "÷", insert: "\\div ", title: "Divide" },
  { label: "sin", insert: "\\sin(#0)", title: "Sine" },
  { label: "cos", insert: "\\cos(#0)", title: "Cosine" },
  { label: "tan", insert: "\\tan(#0)", title: "Tangent" },
  { label: "<", insert: "<" },
  { label: "4", insert: "4" },
  { label: "5", insert: "5" },
  { label: "6", insert: "6" },
  { label: "×", insert: "\\cdot ", title: "Multiply" },
  { label: "ln", insert: "\\ln(#0)", title: "Natural log" },
  { label: "log", insert: "\\log(#0)", title: "Log base 10" },
  { label: "π", insert: "\\pi ", title: "Pi" },
  { label: ">", insert: ">" },
  { label: "1", insert: "1" },
  { label: "2", insert: "2" },
  { label: "3", insert: "3" },
  { label: "−", insert: "-" },
  { label: "d/dx", insert: "\\frac{d}{dx}(#0)", title: "Derivative" },
  { label: "∫", insert: "\\int #0 \\, dx", title: "Integral" },
  { label: "e", insert: "e", title: "Euler's constant" },
  { label: "≤", insert: "\\le " },
  { label: "0", insert: "0" },
  { label: ".", insert: "." },
  { label: ",", insert: "," },
  { label: "+", insert: "+" },
  { label: "|x|", insert: "\\left|#0\\right|", title: "Absolute value" },
  { label: "x²", insert: "^2", title: "Square" },
  { label: "∞", insert: "\\infty", title: "Infinity" },
  { label: "≥", insert: "\\ge " },
  { label: "det", insert: "\\det\\begin{bmatrix}#0 & #? \\\\ #? & #?\\end{bmatrix}", title: "2×2 Matrix Determinant" },
  { label: "[2×2]", insert: "\\begin{bmatrix}#0 & #? \\\\ #? & #?\\end{bmatrix}", title: "2×2 Matrix" },
  { label: "A⁻¹", insert: "^{-1}", title: "Matrix Inverse" },
  { label: "Aᵀ", insert: "^{T}", title: "Matrix Transpose" },
  { label: "lim", insert: "\\lim_{x \\to 0} #0", title: "Limit" },
  { label: "∫ₐᵇ", insert: "\\int_{0}^{1} #0 \\, dx", title: "Definite Integral" },
  { label: "eˣ", insert: "e^{#0}", title: "Exponential" },
  { label: "±", insert: "\\pm ", title: "Plus or minus" },
];

function KatexInline({ latex, display = false }: { latex: string; display?: boolean }) {
  const html = useMemo(() => {
    if (!latex) return "";
    try {
      return katex.renderToString(latex, {
        throwOnError: false,
        displayMode: display,
        trust: false,
        maxExpand: 1000,
      });
    } catch {
      return "";
    }
  }, [latex, display]);

  if (!html) {
    return <span className="font-mono text-sm">{latex}</span>;
  }
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

const MATH_HISTORY_STORAGE_KEY = "uaw-math-history";

function loadMathHistory(): string[] {
  try {
    if (typeof window === "undefined") return [];
    const raw = window.localStorage.getItem(MATH_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .slice(0, 12);
  } catch {
    return [];
  }
}

function saveMathHistory(entries: string[]): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(
      MATH_HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, 12))
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function MathModeView({
  appSettings,
  setAppSettings,
  onExitToChat,
  onSendToTutorChat,
  initialExpression,
  onConsumeInitialExpression,
}: MathModeViewProps) {
  const isLearningMode = appSettings.mathLearningMode !== false;
  const graphingEnabled = appSettings.permissionGraphingCanvas !== false;
  const activeSubject: MathSubject = appSettings.mathSubject || "auto";

  const [problemLatex, setProblemLatex] = useState<string>(
    () => (initialExpression && initialExpression.trim()) || "2x + 5 = 13"
  );
  const [rawInputVisible, setRawInputVisible] = useState(false);
  const [keypadOpen, setKeypadOpen] = useState(true);
  const [selectedAction, setSelectedAction] = useState<MathSolveAction>("auto");

  const [solveResult, setSolveResult] = useState<MathSolveResult | null>(null);
  const [isSolving, setIsSolving] = useState(false);
  const [copiedLatex, setCopiedLatex] = useState(false);
  const [copiedSolution, setCopiedSolution] = useState(false);
  const [copiedSteps, setCopiedSteps] = useState(false);
  const [mathHistory, setMathHistory] = useState<string[]>(() => loadMathHistory());
  const [showDerivativeOverlay, setShowDerivativeOverlay] = useState(false);
  const [derivativeOverlayExpr, setDerivativeOverlayExpr] = useState<string | null>(null);

  // Learning mode progressive disclosure & step check state
  const [hintsShownCount, setHintsShownCount] = useState<number>(1);
  const [studentAttemptLatex, setStudentAttemptLatex] = useState<string>("");
  const [stepFeedback, setStepFeedback] = useState<StepCheckResult | null>(null);
  const [attemptHistory, setAttemptHistory] = useState<
    { id: string; latex: string; result: StepCheckResult }[]
  >([]);

  // Synced graph curves (start synced to current problem; user can append extra curves or toggle synced visibility)
  const [extraCurves, setExtraCurves] = useState<GraphExpressionSpec[]>([]);
  const [hiddenCurveIds, setHiddenCurveIds] = useState<string[]>([]);

  const problemFieldRef = useRef<MathfieldElement | null>(null);
  const attemptInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const copySolutionTimerRef = useRef<number | null>(null);
  const copyStepsTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (copySolutionTimerRef.current) {
        window.clearTimeout(copySolutionTimerRef.current);
      }
      if (copyStepsTimerRef.current) {
        window.clearTimeout(copyStepsTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (initialExpression && initialExpression.trim()) {
      setProblemLatex(initialExpression.trim());
      setHintsShownCount(1);
      setStepFeedback(null);
      setAttemptHistory([]);
      setStudentAttemptLatex("");
      onConsumeInitialExpression?.();
    }
  }, [initialExpression, onConsumeInitialExpression]);

  // Configure and sync MathLive primary input cleanly
  useEffect(() => {
    const mf = problemFieldRef.current;
    if (!mf) return;
    mf.smartFence = true;
    mf.smartSuperscript = true;
    mf.mathVirtualKeyboardPolicy = "manual";
    mf.placeholder = "";

    const handleInput = () => {
      const next = mf.getValue("latex-without-placeholders") || mf.getValue("latex") || "";
      setProblemLatex(cleanMathInput(next));
    };
    mf.addEventListener("input", handleInput);
    return () => {
      mf.removeEventListener("input", handleInput);
    };
  }, [rawInputVisible]);

  useEffect(() => {
    const mf = problemFieldRef.current;
    if (!mf) return;
    const current = cleanMathInput(mf.getValue("latex-without-placeholders") || mf.getValue("latex") || "");
    if (current !== cleanMathInput(problemLatex)) {
      mf.setValue(problemLatex, { silenceNotifications: true });
    }
  }, [problemLatex]);

  const analysis = useMemo(
    () => analyzeMathProblem(problemLatex, activeSubject),
    [problemLatex, activeSubject]
  );

  const runSolver = useCallback(
    async (actionOverride?: MathSolveAction) => {
      const action = actionOverride ?? selectedAction;
      setIsSolving(true);
      try {
        const res = await solveMathProblem(problemLatex, action, {
          subject: activeSubject,
        });
        setSolveResult(res);
        if (res.ok && res.analysis.valid && res.analysis.cleanedLatex) {
          const entry = res.analysis.cleanedLatex;
          setMathHistory((prev) => {
            if (prev[0] === entry) return prev;
            const next = [entry, ...prev.filter((item) => item !== entry)].slice(0, 12);
            saveMathHistory(next);
            return next;
          });
        }
      } catch (err: any) {
        toast.error(err?.message || "Failed to evaluate expression.");
      } finally {
        setIsSolving(false);
      }
    },
    [activeSubject, problemLatex, selectedAction]
  );

  // Re-evaluate automatically when input or action settles so both Learning Hints & Solver stay live
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!problemLatex.trim()) {
        setSolveResult(null);
        return;
      }
      void runSolver(selectedAction);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [problemLatex, selectedAction, activeSubject, runSolver]);

  // Reset hint progress, attempt trail & curve visibility when problem expression changes
  useEffect(() => {
    setHintsShownCount(1);
    setStepFeedback(null);
    setAttemptHistory([]);
    setHiddenCurveIds([]);
  }, [problemLatex]);

  const canOverlayDerivative = useMemo(() => {
    const baseExpr = analysis.plottableExpressions[0];
    if (!baseExpr) return false;
    return compileGraphEvaluator(baseExpr).kind === "ofX";
  }, [analysis.plottableExpressions]);

  // Compute offline derivative f'(x) curve when slope overlay is toggled on
  useEffect(() => {
    let cancelled = false;
    const baseExpr = analysis.plottableExpressions[0];
    if (!showDerivativeOverlay || !graphingEnabled || isLearningMode || !baseExpr || !canOverlayDerivative) {
      setDerivativeOverlayExpr(null);
      return;
    }
    void solveMathProblem(baseExpr, "diff", { useSympyFallback: false }).then((res) => {
      if (cancelled) return;
      if (res.ok && res.resultLatex) {
        setDerivativeOverlayExpr(res.resultLatex);
      } else {
        setDerivativeOverlayExpr(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [analysis.plottableExpressions, canOverlayDerivative, graphingEnabled, isLearningMode, showDerivativeOverlay]);

  const integralOverlay = useMemo(
    () => extractDefiniteIntegralOverlay(problemLatex),
    [problemLatex]
  );

  const syncedGraphExpressions = useMemo<GraphExpressionSpec[]>(() => {
    const primary = analysis.plottableExpressions.map((expr, idx) => {
      const id = `problem-curve-${idx}`;
      return {
        id,
        expression: expr,
        label: expr,
        visible: !hiddenCurveIds.includes(id),
      };
    });
    const derivId = "problem-derivative-overlay";
    const derivList: GraphExpressionSpec[] =
      derivativeOverlayExpr && !isLearningMode
        ? [
            {
              id: derivId,
              expression: derivativeOverlayExpr,
              label: `f'(x) = ${derivativeOverlayExpr}`,
              color: "#f97316",
              visible: !hiddenCurveIds.includes(derivId),
            },
          ]
        : [];
    return [...primary, ...derivList, ...extraCurves];
  }, [
    analysis.plottableExpressions,
    derivativeOverlayExpr,
    extraCurves,
    hiddenCurveIds,
    isLearningMode,
  ]);

  const handleGraphExpressionsChange = useCallback((next: GraphExpressionSpec[]) => {
    const nextHidden = next
      .filter((c) => c.id?.startsWith("problem-") && c.visible === false && c.id)
      .map((c) => c.id!);
    setHiddenCurveIds(nextHidden);
    setExtraCurves(next.filter((c) => !c.id?.startsWith("problem-")));
  }, []);

  const handleInsertKeypadToken = (latex: string) => {
    const mf = problemFieldRef.current;
    if (mf && !rawInputVisible) {
      mf.focus();
      mf.insert(latex, { insertionMode: "replaceSelection", selectionMode: "placeholder" });
      const updated = mf.getValue("latex-without-placeholders") || mf.getValue("latex") || "";
      setProblemLatex(cleanMathInput(updated));
    } else {
      setProblemLatex((prev) => `${prev}${latex.replace(/#0|#\?/g, "")}`);
    }
  };

  const handleBackspace = () => {
    const mf = problemFieldRef.current;
    if (mf && !rawInputVisible) {
      mf.focus();
      mf.executeCommand("deleteBackward");
      const updated = mf.getValue("latex-without-placeholders") || mf.getValue("latex") || "";
      setProblemLatex(cleanMathInput(updated));
    } else {
      setProblemLatex((prev) => prev.slice(0, -1));
    }
  };

  const handleCheckAttempt = () => {
    if (!analysis.valid) {
      toast.info("Fix the problem expression first before checking a step.");
      return;
    }
    const targetAction =
      selectedAction === "auto" ? analysis.recommendedAction : selectedAction;
    const expected = solveResult?.ok ? solveResult.resultLatex : undefined;
    const check = checkStudentMathStep(
      problemLatex,
      studentAttemptLatex,
      targetAction,
      expected
    );
    setStepFeedback(check);
    const trimmed = studentAttemptLatex.trim();
    if (trimmed) {
      setAttemptHistory((prev) => [
        ...prev.slice(-19),
        { id: `att-${Date.now()}-${prev.length}`, latex: trimmed, result: check },
      ]);
      if (check.isEquivalent && !check.isCorrect) {
        setStudentAttemptLatex("");
      }
    }
  };

  const handleCopyProblemLatex = async () => {
    const tex = problemLatex.trim();
    if (!tex) return;
    const ok = await copyToClipboard(tex);
    if (ok) {
      setCopiedLatex(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedLatex(false), 1600);
      toast.success("LaTeX copied");
    } else {
      toast.error("Unable to copy LaTeX");
    }
  };

  const handleCopySolutionLatex = async () => {
    const tex = solveResult?.resultLatex?.trim();
    if (!tex) return;
    const ok = await copyToClipboard(tex);
    if (ok) {
      setCopiedSolution(true);
      if (copySolutionTimerRef.current) {
        window.clearTimeout(copySolutionTimerRef.current);
      }
      copySolutionTimerRef.current = window.setTimeout(
        () => setCopiedSolution(false),
        1600
      );
      toast.success("Solution LaTeX copied");
    } else {
      toast.error("Unable to copy solution LaTeX");
    }
  };

  const handleCopySolutionSteps = async () => {
    if (!solveResult?.ok) return;
    const lines = [
      `### ${cleanMathInput(problemLatex)}`,
      "",
      `**${solveResult.actionLabel}:** \`${solveResult.resultLatex}\``,
      ...(solveResult.numericApprox
        ? [`**Decimal approximation:** \`${solveResult.numericApprox}\``]
        : []),
    ];
    if (solveResult.steps.length > 0) {
      lines.push(
        "",
        ...solveResult.steps.map(
          (step, idx) =>
            `${idx + 1}. **${step.title}** — ${step.detail}${step.latex ? `\n   - \`${step.latex}\`` : ""}`
        )
      );
    }
    const ok = await copyToClipboard(lines.join("\n"));
    if (ok) {
      setCopiedSteps(true);
      if (copyStepsTimerRef.current) {
        window.clearTimeout(copyStepsTimerRef.current);
      }
      copyStepsTimerRef.current = window.setTimeout(
        () => setCopiedSteps(false),
        1600
      );
      toast.success("Solution steps copied as Markdown");
    } else {
      toast.error("Unable to copy solution steps");
    }
  };

  const handlePracticeAnother = () => {
    const nextProblem = getPracticeProblem(activeSubject, problemLatex);
    setProblemLatex(nextProblem);
    setSelectedAction("auto");
    setStudentAttemptLatex("");
    setStepFeedback(null);
    setAttemptHistory([]);
  };

  const handleInsertWorkToken = (token: string) => {
    const el = attemptInputRef.current;
    if (!el) {
      setStudentAttemptLatex((prev) => `${prev}${token}`);
      return;
    }
    const start = el.selectionStart ?? studentAttemptLatex.length;
    const end = el.selectionEnd ?? studentAttemptLatex.length;
    const next =
      studentAttemptLatex.slice(0, start) + token + studentAttemptLatex.slice(end);
    setStudentAttemptLatex(next);
    if (stepFeedback) setStepFeedback(null);
    const cursorPos = token === "sqrt()" ? start + 5 : start + token.length;
    window.requestAnimationFrame(() => {
      el.focus();
      try {
        el.setSelectionRange(cursorPos, cursorPos);
      } catch {
        // Ignore cursor positioning errors
      }
    });
  };

  const handleAskTutor = () => {
    if (!problemLatex.trim()) {
      toast.info("Enter a math problem first.");
      return;
    }
    const attemptClause = studentAttemptLatex.trim()
      ? `\nMy current step/attempt is: $${studentAttemptLatex.trim()}$. Please tell me if my reasoning is on track and give me the next small hint without spoiling the final answer.`
      : "";
    const prompt = isLearningMode
      ? `[Socratic Math Tutor — Learning Mode Active]\nProblem (${analysis.kindLabel}): $${problemLatex.trim()}$\n\nDo NOT reveal the final answer right away. Guide me step-by-step by asking a focused question and giving only the next small conceptual hint.${attemptClause}`
      : `Please solve and explain step by step (${analysis.kindLabel}):\n$${problemLatex.trim()}$`;
    onSendToTutorChat(prompt);
  };

  const toggleLearningMode = (checked: boolean) => {
    setAppSettings((prev) => ({
      ...prev,
      mathLearningMode: checked,
    }));
  };

  const handleSubjectChange = (nextSubject: string) => {
    setAppSettings((prev) => ({
      ...prev,
      mathSubject: nextSubject as MathSubject,
    }));
  };

  const availableHints = useMemo(() => {
    const baseHints = solveResult?.hints || [analysis.strategySummary];
    const stepHints = (solveResult?.steps || []).map(
      (s, i) => `Step ${i + 1} concept: ${s.title}`
    );
    return Array.from(new Set([...baseHints, ...stepHints]));
  }, [analysis.strategySummary, solveResult?.hints, solveResult?.steps]);

  const sampleList =
    SAMPLE_PROBLEMS_BY_SUBJECT[activeSubject] || SAMPLE_PROBLEMS_BY_SUBJECT.auto;

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-background overflow-hidden">
      {/* Top Bar */}
      <header className="h-14 px-4 sm:px-6 border-b border-border/40 bg-background flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onExitToChat}
            className="h-8 px-2.5 text-xs gap-1.5 text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Chat</span>
          </Button>
          <div className="h-4 w-px bg-border/50 hidden sm:block" />
          <div className="flex items-center gap-2 min-w-0">
            <Calculator className="w-4 h-4 text-primary shrink-0" />
            <h1 className="text-sm font-semibold tracking-tight text-foreground whitespace-nowrap truncate">
              Math Workbench
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="hidden md:flex items-center gap-2">
            <Label className="text-xs text-muted-foreground whitespace-nowrap">
              Subject
            </Label>
            <Select value={activeSubject} onValueChange={handleSubjectChange}>
              <SelectTrigger
                aria-label="Math Subject"
                className="h-8 w-[180px] text-xs bg-background border-border/50 focus-visible:ring-0 focus-visible:border-primary/50"
              >
                <SelectValue placeholder="Auto-Detect Subject">
                  {SUBJECT_OPTIONS.find((s) => s.value === activeSubject)?.label ||
                    "Auto-Detect Subject"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {SUBJECT_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2.5 pl-2 border-l border-border/40">
            <div className="flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4 text-primary" />
              <Label
                htmlFor="math-learning-mode-switch"
                className="text-xs font-medium text-foreground cursor-pointer whitespace-nowrap"
              >
                Learning Mode
              </Label>
            </div>
            <Switch
              id="math-learning-mode-switch"
              aria-label="Toggle Learning Mode"
              checked={isLearningMode}
              onCheckedChange={toggleLearningMode}
            />
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAskTutor}
            className="h-8 px-3 text-xs gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 text-primary" />
            <span className="hidden sm:inline">Ask AI Tutor</span>
          </Button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-custom">
        <div className="max-w-[1440px] mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Problem Entry, Auto-Detect & Learning/Solver Deck */}
          <div className="lg:col-span-7 space-y-5 min-w-0">
            {/* Problem Input Surface */}
            <section className="border border-border/50 rounded-xl bg-card p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0">
                  <span className="font-medium text-foreground">
                    {analysis.kindLabel}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isLearningMode
                      ? "Guided practice (answers hidden)"
                      : `Auto action: ${analysis.suggestedActions[0]?.label || "Solve"}`}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setRawInputVisible((v) => !v)}
                    className="text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    {rawInputVisible ? "Visual Editor" : "Raw LaTeX"}
                  </button>
                  <span aria-hidden="true" className="text-border">·</span>
                  <button
                    type="button"
                    onClick={() => setKeypadOpen((v) => !v)}
                    className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>Keypad</span>
                    {keypadOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* WYSIWYG MathLive Input or Raw LaTeX */}
              <div className="rounded-xl border border-border/60 bg-background px-4 py-3 flex items-center gap-2">
                <div className="flex-1 min-w-0 relative">
                  {rawInputVisible ? (
                    <Input
                      value={problemLatex}
                      aria-label="Raw LaTeX math problem"
                      onChange={(e) => setProblemLatex(e.target.value)}
                      placeholder="e.g. 2x + 5 = 13, 2x + y = 5; x - y = 1, or \int_{0}^{2} x^2\,dx"
                      className="border-0 bg-transparent px-0 font-mono text-sm focus-visible:ring-0 shadow-none"
                    />
                  ) : (
                    <>
                      {!problemLatex.trim() && (
                        <span className="pointer-events-none select-none absolute inset-y-0 left-0 flex items-center text-sm text-muted-foreground/50">
                          Enter a math problem…
                        </span>
                      )}
                      <math-field
                        ref={problemFieldRef as any}
                        className="uaw-mathfield uaw-mathfield-display"
                        aria-label="Interactive math problem input"
                      />
                    </>
                  )}
                </div>
                {problemLatex.trim() && (
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Copy problem LaTeX"
                      title="Copy LaTeX"
                      onClick={() => void handleCopyProblemLatex()}
                      className="h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
                    >
                      {copiedLatex ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Clear problem input"
                      title="Clear input"
                      onClick={() => {
                        setProblemLatex("");
                        setStudentAttemptLatex("");
                        setStepFeedback(null);
                        setAttemptHistory([]);
                        setSolveResult(null);
                      }}
                      className="h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}
              </div>

              {/* Validation Notice (when incomplete/syntax error) */}
              {!analysis.valid && problemLatex.trim() && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                  <HelpCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{analysis.validationError}</span>
                </div>
              )}

              {/* Quick Sample Problems & Practice Cyclers */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground mr-1">Try:</span>
                  {sampleList.map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() => {
                        setProblemLatex(sample.latex);
                        setSelectedAction("auto");
                        setStudentAttemptLatex("");
                        setStepFeedback(null);
                        setAttemptHistory([]);
                      }}
                      className="px-2.5 py-1 text-xs font-mono rounded-md border border-border/50 bg-background hover:bg-muted/60 text-foreground transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handlePracticeAnother}
                  className="h-7 px-2.5 text-xs gap-1.5 text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Practice Another</span>
                </Button>
              </div>

              {/* Recent Problems History Strip */}
              {mathHistory.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/25">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground shrink-0">
                      <History className="w-3 h-3" />
                      Recent:
                    </span>
                    {mathHistory.slice(0, 6).map((entry) => (
                      <button
                        key={entry}
                        type="button"
                        onClick={() => {
                          setProblemLatex(entry);
                          setSelectedAction("auto");
                          setStudentAttemptLatex("");
                          setStepFeedback(null);
                          setAttemptHistory([]);
                        }}
                        className="max-w-[160px] truncate px-2 py-0.5 text-[11px] font-mono rounded border border-border/40 bg-background hover:bg-muted/60 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                        title={entry}
                      >
                        {entry}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMathHistory([]);
                      saveMathHistory([]);
                    }}
                    className="text-[11px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
                  >
                    Clear history
                  </button>
                </div>
              )}

              {/* Action Mode Selector */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/30">
                <button
                  type="button"
                  onClick={() => setSelectedAction("auto")}
                  className={cn(
                    "px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap",
                    selectedAction === "auto"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/40 text-muted-foreground hover:text-foreground"
                  )}
                >
                  Auto ({analysis.suggestedActions[0]?.label || "Solve"})
                </button>
                {analysis.suggestedActions.map((act) => (
                  <button
                    key={act.action}
                    type="button"
                    onClick={() => setSelectedAction(act.action)}
                    className={cn(
                      "px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap",
                      selectedAction === act.action
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted/40 text-muted-foreground hover:text-foreground"
                    )}
                    title={act.description}
                  >
                    {act.label}
                  </button>
                ))}
              </div>

              {/* Compact Interactive Math Keypad */}
              {keypadOpen && (
                <div className="pt-2 border-t border-border/30 space-y-2">
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                    {KEYPAD_KEYS.map((k) => (
                      <button
                        key={k.label}
                        type="button"
                        title={k.title || k.label}
                        onClick={() => handleInsertKeypadToken(k.insert)}
                        className="h-9 rounded-lg border border-border/50 bg-background hover:bg-muted/60 text-xs font-medium text-foreground flex items-center justify-center cursor-pointer transition-colors"
                      >
                        {k.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleBackspace}
                      className="h-8 px-3 text-xs gap-1.5 cursor-pointer"
                    >
                      <Delete className="w-3.5 h-3.5" />
                      Backspace
                    </Button>
                  </div>
                </div>
              )}
            </section>

            {/* Teaching / Learning Mode vs Direct Solver Output */}
            {isLearningMode ? (
              <section className="border border-border/50 rounded-xl bg-card p-4 sm:p-5 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-primary" />
                      <h2 className="text-sm font-semibold text-foreground">
                        {analysis.conceptTitle}
                      </h2>
                    </div>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      {analysis.strategySummary}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleLearningMode(false)}
                    className="h-8 px-2.5 text-xs gap-1.5 text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Show Full Solution
                  </Button>
                </div>

                {/* Progressive Hints */}
                <div className="space-y-2.5 border-t border-border/30 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
                      <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                      Guided Hints ({Math.min(hintsShownCount, availableHints.length)} /{" "}
                      {availableHints.length})
                    </span>
                    {hintsShownCount < availableHints.length && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setHintsShownCount((c) => Math.min(availableHints.length, c + 1))
                        }
                        className="h-7 px-2.5 text-xs cursor-pointer"
                      >
                        Reveal Next Hint
                      </Button>
                    )}
                  </div>

                  <ol className="space-y-2">
                    {availableHints.slice(0, hintsShownCount).map((hint, idx) => (
                      <li
                        key={idx}
                        className="rounded-lg border border-border/40 bg-background px-3 py-2 text-xs text-foreground leading-relaxed"
                      >
                        <span className="font-mono tabular-nums text-muted-foreground mr-2">
                          0{idx + 1}.
                        </span>
                        {hint}
                      </li>
                    ))}
                  </ol>
                </div>

                {/* Interactive Step / Answer Verifier */}
                <div className="space-y-2.5 border-t border-border/30 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label
                      htmlFor="student-step-input"
                      className="text-xs font-medium text-foreground block"
                    >
                      Try a step or final answer — check your work locally
                    </Label>
                    <div className="flex items-center gap-1">
                      {QUICK_WORK_TOKENS.map((tok) => (
                        <button
                          key={tok.label}
                          type="button"
                          title={tok.title}
                          onClick={() => handleInsertWorkToken(tok.insert)}
                          className="h-6 min-w-6 px-1.5 rounded border border-border/50 bg-background hover:bg-muted/60 text-[11px] font-mono text-foreground cursor-pointer transition-colors"
                        >
                          {tok.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      ref={attemptInputRef}
                      id="student-step-input"
                      value={studentAttemptLatex}
                      onChange={(e) => {
                        setStudentAttemptLatex(e.target.value);
                        if (stepFeedback) setStepFeedback(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleCheckAttempt();
                        }
                      }}
                      placeholder="e.g. 2x = 8, x = 4, or x = 2, y = 1"
                      className="h-9 text-sm font-mono focus-visible:ring-0 focus-visible:border-primary/50"
                    />
                    <Button
                      type="button"
                      onClick={handleCheckAttempt}
                      disabled={!studentAttemptLatex.trim()}
                      className="h-9 px-4 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Check Work
                    </Button>
                  </div>

                  {stepFeedback && (
                    <div
                      className={cn(
                        "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs",
                        stepFeedback.isCorrect
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : stepFeedback.isEquivalent
                            ? "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                            : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                      )}
                    >
                      {stepFeedback.isCorrect || stepFeedback.isEquivalent ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <span>{stepFeedback.feedback}</span>
                    </div>
                  )}

                  {attemptHistory.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-border/25">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Your checked steps ({attemptHistory.length})</span>
                        <button
                          type="button"
                          onClick={() => setAttemptHistory([])}
                          className="text-[11px] hover:text-foreground transition-colors cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                      <ol className="space-y-1">
                        {attemptHistory.map((item, idx) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-2 rounded-md border border-border/40 bg-background px-2.5 py-1.5 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0 font-mono">
                              <span className="tabular-nums text-muted-foreground">
                                {idx + 1}.
                              </span>
                              <span className="text-foreground truncate">{item.latex}</span>
                            </div>
                            <span
                              className={cn(
                                "text-[11px] font-medium shrink-0",
                                item.result.isCorrect
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : item.result.isEquivalent
                                    ? "text-sky-600 dark:text-sky-400"
                                    : "text-amber-600 dark:text-amber-400"
                              )}
                            >
                              {item.result.isCorrect
                                ? "Solved"
                                : item.result.isEquivalent
                                  ? "Valid step"
                                  : "Recheck"}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              </section>
            ) : (
              <section className="border border-border/50 rounded-xl bg-card p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-primary" />
                    <h2 className="text-sm font-semibold text-foreground">
                      Step-by-Step Solution
                    </h2>
                    {isSolving && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => toggleLearningMode(true)}
                    className="h-7 px-2.5 text-xs gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <GraduationCap className="w-3.5 h-3.5" />
                    Switch to Learning Mode
                  </Button>
                </div>

                {solveResult?.ok ? (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-border/50 bg-background p-4 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-muted-foreground">
                          {solveResult.actionLabel}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="Copy solution LaTeX"
                            onClick={() => void handleCopySolutionLatex()}
                            className="h-7 px-2 text-[11px] gap-1 text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            {copiedSolution ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedSolution ? "Copied" : "Copy LaTeX"}</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="Copy solution steps"
                            onClick={() => void handleCopySolutionSteps()}
                            className="h-7 px-2 text-[11px] gap-1 text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            {copiedSteps ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <ListOrdered className="w-3 h-3" />
                            )}
                            <span>{copiedSteps ? "Copied" : "Copy Steps"}</span>
                          </Button>
                        </div>
                      </div>
                      <div className="text-lg font-medium text-foreground overflow-x-auto py-1">
                        <KatexInline latex={solveResult.resultLatex} display={false} />
                      </div>
                      {solveResult.numericApprox && (
                        <div className="text-xs font-mono tabular-nums text-muted-foreground">
                          Decimal approx: {solveResult.numericApprox}
                        </div>
                      )}
                    </div>

                    {solveResult.steps.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-medium text-muted-foreground">
                          Algebraic Derivation
                        </div>
                        <ol className="space-y-2">
                          {solveResult.steps.map((step, idx) => (
                            <li
                              key={idx}
                              className="rounded-lg border border-border/40 bg-background px-3 py-2 space-y-1.5"
                            >
                              <div className="text-xs font-medium text-foreground">
                                {idx + 1}. {step.title}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {step.detail}
                              </div>
                              {step.latex && (
                                <div className="pt-0.5 text-sm text-foreground overflow-x-auto">
                                  <KatexInline latex={step.latex} display={false} />
                                </div>
                              )}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg border border-border/40 bg-background px-3 py-3 text-xs text-muted-foreground">
                    {solveResult?.error || "Enter a complete expression above to compute the solution."}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Right Column: Live Interactive Graph Canvas (Mafs + GeoGebra Switcher) */}
          <div className="lg:col-span-5 min-w-0 lg:sticky lg:top-6 space-y-2">
            {graphingEnabled ? (
              <>
                <MathGraphCanvas
                  title="Live Expression Graph"
                  expressions={syncedGraphExpressions}
                  onChangeExpressions={handleGraphExpressionsChange}
                  integralOverlay={integralOverlay}
                  height={440}
                  hideSolutionPoints={isLearningMode}
                />
                <div className="flex items-center justify-between gap-2 px-1">
                  {!isLearningMode && canOverlayDerivative ? (
                    <button
                      type="button"
                      onClick={() => setShowDerivativeOverlay((v) => !v)}
                      aria-pressed={showDerivativeOverlay}
                      className={cn(
                        "inline-flex items-center gap-1.5 text-[11px] transition-colors cursor-pointer",
                        showDerivativeOverlay
                          ? "text-primary font-medium"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <TrendingUp className="w-3 h-3" />
                      <span>
                        {showDerivativeOverlay
                          ? "Hide f'(x) slope curve"
                          : "Overlay f'(x) slope curve"}
                      </span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setAppSettings((prev) => ({
                        ...prev,
                        permissionGraphingCanvas: false,
                      }))
                    }
                    className="text-[11px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    Hide Graphing Canvas
                  </button>
                </div>
              </>
            ) : (
              <div className="border border-border/50 rounded-xl bg-card p-6 text-center space-y-3">
                <LineChart className="w-6 h-6 text-muted-foreground mx-auto" />
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-foreground">
                    Interactive Graphing Canvas Disabled
                  </h2>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Graphing permissions are turned off in Workspace Settings. Enable them below to plot functions, inequalities, and GeoGebra constructions live.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setAppSettings((prev) => ({
                      ...prev,
                      permissionGraphingCanvas: true,
                    }))
                  }
                  className="h-8 px-3 text-xs cursor-pointer"
                >
                  Enable Graphing Canvas
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
