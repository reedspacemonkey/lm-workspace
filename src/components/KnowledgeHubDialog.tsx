import React, { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Download,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import * as db from "@/lib/db";
import {
  detectWebGpuCapability,
  probeWebGpuCapability,
  vectorIndex,
} from "@/lib/vectorRAG";
import { toast } from "sonner";

interface KnowledgeHubDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  knowledge: db.KnowledgeItem[];
  setKnowledge: React.Dispatch<React.SetStateAction<db.KnowledgeItem[]>>;
  sessions: db.ChatSession[];
  selectedKnowledgeId: string | null;
  setSelectedKnowledgeId: (id: string | null) => void;
  khSubject: string;
  setKhSubject: (val: string) => void;
  khDescription: string;
  setKhDescription: (val: string) => void;
  khContent: string;
  setKhContent: (val: string) => void;
  khTags: string;
  setKhTags: (val: string) => void;
  searchKnowledgeQuery: string;
  setSearchKnowledgeQuery: (val: string) => void;
  khSearchMode: "vector" | "keyword";
  setKhSearchMode: (mode: "vector" | "keyword") => void;
  onSaveItem: () => void;
  onExportBase: () => void;
  onImportBase: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export function KnowledgeHubDialog({
  open,
  onOpenChange,
  knowledge,
  setKnowledge,
  sessions,
  selectedKnowledgeId,
  setSelectedKnowledgeId,
  khSubject,
  setKhSubject,
  khDescription,
  setKhDescription,
  khContent,
  setKhContent,
  khTags,
  setKhTags,
  searchKnowledgeQuery,
  setSearchKnowledgeQuery,
  khSearchMode,
  setKhSearchMode,
  onSaveItem,
  onExportBase,
  onImportBase,
}: KnowledgeHubDialogProps) {
  const [gpuBackendLabel, setGpuBackendLabel] = useState<string>(() =>
    detectWebGpuCapability().backend === "webgpu" ? "WebGPU" : "CPU SIMD"
  );

  const keywordFilteredKnowledge = useMemo(() => {
    const q = searchKnowledgeQuery.toLowerCase();
    if (!q) return knowledge;
    return knowledge.filter(
      (item) =>
        item.subject.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.tags.some((tag) => tag.toLowerCase().includes(q))
    );
  }, [knowledge, searchKnowledgeQuery]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void probeWebGpuCapability().then((report) => {
      if (!cancelled) {
        setGpuBackendLabel(report.backend === "webgpu" ? "WebGPU" : "CPU SIMD");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} modal={true}>
      <DialogContent className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[94vw] max-w-5xl h-[85vh] max-h-[850px] z-50 shadow-lg bg-background border border-border/60 rounded-xl flex flex-col p-0 gap-0 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b shrink-0 bg-muted/20">
          <div className="flex flex-col">
            <DialogTitle className="flex items-center gap-2 text-base font-bold tracking-tight text-foreground font-sans">
              <BookOpen className="w-5 h-5 text-primary" /> Knowledge Hub Workspace
            </DialogTitle>
            <span className="text-xs text-muted-foreground/80 mt-1">
              Feed custom context or documentation into model prompts using{" "}
              <code className="text-[11px] font-mono px-1 py-0.5 bg-muted rounded border border-border/40">@subject</code>.
            </span>
          </div>

          <div className="flex items-center gap-2 mr-8">
            <div className="relative">
              <input
                type="file"
                accept=".json"
                id="import-knowledge-file"
                className="hidden"
                onChange={onImportBase}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs font-semibold gap-1.5"
                onClick={() => document.getElementById("import-knowledge-file")?.click()}
              >
                <Upload className="w-3.5 h-3.5" /> Import Base
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs font-semibold gap-1.5"
              onClick={onExportBase}
            >
              <Download className="w-3.5 h-3.5" /> Export Base
            </Button>

            <Button
              type="button"
              variant="default"
              size="sm"
              className="h-8 text-xs font-semibold gap-1.5 shadow-sm text-primary-foreground"
              onClick={() => {
                setSelectedKnowledgeId("new");
                setKhSubject("");
                setKhDescription("");
                setKhContent("");
                setKhTags("");
              }}
            >
              <Plus className="w-3.5 h-3.5" /> Create Item
            </Button>
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden divide-x divide-border/40">
          <div className="w-[300px] md:w-[350px] shrink-0 flex flex-col h-full bg-muted/10">
            <div className="p-2.5 border-b flex flex-col bg-muted/5 gap-2">
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  {khSearchMode === "vector" ? (
                    <Sparkles className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-primary" />
                  ) : (
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground/60" />
                  )}
                  <input
                    type="text"
                    placeholder={
                      khSearchMode === "vector"
                        ? "Semantic Vector query..."
                        : "Keyword search..."
                    }
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-background border border-border/50 rounded-lg focus-visible:outline-none focus-visible:ring-0 focus-visible:border-primary/50 transition-colors"
                    value={searchKnowledgeQuery}
                    onChange={(e) => setSearchKnowledgeQuery(e.target.value)}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    vectorIndex.indexKnowledge(knowledge);
                    vectorIndex.indexSessions(sessions);
                    void probeWebGpuCapability().then((rep) => {
                      setGpuBackendLabel(rep.backend === "webgpu" ? "WebGPU" : "CPU SIMD");
                    });
                    toast.success(`Vector index refreshed: ${vectorIndex.getCount()} passage vectors.`);
                  }}
                  title="Rebuild Semantic Vector Index"
                  aria-label="Rebuild semantic vector index"
                  className="p-1.5 rounded-lg border border-border/50 bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <div className="flex bg-muted/40 p-0.5 rounded-md border border-border/40">
                  <button
                    type="button"
                    onClick={() => setKhSearchMode("vector")}
                    className={cn(
                      "px-2 py-0.5 rounded font-medium flex items-center gap-1 transition-colors cursor-pointer",
                      khSearchMode === "vector"
                        ? "bg-background text-foreground shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Sparkles className="w-2.5 h-2.5 text-primary" /> Vector RAG
                  </button>
                  <button
                    type="button"
                    onClick={() => setKhSearchMode("keyword")}
                    className={cn(
                      "px-2 py-0.5 rounded font-medium flex items-center gap-1 transition-colors cursor-pointer",
                      khSearchMode === "keyword"
                        ? "bg-background text-foreground shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Search className="w-2.5 h-2.5" /> Keyword
                  </button>
                </div>

                <span className="text-muted-foreground/80 font-mono tabular-nums text-[11px] truncate">
                  {vectorIndex.getCount()} vectors · {vectorIndex.getEngineMode() === "neural" ? "Neural 128D" : "Hash 128D"} · {gpuBackendLabel}
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {knowledge.length === 0 ? (
                <div className="py-20 text-center text-xs text-muted-foreground/70">
                  No documents created yet. Click &quot;Create Item&quot; to add one.
                </div>
              ) : (() => {
                if (khSearchMode === "vector" && searchKnowledgeQuery.trim()) {
                  const vectorMatches = vectorIndex.search(searchKnowledgeQuery, {
                    topK: 20,
                    minScore: 0.15,
                    filterSource: "knowledge",
                  });

                  if (vectorMatches.length === 0) {
                    return (
                      <div className="py-16 text-center text-xs text-muted-foreground/60 space-y-1">
                        <p>No semantic matches above relevance threshold.</p>
                        <p className="text-[11px] text-muted-foreground/60">
                          Try broader terms or switch to Keyword search.
                        </p>
                      </div>
                    );
                  }

                  const scoredMap = new globalThis.Map<
                    string,
                    { item: db.KnowledgeItem; score: number; snippet: string }
                  >();
                  for (const vm of vectorMatches) {
                    const existing = scoredMap.get(vm.chunk.sourceId);
                    const kItem = knowledge.find((k) => k.id === vm.chunk.sourceId);
                    if (kItem && (!existing || vm.score > existing.score)) {
                      scoredMap.set(vm.chunk.sourceId, {
                        item: kItem,
                        score: vm.score,
                        snippet: vm.highlightSnippet,
                      });
                    }
                  }

                  const rankedItems = Array.from(scoredMap.values()).sort(
                    (a, b) => b.score - a.score
                  );

                  return rankedItems.map(({ item, score, snippet }) => {
                    const isActive = selectedKnowledgeId === item.id;
                    return (
                      <div
                        key={item.id}
                        onClick={() => setSelectedKnowledgeId(item.id)}
                        className={cn(
                          "group/kh-card p-3 border rounded-xl cursor-pointer text-left relative transition-colors select-none",
                          isActive
                            ? "bg-primary/[0.04] border-primary/35 shadow-xs"
                            : "bg-background hover:bg-muted/30 border-border/60"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-semibold text-xs text-foreground truncate max-w-[170px]">
                            {item.subject}
                          </h4>
                          <span className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
                            {Math.round(score * 100)}% match
                          </span>
                        </div>

                        <p className="text-[11px] text-muted-foreground/90 line-clamp-1 mt-1 leading-relaxed">
                          {item.description}
                        </p>

                        <div className="mt-1.5 text-[11px] text-foreground/75 bg-muted/40 p-1.5 rounded font-mono border border-border/30 line-clamp-2">
                          {snippet}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-2 mt-1 border-t border-border/15 text-[11px] font-mono text-primary">
                          @{item.subject.toLowerCase()}
                        </div>
                      </div>
                    );
                  });
                }

                if (keywordFilteredKnowledge.length === 0) {
                  return (
                    <div className="py-20 text-center text-xs text-muted-foreground/60">
                      No matching search results.
                    </div>
                  );
                }

                return keywordFilteredKnowledge.map((item) => {
                  const isActive = selectedKnowledgeId === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedKnowledgeId(item.id)}
                      className={cn(
                        "group/kh-card p-3.5 border rounded-xl cursor-pointer text-left relative transition-colors select-none",
                        isActive
                          ? "bg-primary/[0.04] border-primary/35 shadow-xs"
                          : "bg-background hover:bg-muted/30 border-border/60"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-semibold text-xs text-foreground truncate max-w-[180px]">
                          {item.subject}
                        </h4>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${item.subject}`}
                          className="h-6 w-6 opacity-0 group-hover/kh-card:opacity-100 text-destructive/80 hover:text-destructive hover:bg-destructive/10 transition-all shrink-0"
                          onClick={async (e) => {
                            e.stopPropagation();
                            await db.deleteKnowledge(item.id);
                            setKnowledge((prev) => prev.filter((k) => k.id !== item.id));
                            if (selectedKnowledgeId === item.id) {
                              setSelectedKnowledgeId(null);
                            }
                            toast.success(`Deleted "${item.subject}"`);
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>

                      <p className="text-[11px] text-muted-foreground/90 line-clamp-2 mt-1 leading-relaxed">
                        {item.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5 pt-2.5 mt-0.5 border-t border-border/15 text-[11px]">
                        <span className="font-mono text-primary font-medium">
                          @{item.subject.toLowerCase()}
                        </span>
                        {item.tags.slice(0, 2).map((tag, idx) => (
                          <span key={idx} className="text-muted-foreground">
                            · {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          <div className="flex-1 h-full flex flex-col bg-background/50">
            {!selectedKnowledgeId ? (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-4">
                <div className="p-4 bg-primary/5 rounded-full border border-primary/10">
                  <BookOpen className="w-8 h-8 text-primary/80" />
                </div>
                <div className="max-w-md space-y-2">
                  <h3 className="font-bold text-sm text-foreground">Knowledge Base Workstation</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Create custom source materials or documents. Reference them directly by typing{" "}
                    <span className="font-mono text-[11px] font-bold text-primary">@keyword</span> in your prompt.
                  </p>
                  <ul className="text-[11px] text-muted-foreground/80 text-left space-y-1 mt-4 pl-4 list-disc max-w-sm mx-auto">
                    <li>Maintain persistent system context overlays.</li>
                    <li>Reference source APIs, books, research, or notes.</li>
                    <li>Import and export your knowledge collection as portable JSON backup packages.</li>
                  </ul>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-4 gap-1.5"
                  onClick={() => setSelectedKnowledgeId("new")}
                >
                  <Plus className="w-4 h-4" /> Create First Item
                </Button>
              </div>
            ) : (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="flex-1 overflow-y-auto p-6 space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5 text-left">
                      <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                        Trigger Handle Key
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-2.5 font-mono text-sm font-bold text-primary/60 select-none">
                          @
                        </span>
                        <input
                          type="text"
                          className="w-full pl-7 pr-3 py-2 text-xs bg-muted/40 font-mono border border-border/50 rounded-lg focus-visible:outline-none focus-visible:ring-0 focus-visible:border-primary/50 transition-colors"
                          placeholder="MyDocs"
                          value={khSubject}
                          onChange={(e) => setKhSubject(e.target.value)}
                        />
                      </div>
                      <span className="text-[11px] text-muted-foreground/75 leading-normal block">
                        Lowercase matched automatically. No spaces allowed.
                      </span>
                    </div>

                    <div className="space-y-1.5 text-left">
                      <label className="text-xs font-medium text-muted-foreground">
                        Classification Tags
                      </label>
                      <input
                        type="text"
                        className="w-full px-3 py-2 text-xs bg-muted/40 border border-border/50 rounded-lg focus-visible:outline-none focus-visible:ring-0 focus-visible:border-primary/50 transition-colors"
                        placeholder="api, documentation, reference"
                        value={khTags}
                        onChange={(e) => setKhTags(e.target.value)}
                      />
                      <span className="text-[11px] text-muted-foreground/75 leading-normal block">
                        Comma-separated list (e.g., guide, manual).
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-left">
                    <label className="text-xs font-medium text-muted-foreground">
                      Brief Outline / Description
                    </label>
                    <textarea
                      rows={2}
                      className="w-full px-3 py-2 text-xs bg-muted/40 border border-border/50 rounded-lg focus-visible:outline-none focus-visible:ring-0 focus-visible:border-primary/50 resize-none transition-colors"
                      placeholder="Summarize what this document holds for model context retrieval guidance."
                      value={khDescription}
                      onChange={(e) => setKhDescription(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5 flex-1 flex flex-col text-left">
                    <label className="text-xs font-medium text-muted-foreground flex items-center justify-between">
                      <span>Full Reference Document Content</span>
                      <span className="text-[11px] text-muted-foreground/75 font-mono tabular-nums">
                        {khContent.length} chars
                      </span>
                    </label>
                    <textarea
                      rows={12}
                      className="w-full flex-1 px-3 py-2 text-xs bg-muted/40 border border-border/50 rounded-lg focus-visible:outline-none font-mono focus-visible:ring-0 focus-visible:border-primary/50 resize-y transition-colors"
                      placeholder="Pass research text, code blocks, outline docs, templates or custom instructions to feed dynamically."
                      value={khContent}
                      onChange={(e) => setKhContent(e.target.value)}
                    />
                  </div>
                </div>

                <div className="px-6 py-4 border-t bg-muted/20 shrink-0 flex items-center justify-between">
                  <div className="text-[11px] text-muted-foreground/75">
                    {selectedKnowledgeId !== "new"
                      ? "Item registered in local storage."
                      : "Creating new knowledge document."}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs font-semibold"
                      onClick={() => setSelectedKnowledgeId(null)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      className="h-8 text-xs font-semibold gap-1.5 text-primary-foreground"
                      onClick={onSaveItem}
                    >
                      <Save className="w-3.5 h-3.5" /> Save Document
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
