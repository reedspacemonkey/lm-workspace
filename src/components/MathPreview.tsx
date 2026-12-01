import { useState, useEffect, useRef } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { Eye, Code } from "lucide-react";

interface MathPreviewProps {
  math: string;
  className?: string;
  showToggle?: boolean;
}

export const MathPreview = ({ math, className, showToggle = true }: MathPreviewProps) => {
  const [showRaw, setShowRaw] = useState(false);
  const [hasError, setHasError] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    if (!showRaw) {
      try {
        let cleanMath = (math || "")
          .replace(/\\begin{equation}/g, "")
          .replace(/\\end{equation}/g, "")
          .replace(/\\begin{align}/g, "")
          .replace(/\\end{align}/g, "")
          .replace(/\$\$/g, "")
          .trim();

        if (!cleanMath) {
          const emptyEl = document.createElement("span");
          emptyEl.className = "opacity-40 italic text-xs";
          emptyEl.textContent = "Empty equation preview";
          containerRef.current.replaceChildren(emptyEl);
          setHasError(false);
          return;
        }

        const rendered = katex.renderToString(cleanMath, {
          displayMode: true,
          throwOnError: false,
          trust: false,
          maxExpand: 1000,
        });
        containerRef.current.innerHTML = rendered;
        setHasError(false);
      } catch (err) {
        console.warn("KaTeX preview render warning:", err);
        setHasError(true);
        const setSafeFallback = () => {
          if (!containerRef.current) return;
          const fallbackEl = document.createElement("span");
          fallbackEl.className = "opacity-50 text-xs font-mono";
          fallbackEl.textContent = `$$${math || " "}$$`;
          containerRef.current.replaceChildren(fallbackEl);
        };
        const MathJax = (window as any).MathJax;
        if (MathJax && MathJax.typesetPromise) {
          containerRef.current.textContent = `$$${math || " "}$$`;
          MathJax.typesetPromise([containerRef.current]).catch(() => {
            setSafeFallback();
          });
        } else {
          setSafeFallback();
        }
      }
    }
  }, [math, showRaw]);

  return (
    <div className={`relative group/math flex flex-col items-center justify-center w-full min-w-0 tex2jax_ignore ${className || ""}`}>
      {showRaw || hasError ? (
        <div className="w-full p-2.5 bg-muted/35 dark:bg-zinc-900/40 border border-border/40 rounded-lg text-left overflow-x-auto">
          <pre className="font-mono text-xs text-muted-foreground select-all whitespace-pre-wrap">
            {math}
          </pre>
          {hasError && (
            <span className="text-[11px] text-amber-600 dark:text-amber-400 mt-1 block font-sans">
              Displaying raw LaTeX syntax (preview fallback)
            </span>
          )}
        </div>
      ) : (
        <div 
          ref={containerRef} 
          className="w-full overflow-x-auto text-foreground py-2 flex justify-center text-center select-all scrollbar-none"
        />
      )}

      {showToggle && math.trim() && !hasError && (
        <button
          type="button"
          onClick={() => setShowRaw((prev) => !prev)}
          className="absolute -top-3 -right-2 h-6 px-1.5 py-0.5 text-[11px] rounded-md opacity-0 group-hover/math:opacity-100 focus:opacity-100 transition-opacity bg-background hover:bg-muted border border-border/40 text-muted-foreground hover:text-foreground flex items-center gap-1 shadow-xs shrink-0 select-none cursor-pointer"
        >
          {showRaw ? (
            <>
              <Eye className="w-3 h-3" />
              <span>Show Math</span>
            </>
          ) : (
            <>
              <Code className="w-3 h-3" />
              <span>Show LaTeX</span>
            </>
          )}
        </button>
      )}
    </div>
  );
};
