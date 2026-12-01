import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  GitPullRequest,
  Check,
  X,
  Copy,
  Columns,
  Rows,
  FileCode,
} from 'lucide-react';
import { copyToClipboard } from '@/lib/utils';
import { toast } from 'sonner';

const ReactDiffViewer = lazy(() => import('react-diff-viewer-continued'));

interface DiffReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  originalContent: string;
  modifiedContent: string;
  title?: string;
  fileTitle?: string;
  onAccept: (newContent: string) => void;
  onReject?: () => void;
}

export const DiffReviewModal: React.FC<DiffReviewModalProps> = ({
  isOpen,
  onClose,
  originalContent,
  modifiedContent,
  title = 'Review Proposed Changes',
  fileTitle = 'Active Draft Document',
  onAccept,
  onReject,
}) => {
  const [splitView, setSplitView] = useState(true);
  const [copiedPatch, setCopiedPatch] = useState(false);
  const copiedPatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedPatchTimerRef.current) clearTimeout(copiedPatchTimerRef.current);
    };
  }, []);

  // Compute basic line diff stats
  const origLines = originalContent.split('\n');
  const modLines = modifiedContent.split('\n');
  const approxAdded = Math.max(0, modLines.length - origLines.length);
  const approxRemoved = Math.max(0, origLines.length - modLines.length);

  const handleAcceptAll = () => {
    onAccept(modifiedContent);
    toast.success('Changes accepted and applied to active workspace!');
    onClose();
  };

  const handleRejectAll = () => {
    if (onReject) {
      onReject();
    }
    toast.info('Proposed modifications discarded.');
    onClose();
  };

  const copyUnifiedPatch = async () => {
    const patchHeader = `--- a/${fileTitle}\n+++ b/${fileTitle}\n@@ -1,${origLines.length} +1,${modLines.length} @@\n`;
    const simplePatch = `${patchHeader}${modifiedContent}`;
    const ok = await copyToClipboard(simplePatch);
    if (!ok) {
      toast.error('Clipboard access denied by browser.');
      return;
    }
    setCopiedPatch(true);
    toast.success('Unified patch copied to clipboard!');
    if (copiedPatchTimerRef.current) clearTimeout(copiedPatchTimerRef.current);
    copiedPatchTimerRef.current = setTimeout(() => setCopiedPatch(false), 2000);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-5xl w-[95vw] h-[85vh] p-0 overflow-hidden bg-background border border-border/70 shadow-lg rounded-xl flex flex-col">
        {/* Header Bar */}
        <DialogHeader className="p-4 border-b border-border/60 bg-muted/20 shrink-0">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
                <GitPullRequest className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold tracking-tight text-foreground flex items-center gap-2 flex-wrap">
                  <span>{title}</span>
                  <span className="text-xs font-mono font-normal text-muted-foreground">
                    · {fileTitle}
                  </span>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Inspect additions and deletions before committing to your workspace.
                </DialogDescription>
              </div>
            </div>

            {/* Actions Bar */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center bg-muted/40 p-0.5 rounded-lg border border-border/50 mr-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={`h-7 px-2 text-xs gap-1 whitespace-nowrap shrink-0 ${splitView ? 'bg-background shadow-xs text-foreground' : 'text-muted-foreground'}`}
                  onClick={() => setSplitView(true)}
                  title="Side-by-side split view"
                >
                  <Columns className="w-3.5 h-3.5" /> Split
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={`h-7 px-2 text-xs gap-1 whitespace-nowrap shrink-0 ${!splitView ? 'bg-background shadow-xs text-foreground' : 'text-muted-foreground'}`}
                  onClick={() => setSplitView(false)}
                  title="Unified inline view"
                >
                  <Rows className="w-3.5 h-3.5" /> Unified
                </Button>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1.5 px-2.5 bg-background/50 hover:bg-background whitespace-nowrap shrink-0"
                onClick={copyUnifiedPatch}
              >
                {copiedPatch ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                Copy .patch
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1.5 px-3 text-destructive border-destructive/30 hover:bg-destructive/10 whitespace-nowrap shrink-0"
                onClick={handleRejectAll}
              >
                <X className="w-3.5 h-3.5" /> Reject All
              </Button>

              <Button
                type="button"
                size="sm"
                className="h-8 text-xs gap-1.5 px-3.5 bg-primary text-primary-foreground hover:bg-primary/90 whitespace-nowrap shrink-0"
                onClick={handleAcceptAll}
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" /> Accept Changes
              </Button>
            </div>
          </div>

          {/* Quick Line Stats */}
          <div className="flex items-center gap-3 mt-3 text-xs font-mono tabular-nums">
            <span className="text-muted-foreground">Original: {origLines.length} lines</span>
            <span className="text-muted-foreground">→ Modified: {modLines.length} lines</span>
            {approxAdded > 0 && <span className="text-emerald-600 dark:text-emerald-500 font-semibold">+{approxAdded} lines</span>}
            {approxRemoved > 0 && <span className="text-rose-600 dark:text-rose-500 font-semibold">-{approxRemoved} lines</span>}
          </div>
        </DialogHeader>

        {/* Diff Canvas */}
        <div className="flex-1 overflow-auto bg-card text-xs font-mono">
          <Suspense
            fallback={
              <div className="flex items-center justify-center h-full p-8 text-xs text-muted-foreground gap-2">
                <FileCode className="w-5 h-5 text-primary/40 animate-spin" />
                <span>Computing syntax diff hunks...</span>
              </div>
            }
          >
            <ReactDiffViewer
              oldValue={originalContent}
              newValue={modifiedContent}
              splitView={splitView}
              leftTitle="Current Workspace State"
              rightTitle="Proposed AI Modification"
              useDarkTheme={typeof document !== 'undefined' && document.documentElement.classList.contains('dark')}
              styles={{
                variables: {
                  light: {
                    diffViewerBackground: 'transparent',
                    diffViewerColor: '#0f172a',
                    addedBackground: 'rgba(16, 185, 129, 0.10)',
                    addedColor: '#047857',
                    removedBackground: 'rgba(239, 68, 68, 0.10)',
                    removedColor: '#b91c1c',
                    wordAddedBackground: 'rgba(16, 185, 129, 0.22)',
                    wordRemovedBackground: 'rgba(239, 68, 68, 0.22)',
                  },
                  dark: {
                    diffViewerBackground: 'transparent',
                    diffViewerColor: '#e2e8f0',
                    addedBackground: 'rgba(16, 185, 129, 0.12)',
                    addedColor: '#34d399',
                    removedBackground: 'rgba(239, 68, 68, 0.12)',
                    removedColor: '#f87171',
                    wordAddedBackground: 'rgba(16, 185, 129, 0.25)',
                    wordRemovedBackground: 'rgba(239, 68, 68, 0.25)',
                  },
                },
              }}
            />
          </Suspense>
        </div>
      </DialogContent>
    </Dialog>
  );
};
