/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  FileText,
  Replace,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  findTextMatchRanges,
  replaceAllTextMatches,
} from "@/lib/workspaceArchive";
import { toast } from "sonner";

export interface PlainTextAttachmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialName: string;
  initialText: string;
  onSave: (nextText: string, nextName: string) => void;
  onInsertInline: (text: string) => void;
}

export const PlainTextAttachmentDialog: React.FC<PlainTextAttachmentDialogProps> = memo(
  ({ open, onOpenChange, initialName, initialText, onSave, onInsertInline }) => {
    const [name, setName] = useState(initialName);
    const [text, setText] = useState(initialText);
    const [showFindReplace, setShowFindReplace] = useState(false);
    const [findQuery, setFindQuery] = useState("");
    const [replaceValue, setReplaceValue] = useState("");
    const [caseSensitive, setCaseSensitive] = useState(false);
    const [activeMatchIdx, setActiveMatchIdx] = useState(0);
    const editorRef = useRef<HTMLTextAreaElement | null>(null);
    const replaceFocusTimerRef = useRef<number | null>(null);

    useEffect(() => {
      return () => {
        if (replaceFocusTimerRef.current !== null) {
          window.clearTimeout(replaceFocusTimerRef.current);
        }
      };
    }, []);

    useEffect(() => {
      if (open) {
        setName(initialName);
        setText(initialText);
        setFindQuery("");
        setReplaceValue("");
        setActiveMatchIdx(0);
      }
    }, [open, initialName, initialText]);

    const matches = useMemo(
      () => findTextMatchRanges(text, findQuery, caseSensitive),
      [text, findQuery, caseSensitive]
    );

    const boundedMatchIdx = matches.length > 0 ? activeMatchIdx % matches.length : 0;

    useEffect(() => {
      setActiveMatchIdx(0);
    }, [findQuery, caseSensitive]);

    const stats = useMemo(() => {
      const chars = text.length;
      const lines = text ? text.split(/\r\n|\r|\n/).length : 0;
      const tokens = Math.ceil(chars / 4);
      return { chars, lines, tokens };
    }, [text]);

    const selectMatchInEditor = useCallback((range: { start: number; end: number }) => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(range.start, range.end);
    }, []);

    const handleStepMatch = useCallback(
      (delta: number) => {
        if (matches.length === 0) return;
        const nextIdx = (boundedMatchIdx + delta + matches.length) % matches.length;
        setActiveMatchIdx(nextIdx);
        selectMatchInEditor(matches[nextIdx]);
      },
      [boundedMatchIdx, matches, selectMatchInEditor]
    );

    const handleReplaceCurrent = useCallback(() => {
      if (matches.length === 0) return;
      const target = matches[boundedMatchIdx] || matches[0];
      const nextText =
        text.slice(0, target.start) + replaceValue + text.slice(target.end);
      setText(nextText);
      if (replaceFocusTimerRef.current !== null) {
        window.clearTimeout(replaceFocusTimerRef.current);
      }
      replaceFocusTimerRef.current = window.setTimeout(() => {
        replaceFocusTimerRef.current = null;
        const el = editorRef.current;
        if (el) {
          el.focus();
          const pos = target.start + replaceValue.length;
          el.setSelectionRange(pos, pos);
        }
      }, 10);
    }, [boundedMatchIdx, matches, replaceValue, text]);

    const handleReplaceAll = useCallback(() => {
      const result = replaceAllTextMatches(text, findQuery, replaceValue, caseSensitive);
      if (result.count === 0) {
        toast.info("No matching occurrences found.");
        return;
      }
      setText(result.text);
      setActiveMatchIdx(0);
      toast.success(`Replaced ${result.count} occurrence${result.count === 1 ? "" : "s"}.`);
    }, [caseSensitive, findQuery, replaceValue, text]);

    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[680px] p-0 gap-0 overflow-hidden bg-background border border-border/80 rounded-xl shadow-lg">
          <DialogHeader className="px-4 py-3 border-b border-border/50 bg-muted/20 space-y-1">
            <div className="flex items-center justify-between gap-2 pr-7">
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <FileText className="w-4 h-4 text-primary shrink-0" />
                <DialogTitle className="sr-only">Edit Text Attachment</DialogTitle>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  aria-label="Attachment filename"
                  className="h-7 px-2 text-xs font-medium bg-transparent border-transparent hover:border-border/50 focus-visible:bg-background focus-visible:border-primary/50 focus-visible:ring-0 rounded-md"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                  {stats.lines} lines · {stats.chars.toLocaleString()} chars · ~{stats.tokens.toLocaleString()} tok
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant={showFindReplace ? "secondary" : "outline"}
                  onClick={() => setShowFindReplace((prev) => !prev)}
                  className="h-7 px-2 text-[11px] gap-1 shrink-0 cursor-pointer"
                >
                  <Search className="w-3 h-3" />
                  <span>Find &amp; Replace</span>
                </Button>
              </div>
            </div>
            <DialogDescription className="sr-only">
              Inspect, edit, find and replace, or insert pasted text inline into your prompt.
            </DialogDescription>
          </DialogHeader>

          {showFindReplace && (
            <div className="px-4 py-2.5 border-b border-border/40 bg-muted/15 flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <Input
                  value={findQuery}
                  onChange={(e) => setFindQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleStepMatch(e.shiftKey ? -1 : 1);
                    }
                  }}
                  placeholder="Find..."
                  className="h-7 text-xs font-mono bg-background border-border/50 focus-visible:ring-0 focus-visible:border-primary/50"
                />
                <button
                  type="button"
                  onClick={() => setCaseSensitive((prev) => !prev)}
                  className={cn(
                    "h-7 px-2 rounded-md border text-[11px] font-mono shrink-0 cursor-pointer transition-colors",
                    caseSensitive
                      ? "bg-primary/15 border-primary/40 text-primary"
                      : "bg-background border-border/50 text-muted-foreground hover:text-foreground"
                  )}
                  title="Match case"
                >
                  Aa
                </button>
                <span className="text-[11px] font-mono tabular-nums text-muted-foreground whitespace-nowrap min-w-[3.25rem] text-center">
                  {findQuery
                    ? matches.length > 0
                      ? `${boundedMatchIdx + 1}/${matches.length}`
                      : "0/0"
                    : "—"}
                </span>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={matches.length === 0}
                  onClick={() => handleStepMatch(-1)}
                  className="h-7 w-7 shrink-0 cursor-pointer"
                  title="Previous match"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={matches.length === 0}
                  onClick={() => handleStepMatch(1)}
                  className="h-7 w-7 shrink-0 cursor-pointer"
                  title="Next match"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </Button>
              </div>

              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <Input
                  value={replaceValue}
                  onChange={(e) => setReplaceValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleReplaceCurrent();
                    }
                  }}
                  placeholder="Replace with..."
                  className="h-7 text-xs font-mono bg-background border-border/50 focus-visible:ring-0 focus-visible:border-primary/50"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={matches.length === 0}
                  onClick={handleReplaceCurrent}
                  className="h-7 px-2 text-[11px] shrink-0 cursor-pointer gap-1"
                >
                  <Replace className="w-3 h-3" />
                  Replace
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={matches.length === 0}
                  onClick={handleReplaceAll}
                  className="h-7 px-2 text-[11px] shrink-0 cursor-pointer"
                >
                  All
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={() => setShowFindReplace(false)}
                  className="h-7 w-7 shrink-0 cursor-pointer text-muted-foreground"
                  title="Close find & replace"
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          )}

          <div className="p-4">
            <Textarea
              ref={editorRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
                  e.preventDefault();
                  setShowFindReplace(true);
                }
              }}
              spellCheck={false}
              placeholder="Empty text attachment..."
              className="w-full min-h-[260px] max-h-[52vh] resize-none font-mono text-xs leading-relaxed bg-muted/10 border-border/60 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg scrollbar-custom"
            />
          </div>

          <DialogFooter className="px-4 py-3 border-t border-border/50 bg-muted/15 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                onInsertInline(text);
                onOpenChange(false);
              }}
              className="h-8 text-xs gap-1.5 cursor-pointer"
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
              Insert Inline into Message
            </Button>
            <div className="flex items-center gap-2 justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="h-8 text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  onSave(text, name);
                  onOpenChange(false);
                }}
                className="h-8 text-xs cursor-pointer"
              >
                Save Changes
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }
);

PlainTextAttachmentDialog.displayName = "PlainTextAttachmentDialog";
