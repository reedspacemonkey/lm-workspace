import type { GenerationParams } from "@/services/geminiService";

export const PROVIDERS = [
  { id: "google", name: "Google Gemini" },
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

export function isConfiguredModelId(modelId?: string | null): boolean {
  if (!modelId) return false;
  const trimmed = modelId.trim();
  if (!trimmed) return false;
  return (
    Boolean(getModelById(trimmed)) ||
    Object.prototype.hasOwnProperty.call(RESOLVED_MODEL_DISPLAY_NAMES, trimmed) ||
    trimmed === "llamacpp-local"
  );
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
  { context: string; maxOutputTokens: number; bestFor: string; desc: string; tags: string[] }
> = {
  "gemini-flash-latest": {
    context: "1,048,576",
    maxOutputTokens: 65536,
    bestFor:
      "Everyday coding, multi-step agentic workflows, web crawling synthesis, and rapid reasoning.",
    desc: "Gemini 4 Hydrogen — default flagship Flash model balancing high intelligence, tool use, and low latency.",
    tags: ["Default", "Gemini 4", "Multimodal", "Thinking"],
  },
  "gemini-pro-latest": {
    context: "2,097,152",
    maxOutputTokens: 65536,
    bestFor:
      "Complex reasoning, architectural planning, mathematical proofs, and long-context analysis.",
    desc: "Gemini 4 Argon — high-capability reasoning model built for coding, math, STEM, and multi-turn planning.",
    tags: ["Reasoning", "2M Context", "Gemini 4"],
  },
  "gemini-flash-lite-latest": {
    context: "1,048,576",
    maxOutputTokens: 65536,
    bestFor:
      "High-throughput generation, ultra-low latency requests, summarization, and lightweight extraction.",
    desc: "Gemini 3.1 Flash Lite — lightweight multimodal model tuned for fast time-to-first-token and fallback resilience.",
    tags: ["Ultra-Fast", "Lightweight", "Thinking"],
  },
  "gemini-4-carbon": {
    context: "2,097,152",
    maxOutputTokens: 65536,
    bestFor:
      "Maximum-depth architectural design, root-cause debugging, scientific proofs, and security auditing.",
    desc: "Gemini 4 Carbon — deepest reasoning tier for hardest engineering and research tasks.",
    tags: ["Deep Reasoning", "2M Context", "Gemini 4"],
  },
  // Local Llama.cpp
  "llamacpp-local": {
    context: "131,072",
    maxOutputTokens: 32768,
    bestFor: "Private offline inference, custom GGUF models, and local OpenAI-compatible endpoints.",
    desc: "Local Llama.cpp Server — connects directly to your self-hosted llama-server or LM Studio /v1/chat/completions endpoint.",
    tags: ["Local", "Offline", "Llama.cpp"],
  },
};

export function getModelMaxOutputTokens(modelId?: string | null): number {
  if (!modelId) return 65536;
  const trimmed = modelId.trim();
  const normalized =
    trimmed === "gemini-4-hydrogen" || trimmed === "gemini-flash"
      ? "gemini-flash-latest"
      : trimmed === "gemini-4-argon" || trimmed === "gemini-pro"
        ? "gemini-pro-latest"
        : trimmed === "gemini-3.1-flash-lite" || trimmed === "gemini-flash-lite"
          ? "gemini-flash-lite-latest"
          : trimmed;
  if (MODEL_DETAILS[normalized]?.maxOutputTokens) {
    return MODEL_DETAILS[normalized].maxOutputTokens;
  }
  if (normalized.toLowerCase().startsWith("gemma")) {
    return 32768;
  }
  return 65536;
}

export const DEFAULT_GENERATION_PARAMS: GenerationParams = {
  model: "gemini-flash-latest",
  thinking: "none",
  systemInstruction: "",
  googleSearch: false,
  enablePython: false,
  enableWorkspace: false,
  enableUrlReader: false,
  enableHtmlWidget: false,
  enableGraphing: true,
  enableWorkspaceDocs: false,
  structuredOutputEnabled: false,
  responseSchemaJson: "",
  toolsJson: "",
  temperature: 1,
  topP: 0.95,
  topK: 64,
  maxOutputTokens: 65536,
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
