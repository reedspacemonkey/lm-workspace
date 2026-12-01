import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import "mathlive";
import "mathlive/fonts.css";
import katex from "katex";
import { MathfieldElement } from "mathlive";
import { Calculator, ChevronDown, Code2, Copy, GraduationCap, LineChart, Loader2, Sparkles, Trash2, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { cn, copyToClipboard } from "@/lib/utils";
import {
  parsePromptMathSegments,
  sanitizeMathLatexForPrompt,
  serializePromptMathSegments,
  type PromptMathSegment,
  type PromptSegment,
} from "@/lib/workspaceHelpers";
import type { SymbolicMathOperation, SymbolicMathResult } from "@/lib/pythonRunner";
import { toast } from "sonner";

// Use bundled local KaTeX woff2 fonts from mathlive/fonts.css and disable nonexistent audio fetches.
MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;

declare global {
  namespace JSX {
    interface IntrinsicElements {
      "math-field": React.DetailedHTMLProps<
        React.HTMLAttributes<MathfieldElement>,
        MathfieldElement
      > & {
        placeholder?: string;
        "smart-fence"?: "on" | "off" | string;
        "smart-superscript"?: "on" | "off" | string;
        "smart-mode"?: "on" | "off" | string;
        "math-virtual-keyboard-policy"?: "auto" | "manual" | "sandboxed";
      };
    }
  }
}

const ENHANCED_INLINE_SHORTCUTS: Record<string, string> = {
  inf: "\\infty",
  cbrt: "\\sqrt[3]{#?}",
  ">=": "\\ge",
  "<=": "\\le",
  "!=": "\\neq",
  "~=": "\\approx",
  "->": "\\to",
  "=>": "\\implies",
  "<=>": "\\iff",
  "+-": "\\pm",
  "-+": "\\mp",
  RR: "\\mathbb{R}",
  NN: "\\mathbb{N}",
  ZZ: "\\mathbb{Z}",
  QQ: "\\mathbb{Q}",
  CC: "\\mathbb{C}",
  pd: "\\partial",
  del: "\\nabla",
  deg: "^\\circ",
};

// Keep only essentials that cannot be trivially typed via /, ^, _, or plain words (like lim).
const CORE_QUICK_INSERTS = [
  { label: "√", latex: "\\sqrt{#?}", title: "Square root (or type sqrt)" },
  { label: "∫", latex: "\\int_{#?}^{#?} ", title: "Integral (or type int)" },
  { label: "∑", latex: "\\sum_{#?}^{#?} ", title: "Summation (or type sum)" },
  { label: "∂", latex: "\\partial ", title: "Partial derivative (or type pd)" },
];

const MATRIX_AND_STRUCTURE_TEMPLATES = [
  { label: "2×2 [ ]", latex: "\\begin{bmatrix} #0 & #? \\\\ #? & #? \\end{bmatrix}", title: "2×2 Bracket Matrix" },
  { label: "3×3 [ ]", latex: "\\begin{bmatrix} #0 & #? & #? \\\\ #? & #? & #? \\\\ #? & #? & #? \\end{bmatrix}", title: "3×3 Bracket Matrix" },
  { label: "2×2 ( )", latex: "\\begin{pmatrix} #0 & #? \\\\ #? & #? \\end{pmatrix}", title: "2×2 Paren Matrix" },
  { label: "{cases", latex: "\\begin{cases} #0 & \\text{if } #? \\\\ #? & \\text{otherwise} \\end{cases}", title: "Piecewise Cases" },
  { label: "aligned", latex: "\\begin{aligned} #0 &= #? \\end{aligned}", title: "Aligned Multi-line" },
  { label: "binom", latex: "\\binom{#0}{#?}", title: "Binomial Coefficient" },
  { label: "x⃗", latex: "\\vec{#0}", title: "Vector Arrow" },
  { label: "‖x‖", latex: "\\left\\| #0 \\right\\|", title: "Vector Norm" },
  { label: "|x|", latex: "\\left| #0 \\right|", title: "Absolute Value" },
  { label: "⌊x⌋", latex: "\\lfloor #0 \\rfloor", title: "Floor" },
  { label: "⌈x⌉", latex: "\\lceil #0 \\rceil", title: "Ceiling" },
  { label: "x̂", latex: "\\hat{#0}", title: "Hat / Estimator" },
];

const GREEK_SYMBOLS = [
  { label: "θ", latex: "\\theta " },
  { label: "α", latex: "\\alpha " },
  { label: "β", latex: "\\beta " },
  { label: "γ", latex: "\\gamma " },
  { label: "δ", latex: "\\delta " },
  { label: "ε", latex: "\\varepsilon " },
  { label: "λ", latex: "\\lambda " },
  { label: "μ", latex: "\\mu " },
  { label: "ρ", latex: "\\rho " },
  { label: "σ", latex: "\\sigma " },
  { label: "τ", latex: "\\tau " },
  { label: "φ", latex: "\\varphi " },
  { label: "ψ", latex: "\\psi " },
  { label: "ω", latex: "\\omega " },
  { label: "Γ", latex: "\\Gamma " },
  { label: "Δ", latex: "\\Delta " },
  { label: "Θ", latex: "\\Theta " },
  { label: "Λ", latex: "\\Lambda " },
  { label: "Σ", latex: "\\Sigma " },
  { label: "Φ", latex: "\\Phi " },
  { label: "Ψ", latex: "\\Psi " },
  { label: "Ω", latex: "\\Omega " },
  { label: "π", latex: "\\pi " },
];

const OPERATOR_AND_SET_SYMBOLS = [
  { label: "×", latex: "\\times " },
  { label: "÷", latex: "\\div " },
  { label: "±", latex: "\\pm " },
  { label: "∓", latex: "\\mp " },
  { label: "·", latex: "\\cdot " },
  { label: "≤", latex: "\\le " },
  { label: "≥", latex: "\\ge " },
  { label: "≠", latex: "\\neq " },
  { label: "≈", latex: "\\approx " },
  { label: "≡", latex: "\\equiv " },
  { label: "∝", latex: "\\propto " },
  { label: "∈", latex: "\\in " },
  { label: "∉", latex: "\\notin " },
  { label: "⊂", latex: "\\subset " },
  { label: "⊆", latex: "\\subseteq " },
  { label: "∪", latex: "\\cup " },
  { label: "∩", latex: "\\cap " },
  { label: "∅", latex: "\\emptyset " },
  { label: "∀", latex: "\\forall " },
  { label: "∃", latex: "\\exists " },
  { label: "ℝ", latex: "\\mathbb{R} " },
  { label: "ℕ", latex: "\\mathbb{N} " },
  { label: "ℤ", latex: "\\mathbb{Z} " },
  { label: "ℚ", latex: "\\mathbb{Q} " },
  { label: "ℂ", latex: "\\mathbb{C} " },
];

const CALCULUS_SYMBOLS = [
  { label: "∫", latex: "\\int_{#0}^{#?} " },
  { label: "∬", latex: "\\iint_{#0} " },
  { label: "∮", latex: "\\oint_{#0} " },
  { label: "d/dx", latex: "\\frac{d}{dx} " },
  { label: "∂/∂x", latex: "\\frac{\\partial}{\\partial #0} " },
  { label: "∑", latex: "\\sum_{#0}^{#?} " },
  { label: "∏", latex: "\\prod_{#0}^{#?} " },
  { label: "lim", latex: "\\lim_{#0 \\to #?} " },
  { label: "∞", latex: "\\infty " },
  { label: "∇", latex: "\\nabla " },
  { label: "→", latex: "\\to " },
  { label: "↦", latex: "\\mapsto " },
  { label: "⇒", latex: "\\implies " },
  { label: "⇔", latex: "\\iff " },
];

export interface MathFieldChipHandle {
  focus: (position?: "start" | "end") => void;
  insertLatex: (template: string) => void;
  getCaretOrChipRect: () => DOMRect | null;
}

interface InlineMathChipProps {
  value: string;
  delimiter: "$$" | "$";
  isActive: boolean;
  autoFocusOnMount?: boolean;
  placeholder?: string;
  onFocusChip: () => void;
  onBlurChip?: () => void;
  onCursorMove?: () => void;
  onChangeLatex: (latex: string) => void;
  onMoveOut: (direction: "backward" | "forward") => void;
  onDeleteEmptyChip: () => void;
  onSubmit: () => void;
  onClose: () => void;
}

const InlineMathChip = forwardRef<MathFieldChipHandle, InlineMathChipProps>(
  (
    {
      value,
      delimiter,
      isActive,
      autoFocusOnMount = false,
      placeholder = "",
      onFocusChip,
      onBlurChip,
      onCursorMove,
      onChangeLatex,
      onMoveOut,
      onDeleteEmptyChip,
      onSubmit,
      onClose,
    },
    ref
  ) => {
    const wrapperRef = useRef<HTMLSpanElement | null>(null);
    const mfRef = useRef<MathfieldElement | null>(null);
    const lastEmittedRef = useRef<string | null>(null);

    const callbacksRef = useRef({
      onFocusChip,
      onBlurChip,
      onCursorMove,
      onChangeLatex,
      onMoveOut,
      onDeleteEmptyChip,
      onSubmit,
      onClose,
    });
    callbacksRef.current = {
      onFocusChip,
      onBlurChip,
      onCursorMove,
      onChangeLatex,
      onMoveOut,
      onDeleteEmptyChip,
      onSubmit,
      onClose,
    };

    const readSanitizedLatex = useCallback((mf: MathfieldElement): string => {
      const raw =
        mf.getValue("latex-without-placeholders") || mf.getValue("latex") || "";
      return sanitizeMathLatexForPrompt(raw);
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        focus: (position?: "start" | "end") => {
          const mf = mfRef.current;
          if (!mf) return;
          mf.focus();
          try {
            if (position === "start") {
              mf.executeCommand("moveToMathfieldStart");
            } else if (position === "end") {
              mf.executeCommand("moveToMathfieldEnd");
            }
          } catch {}
        },
        insertLatex: (template: string) => {
          const mf = mfRef.current;
          if (!mf) return;
          mf.focus();
          mf.insert(template, {
            insertionMode: "replaceSelection",
            selectionMode: "placeholder",
            focus: true,
          });
          const sanitized = readSanitizedLatex(mf);
          lastEmittedRef.current = sanitized;
          callbacksRef.current.onChangeLatex(sanitized);
          window.requestAnimationFrame(() => callbacksRef.current.onCursorMove?.());
        },
        getCaretOrChipRect: () => {
          const mf = mfRef.current;
          if (mf?.shadowRoot) {
            const caretEl = mf.shadowRoot.querySelector(
              ".ML__caret, .ML__text-caret, .ML__latex-caret"
            ) as HTMLElement | null;
            if (caretEl) {
              const rect = caretEl.getBoundingClientRect();
              if (rect.height > 0 && (rect.left > 0 || rect.top > 0)) {
                return rect;
              }
            }
          }
          return wrapperRef.current?.getBoundingClientRect() ?? null;
        },
      }),
      [readSanitizedLatex]
    );

    useEffect(() => {
      const mf = mfRef.current;
      if (!mf) return;

      mf.classList.add("uaw-mathfield");
      mf.classList.toggle("uaw-mathfield-display", delimiter === "$$");
      mf.placeholder = placeholder;
      mf.mathVirtualKeyboardPolicy = "manual";
      mf.smartFence = true;
      mf.smartSuperscript = true;
      mf.smartMode = true;
      mf.removeExtraneousParentheses = true;
      mf.inlineShortcuts = {
        ...(mf.inlineShortcuts || {}),
        ...ENHANCED_INLINE_SHORTCUTS,
      };

      if (value) {
        mf.setValue(value, { silenceNotifications: true });
        lastEmittedRef.current = value;
      }

      const handleInput = () => {
        const sanitized = readSanitizedLatex(mf);
        lastEmittedRef.current = sanitized;
        callbacksRef.current.onChangeLatex(sanitized);
        window.requestAnimationFrame(() => callbacksRef.current.onCursorMove?.());
      };

      const handleFocus = () => {
        callbacksRef.current.onFocusChip();
        window.requestAnimationFrame(() => callbacksRef.current.onCursorMove?.());
      };

      const handleBlur = () => {
        callbacksRef.current.onBlurChip?.();
      };

      const handleSelectionChange = () => {
        window.requestAnimationFrame(() => callbacksRef.current.onCursorMove?.());
      };

      const handleMoveOut = (e: Event) => {
        const dir = (
          e as CustomEvent<{
            direction?: "forward" | "backward" | "upward" | "downward";
          }>
        ).detail?.direction;
        if (dir === "forward" || dir === "backward") {
          e.preventDefault();
          callbacksRef.current.onMoveOut(dir);
        }
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          callbacksRef.current.onSubmit();
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          callbacksRef.current.onClose();
          return;
        }
        if (e.key === "Backspace") {
          const current = readSanitizedLatex(mf);
          if (!current) {
            e.preventDefault();
            e.stopPropagation();
            callbacksRef.current.onDeleteEmptyChip();
          }
        }
      };

      mf.addEventListener("input", handleInput);
      mf.addEventListener("focus", handleFocus);
      mf.addEventListener("blur", handleBlur);
      mf.addEventListener("selection-change", handleSelectionChange);
      mf.addEventListener("move-out", handleMoveOut);
      mf.addEventListener("keydown", handleKeyDown);

      let timer: number | undefined;
      if (autoFocusOnMount) {
        timer = window.setTimeout(() => {
          mf.focus();
          callbacksRef.current.onCursorMove?.();
        }, 20);
      }

      return () => {
        if (timer) window.clearTimeout(timer);
        mf.removeEventListener("input", handleInput);
        mf.removeEventListener("focus", handleFocus);
        mf.removeEventListener("blur", handleBlur);
        mf.removeEventListener("selection-change", handleSelectionChange);
        mf.removeEventListener("move-out", handleMoveOut);
        mf.removeEventListener("keydown", handleKeyDown);
      };
    }, [readSanitizedLatex]);

    useEffect(() => {
      const mf = mfRef.current;
      if (!mf) return;
      mf.classList.toggle("uaw-mathfield-display", delimiter === "$$");
    }, [delimiter]);

    useEffect(() => {
      const mf = mfRef.current;
      if (!mf) return;
      if (value === lastEmittedRef.current) return;
      const current = readSanitizedLatex(mf);
      if (current !== value) {
        mf.setValue(value || "", { silenceNotifications: true });
        lastEmittedRef.current = value;
      }
    }, [value, readSanitizedLatex]);

    const isDisplay = delimiter === "$$";
    const isEmpty = !value.trim();

    return (
      <span
        ref={wrapperRef}
        onClick={(e) => {
          e.stopPropagation();
          mfRef.current?.focus();
        }}
        className={cn(
          "relative group/mathchip transition-colors",
          isDisplay
            ? "block w-full my-1 rounded-lg border px-2 py-0.5 text-left"
            : "inline-flex items-center align-middle rounded-md border px-1.5 py-0 my-0.5 max-w-full",
          !isDisplay && isEmpty && "min-w-[3.25rem]",
          isActive
            ? "border-primary/45 bg-primary/[0.04]"
            : "border-border/40 bg-muted/15 hover:border-border/60 hover:bg-muted/25"
        )}
      >
        {isEmpty && (
          <span
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-y-0 left-2 flex items-center text-xs text-muted-foreground/50 italic font-serif"
          >
            math
          </span>
        )}
        <math-field
          ref={mfRef}
          className={cn("uaw-mathfield", isDisplay && "uaw-mathfield-display")}
          placeholder={placeholder}
          smart-fence="on"
          smart-superscript="on"
          smart-mode="on"
          math-virtual-keyboard-policy="manual"
        />
      </span>
    );
  }
);
InlineMathChip.displayName = "InlineMathChip";

interface InlineMathComposerProps {
  value: string;
  onChangeValue: (next: string) => void;
  onSubmit: () => void;
  onClose: () => void;
  isCentered: boolean;
  isMacMode?: boolean;
  showMacShortcutBar?: boolean;
  enterSendsMessage?: boolean;
  suppressFloatingBar?: boolean;
  placeholder?: string;
  onSlashOrMentionKeyDown?: (e: React.KeyboardEvent<HTMLElement>) => boolean;
  onPaste?: (e: React.ClipboardEvent<HTMLElement>) => void;
}

function makeSegmentId(counterRef: React.MutableRefObject<number>): string {
  counterRef.current += 1;
  return `mseg-${counterRef.current}`;
}

function normalizeUiSegments(
  rawSegments: PromptSegment[],
  defaultDelimiter: "$$" | "$",
  counterRef: React.MutableRefObject<number>
): PromptSegment[] {
  // Collapse adjacent text segments and drop non-empty invariants around math
  const merged: PromptSegment[] = [];
  for (const seg of rawSegments) {
    if (seg.type === "text") {
      const prev = merged[merged.length - 1];
      if (prev && prev.type === "text") {
        prev.text += seg.text;
      } else {
        merged.push({ ...seg });
      }
    } else {
      merged.push({ ...seg });
    }
  }

  // Ensure at least one math chip exists while the inline math composer is active
  if (!merged.some((s) => s.type === "math")) {
    const hasLeadingProse = merged.some((s) => s.type === "text" && s.text.length > 0);
    merged.push({
      id: makeSegmentId(counterRef),
      type: "math",
      latex: "",
      delimiter: hasLeadingProse ? "$" : defaultDelimiter,
    });
  }

  // Guarantee alternating [text, math, text, math, text] so users can seamlessly type before/after any chip
  const normalized: PromptSegment[] = [];
  for (let i = 0; i < merged.length; i++) {
    const seg = merged[i];
    if (seg.type === "math") {
      const prev = normalized[normalized.length - 1];
      if (!prev || prev.type !== "text") {
        normalized.push({
          id: makeSegmentId(counterRef),
          type: "text",
          text: "",
        });
      }
      normalized.push(seg);
      const next = merged[i + 1];
      if (!next || next.type !== "text") {
        normalized.push({
          id: makeSegmentId(counterRef),
          type: "text",
          text: "",
        });
      }
    } else {
      const prev = normalized[normalized.length - 1];
      if (prev && prev.type === "text") {
        prev.text += seg.text;
      } else {
        normalized.push(seg);
      }
    }
  }

  return normalized;
}

export const InlineMathComposer: React.FC<InlineMathComposerProps> = ({
  value,
  onChangeValue,
  onSubmit,
  onClose,
  isCentered,
  isMacMode = false,
  showMacShortcutBar = false,
  enterSendsMessage = true,
  suppressFloatingBar = false,
  placeholder = "Type message & math inline…",
  onSlashOrMentionKeyDown,
  onPaste,
}) => {
  const segIdCounterRef = useRef(0);
  const lastSerializedRef = useRef<string | null>(null);
  const composerRootRef = useRef<HTMLDivElement | null>(null);
  const floatingBarRef = useRef<HTMLDivElement | null>(null);
  const mathChipRefs = useRef<Record<string, MathFieldChipHandle | null>>({});
  const textInputRefs = useRef<
    Record<string, HTMLInputElement | HTMLTextAreaElement | null>
  >({});
  const templateInsertTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (templateInsertTimerRef.current) {
        window.clearTimeout(templateInsertTimerRef.current);
      }
    };
  }, []);

  const [preferredDelimiter] = useState<"$$" | "$">("$");
  const [segments, setSegments] = useState<PromptSegment[]>(() =>
    normalizeUiSegments(
      parsePromptMathSegments(value, () => makeSegmentId(segIdCounterRef)),
      "$",
      segIdCounterRef
    )
  );
  const [activeMathId, setActiveMathId] = useState<string | null>(() => {
    const firstMath = segments.find((s): s is PromptMathSegment => s.type === "math");
    return firstMath ? firstMath.id : null;
  });
  const [pendingFocusMathId, setPendingFocusMathId] = useState<string | null>(() => {
    const mathSegs = segments.filter((s): s is PromptMathSegment => s.type === "math");
    return mathSegs.length > 0 ? mathSegs[mathSegs.length - 1].id : null;
  });
  const [isMathFocused, setIsMathFocused] = useState<boolean>(true);
  const [symbolsMenuOpen, setSymbolsMenuOpen] = useState<boolean>(false);
  const [solveMenuOpen, setSolveMenuOpen] = useState<boolean>(false);
  const toolbarMenuOpen = symbolsMenuOpen || solveMenuOpen;
  const [cursorAnchor, setCursorAnchor] = useState<{ top: number; left: number } | null>(
    null
  );
  const [showRawTex, setShowRawTex] = useState(false);
  const [sympyLoading, setSympyLoading] = useState(false);
  const [sympyResult, setSympyResult] = useState<SymbolicMathResult | null>(null);
  const [autoDetectedLabel, setAutoDetectedLabel] = useState<string>("");

  // Sync external `value` changes (e.g. /clear, history nav, starter click, raw TeX edit)
  useEffect(() => {
    if (value === lastSerializedRef.current) return;
    const nextNormalized = normalizeUiSegments(
      parsePromptMathSegments(value, () => makeSegmentId(segIdCounterRef)),
      preferredDelimiter,
      segIdCounterRef
    );
    setSegments(nextNormalized);
    const lastMath = [...nextNormalized]
      .reverse()
      .find((s): s is PromptMathSegment => s.type === "math");
    setActiveMathId(lastMath ? lastMath.id : null);
    lastSerializedRef.current = value;
  }, [value, preferredDelimiter]);

  const commitSegments = useCallback(
    (nextSegments: PromptSegment[]) => {
      const normalized = normalizeUiSegments(
        nextSegments,
        preferredDelimiter,
        segIdCounterRef
      );
      setSegments(normalized);
      const serialized = serializePromptMathSegments(normalized);
      lastSerializedRef.current = serialized;
      onChangeValue(serialized);
      return normalized;
    },
    [onChangeValue, preferredDelimiter]
  );

  const activeMathSegment = useMemo(() => {
    const found = segments.find(
      (s): s is PromptMathSegment => s.type === "math" && s.id === activeMathId
    );
    if (found) return found;
    return segments.find((s): s is PromptMathSegment => s.type === "math") || null;
  }, [segments, activeMathId]);

  useEffect(() => {
    const tex = activeMathSegment?.latex?.trim() || "";
    if (!tex) {
      setAutoDetectedLabel("");
      return;
    }
    let cancelled = false;
    void import("@/lib/mathSolver")
      .then(({ analyzeMathProblem }) => {
        if (cancelled) return;
        const analysis = analyzeMathProblem(tex);
        setAutoDetectedLabel(analysis.valid ? analysis.suggestedActions[0]?.label || "" : "");
      })
      .catch(() => {
        if (!cancelled) setAutoDetectedLabel("");
      });
    return () => {
      cancelled = true;
    };
  }, [activeMathSegment?.latex, solveMenuOpen]);

  const updateFloatingBarPosition = useCallback(() => {
    const rootEl = composerRootRef.current;
    const targetId = activeMathSegment?.id;
    const chipHandle = targetId ? mathChipRefs.current[targetId] : null;
    if (!rootEl || !chipHandle) {
      setCursorAnchor(null);
      return;
    }
    const anchorRect = chipHandle.getCaretOrChipRect();
    if (!anchorRect) {
      setCursorAnchor(null);
      return;
    }
    const rootRect = rootEl.getBoundingClientRect();
    if (rootRect.width === 0) return;

    const barWidth = floatingBarRef.current?.offsetWidth || 280;
    const halfBar = barWidth / 2;
    const rawCenterX = anchorRect.left + anchorRect.width / 2 - rootRect.left;
    const clampedLeft = Math.max(
      halfBar + 8,
      Math.min(Math.max(halfBar + 8, rootRect.width - halfBar - 8), rawCenterX)
    );
    const barHeight = floatingBarRef.current?.offsetHeight || 30;
    const rawTop = anchorRect.top - rootRect.top - barHeight - 16;

    setCursorAnchor({ top: rawTop, left: clampedLeft });
  }, [activeMathSegment?.id]);

  useEffect(() => {
    updateFloatingBarPosition();
    const raf = window.requestAnimationFrame(() => updateFloatingBarPosition());
    const handleResize = () => updateFloatingBarPosition();
    window.addEventListener("resize", handleResize);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", handleResize);
    };
  }, [updateFloatingBarPosition, segments, isMathFocused, showRawTex]);

  const focusTextSegment = useCallback(
    (segId: string, caret: "start" | "end" = "end") => {
      setIsMathFocused(false);
      window.requestAnimationFrame(() => {
        const el = textInputRefs.current[segId];
        if (!el) return;
        el.focus();
        const pos = caret === "start" ? 0 : el.value.length;
        try {
          el.setSelectionRange(pos, pos);
        } catch {}
      });
    },
    []
  );

  const focusMathSegment = useCallback(
    (segId: string, position: "start" | "end" = "end") => {
      setActiveMathId(segId);
      setIsMathFocused(true);
      window.requestAnimationFrame(() => {
        mathChipRefs.current[segId]?.focus(position);
        window.requestAnimationFrame(() => updateFloatingBarPosition());
      });
    },
    [updateFloatingBarPosition]
  );

  const handleInsertTemplate = useCallback(
    (template: string) => {
      const targetId = activeMathSegment?.id;
      if (targetId && mathChipRefs.current[targetId]) {
        setActiveMathId(targetId);
        setIsMathFocused(true);
        mathChipRefs.current[targetId]?.insertLatex(template);
        return;
      }
      const newMathId = makeSegmentId(segIdCounterRef);
      const nextSegs: PromptSegment[] = [
        ...segments,
        {
          id: newMathId,
          type: "math",
          latex: "",
          delimiter: preferredDelimiter,
        },
      ];
      commitSegments(nextSegs);
      setActiveMathId(newMathId);
      setPendingFocusMathId(newMathId);
      setIsMathFocused(true);
      if (templateInsertTimerRef.current) {
        window.clearTimeout(templateInsertTimerRef.current);
      }
      templateInsertTimerRef.current = window.setTimeout(() => {
        templateInsertTimerRef.current = null;
        mathChipRefs.current[newMathId]?.insertLatex(template);
      }, 30);
    },
    [activeMathSegment, commitSegments, preferredDelimiter, segments]
  );

  const handleDeleteChipAt = useCallback(
    (mathIndex: number) => {
      const mathCount = segments.filter((s) => s.type === "math").length;
      if (mathCount <= 1) {
        const hasProse = segments.some(
          (s) => s.type === "text" && s.text.trim().length > 0
        );
        if (!hasProse) return;
        const proseOnly = segments
          .filter((s) => s.type === "text")
          .map((s) => (s as { text: string }).text)
          .join("")
          .trim();
        lastSerializedRef.current = proseOnly;
        onChangeValue(proseOnly);
        onClose();
        return;
      }

      const prevTextSeg = segments[mathIndex - 1];
      const targetFocusId = prevTextSeg?.type === "text" ? prevTextSeg.id : null;
      const nextSegs = segments.filter((_, i) => i !== mathIndex);
      const normalized = commitSegments(nextSegs);
      const remainingMath = normalized.find(
        (s): s is PromptMathSegment => s.type === "math"
      );
      setActiveMathId(remainingMath ? remainingMath.id : null);
      if (targetFocusId) {
        focusTextSegment(targetFocusId, "end");
      }
    },
    [commitSegments, focusTextSegment, onChangeValue, onClose, segments]
  );

  const handleCopyLatex = useCallback(() => {
    const tex = activeMathSegment?.latex || value;
    if (!tex.trim()) return;
    void copyToClipboard(tex).then((copied) => {
      if (copied) {
        toast.success("LaTeX copied");
      } else {
        toast.error("Unable to copy LaTeX");
      }
    });
  }, [activeMathSegment, value]);

  const handleClearAllMath = useCallback(() => {
    const proseOnly = segments
      .filter((s): s is { id: string; type: "text"; text: string } => s.type === "text")
      .map((s) => s.text)
      .join(" ")
      .replace(/[ \t]{2,}/g, " ")
      .trim();
    lastSerializedRef.current = proseOnly;
    onChangeValue(proseOnly);
    toast.success("Math cleared from prompt");
    if (proseOnly) {
      onClose();
    } else {
      const freshId = makeSegmentId(segIdCounterRef);
      setSegments([
        { id: makeSegmentId(segIdCounterRef), type: "text", text: "" },
        { id: freshId, type: "math", latex: "", delimiter: preferredDelimiter },
        { id: makeSegmentId(segIdCounterRef), type: "text", text: "" },
      ]);
      setActiveMathId(freshId);
      focusMathSegment(freshId, "end");
    }
  }, [focusMathSegment, onChangeValue, onClose, preferredDelimiter, segments]);

  const hasAnyMathLatex = segments.some(
    (s) => s.type === "math" && s.latex.trim().length > 0
  );
  const showFloatingBar =
    !showRawTex &&
    !suppressFloatingBar &&
    Boolean(activeMathSegment) &&
    (isMathFocused || toolbarMenuOpen);

  const handleEvaluateSympy = useCallback(
    async (operation: SymbolicMathOperation | "auto" | "expand") => {
      const targetTex = activeMathSegment?.latex?.trim();
      if (!targetTex) {
        toast.info("Enter an equation first to solve or evaluate.");
        return;
      }
      setSympyLoading(true);
      try {
        const { solveMathProblem } = await import("@/lib/mathSolver");
        const res = await solveMathProblem(targetTex, operation);
        setSympyResult({
          ok: res.ok,
          operation: res.action === "expand" ? "simplify" : res.action,
          latex: res.resultLatex,
          text: res.resultText,
          variable: res.analysis.primaryVariable || "x",
          normalizedExpr: res.analysis.normalizedAscii || targetTex,
          engine: res.engine === "error" ? "error" : "sympy",
          error: res.error,
        });
        if (!res.ok) {
          toast.error(res.error || "Check your expression syntax before solving.");
        }
      } catch (err: any) {
        toast.error(err?.message || "Math solver failed");
      } finally {
        setSympyLoading(false);
      }
    },
    [activeMathSegment]
  );

  const handlePlotInlineMath = useCallback(async () => {
    const targetTex = activeMathSegment?.latex?.trim();
    if (!targetTex) {
      toast.info("Enter a function or equation first to plot.");
      return;
    }
    try {
      const { analyzeMathProblem } = await import("@/lib/mathSolver");
      const analysis = analyzeMathProblem(targetTex);
      if (!analysis.valid || analysis.plottableExpressions.length === 0) {
        toast.error(analysis.validationError || "Expression cannot be plotted as a 2D curve.");
        return;
      }
      window.dispatchEvent(
        new CustomEvent("open-artifact", {
          detail: {
            code: JSON.stringify(
              {
                title: `Graph: ${analysis.normalizedAscii || targetTex}`,
                expressions: analysis.plottableExpressions.map((expr, i) => ({
                  id: `inline-${i}`,
                  expression: expr,
                  label: expr,
                  visible: true,
                })),
                engine: "plotter",
              },
              null,
              2
            ),
            language: "graph",
          },
        })
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to plot expression.");
    }
  }, [activeMathSegment]);

  const handleOpenInMathMode = useCallback(() => {
    const targetTex = activeMathSegment?.latex?.trim() || "";
    window.dispatchEvent(
      new CustomEvent("uaw-open-math-mode", {
        detail: { latex: targetTex },
      })
    );
  }, [activeMathSegment]);

  const applySympyOutput = useCallback(
    (mode: "replace" | "append") => {
      if (!sympyResult?.ok || !sympyResult.latex || !activeMathSegment) return;
      const nextTex =
        mode === "replace"
          ? sympyResult.latex
          : `${activeMathSegment.latex} = ${sympyResult.latex}`;
      const updated = segments.map((s) =>
        s.id === activeMathSegment.id && s.type === "math"
          ? { ...s, latex: nextTex }
          : s
      );
      commitSegments(updated);
      setSympyResult(null);
      focusMathSegment(activeMathSegment.id, "end");
    },
    [activeMathSegment, commitSegments, focusMathSegment, segments, sympyResult]
  );

  const sympyRenderedHtml = useMemo(() => {
    if (!sympyResult?.ok || !sympyResult.latex) return "";
    try {
      return katex.renderToString(sympyResult.latex, {
        throwOnError: false,
        displayMode: false,
        trust: false,
        maxExpand: 1000,
      });
    } catch {
      return "";
    }
  }, [sympyResult]);

  return (
    <div ref={composerRootRef} className="relative flex flex-col">
      {/* Floating Minimal Math Toolbar — hovers directly over active math cursor */}
      {showFloatingBar && (
        <div
          ref={floatingBarRef}
          style={
            cursorAnchor
              ? {
                  top: `${cursorAnchor.top}px`,
                  left: `${cursorAnchor.left}px`,
                  transform: "translateX(-50%)",
                }
              : {
                  top: "-40px",
                  left: "16px",
                }
          }
          onMouseDown={(e) => e.preventDefault()}
          className="absolute z-40 inline-flex items-center gap-0.5 whitespace-nowrap rounded-lg border border-border/50 bg-popover/95 backdrop-blur-md px-1.5 py-0.5 shadow-md font-sans select-none animate-in fade-in duration-100"
        >
          {CORE_QUICK_INSERTS.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleInsertTemplate(item.latex)}
              className="h-6 min-w-6 px-1.5 rounded-md hover:bg-muted/70 text-foreground/85 hover:text-foreground text-[13px] font-normal flex items-center justify-center cursor-pointer transition-colors"
              title={item.title}
            >
              {item.label}
            </button>
          ))}

          <div className="h-3.5 w-px bg-border/40 mx-0.5" />

          <DropdownMenu open={symbolsMenuOpen} onOpenChange={setSymbolsMenuOpen}>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  className="h-6 px-1.5 rounded-md hover:bg-muted/70 text-[11px] font-normal text-muted-foreground hover:text-foreground flex items-center gap-1 cursor-pointer transition-colors"
                  title="More math symbols, matrices & Greek letters"
                >
                  <Sparkles className="w-3 h-3 text-primary/80" />
                  <span>Symbols</span>
                  <ChevronDown className="w-2.5 h-2.5 opacity-60" />
                </button>
              }
            />
            <DropdownMenuContent
              align="start"
              className="p-3 w-[340px] max-w-[92vw] max-h-96 overflow-y-auto scrollbar-custom space-y-3 rounded-xl shadow-lg border border-border/40 bg-popover/95 backdrop-blur-md"
            >
              <div>
                <div className="text-[11px] font-medium text-muted-foreground mb-1.5">
                  Matrices, Cases &amp; Structures
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {MATRIX_AND_STRUCTURE_TEMPLATES.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleInsertTemplate(item.latex)}
                      className="h-7 px-1 rounded-md border border-transparent hover:border-border/40 hover:bg-muted/60 text-foreground/90 text-xs font-normal flex items-center justify-center cursor-pointer transition-colors"
                      title={item.title}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-border/20 pt-2">
                <div className="text-[11px] font-medium text-muted-foreground mb-1.5">
                  Calculus &amp; Logic
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {CALCULUS_SYMBOLS.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleInsertTemplate(item.latex)}
                      className="h-7 rounded-md border border-transparent hover:border-border/40 hover:bg-muted/60 text-foreground/90 text-xs font-normal flex items-center justify-center cursor-pointer transition-colors"
                      title={item.latex.trim()}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-border/20 pt-2">
                <div className="text-[11px] font-medium text-muted-foreground mb-1.5">
                  Greek Letters
                </div>
                <div className="grid grid-cols-8 gap-1">
                  {GREEK_SYMBOLS.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleInsertTemplate(item.latex)}
                      className="h-7 rounded-md border border-transparent hover:border-border/40 hover:bg-muted/60 text-foreground/90 text-[13px] font-normal flex items-center justify-center cursor-pointer transition-colors"
                      title={item.latex.trim()}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-border/20 pt-2">
                <div className="text-[11px] font-medium text-muted-foreground mb-1.5">
                  Operators, Relations &amp; Sets
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {OPERATOR_AND_SET_SYMBOLS.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleInsertTemplate(item.latex)}
                      className="h-7 rounded-md border border-transparent hover:border-border/40 hover:bg-muted/60 text-foreground/90 text-[13px] font-normal flex items-center justify-center cursor-pointer transition-colors"
                      title={item.latex.trim()}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu open={solveMenuOpen} onOpenChange={setSolveMenuOpen}>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  disabled={sympyLoading}
                  onMouseDown={(e) => e.preventDefault()}
                  className="h-6 px-1.5 rounded-md hover:bg-muted/70 text-[11px] font-normal text-muted-foreground hover:text-foreground flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                  title="Auto-detect and solve or open Math Workbench"
                >
                  {sympyLoading ? (
                    <Loader2 className="w-3 h-3 animate-spin text-primary" />
                  ) : (
                    <Calculator className="w-3 h-3 text-primary/80" />
                  )}
                  <span>Solve</span>
                  <ChevronDown className="w-2.5 h-2.5 opacity-60" />
                </button>
              }
            />
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                onClick={() => void handleEvaluateSympy("auto")}
                className="text-xs font-medium cursor-pointer gap-2"
              >
                <Sparkles className="w-3 h-3 text-primary shrink-0" />
                <span className="truncate">
                  {autoDetectedLabel
                    ? `Auto-Detect: ${autoDetectedLabel}`
                    : "Auto-Detect & Solve"}
                </span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {(
                [
                  { op: "simplify", label: "Simplify" },
                  { op: "solve", label: "Solve for x" },
                  { op: "factor", label: "Factor" },
                  { op: "diff", label: "Derivative d/dx" },
                  { op: "integrate", label: "Integral ∫ dx" },
                  { op: "eval", label: "Numeric Evaluate" },
                ] as const
              ).map((item) => (
                <DropdownMenuItem
                  key={item.op}
                  onClick={() => void handleEvaluateSympy(item.op)}
                  className="text-xs cursor-pointer"
                >
                  {item.label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => void handlePlotInlineMath()}
                className="text-xs cursor-pointer gap-2"
              >
                <LineChart className="w-3 h-3 text-primary" />
                <span>Plot on Graph</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleOpenInMathMode}
                className="text-xs cursor-pointer gap-2"
              >
                <GraduationCap className="w-3 h-3 text-primary" />
                <span>Open in Math Mode</span>
              </DropdownMenuItem>
              {hasAnyMathLatex && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={handleCopyLatex}
                    className="text-xs cursor-pointer gap-2"
                  >
                    <Copy className="w-3 h-3 text-muted-foreground" />
                    <span>Copy LaTeX</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={handleClearAllMath}
                    className="text-xs cursor-pointer gap-2 text-destructive focus:text-destructive"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear math</span>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShowRawTex(true)}
            className="h-6 px-1.5 rounded-md hover:bg-muted/70 text-[11px] font-mono font-normal text-muted-foreground hover:text-foreground flex items-center gap-1 cursor-pointer transition-colors"
            title="View raw LaTeX / Markdown source"
          >
            <Code2 className="w-3 h-3" />
            <span>TeX</span>
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClose}
            className="h-6 w-6 rounded-md hover:bg-muted/70 text-muted-foreground hover:text-foreground flex items-center justify-center cursor-pointer transition-colors"
            title="Exit inline math mode (Esc)"
            aria-label="Exit inline math mode"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Unified Primary Typing Surface — prose + rendered math inline together */}
      {showRawTex ? (
        <div className="relative">
          <div className="absolute top-2 right-2.5 z-10 inline-flex items-center gap-1 rounded-md border border-border/40 bg-popover/90 px-1.5 py-0.5">
            <button
              type="button"
              onClick={() => setShowRawTex(false)}
              className="text-[11px] font-normal text-primary hover:underline px-1 cursor-pointer"
            >
              Visual Math
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
              title="Exit math mode"
              aria-label="Exit math mode"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <Textarea
            value={value}
            onPaste={onPaste}
            onChange={(e) => {
              lastSerializedRef.current = null;
              onChangeValue(e.target.value);
            }}
            onKeyDown={(e) => {
              if (onSlashOrMentionKeyDown?.(e)) return;
              if (e.key === "Enter" && !e.shiftKey && (enterSendsMessage || e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                onSubmit();
              }
            }}
            spellCheck={false}
            placeholder="Raw LaTeX + Markdown source (e.g. Solve $x^2 + 1 = 0$)..."
            className={cn(
              "w-full bg-transparent border-0 ring-0 focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0 outline-none resize-none text-[14px] md:text-[15px] font-mono placeholder:text-muted-foreground/45 scrollbar-custom shadow-none px-4 pt-3.5 pb-2 pr-28",
              isCentered ? "min-h-[104px]" : "min-h-[68px]"
            )}
          />
        </div>
      ) : (
        <div
          onClick={() => {
            if (!value.trim() && activeMathSegment) {
              focusMathSegment(activeMathSegment.id, "end");
              return;
            }
            const lastText = [...segments]
              .reverse()
              .find((s) => s.type === "text");
            if (lastText) {
              focusTextSegment(lastText.id, "end");
            }
          }}
          className={cn(
            "w-full px-4 pt-3.5 pb-2 flex flex-wrap items-center content-start gap-x-0.5 gap-y-1 cursor-text transition-colors",
            isCentered ? "min-h-[104px]" : "min-h-[68px]"
          )}
        >
          {segments.map((seg, idx) => {
            if (seg.type === "math") {
              return (
                <InlineMathChip
                  key={seg.id}
                  ref={(handle) => {
                    mathChipRefs.current[seg.id] = handle;
                  }}
                  value={seg.latex}
                  delimiter={seg.delimiter}
                  isActive={isMathFocused && activeMathSegment?.id === seg.id}
                  autoFocusOnMount={pendingFocusMathId === seg.id}
                  placeholder=""
                  onFocusChip={() => {
                    setActiveMathId(seg.id);
                    setIsMathFocused(true);
                    setPendingFocusMathId(null);
                  }}
                  onBlurChip={() => {
                    window.requestAnimationFrame(() => {
                      const activeEl = document.activeElement;
                      const insideComposer =
                        activeEl && composerRootRef.current?.contains(activeEl);
                      if (
                        activeEl?.tagName === "MATH-FIELD" &&
                        insideComposer
                      ) {
                        return;
                      }
                      if (!toolbarMenuOpen) {
                        setIsMathFocused(false);
                      }
                    });
                  }}
                  onCursorMove={updateFloatingBarPosition}
                  onChangeLatex={(nextLatex) => {
                    const updated = segments.map((s) =>
                      s.id === seg.id && s.type === "math"
                        ? { ...s, latex: nextLatex }
                        : s
                    );
                    commitSegments(updated);
                  }}
                  onMoveOut={(dir) => {
                    if (dir === "forward") {
                      const nextSeg = segments[idx + 1];
                      if (nextSeg && nextSeg.type === "text") {
                        focusTextSegment(nextSeg.id, "start");
                      }
                    } else {
                      const prevSeg = segments[idx - 1];
                      if (prevSeg && prevSeg.type === "text") {
                        focusTextSegment(prevSeg.id, "end");
                      }
                    }
                  }}
                  onDeleteEmptyChip={() => handleDeleteChipAt(idx)}
                  onSubmit={onSubmit}
                  onClose={onClose}
                />
              );
            }

            const isTrailing = idx === segments.length - 1;
            const isMultilineOrLong =
              seg.text.includes("\n") || seg.text.length > 56;
            const prevSeg = segments[idx - 1];
            const nextSeg = segments[idx + 1];
            const trailingHint =
              isTrailing && (hasAnyMathLatex || value.trim().length > 0)
                ? "Add text or $ for math…"
                : isTrailing && !hasAnyMathLatex && !value.trim()
                ? ""
                : "";

            const handleTextChange = (
              nextVal: string,
              caretPos: number | null
            ) => {
              // Typing an unescaped '$' splits the text run and inserts a live inline math chip right at the cursor
              if (
                caretPos !== null &&
                caretPos > 0 &&
                nextVal.length === seg.text.length + 1 &&
                nextVal[caretPos - 1] === "$" &&
                nextVal[caretPos - 2] !== "\\"
              ) {
                const beforeText = nextVal.slice(0, caretPos - 1);
                const afterText = nextVal.slice(caretPos);
                const newMathId = makeSegmentId(segIdCounterRef);
                const replacement: PromptSegment[] = [
                  { id: makeSegmentId(segIdCounterRef), type: "text", text: beforeText },
                  { id: newMathId, type: "math", latex: "", delimiter: "$" },
                  { id: makeSegmentId(segIdCounterRef), type: "text", text: afterText },
                ];
                const nextSegs = [
                  ...segments.slice(0, idx),
                  ...replacement,
                  ...segments.slice(idx + 1),
                ];
                commitSegments(nextSegs);
                setActiveMathId(newMathId);
                setPendingFocusMathId(newMathId);
                focusMathSegment(newMathId, "end");
                return;
              }

              // If pasted/inserted text contains full $...$ or $$...$$ equations, parse directly into live math chips
              if (nextVal.includes("$") && Math.abs(nextVal.length - seg.text.length) > 1) {
                const parsedInserted = parsePromptMathSegments(nextVal, () =>
                  makeSegmentId(segIdCounterRef)
                );
                if (parsedInserted.some((s) => s.type === "math")) {
                  const nextSegs = [
                    ...segments.slice(0, idx),
                    ...parsedInserted,
                    ...segments.slice(idx + 1),
                  ];
                  const normalized = commitSegments(nextSegs);
                  const lastText = [...normalized].reverse().find((s) => s.type === "text");
                  if (lastText) {
                    focusTextSegment(lastText.id, "end");
                  }
                  return;
                }
              }

              const updated = segments.map((s) =>
                s.id === seg.id && s.type === "text"
                  ? { ...s, text: nextVal }
                  : s
              );
              commitSegments(updated);
            };

            const handleTextKeyDown = (
              e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>
            ) => {
              if (onSlashOrMentionKeyDown?.(e)) return;

              const el = e.currentTarget;
              const start = el.selectionStart ?? 0;
              const end = el.selectionEnd ?? 0;

              if (
                e.key === "ArrowLeft" &&
                start === 0 &&
                end === 0 &&
                prevSeg?.type === "math"
              ) {
                e.preventDefault();
                focusMathSegment(prevSeg.id, "end");
                return;
              }

              if (
                e.key === "Backspace" &&
                start === 0 &&
                end === 0 &&
                prevSeg?.type === "math"
              ) {
                e.preventDefault();
                focusMathSegment(prevSeg.id, "end");
                return;
              }

              if (
                e.key === "ArrowRight" &&
                start === el.value.length &&
                end === el.value.length &&
                nextSeg?.type === "math"
              ) {
                e.preventDefault();
                focusMathSegment(nextSeg.id, "start");
                return;
              }

              if (e.key === "Enter") {
                if (e.shiftKey) {
                  // Promote inline input to multiline cleanly on Shift+Enter
                  if (el instanceof HTMLInputElement) {
                    e.preventDefault();
                    const nextVal =
                      seg.text.slice(0, start) + "\n" + seg.text.slice(end);
                    const updated = segments.map((s) =>
                      s.id === seg.id && s.type === "text"
                        ? { ...s, text: nextVal }
                        : s
                    );
                    commitSegments(updated);
                    window.requestAnimationFrame(() => {
                      const nextEl = textInputRefs.current[seg.id];
                      if (nextEl) {
                        nextEl.focus();
                        try {
                          nextEl.setSelectionRange(start + 1, start + 1);
                        } catch {}
                      }
                    });
                  }
                  return;
                }
                if (e.metaKey || e.ctrlKey || enterSendsMessage) {
                  e.preventDefault();
                  onSubmit();
                }
              }

              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            };

            if (isMultilineOrLong) {
              const lineCount = Math.max(1, seg.text.split("\n").length);
              return (
                <textarea
                  key={seg.id}
                  ref={(el) => {
                    textInputRefs.current[seg.id] = el;
                  }}
                  rows={lineCount}
                  spellCheck={false}
                  data-gramm="false"
                  data-gramm_editor="false"
                  data-enable-grammarly="false"
                  value={seg.text}
                  onPaste={onPaste}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    handleTextChange(e.target.value, e.target.selectionStart)
                  }
                  onKeyDown={handleTextKeyDown}
                  placeholder={trailingHint || placeholder}
                  className="basis-full w-full bg-transparent border-0 outline-none resize-none text-[14px] md:text-[15px] leading-relaxed text-foreground placeholder:text-muted-foreground/40 py-0.5 focus-visible:ring-0"
                />
              );
            }

            return (
              <div
                key={seg.id}
                onClick={(e) => {
                  e.stopPropagation();
                  textInputRefs.current[seg.id]?.focus();
                }}
                className={cn(
                  "inline-grid items-center max-w-full",
                  isTrailing ? "flex-1 min-w-[72px]" : "min-w-[1px]"
                )}
              >
                <span
                  aria-hidden="true"
                  className="col-start-1 row-start-1 invisible whitespace-pre text-[14px] md:text-[15px] py-0.5 pointer-events-none"
                >
                  {seg.text || trailingHint || "\u200b"}
                </span>
                <input
                  ref={(el) => {
                    textInputRefs.current[seg.id] = el;
                  }}
                  type="text"
                  size={1}
                  spellCheck={false}
                  data-gramm="false"
                  data-gramm_editor="false"
                  data-enable-grammarly="false"
                  aria-label={isTrailing ? "Message prompt continuation" : "Message prompt text"}
                  value={seg.text}
                  onPaste={onPaste}
                  onChange={(e) =>
                    handleTextChange(e.target.value, e.target.selectionStart)
                  }
                  onKeyDown={handleTextKeyDown}
                  placeholder={trailingHint}
                  className="col-start-1 row-start-1 w-full min-w-0 bg-transparent border-0 outline-none text-[14px] md:text-[15px] leading-relaxed text-foreground placeholder:text-muted-foreground/35 py-0.5 focus-visible:ring-0"
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Inline SymPy Symbolic Output Strip & Optional Mac Shortcut Reference */}
      {(sympyResult || (isMacMode && showMacShortcutBar)) && (
        <div className="mx-3 mb-1.5 space-y-1 select-none">
          {sympyResult && (
            <div className="px-2.5 py-1.5 rounded-lg border border-border/40 bg-background/80 flex items-center justify-between gap-2 text-xs">
              {sympyResult.ok ? (
                <>
                  <div className="flex items-center gap-2 min-w-0 overflow-x-auto scrollbar-custom">
                    <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                      {sympyResult.operation}:
                    </span>
                    {sympyRenderedHtml ? (
                      <span
                        className="text-foreground text-xs"
                        dangerouslySetInnerHTML={{ __html: sympyRenderedHtml }}
                      />
                    ) : (
                      <code className="font-mono text-xs text-foreground truncate">
                        {sympyResult.text || sympyResult.latex}
                      </code>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => applySympyOutput("append")}
                      className="px-2 py-0.5 text-[11px] font-normal rounded border border-border/50 bg-muted/40 hover:bg-muted text-foreground cursor-pointer"
                    >
                      = Append
                    </button>
                    <button
                      type="button"
                      onClick={() => applySympyOutput("replace")}
                      className="px-2 py-0.5 text-[11px] font-medium rounded border border-primary/30 bg-primary/10 hover:bg-primary/20 text-primary cursor-pointer"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenInMathMode}
                      title="Open step-by-step Math Workbench"
                      className="px-2 py-0.5 text-[11px] font-normal rounded border border-border/50 bg-muted/40 hover:bg-muted text-foreground cursor-pointer"
                    >
                      Steps
                    </button>
                    <button
                      type="button"
                      onClick={() => setSympyResult(null)}
                      className="p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                      title="Dismiss math result"
                      aria-label="Dismiss SymPy result"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <span className="text-[11px] text-destructive truncate">
                    {sympyResult.error || "Unable to evaluate expression"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSympyResult(null)}
                    className="p-0.5 text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                    title="Dismiss math notice"
                    aria-label="Dismiss math notice"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          )}

          {isMacMode && showMacShortcutBar && (
            <div className="px-2 py-1 rounded-md bg-primary/[0.04] border border-primary/15 text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="font-medium text-primary">Mac Shortcuts:</span>
              <span>⌥P <span className="text-foreground">π</span></span>
              <span>⌥&lt; <span className="text-foreground">≤</span></span>
              <span>⌥&gt; <span className="text-foreground">≥</span></span>
              <span>⌥= <span className="text-foreground">≠</span></span>
              <span>⌥/ <span className="text-foreground">÷</span></span>
              <span>⌥V <span className="text-foreground">√</span></span>
              <span>⌥B <span className="text-foreground">∫</span></span>
              <span>⌥W <span className="text-foreground">∑</span></span>
              <span>⌥5 <span className="text-foreground">∞</span></span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface EquationEditorProps {
  value: string;
  onChangeLatex: (latex: string) => void;
  delimiterMode?: "$$" | "$";
  onChangeDelimiterMode?: (mode: "$$" | "$") => void;
  onSubmitMath?: () => void;
  onClearMath?: () => void;
  onClose: () => void;
  isMacMode?: boolean;
  showMacShortcutBar?: boolean;
}

/** Backwards-compatible standalone EquationEditor wrapper built on InlineMathChip */
export const EquationEditor: React.FC<EquationEditorProps> = ({
  value,
  onChangeLatex,
  delimiterMode = "$$",
  onSubmitMath,
  onClearMath,
  onClose,
}) => {
  return (
    <InlineMathChip
      value={value}
      delimiter={delimiterMode}
      isActive={true}
      autoFocusOnMount={true}
      onFocusChip={() => {}}
      onChangeLatex={onChangeLatex}
      onMoveOut={() => {}}
      onDeleteEmptyChip={() => onClearMath?.()}
      onSubmit={() => onSubmitMath?.()}
      onClose={onClose}
    />
  );
};
