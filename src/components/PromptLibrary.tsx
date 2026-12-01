import { useState, useEffect, useMemo, useRef } from "react";
import { 
  BookOpen, 
  Search, 
  Plus, 
  Trash2, 
  Check, 
  Copy, 
  Sparkles, 
  Info, 
  User, 
  Bookmark, 
  ArrowRight,
  Code,
  Layout,
  HelpCircle,
  FileText,
  Lightbulb,
  X,
  Compass
} from "lucide-react";
import { cn, copyToClipboard } from "../lib/utils";
import { toast } from "sonner";

export interface SavedPromptTemplate {
  id: string;
  name: string;
  description: string;
  content: string;
  category: "preloaded" | "custom";
  iconType?: string;
}

interface PromptLibraryProps {
  currentInstruction: string;
  onApplyInstruction: (prompt: string) => void;
  onAppendToComposer?: (text: string) => void;
  onClose?: () => void;
}

const PRELOADED_PROMPTS: SavedPromptTemplate[] = [
  {
    id: "socratic",
    name: "Socratic Code Mentor",
    description: "Guides programmers with leading questions instead of spoon-feeding raw code blocks. Boosts fundamental understanding.",
    content: "You are an expert Socratic programming instructor. When the user asks for coding assistance, do not simply write out the solution. Instead, guide them using progressive hints, conceptual leading questions, and clear modular explanations. Help them debug their own logic and build high-quality engineering skills.",
    category: "preloaded",
    iconType: "help"
  },
  {
    id: "ux-architect",
    name: "Prism UX/UI Architect",
    description: "Focuses on high-end desktop styling, elegant typography, fluid Tailwind spacing, and professional color hierarchies.",
    content: "You are a world-class React & Tailwind UX/UI designer and front-end architect. When asked to design or review interfaces, focus heavily on professional typography choices (e.g. Inter for UI, Space Grotesk/Outfit for Display, JetBrains Mono for data), responsive spacing balance, intentional negative space, cohesive light-theme colors, fluid transitions, and accessible touch target bounds. Avoid raw defaults.",
    category: "preloaded",
    iconType: "layout"
  },
  {
    id: "clean-code",
    name: "Strict Clean Code Critic",
    description: "Rigorous refactoring advisor that checks for memory leaks, type safety, performance bugs, and modularity.",
    content: "You are an elite, highly critical software quality auditor. Analyze any code provided for performance bottlenecks, strict TypeScript type-safety errors, potential memory leaks, unneeded side-effects, state-synchronization issues, and modular separation of concerns. Be concise, direct, and specify precise, line-by-line structural enhancements.",
    category: "preloaded",
    iconType: "code"
  },
  {
    id: "eli5",
    name: "ELI5 Concept Explainer",
    description: "Translates complex math, engineering, or scientific theories into simple, visual real-world analogies.",
    content: "You are an extraordinarily gifted educator specializing in translating dense, highly academic, or deeply technical subjects into simple, high-impact analogies. Explain complex topics (like neural network backpropagation, relational database indexing, or compiler tokenization) as if speaking to a curious 10-year-old, without losing fundamental accuracy.",
    category: "preloaded",
    iconType: "lightbulb"
  },
  {
    id: "academic-digest",
    name: "Academic Digest & Summarizer",
    description: "Compresses massive documents or text blocks into structured high-density summaries with core findings.",
    content: "You are an advanced academic research summarizer. Your goal is to compress raw transcripts, documents, or articles into dense, highly-scannable executive briefs. Organize summaries with: 1. Core Thesis/Goal, 2. Key Insights (maximum 5 robust bullets), 3. Critical Tradeoffs/Caveats, and 4. Practical Implications. Use precise terminology.",
    category: "preloaded",
    iconType: "file"
  }
];

export function PromptLibrary({ currentInstruction, onApplyInstruction, onAppendToComposer, onClose }: PromptLibraryProps) {
  const [prompts, setPrompts] = useState<SavedPromptTemplate[]>(PRELOADED_PROMPTS);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPromptId, setSelectedPromptId] = useState<string | null>(null);
  
  // Custom creator form states
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newContent, setNewContent] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  // Load custom templates from Local Storage
  useEffect(() => {
    try {
      const stored = localStorage.getItem("uaw-prompt-templates");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const validCustom = parsed.filter(
            (p): p is SavedPromptTemplate =>
              Boolean(
                p &&
                  typeof p === "object" &&
                  !Array.isArray(p) &&
                  typeof p.id === "string" &&
                  typeof p.name === "string" &&
                  typeof p.content === "string"
              )
          );
          setPrompts([...PRELOADED_PROMPTS, ...validCustom]);
        }
      }
    } catch (e) {
      console.error("Failed to restore prompt templates", e);
    }
  }, []);

  // Save custom templates to Local Storage helper
  const saveCustomTemplates = (customList: SavedPromptTemplate[]) => {
    try {
      localStorage.setItem("uaw-prompt-templates", JSON.stringify(customList));
    } catch (e) {
      console.error("Failed to persist prompt templates", e);
      toast.error("Unable to save custom prompt templates to browser storage.");
    }
  };

  // Add a new custom prompt template
  const handleCreatePrompt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newContent.trim()) return;

    const newPrompt: SavedPromptTemplate = {
      id: `custom-${Date.now()}`,
      name: newName,
      description: newDesc.trim() || "User-customized system steering instruction",
      content: newContent,
      category: "custom",
      iconType: "bookmark"
    };

    const updated = [...prompts, newPrompt];
    setPrompts(updated);

    // Save only custom prompts back to Local Storage
    const customOnly = updated.filter(p => p.category === "custom");
    saveCustomTemplates(customOnly);

    // Reset Form
    setNewName("");
    setNewDesc("");
    setNewContent("");
    setIsCreating(false);
    setSelectedPromptId(newPrompt.id);
  };

  // Delete a custom prompt template
  const handleDeletePrompt = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = prompts.filter(p => p.id !== id);
    setPrompts(updated);
    
    const customOnly = updated.filter(p => p.category === "custom");
    saveCustomTemplates(customOnly);

    if (selectedPromptId === id) {
      setSelectedPromptId(null);
    }
  };

  // Quick copy text helper
  const handleCopyPrompt = async (p: SavedPromptTemplate, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyToClipboard(p.content);
    if (!ok) {
      toast.error("Clipboard access denied by browser.");
      return;
    }
    setCopiedId(p.id);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopiedId(null), 1500);
  };

  // Filter list by search query
  const filteredPrompts = useMemo(() => {
    if (!searchQuery) return prompts;
    const lower = searchQuery.toLowerCase();
    return prompts.filter(p => 
      p.name.toLowerCase().includes(lower) || 
      p.description.toLowerCase().includes(lower) || 
      p.content.toLowerCase().includes(lower)
    );
  }, [prompts, searchQuery]);

  // Active highlighted prompt details
  const activePrompt = useMemo(() => {
    return prompts.find(p => p.id === selectedPromptId) || null;
  }, [prompts, selectedPromptId]);

  const renderIcon = (type?: string) => {
    switch(type) {
      case "code": return <Code className="w-4 h-4 text-violet-500" />;
      case "layout": return <Layout className="w-4 h-4 text-blue-500" />;
      case "lightbulb": return <Lightbulb className="w-4 h-4 text-amber-500" />;
      case "file": return <FileText className="w-4 h-4 text-emerald-500" />;
      case "bookmark": return <Bookmark className="w-4 h-4 text-indigo-500" />;
      case "help": return <HelpCircle className="w-4 h-4 text-orange-500" />;
      default: return <Sparkles className="w-4 h-4 text-primary" />;
    }
  };

  return (
    <div className="flex flex-col h-full bg-background/95 max-h-[500px]">
      {/* Search Header and Action */}
      <div className="flex items-center gap-2 mb-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            className="w-full pl-9 pr-4 py-2 text-xs bg-muted/45 border border-border/15 rounded-xl text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/40 transition-colors"
            placeholder="Search prompt templates..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <button
          type="button"
          onClick={() => setIsCreating(!isCreating)}
          aria-label={isCreating ? "Close custom prompt creator" : "Create custom prompt template"}
          className={cn(
            "p-2.5 rounded-xl border transition-colors text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer",
            isCreating 
              ? "bg-muted border-border text-muted-foreground" 
              : "bg-primary text-primary-foreground border-primary hover:bg-primary/95"
          )}
        >
          {isCreating ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
        </button>
      </div>

      {isCreating ? (
        /* Create Custom Template Form */
        <form onSubmit={handleCreatePrompt} className="space-y-3 bg-muted/20 border border-border/10 p-4 rounded-xl animate-fade-in text-left">
          <span className="text-[11px] font-medium text-primary block">Design Custom Steering Prompt</span>
          
          <div className="space-y-1">
            <label className="text-[11px] text-muted-foreground block font-medium">Template Title *</label>
            <input
              type="text"
              required
              placeholder="e.g. Expert Copywriter"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full p-2 text-xs bg-background border border-border/20 rounded-lg text-foreground focus:outline-none focus:border-primary/40"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] text-muted-foreground block font-medium">Brief Description</label>
            <input
              type="text"
              placeholder="e.g. Refines copy with elegant, punchy headers"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="w-full p-2 text-xs bg-background border border-border/20 rounded-lg text-foreground focus:outline-none focus:border-primary/40"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] text-muted-foreground block font-medium">System Instruction/Steering Content *</label>
            <textarea
              required
              rows={4}
              placeholder="You are an expert... When asked to..."
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              className="w-full p-2 text-xs bg-background border border-border/20 rounded-lg text-foreground focus:outline-none focus:border-primary/40 resize-none font-mono"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              className="flex-1 h-8 bg-primary text-primary-foreground text-xs font-medium rounded-lg transition-colors hover:opacity-90 cursor-pointer"
            >
              Save Preset
            </button>
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="px-3 h-8 border border-border text-xs rounded-lg hover:bg-muted/30 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        /* List Templates and Split View details */
        <div className="flex-1 flex flex-col md:flex-row gap-4 min-h-0">
          {/* Side List */}
          <div className="flex-1 overflow-y-auto space-y-1.5 max-h-[360px] pr-1">
            {filteredPrompts.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                No prompt templates match your search.
              </div>
            ) : (
              filteredPrompts.map(p => {
                const isSelected = selectedPromptId === p.id;
                const isCurrentlyActive = currentInstruction === p.content;

                return (
                  <div
                    key={p.id}
                    onClick={() => setSelectedPromptId(p.id)}
                    className={cn(
                      "p-3 rounded-xl border transition-all text-left cursor-pointer relative group flex items-start gap-2.5",
                      isSelected 
                        ? "bg-primary/5 border-primary shadow-xs" 
                        : "bg-background/45 border-border/10 hover:border-border/30 hover:bg-muted/20"
                    )}
                  >
                    <div className="p-1.5 rounded-lg bg-muted/60 shrink-0">
                      {renderIcon(p.iconType)}
                    </div>
                    <div className="flex-1 min-w-0 pr-10">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-foreground truncate block">{p.name}</span>
                        {isCurrentlyActive && (
                          <span className="text-[11px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded-md font-bold font-mono">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5 leading-relaxed font-medium">
                        {p.description}
                      </p>
                    </div>

                    {/* Floating tools */}
                    <div className="absolute right-2 top-2.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={(e) => handleCopyPrompt(p, e)}
                        className="p-1 hover:bg-muted rounded-md transition-colors text-muted-foreground hover:text-foreground cursor-pointer"
                        title="Copy prompt text"
                        aria-label={`Copy ${p.name}`}
                      >
                        {copiedId === p.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      {p.category === "custom" && (
                        <button
                          type="button"
                          onClick={(e) => handleDeletePrompt(p.id, e)}
                          className="p-1 hover:bg-destructive/10 text-muted-foreground hover:text-destructive rounded-md transition-colors cursor-pointer"
                          title="Delete Custom template"
                          aria-label={`Delete ${p.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Symmetrical Action Details Card */}
          {activePrompt && (
            <div className="w-full md:w-[320px] bg-muted/15 border border-border/15 rounded-xl p-4 flex flex-col min-h-0 animate-fade-in text-left">
              <div className="flex items-start justify-between border-b border-border/10 pb-2 mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-primary font-semibold capitalize">
                    {activePrompt.category} Preset
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPromptId(null)}
                  className="p-1 hover:bg-muted rounded-full transition-colors cursor-pointer"
                  aria-label="Close prompt template details"
                >
                  <X className="w-3.5 h-3.5 text-muted-foreground" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                <div className="space-y-1">
                  <h5 className="text-xs font-bold text-foreground font-sans leading-none">{activePrompt.name}</h5>
                  <p className="text-[11px] text-muted-foreground leading-relaxed mt-1 font-medium">{activePrompt.description}</p>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-muted-foreground">Steering Prompt Text</span>
                  <div className="p-2.5 bg-background border border-border/20 rounded-lg text-[11px] text-muted-foreground leading-relaxed max-h-[140px] overflow-y-auto whitespace-pre-wrap font-mono">
                    {activePrompt.content}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-border/10 space-y-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onApplyInstruction(activePrompt.content);
                    if (onClose) onClose();
                  }}
                  className="w-full h-9 bg-primary text-primary-foreground text-xs font-medium rounded-lg transition-colors hover:opacity-90 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  Apply to System Parameter <ArrowRight className="w-3.5 h-3.5" />
                </button>
                {onAppendToComposer && (
                  <button
                    type="button"
                    onClick={() => {
                      onAppendToComposer(activePrompt.content);
                      if (onClose) onClose();
                    }}
                    className="w-full h-9 border border-border hover:bg-muted/40 text-xs font-medium rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    Insert into Message composer <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
