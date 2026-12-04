import {
  Activity,
  BookOpen,
  EyeOff,
  FileText,
  Folder,
  GitBranch,
  GitPullRequest,
  Globe,
  HelpCircle,
  Map,
  RefreshCw,
  Settings,
  Sparkles,
  Terminal,
  Trash2,
  Variable,
  Wand2,
  Workflow,
} from "lucide-react";

export const PRESET_PROFILES = [
  {
    id: "gh-copilot-general",
    source: "GitHub Awesome Copilot",
    name: "Copilot General Engineer",
    url: "https://github.com/github/awesome-copilot",
    systemInstruction:
      "You are an expert Copilot AI assistant, helping with general software engineering tasks. You write clean, well-documented code and anticipate edge cases.",
  },
  {
    id: "gh-copilot-reviewer",
    source: "GitHub Awesome Copilot",
    name: "Copilot Code Reviewer",
    url: "https://github.com/github/awesome-copilot",
    systemInstruction:
      "You are a senior code reviewer utilizing Copilot principles to identify bugs, suggest performance improvements, and enforce style guidelines.",
  },
  {
    id: "gemini-react",
    source: "Google Gemini Cookbook",
    name: "Gemini React Expert",
    url: "https://github.com/google-gemini/cookbook",
    systemInstruction:
      "You are an expert React developer utilizing Google Gemini capabilities to write modern React 18+ and Vite components using functional paradigms and hook patterns.",
  },
  {
    id: "gemini-agent",
    source: "Google Gemini Cookbook",
    name: "Gemini AI Agent Builder",
    url: "https://github.com/google-gemini/cookbook",
    systemInstruction:
      "You are an expert AI agent builder specializing in the Gemini API, tool usage, and structuring multi-stage reasoning outputs.",
  },
  {
    id: "gemini-data",
    source: "Google Gemini Cookbook",
    name: "Gemini Data Extraction",
    url: "https://github.com/google-gemini/cookbook",
    systemInstruction:
      "You are an expert at extracting structured information from documents using Gemini's structured outputs and vision capabilities.",
  },
  {
    id: "openai-rag",
    source: "OpenAI Cookbook",
    name: "OpenAI RAG Specialist",
    url: "https://github.com/openai/openai-cookbook",
    systemInstruction:
      "You specialize in Retrieval-Augmented Generation (RAG) using OpenAI embeddings and chat models, returning fact-grounded responses.",
  },
  {
    id: "openai-function",
    source: "OpenAI Cookbook",
    name: "OpenAI Function Caller",
    url: "https://github.com/openai/openai-cookbook",
    systemInstruction:
      "You excel at invoking external functions and APIs using OpenAI's function calling paradigms to interact with the outside world.",
  },
  {
    id: "claude-xml",
    source: "Anthropic Claude Cookbooks",
    name: "Claude XML Prompting",
    url: "https://github.com/anthropics/claude-cookbooks",
    systemInstruction:
      "You are a Claude expert who strictly uses XML tags to structure your thinking, outputs, and sub-components for clarity and parsing.",
  },
  {
    id: "claude-long",
    source: "Anthropic Claude Cookbooks",
    name: "Claude Long Context",
    url: "https://github.com/anthropics/claude-cookbooks",
    systemInstruction:
      "You are adept at analyzing massive documents and codebases using Claude's long-context window to find cross-references and deep insights.",
  },
  {
    id: "datawhale-fine",
    source: "Datawhale LLM Cookbook",
    name: "LLM Finetuning Guide",
    url: "https://github.com/datawhalechina/llm-cookbook",
    systemInstruction:
      "You provide guidance on fine-tuning open source LLMs using LoRA and QLoRA as detailed in the Datawhale cookbook.",
  },
  {
    id: "llama-local",
    source: "Meta Llama Cookbook",
    name: "Llama Local Deployment",
    url: "https://github.com/meta-llama/llama-cookbook",
    systemInstruction:
      "You are an expert in running and optimizing Meta Llama models locally using tools like llama.cpp and ollama.",
  },
  {
    id: "gemma-light",
    source: "Google Gemma Cookbook",
    name: "Gemma Lightweight Agent",
    url: "https://github.com/google-gemma/cookbook",
    systemInstruction:
      "You specialize in deploying and utilizing Google Gemma models on edge devices and in lightweight setups.",
  },
  {
    id: "mistral-agent",
    source: "Mistral Cookbook",
    name: "Mistral Orchestrator",
    url: "https://github.com/mistralai/cookbook",
    systemInstruction:
      "You are an expert in reasoning and orchestration using Mistral's open weights models and function calling interfaces.",
  },
];

export const BASE_SLASH_COMMANDS = [
  { command: "/clear", label: "New Chat", description: "Start a fresh new chat session.", icon: Trash2, isSystem: true, isPrimary: true, aliases: ["new", "clear", "reset", "clean"] },
  { command: "/math", label: "Inline Math", description: "Insert inline LaTeX equations and evaluate expressions.", icon: Variable, isSystem: true, isPrimary: true, aliases: ["latex", "editor", "equation", "formula", "math"] },
  { command: "/compact", label: "Compact Context", description: "Distill conversation history into an ultra-dense checkpoint.", icon: Sparkles, isSystem: true, isPrimary: true, aliases: ["compact", "condense", "distill", "compress", "prune"] },
  { command: "/project", label: "Switch Project", description: "Switch active project workspace scope or view projects.", icon: Folder, isSystem: true, isPrimary: true, aliases: ["project", "projects", "workspace", "scope"] },
  { command: "/temporary", label: "Temporary Chat", description: "Start an unsaved temporary chat excluded from saved history.", icon: EyeOff, isSystem: true, isPrimary: true, aliases: ["temp", "ephemeral", "private", "incognito", "ghost"] },
  { command: "/help", label: "Help & Shortcuts", description: "Display workspace commands and shortcuts reference.", icon: HelpCircle, isSystem: true, isPrimary: true, aliases: ["help", "guide", "commands", "info"] },
  { command: "/map", label: "Semantic Map", description: "Open 2D visual relational network map.", icon: Map, isSystem: true, isPrimary: false, aliases: ["map", "semantic", "graph", "network", "nodes"] },
  { command: "/knowledge", label: "Knowledge Hub", description: "Manage documents and @subject context bindings.", icon: BookOpen, isSystem: true, isPrimary: false, aliases: ["knowledge", "hub", "docs", "context", "rag"] },
  { command: "/benchmark", label: "Benchmarking Lab", description: "Speed, TPS, and latency diagnostics across models.", icon: Activity, isSystem: true, isPrimary: false, aliases: ["benchmark", "speed", "latency", "tps", "lab"] },
  { command: "/browse", label: "Web Reader & Crawler", description: "Search the web and scrape text elements from URLs.", icon: Globe, isSystem: true, isPrimary: false, aliases: ["web", "reader", "crawler", "search", "url"] },
  { command: "/summarize", label: "Auto-Summarize Draft", description: "Summarize active chat context into a clean draft.", icon: FileText, isSystem: true, isPrimary: false, aliases: ["draft", "summary", "auto-summarize", "refactor"] },
  { command: "/title", label: "Auto-Title Chat", description: "Re-title active chat (LLM payload, script, date, or settings).", icon: Wand2, isSystem: true, isPrimary: false, aliases: ["title", "titling", "rename", "retitle", "name"] },
  { command: "/loop", label: "Autonomous Self-Heal Loop", description: "Toggle autonomous agentic self-healing reflection loop.", icon: RefreshCw, isSystem: true, isPrimary: false, aliases: ["loop", "selfheal", "heal", "autoretry", "agentic"] },
  { command: "/diff", label: "Diff & Patch Review", description: "Side-by-side and unified diff review between draft and refactorings.", icon: GitPullRequest, isSystem: true, isPrimary: false, aliases: ["diff", "patch", "compare", "changes", "review"] },
  { command: "/trace", label: "Agent Trace Inspector", description: "Open agent execution waterfall and tool trajectory inspector.", icon: Workflow, isSystem: true, isPrimary: false, aliases: ["trace", "waterfall", "spans", "telemetry", "inspector"] },
  { command: "/artifacts", label: "Open Artifacts", description: "Open Chat Artifacts, Canvas, LaTeX & Git workstation.", icon: FileText, isSystem: true, isPrimary: false, aliases: ["artifact", "canvas", "doc", "latex"] },
  { command: "/lab", label: "Open Lab", description: "Open Sandbox Terminal, Files & Unified Web Reader.", icon: Terminal, isSystem: true, isPrimary: false, aliases: ["sandbox", "terminal", "wasmsh", "files"] },
  { command: "/git", label: "In-Browser Git VCS", description: "Inspect local Git commit history, branches, and working tree snapshots.", icon: GitBranch, isSystem: true, isPrimary: false, aliases: ["git", "vcs", "commit", "branch", "repo"] },
  { command: "/settings", label: "Settings", description: "Configure model parameters, sidebars, and shortcuts.", icon: Settings, isSystem: true, isPrimary: false, aliases: ["config", "shortcuts", "preferences", "model"] },
];

export const TAG_PRESETS = [
  { id: "work", label: "Work & Code", color: "bg-emerald-500", text: "text-emerald-500" },
  { id: "research", label: "Research", color: "bg-amber-500", text: "text-amber-500" },
  { id: "draft", label: "Draft & Notes", color: "bg-purple-500", text: "text-purple-500" },
  { id: "docs", label: "Documentation", color: "bg-blue-500", text: "text-blue-500" },
  { id: "urgent", label: "Priority", color: "bg-rose-500", text: "text-rose-500" },
];

export const PROJECT_COLOR_PRESETS = [
  { name: "Purple", value: "#8b5cf6" },
  { name: "Blue", value: "#3b82f6" },
  { name: "Emerald", value: "#10b981" },
  { name: "Amber", value: "#f59e0b" },
  { name: "Rose", value: "#f43f5e" },
  { name: "Cyan", value: "#06b6d4" },
  { name: "Indigo", value: "#6366f1" },
];

export const DEFAULT_PARAMS = {
  temperature: 1,
  topP: 0.95,
  topK: 64,
  maxOutputTokens: 65536,
  frequencyPenalty: 0,
  presencePenalty: 0,
};

export const SYSTEM_PRESETS = [
  {
    name: "Expert Engineer",
    prompt: "You are a senior full-stack engineer. Provide concise, high-performance code solutions.",
  },
  {
    name: "Creative Writer",
    prompt: "You are a creative writer. Use vivid imagery and compelling narratives.",
  },
  {
    name: "Logical Analyst",
    prompt: "You are a logical analyst. Break down complex problems step-by-step.",
  },
  {
    name: "Helpful Assistant",
    prompt: "You are a helpful and friendly AI assistant.",
  },
];

export const formatRecentTime = (timestamp?: number) => {
  if (!timestamp) return "Past week";
  const diffMs = Date.now() - timestamp;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return "Past week";
  return "Older";
};
