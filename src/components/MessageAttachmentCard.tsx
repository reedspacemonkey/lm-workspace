import { memo, useEffect, useRef, useState } from "react";
import { FileText, Image as ImageIcon, Download, ChevronDown, ChevronUp, Copy, Check, CornerDownLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { copyToClipboard } from "@/lib/utils";
import { toast } from "sonner";

interface MessageAttachmentCardProps {
  file: {
    mimeType: string;
    name: string;
    data: string;
  };
  decodedText?: string;
  onDownload: () => void;
  onInsertIntoComposer?: (text: string) => void;
}

export const MessageAttachmentCard = memo(function MessageAttachmentCard({
  file,
  decodedText,
  onDownload,
  onInsertIntoComposer,
}: MessageAttachmentCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const isTextFile = file.mimeType.startsWith("text/") || file.mimeType === "application/json" || file.name.endsWith(".txt") || file.name.endsWith(".csv");
  const fileSizeInKb = file.data ? Math.ceil((file.data.length * 3) / 4 / 1024) : 0;

  const handleCopy = async () => {
    if (!decodedText) return;
    const ok = await copyToClipboard(decodedText);
    if (!ok) {
      toast.error("Clipboard access denied by browser.");
      return;
    }
    setCopied(true);
    toast.success("Snippet content copied to clipboard!");
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="w-full max-w-md bg-secondary/35 border border-border/40 rounded-xl hover:border-border/60 hover:bg-secondary/50 transition-all shadow-xs overflow-hidden flex flex-col">
      {/* Target Content Area Header */}
      <div className="p-3 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="p-2 bg-primary/10 rounded-lg text-primary shrink-0">
            {file.mimeType.startsWith("image/") ? (
              <ImageIcon className="w-4 h-4" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h4 className="font-semibold truncate text-foreground text-[12px] leading-snug" title={file.name}>
              {file.name}
            </h4>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5 tabular-nums">
              <span className="bg-background px-1.5 py-0.5 rounded border border-border/40 font-mono text-[11px] font-medium">
                {file.mimeType.includes("/") ? file.mimeType.split("/")[1] : "FILE"}
              </span>
              <span aria-hidden="true">·</span>
              <span>{fileSizeInKb > 0 ? `${fileSizeInKb} KB` : "plain text"}</span>
            </div>
          </div>
        </div>

        {/* Action icons */}
        <div className="flex items-center gap-1 shrink-0">
          {isTextFile && decodedText && onInsertIntoComposer && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="w-7 h-7 hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg transition-all cursor-pointer"
              title="Insert into composer as raw text"
              aria-label={`Insert ${file.name} into composer`}
              onClick={() => onInsertIntoComposer(decodedText)}
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
            </Button>
          )}

          {isTextFile && decodedText && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="w-7 h-7 hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg transition-all cursor-pointer"
              title="Copy snippet text"
              aria-label={`Copy ${file.name} text`}
              onClick={handleCopy}
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="w-7 h-7 hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg transition-all cursor-pointer"
            title="Download file"
            aria-label={`Download ${file.name}`}
            onClick={onDownload}
          >
            <Download className="w-3.5 h-3.5" />
          </Button>

          {isTextFile && decodedText && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="w-7 h-7 hover:bg-muted text-muted-foreground hover:text-foreground rounded-lg transition-all cursor-pointer"
              title={isExpanded ? "Collapse preview" : "Expand preview"}
              aria-label={isExpanded ? `Collapse ${file.name} preview` : `Expand ${file.name} preview`}
              onClick={() => setIsExpanded(!isExpanded)}
            >
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5 text-primary" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </Button>
          )}
        </div>
      </div>

      {/* Expandable Text Snippet Preview Box */}
      {isExpanded && decodedText && (
        <div className="px-3 pb-3 border-t border-border/30 bg-background/40">
          <div className="mt-2.5 max-h-44 overflow-y-auto rounded-lg border border-border/40 bg-muted/45 dark:bg-zinc-950 p-2.5 text-[11px] font-mono leading-relaxed text-foreground dark:text-zinc-200 whitespace-pre-wrap select-text selection:bg-primary/20 scrollbar-custom">
            {decodedText}
          </div>
        </div>
      )}
    </div>
  );
});
MessageAttachmentCard.displayName = "MessageAttachmentCard";
