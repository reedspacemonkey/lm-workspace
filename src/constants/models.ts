import type { GenerationParams } from "@/services/geminiService";

export const PROVIDERS = [
  { id: "google", name: "Google Gemini" },
  { id: "openai", name: "OpenAI" },
  { id: "anthropic", name: "Anthropic Claude" },
  { id: "deepseek", name: "DeepSeek" },
  { id: "huggingface", name: "Hugging Face / Open" },
  { id: "llamacpp", name: "Llama.cpp (Local)" },
];

export const isThinkingSupportedForModel = (modelId: string): boolean => {
  if (!modelId) return false;
  return modelId.includes("gemini") && !modelId.includes("1.5");
};

export interface ThinkingLevelOption {
  level: string;
  label: string;
  desc: string;
}

export const THINKING_LEVEL_OPTIONS: readonly ThinkingLevelOption[] = [
  { level: "none", label: "Off", desc: "Direct response" },
  { level: "fast", label: "Minimal", desc: "Fast reasoning (Flash Lite)" },
  { level: "low", label: "Low", desc: "Light planning" },
  { level: "medium", label: "Medium", desc: "Balanced reasoning" },
  { level: "high", label: "High", desc: "Deep reasoning" },
];

export const THINKING_LEVEL_LABELS: Record<string, string> = {
  none: "Off",
  fast: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
};

export function getSupportedThinkingLevels(modelId?: string | null): ThinkingLevelOption[] {
  if (!modelId || !isThinkingSupportedForModel(modelId)) {
    return [THINKING_LEVEL_OPTIONS[0]];
  }
  const isFlashLite = modelId.includes("flash-lite");
  return THINKING_LEVEL_OPTIONS.filter((opt) => (opt.level === "fast" ? isFlashLite : true));
}

export function normalizeThinkingForModel(
  modelId?: string | null,
  thinking?: string | null
): NonNullable<GenerationParams["thinking"]> {
  const current = (thinking || "none") as NonNullable<GenerationParams["thinking"]>;
  if (!modelId || !isThinkingSupportedForModel(modelId)) {
    return "none";
  }
  if (current === "fast" && !modelId.includes("flash-lite")) {
    return "low";
  }
  return THINKING_LEVEL_LABELS[current] ? current : "none";
}

export function getThinkingLevelLabel(thinking?: string | null): string {
  return THINKING_LEVEL_LABELS[thinking || "none"] || "Off";
}

export const MODELS = [
  // Google
  { id: "gemini-flash-latest", name: "Gemini 4 Hydrogen", provider: "google" },
  { id: "gemini-pro-latest", name: "Gemini 4 Argon", provider: "google" },
  { id: "gemini-flash-lite-latest", name: "Gemini 3.1 Flash Lite", provider: "google" },
  { id: "gemini-4-carbon", name: "Gemini 4 Carbon", provider: "google" },
  // OpenAI
  { id: "gpt-4o", name: "GPT-4o", provider: "openai" },
  { id: "gpt-4o-mini", name: "GPT-4o Mini", provider: "openai" },
  { id: "o1", name: "o1 Reasoning", provider: "openai" },
  { id: "o3-mini", name: "o3-mini Reasoning", provider: "openai" },
  // Anthropic
  { id: "claude-3-5-sonnet", name: "Claude 3.5 Sonnet", provider: "anthropic" },
  { id: "claude-3-5-haiku", name: "Claude 3.5 Haiku", provider: "anthropic" },
  { id: "claude-3-opus", name: "Claude 3 Opus", provider: "anthropic" },
  // DeepSeek
  { id: "deepseek-v3", name: "DeepSeek-V3", provider: "deepseek" },
  { id: "deepseek-r1", name: "DeepSeek-R1 (Reasoning)", provider: "deepseek" },
  // Open / Hugging Face (Gemma)
  { id: "gemma-3n", name: "Gemma 3N", provider: "huggingface" },
  { id: "gemma-2-27b-it", name: "Gemma 2 27B IT", provider: "huggingface" },
  { id: "gemma-2-9b-it", name: "Gemma 2 9B IT", provider: "huggingface" },
  { id: "gemma-2-2b-it", name: "Gemma 2 2B IT", provider: "huggingface" },
  // Llama.cpp Local
  { id: "llamacpp-local", name: "Local Llama.cpp Server", provider: "llamacpp" },
];

export type ModelDescriptor = (typeof MODELS)[number];

export const MODEL_BY_ID: ReadonlyMap<string, ModelDescriptor> = new Map(
  MODELS.map((m) => [m.id, m])
);

export const getModelDocUrl = (modelId: string, provider?: string): string => {
  const prov = provider || MODEL_BY_ID.get(modelId)?.provider || "";
  if (modelId.startsWith("gemma")) {
    return "https://ai.google.dev/gemma/docs";
  }
  if (prov === "google" || modelId.startsWith("gemini")) {
    return "https://ai.google.dev/gemini-api/docs/models/gemini";
  }
  if (prov === "anthropic" || modelId.startsWith("claude")) {
    return "https://docs.anthropic.com/en/docs/about-claude/models";
  }
  if (prov === "openai" || modelId.startsWith("gpt") || modelId.startsWith("o1") || modelId.startsWith("o3")) {
    return "https://platform.openai.com/docs/models";
  }
  if (prov === "deepseek" || modelId.startsWith("deepseek")) {
    return "https://api-docs.deepseek.com";
  }
  if (prov === "huggingface") {
    return `https://huggingface.co/models?search=${encodeURIComponent(modelId)}`;
  }
  if (prov === "llamacpp") {
    return "https://github.com/ggerganov/llama.cpp";
  }
  return "https://ai.google.dev/gemini-api/docs";
};

export const MODELS_BY_PROVIDER: ReadonlyMap<string, ModelDescriptor[]> = (() => {
  const grouped = new Map<string, ModelDescriptor[]>();
  for (const model of MODELS) {
    const bucket = grouped.get(model.provider);
    if (bucket) {
      bucket.push(model);
    } else {
      grouped.set(model.provider, [model]);
    }
  }
  return grouped;
})();

const RESOLVED_MODEL_DISPLAY_NAMES: Record<string, string> = {
  "gemini-4-hydrogen": "Gemini 4 Hydrogen",
  "gemini-4-argon": "Gemini 4 Argon",
  "gemini-3.1-flash-lite": "Gemini 3.1 Flash Lite",
  "gemini-4-carbon": "Gemini 4 Carbon",
  "gemini-flash": "Gemini 4 Hydrogen",
  "gemini-pro": "Gemini 4 Argon",
  "gemini-flash-lite": "Gemini 3.1 Flash Lite",
};

export function getModelById(modelId?: string | null): ModelDescriptor | undefined {
  if (!modelId) return undefined;
  return MODEL_BY_ID.get(modelId);
}

export function getModelDisplayName(modelId?: string | null, fallback = "Unknown Model"): string {
  if (!modelId) return fallback;
  return MODEL_BY_ID.get(modelId)?.name || RESOLVED_MODEL_DISPLAY_NAMES[modelId] || modelId || fallback;
}

export function getModelContextWindowLimit(modelId?: string | null): number {
  if (!modelId) return 1048576;
  const normalized =
    modelId === "gemini-4-hydrogen"
      ? "gemini-flash-latest"
      : modelId === "gemini-4-argon"
      ? "gemini-pro-latest"
      : modelId === "gemini-3.1-flash-lite"
      ? "gemini-flash-lite-latest"
      : modelId;
  const raw = MODEL_DETAILS[normalized]?.context;
  if (!raw) return 1048576;
  const matches = raw.replace(/,/g, "").match(/\d+/g);
  if (!matches || matches.length === 0) return 1048576;
  const parsed = Number(matches[matches.length - 1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1048576;
}

export function formatModelContextBadge(limit: number): string {
  if (limit >= 1000000) {
    const millions = Math.round((limit / 1048576) * 10) / 10;
    return Number.isInteger(millions) ? `${millions}M` : `${millions.toFixed(1)}M`;
  }
  if (limit >= 1000) {
    return `${Math.round(limit / 1000)}k`;
  }
  return String(limit);
}

export function getModelsForProvider(providerId: string): ModelDescriptor[] {
  return MODELS_BY_PROVIDER.get(providerId) || [];
}

export const MODEL_DETAILS: Record<
  string,
  { context: string; bestFor: string; desc: string; tags: string[] }
> = {
  "gemini-flash-latest": {
    context: "1,048,576",
    bestFor:
      "Everyday coding, multi-step agentic workflows, web crawling synthesis, and rapid reasoning.",
    desc: "Gemini 4 Hydrogen — default flagship Flash model balancing high intelligence, tool use, and low latency.",
    tags: ["Default", "Gemini 4", "Multimodal", "Thinking"],
  },
  "gemini-pro-latest": {
    context: "2,097,152",
    bestFor:
      "Complex reasoning, architectural planning, mathematical proofs, and long-context analysis.",
    desc: "Gemini 4 Argon — high-capability reasoning model built for coding, math, STEM, and multi-turn planning.",
    tags: ["Reasoning", "2M Context", "Gemini 4"],
  },
  "gemini-flash-lite-latest": {
    context: "1,048,576",
    bestFor:
      "High-throughput generation, ultra-low latency requests, summarization, and lightweight extraction.",
    desc: "Gemini 3.1 Flash Lite — lightweight multimodal model tuned for fast time-to-first-token and fallback resilience.",
    tags: ["Ultra-Fast", "Lightweight", "Thinking"],
  },
  "gemini-4-carbon": {
    context: "2,097,152",
    bestFor:
      "Maximum-depth architectural design, root-cause debugging, scientific proofs, and security auditing.",
    desc: "Gemini 4 Carbon — deepest reasoning tier for hardest engineering and research tasks.",
    tags: ["Deep Reasoning", "2M Context", "Gemini 4"],
  },
  // OpenAI
  "gpt-4o": {
    context: "128,000",
    bestFor: "High-capability multimodal task resolution, logic, and rapid multi-step workflows.",
    desc: "OpenAI's flagship multimodal model. High intelligence, reliable code generation, and fast responses.",
    tags: ["Multimodal", "Flagship", "SOTA"],
  },
  "gpt-4o-mini": {
    context: "128,000",
    bestFor: "Everyday conversations, high-frequency low-complexity requests, and fast automation.",
    desc: "OpenAI's highly cost-efficient and lightweight smart model.",
    tags: ["Fast", "Cost-Efficient", "Lightweight"],
  },
  o1: {
    context: "128,000 to 200,000",
    bestFor: "Advanced math, science, algorithms, and extremely deep coding assignments.",
    desc: "OpenAI's reasoning model designed to spend more time thinking before answering.",
    tags: ["Reasoning", "Algorithms", "Deep Compute"],
  },
  "o3-mini": {
    context: "200,000",
    bestFor: "Fast-reasoning, science, technology, engineering, and programming (STEM).",
    desc: "OpenAI's latest cost-effective reasoning model. Extremely high rate of correct outputs in coding.",
    tags: ["Reasoning", "STEM", "Optimized"],
  },
  // Anthropic
  "claude-3-5-sonnet": {
    context: "200,000",
    bestFor: "Elite software engineering, complex system architecture design, and nuanced writing.",
    desc: "Anthropic's industry-leading model, renowned for unmatched coding capabilities and elegant writing.",
    tags: ["SOTA", "Coding", "Architectural"],
  },
  "claude-3-5-haiku": {
    context: "200,000",
    bestFor: "Rapid operations, API-driven workflows, and high-quality fast generation.",
    desc: "Anthropic's fastest model. Delivers intelligence equivalent to previous generation flagships at exceptional speeds.",
    tags: ["Ultra-Fast", "Nuanced", "Balanced"],
  },
  "claude-3-opus": {
    context: "200,000",
    bestFor: "Highly complex strategic analysis, mathematical execution, and deep comprehension.",
    desc: "Anthropic's premier high-complexity model for powerful deep reasoning tasks.",
    tags: ["Premium", "Deep Reading", "High Logic"],
  },
  // DeepSeek
  "deepseek-v3": {
    context: "128,000",
    bestFor: "Cost-efficient flagship general-purpose and specialized coding queries.",
    desc: "DeepSeek's powerful Mixture of Experts model offering exceptional performance-to-cost metrics.",
    tags: ["High Capability", "Mixture of Experts", "Efficient"],
  },
  "deepseek-r1": {
    context: "128,000",
    bestFor: "In-depth reasoning, math, logical deduction, and open source research.",
    desc: "SOTA open-source reasoning model with complete transparency into the generated thinking chain.",
    tags: ["Open Weights", "Reasoning", "Thinking Chain"],
  },
  // Open / Hugging Face (Gemma)
  "gemma-3n": {
    context: "8,192",
    bestFor: "On-device processing and state-of-the-art open weight reasoning.",
    desc: "A state-of-the-art multimodal open model built from the same research and technology as Gemini.",
    tags: ["Open Model", "Multimodal", "Hugging Face"],
  },
  "gemma-2-2b-it": {
    context: "8,192",
    bestFor: "Lightweight edge deployment, fast text generation.",
    desc: "The 2 billion parameter instruction-tuned Gemma 2 model.",
    tags: ["Open Model", "Lightweight", "Hugging Face"],
  },
  "gemma-2-9b-it": {
    context: "8,192",
    bestFor: "Balanced performance for general text tasks.",
    desc: "The 9 billion parameter instruction-tuned Gemma 2 model.",
    tags: ["Open Model", "Balanced", "Hugging Face"],
  },
  "gemma-2-27b-it": {
    context: "8,192",
    bestFor: "High-capability reasoning in an open weight model.",
    desc: "The 27 billion parameter instruction-tuned Gemma 2 model.",
    tags: ["Open Model", "Reasoning", "Hugging Face"],
  },
  functiongemma: {
    context: "8,192",
    bestFor: "Tool and function calling.",
    desc: "A fine-tuned Gemma model specialized for function calling and tool use.",
    tags: ["Open Model", "Tools", "Hugging Face"],
  },
  embeddinggemma: {
    context: "8,192",
    bestFor: "Text embeddings and semantic search.",
    desc: "A specialized Gemma model for generating high-quality text embeddings.",
    tags: ["Open Model", "Embeddings", "Hugging Face"],
  },
  paligemma: {
    context: "8,192",
    bestFor: "Vision-language tasks and image understanding.",
    desc: "An open vision-language model for image captioning and visual QA.",
    tags: ["Open Model", "Vision", "Hugging Face"],
  },
  shieldgemma: {
    context: "8,192",
    bestFor: "Safety classification and content moderation.",
    desc: "An open model designed for evaluating AI safety and filtering harmful content.",
    tags: ["Open Model", "Safety", "Hugging Face"],
  },
};

export const DEFAULT_GENERATION_PARAMS: GenerationParams = {
  model: "gemini-flash-latest",
  thinking: "none",
  systemInstruction: "",
  googleSearch: false,
  enableGraphing: true,
  enableWorkspaceDocs: false,
  toolsJson: "",
  temperature: 1,
  topP: 0.95,
  topK: 64,
  maxOutputTokens: 8192,
  frequencyPenalty: 0,
  presencePenalty: 0,
  stopSequences: [],
  llamacppEndpoint: "http://127.0.0.1:8080",
  minP: 0.05,
  tfsZ: 1.0,
  typicalP: 1.0,
  mirostatMode: 0,
  mirostatTau: 5.0,
  mirostatEta: 0.1,
  repeatPenalty: 1.1,
  safetySettings: [
    {
      category: "HARM_CATEGORY_HARASSMENT",
      threshold: "BLOCK_MEDIUM_AND_ABOVE",
    },
    {
      category: "HARM_CATEGORY_HATE_SPEECH",
      threshold: "BLOCK_MEDIUM_AND_ABOVE",
    },
    {
      category: "HARM_CATEGORY_SEXUALLY_EXPLICIT",
      threshold: "BLOCK_MEDIUM_AND_ABOVE",
    },
    {
      category: "HARM_CATEGORY_DANGEROUS_CONTENT",
      threshold: "BLOCK_MEDIUM_AND_ABOVE",
    },
  ],
};

export const applyModelSpecificParams = (baseParams: GenerationParams): GenerationParams => {
  const model = baseParams.model;
  if (!model) return baseParams;
  const normalizedThinking = normalizeThinkingForModel(model, baseParams.thinking);
  if (typeof localStorage !== "undefined") {
    try {
      const stored = localStorage.getItem(`uaw-model-params-${model}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const numOr = (val: unknown, fallback: number) =>
            typeof val === "number" && Number.isFinite(val) ? val : fallback;
          return {
            ...baseParams,
            thinking: normalizedThinking,
            temperature: numOr(parsed.temperature, baseParams.temperature),
            topP: numOr(parsed.topP, baseParams.topP),
            topK: numOr(parsed.topK, baseParams.topK),
            maxOutputTokens: numOr(parsed.maxOutputTokens, baseParams.maxOutputTokens),
            frequencyPenalty: numOr(parsed.frequencyPenalty, baseParams.frequencyPenalty),
            presencePenalty: numOr(parsed.presencePenalty, baseParams.presencePenalty),
          };
        }
      }
    } catch (e) {
      console.error("Error loading model-specific parameters", e);
    }
  }
  return {
    ...baseParams,
    thinking: normalizedThinking,
  };
};
