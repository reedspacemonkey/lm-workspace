import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ExternalLink,
  Github,
  Star,
  Search,
  Layers,
  Terminal,
  Cpu,
  Shield,
  Sparkles,
  BookOpen,
  Copy,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, copyToClipboard } from "@/lib/utils";
import { isSafeHttpUrl } from "@/lib/serverSecurity";
import { toast } from "sonner";

interface InterfaceItem {
  id: string;
  name: string;
  repo: string;
  url: string;
  category: "chat" | "local" | "serving" | "cookbooks";
  description: string;
  tags: string[];
  features: string[];
}

export const OPEN_SOURCE_INTERFACES: InterfaceItem[] = [
  {
    id: "librechat",
    name: "LibreChat",
    repo: "danny-avila/LibreChat",
    url: "https://github.com/danny-avila/LibreChat",
    category: "chat",
    description: "Enhanced ChatGPT clone supporting all major AI providers, plugins, Code Interpreter, and artifacts.",
    tags: ["Enterprise", "Multi-Provider", "Artifacts", "Plugins"],
    features: ["OpenAI, Anthropic, Gemini, Ollama", "Code Interpreter sandbox", "Conversation branches", "Multi-user auth"],
  },
  {
    id: "open-webui",
    name: "Open WebUI",
    repo: "open-webui/open-webui",
    url: "https://github.com/open-webui/open-webui",
    category: "chat",
    description: "Feature-rich, self-hosted web UI designed for Ollama and OpenAI-compatible APIs with Model Arena.",
    tags: ["Self-Hosted", "Ollama", "Model Arena", "RAG Pipelines"],
    features: ["Side-by-side model arena", "Document RAG pipeline", "Custom tool pipelines", "Multi-model chat"],
  },
  {
    id: "lobe-chat",
    name: "LobeChat",
    repo: "lobehub/lobe-chat",
    url: "https://github.com/lobehub/lobe-chat",
    category: "chat",
    description: "Modern open-source conversational workspace with an extensive agent marketplace, plugins, and visual design.",
    tags: ["Modern UI", "Agent Marketplace", "IndexedDB", "TTS/STT"],
    features: ["Agent personas marketplace", "Local-first IndexedDB", "Artifacts execution", "PWA client"],
  },
  {
    id: "big-agi",
    name: "Big-AGI",
    repo: "enricoros/big-AGI",
    url: "https://github.com/enricoros/big-AGI",
    category: "chat",
    description: "Advanced generative AI suite featuring 'Beam' multi-model broadcasting, branching trees, and code sandboxes.",
    tags: ["Beam Branching", "Visual Canvas", "Multi-Model", "Code Sandbox"],
    features: ["Multi-model Beam broadcast", "Visual 2D conversation tree", "In-browser code execution", "Camera vision input"],
  },
  {
    id: "chatbot-ui",
    name: "Chatbot UI",
    repo: "mckaywrigley/chatbot-ui",
    url: "https://github.com/mckaywrigley/chatbot-ui",
    category: "chat",
    description: "Clean open-source AI chat interface for every model built with Next.js by McKay Wrigley.",
    tags: ["Next.js", "Clean UX", "Workspace Folders", "RAG"],
    features: ["Nested folder management", "File attachments & RAG", "Prompt presets", "Supabase persistence"],
  },
  {
    id: "jan",
    name: "Jan",
    repo: "janhq/jan",
    url: "https://github.com/janhq/jan",
    category: "local",
    description: "100% offline desktop alternative to ChatGPT that runs GGUF/llama.cpp models locally on device.",
    tags: ["Offline", "Desktop", "GGUF", "Local Inference"],
    features: ["Local model downloader", "OpenAI-compatible local server", "Zero telemetry offline mode", "Hardware acceleration"],
  },
  {
    id: "text-generation-webui",
    name: "Text Generation WebUI",
    repo: "oobabooga/text-generation-webui",
    url: "https://github.com/oobabooga/text-generation-webui",
    category: "local",
    description: "Gradio web UI for local Large Language Models supporting Transformers, GPTQ, AWQ, and llama.cpp.",
    tags: ["Gradio", "Power User", "Deep Sampling", "Multi-Loader"],
    features: ["Mirostat, top-k, top-p, repeat penalty", "Notebook & chat modes", "LoRA fine-tuning", "Character cards"],
  },
  {
    id: "nextchat",
    name: "NextChat (ChatGPT-Next-Web)",
    repo: "ChatGPTNextWeb/ChatGPT-Next-Web",
    url: "https://github.com/ChatGPTNextWeb/ChatGPT-Next-Web",
    category: "chat",
    description: "Lightweight cross-platform web client for GPT, Claude, and Gemini with mask templates.",
    tags: ["Lightweight", "Zero-Config", "Cross-Platform", "PWA"],
    features: ["Client-side key encryption", "Mask prompt presets", "Markdown & KaTeX math", "One-click deployment"],
  },
  {
    id: "better-chatgpt",
    name: "BetterChatGPT",
    repo: "ztjhz/BetterChatGPT",
    url: "https://github.com/ztjhz/BetterChatGPT",
    category: "chat",
    description: "Client-side only, privacy-first open-source web interface for OpenAI models.",
    tags: ["Client-Side", "Privacy", "Local Storage", "No Backend"],
    features: ["Zero server logging", "Local storage persistence", "Token counting", "Prompt library"],
  },
  {
    id: "anything-llm",
    name: "AnythingLLM",
    repo: "Mintplex-Labs/anything-llm",
    url: "https://github.com/Mintplex-Labs/anything-llm",
    category: "local",
    description: "Full-stack enterprise document RAG and private AI workspace application.",
    tags: ["Enterprise RAG", "Workspaces", "Vector DB", "Citations"],
    features: ["Isolated document workspaces", "Multi-vector database support", "Permission controls", "Custom scrapers"],
  },
  {
    id: "silly-tavern",
    name: "SillyTavern",
    repo: "SillyTavern/SillyTavern",
    url: "https://github.com/SillyTavern/SillyTavern",
    category: "local",
    description: "Power-user interface for local and cloud models with advanced formatting scripts and branching.",
    tags: ["Power User", "Tokenizer Visuals", "World Info", "Branching"],
    features: ["Comprehensive sampling controls", "Message swiping & rollback", "Regex scripting", "Visual lorebooks"],
  },
  {
    id: "fastchat",
    name: "FastChat & Chatbot Arena",
    repo: "lm-sys/FastChat",
    url: "https://github.com/lm-sys/FastChat",
    category: "serving",
    description: "Open platform for training, serving, and evaluating LLMs, powering the LMSYS Chatbot Arena.",
    tags: ["Leaderboard", "Evaluation", "Serving", "Multi-Worker"],
    features: ["Side-by-side blind evaluation", "Distributed model serving", "Elo rating benchmark", "OpenAI-compatible server"],
  },
  {
    id: "ollama",
    name: "Ollama",
    repo: "ollama/ollama",
    url: "https://github.com/ollama/ollama",
    category: "serving",
    description: "Run Gemma, Llama 3, Mistral, and other large language models locally with a simple CLI and API.",
    tags: ["Local Daemon", "Model Registry", "CLI", "GPU Acceleration"],
    features: ["Modelfile custom prompts", "Fast GGUF quantization", "REST API endpoint", "Multi-GPU orchestration"],
  },
  {
    id: "vllm",
    name: "vLLM",
    repo: "vllm-project/vllm",
    url: "https://github.com/vllm-project/vllm",
    category: "serving",
    description: "High-throughput and memory-efficient LLM inference and serving engine with PagedAttention.",
    tags: ["High Throughput", "PagedAttention", "Production", "Serving"],
    features: ["Continuous batching", "Parallel sampling", "Tensor parallelism", "OpenAI REST API"],
  },
  {
    id: "gemini-cookbook",
    name: "Google Gemini Cookbook",
    repo: "google-gemini/cookbook",
    url: "https://github.com/google-gemini/cookbook",
    category: "cookbooks",
    description: "Official repository of Gemini API recipes, function calling, multimodal grounding, and agents.",
    tags: ["Google", "Gemini API", "Tool Calling", "Multimodal"],
    features: ["Structured output examples", "Search & code execution grounding", "Audio & video processing", "Thinking guides"],
  },
  {
    id: "openai-cookbook",
    name: "OpenAI Cookbook",
    repo: "openai/openai-cookbook",
    url: "https://github.com/openai/openai-cookbook",
    category: "cookbooks",
    description: "Guides, code examples, and best practices for building with OpenAI models and embeddings.",
    tags: ["OpenAI", "RAG", "Fine-Tuning", "Embeddings"],
    features: ["Vector search patterns", "Function calling recipes", "Evaluation suites", "API error handling"],
  },
  {
    id: "claude-cookbooks",
    name: "Anthropic Claude Cookbooks",
    repo: "anthropics/claude-cookbooks",
    url: "https://github.com/anthropics/claude-cookbooks",
    category: "cookbooks",
    description: "Hands-on code examples and prompt engineering guides using Anthropic's Claude models.",
    tags: ["Anthropic", "Claude", "XML Prompting", "Computer Use"],
    features: ["XML-structured thinking", "Tool use & function calling", "Long-context retrieval", "Prompt caching"],
  },
];

interface OpenSourceInterfacesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const OpenSourceInterfacesModal: React.FC<OpenSourceInterfacesModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<"all" | "chat" | "local" | "serving" | "cookbooks">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return OPEN_SOURCE_INTERFACES.filter((item) => {
      if (activeTab !== "all" && item.category !== activeTab) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.repo.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [activeTab, searchQuery]);

  const handleCopyUrl = async (item: InterfaceItem) => {
    const ok = await copyToClipboard(item.url);
    if (!ok) {
      toast.error("Clipboard access denied by browser.");
      return;
    }
    setCopiedId(item.id);
    toast.success(`Copied repository link for ${item.name}`);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()} modal={true}>
      <DialogContent className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[92vw] max-w-4xl h-[85vh] max-h-[800px] z-50 shadow-lg bg-background border border-border/60 rounded-xl flex flex-col p-0 gap-0 overflow-hidden font-sans">
        {/* Header */}
        <DialogHeader className="px-6 py-4 border-b shrink-0 bg-muted/20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary/10 text-primary">
                <Github className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold tracking-tight text-foreground flex items-center gap-2">
                  Open Source LLM Interfaces &amp; Codebases
                  <span className="text-xs font-mono font-normal tabular-nums text-muted-foreground">
                    · {OPEN_SOURCE_INTERFACES.length} repositories
                  </span>
                </DialogTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Curated reference directory of leading open source LLM frontends, local execution workbenches, and API cookbooks.
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Done
            </Button>
          </div>

          {/* Search & Category Filter Toolbar */}
          <div className="flex items-center gap-2 mt-4 pt-3 border-t border-border/15">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search interfaces, frameworks, tags..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-8 text-xs bg-background/80 border-border/25 rounded-xl"
              />
            </div>

            <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-xl border border-border/20">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "chat", label: "Chat UIs" },
                  { id: "local", label: "Local-First" },
                  { id: "serving", label: "Serving" },
                  { id: "cookbooks", label: "Cookbooks" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer",
                    activeTab === tab.id
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </DialogHeader>

        {/* Directory Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3.5">
          {filteredItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
              <Github className="w-10 h-10 text-muted-foreground/30 mb-2" />
              <p className="text-sm font-semibold">No matching repositories found</p>
              <p className="text-xs text-muted-foreground/80 mt-1">Try clearing your search query filter.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredItems.map((item) => (
                <div
                  key={item.id}
                  className="bg-card/60 hover:bg-card/90 border border-border/25 hover:border-primary/40 rounded-xl p-4 transition-all duration-200 flex flex-col justify-between gap-3 shadow-2xs group"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="p-1.5 rounded-lg bg-primary/10 text-primary shrink-0">
                          <Layers className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground truncate group-hover:text-primary transition-colors">
                            {item.name}
                          </h4>
                          <span className="font-mono text-[11px] text-muted-foreground/80 truncate block">
                            {item.repo}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopyUrl(item)}
                          className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                          title="Copy repository link"
                          aria-label={`Copy repository link for ${item.name}`}
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <a
                          href={isSafeHttpUrl(item.url) ? item.url : "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-md hover:bg-primary/10 text-muted-foreground hover:text-primary cursor-pointer transition-colors"
                          title="Open repository in new tab"
                          aria-label={`Open ${item.name} repository in new tab`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>

                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                      {item.description}
                    </p>

                    {/* Features list */}
                    <div className="grid grid-cols-2 gap-1 pt-1.5 border-t border-border/30 text-[11px] text-muted-foreground/90">
                      {item.features.map((feat, fIdx) => (
                        <div key={fIdx} className="flex items-center gap-1.5 truncate">
                          <span className="text-primary/70 font-mono shrink-0" aria-hidden="true">–</span>
                          <span className="truncate">{feat}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Tags footer */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-border/30">
                    {item.tags.map((tag, tIdx) => (
                      <span
                        key={tIdx}
                        className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-muted/60 text-muted-foreground border border-border/30"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t bg-muted/15 flex items-center justify-between text-[11px] text-muted-foreground shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>Click any card link to explore the open source architecture and design system.</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="text-xs h-7 px-3 text-muted-foreground hover:text-foreground"
            onClick={onClose}
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
