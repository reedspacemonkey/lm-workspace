import { useState, lazy, Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Wand2, Loader2, Download, Printer, Lock, Unlock } from "lucide-react";
import { FastMarkdownView } from "./FastMarkdownView";
import { printHtmlDocument } from "@/lib/printFrame";

const MarkdownBlockEditor = lazy(() =>
  import("./MarkdownBlockEditor").then((m) => ({ default: m.MarkdownBlockEditor }))
);

interface DraftEditorProps {
  content: string;
  onChange: (content: string) => void;
  onGenerate: () => void;
  isGenerating: boolean;
}

export const DraftEditor = ({ content, onChange, onGenerate, isGenerating }: DraftEditorProps) => {
  const [isDirectEditing, setIsDirectEditing] = useState(false);

  const handleDownload = () => {
    const dataStr = "data:text/markdown;charset=utf-8," + encodeURIComponent(content);
    const a = document.createElement('a');
    a.href = dataStr;
    a.download = `draft-${new Date().toISOString().split('T')[0]}.md`;
    a.click();
  };

  const handlePrint = () => {
    const escapedContent = content
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    printHtmlDocument(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Print Draft</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; line-height: 1.6; padding: 2rem; max-width: 800px; margin: 0 auto; color: #18181b; }
            pre { background: #f4f4f5; padding: 1rem; border-radius: 8px; overflow-x: auto; white-space: pre-wrap; font-family: inherit; }
            @media print {
              body { padding: 0; }
              @page { margin: 2cm; }
            }
          </style>
        </head>
        <body>
          <pre style="background: none; border: none; padding: 0;">${escapedContent}</pre>
        </body>
      </html>
    `);
  };

  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;
  const charCount = content.length;

  return (
    <div className="flex flex-col h-full space-y-3 pb-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-border/50 pb-2 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-muted-foreground font-sans truncate">
            Draft Reader
          </span>
          <span
            className={`text-[11px] font-sans font-medium flex items-center gap-1 shrink-0 ${
              isDirectEditing ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            <span aria-hidden="true" className="text-muted-foreground/50">·</span>
            {isDirectEditing ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
            <span>{isDirectEditing ? "Editing" : "Locked"}</span>
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto pb-1 sm:pb-0">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setIsDirectEditing((prev) => !prev)}
            className={`w-7 h-7 hover:bg-muted ${isDirectEditing ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground hover:text-foreground"}`}
            title={isDirectEditing ? "Lock Draft Editor" : "Authorize Draft Changes"}
            aria-label={isDirectEditing ? "Lock Draft Editor" : "Authorize Draft Changes"}
          >
            {isDirectEditing ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleDownload}
            className="w-7 h-7 text-muted-foreground hover:text-foreground"
            title="Download Markdown"
            aria-label="Download Draft Markdown"
          >
            <Download className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handlePrint}
            className="w-7 h-7 text-muted-foreground hover:text-foreground"
            title="Print"
            aria-label="Print Draft"
          >
            <Printer className="w-3.5 h-3.5" />
          </Button>
          <div className="w-[1px] h-4 bg-border/60 mx-1 shrink-0" />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onGenerate}
            disabled={isGenerating}
            className="text-[11px] sm:text-xs h-7 px-2 shrink-0"
          >
            {isGenerating ? <Loader2 className="w-3 h-3 mr-1.5 animate-spin" /> : <Wand2 className="w-3 h-3 mr-1.5 text-primary" />}
            Auto-Refactor
          </Button>
        </div>
      </div>
      <div className="flex-1 h-full min-h-0 overflow-y-auto bg-background">
        {isDirectEditing ? (
          <Suspense fallback={<div className="p-4 text-xs text-muted-foreground">Loading rich editor...</div>}>
            <MarkdownBlockEditor
              content={content}
              onChange={onChange}
              isEditing={true}
              className="prose-slate dark:prose-invert"
            />
          </Suspense>
        ) : (
          <div className="p-4">
            <FastMarkdownView
              content={content}
              onChange={onChange}
              className="prose-slate dark:prose-invert"
            />
          </div>
        )}
      </div>
      <div className="text-[11px] font-mono tabular-nums text-muted-foreground flex items-center justify-end px-1 gap-2 py-1 border-t border-border/40 shrink-0">
        <span>{wordCount} words</span>
        <span aria-hidden="true">·</span>
        <span>{charCount} chars</span>
      </div>
    </div>
  );
};
