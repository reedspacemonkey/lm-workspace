import { describe, expect, it } from "vitest";
import {
  MODELS,
  MODEL_BY_ID,
  MODELS_BY_PROVIDER,
  getModelById,
  getModelDisplayName,
  getModelsForProvider,
} from "@/constants/models";
import {
  calculateContextBudget,
  computeSessionHeaderMetrics,
  estimateAttachmentTokens,
  estimateHistoryTokens,
  formatContextBudget,
} from "@/lib/workspaceHelpers";
import type { Message } from "@/services/geminiService";

describe("P18 Modules: Indexed Model Registry & O(1) Budget/Session Helpers", () => {
  it("indexes all MODELS into MODEL_BY_ID and MODELS_BY_PROVIDER consistently", () => {
    expect(MODEL_BY_ID.size).toBe(MODELS.length);
    for (const model of MODELS) {
      expect(getModelById(model.id)).toEqual(model);
      expect(getModelDisplayName(model.id)).toBe(model.name);
      expect(getModelsForProvider(model.provider)).toContainEqual(model);
    }

    const totalGrouped = Array.from(MODELS_BY_PROVIDER.values()).reduce(
      (sum, bucket) => sum + bucket.length,
      0
    );
    expect(totalGrouped).toBe(MODELS.length);
  });

  it("handles unknown, custom, empty, or nullish model IDs gracefully", () => {
    expect(getModelById("custom-finetuned-llama")).toBeUndefined();
    expect(getModelById(null)).toBeUndefined();
    expect(getModelDisplayName("custom-finetuned-llama")).toBe("custom-finetuned-llama");
    expect(getModelDisplayName(undefined, "Primary")).toBe("Primary");
    expect(getModelDisplayName("", "Fallback")).toBe("Fallback");
    expect(getModelsForProvider("non-existent-provider")).toEqual([]);
  });

  it("keeps modular memoizable token helpers 100% consistent with calculateContextBudget", () => {
    const messages: Message[] = [
      { id: "m1", role: "user", content: "Explain FlashAttention-3 tiling.", timestamp: 1000 },
      {
        id: "m2",
        role: "model",
        content: "FlashAttention-3 overlaps WGMMA and TMA async copy.",
        timestamp: 2000,
        timing: { ttft: 120, total: 800, tokens: 42 },
      },
    ];
    const attachedFiles = [
      { data: "a".repeat(1000) }, // 100 tokens
      {}, // default 258 image/binary token estimate
    ];
    const input = "Compare KV cache quantization vs sliding window";
    const systemInstruction = "Be concise and mathematically precise.";

    const attachTokens = estimateAttachmentTokens(attachedFiles);
    const historyTokens = estimateHistoryTokens(messages);
    const promptTokens = Math.round(input.length / 4) + attachTokens;
    const sysTokens = Math.round(systemInstruction.length / 4);

    const direct = calculateContextBudget(input, attachedFiles, messages, systemInstruction);
    const composed = formatContextBudget(promptTokens, historyTokens, sysTokens);

    expect(attachTokens).toBe(358);
    expect(historyTokens).toBe(Math.round("Explain FlashAttention-3 tiling.".length / 4) + 42);
    expect(composed).toEqual(direct);
    expect(composed.isCacheEligible).toBe(false);
  });

  it("flags prompt cache eligibility at the 32,768 token boundary", () => {
    const below = formatContextBudget(1000, 31000, 767);
    const exact = formatContextBudget(1000, 31000, 768);

    expect(below.totalEstimatedContextTokens).toBe(32767);
    expect(below.isCacheEligible).toBe(false);
    expect(exact.totalEstimatedContextTokens).toBe(32768);
    expect(exact.isCacheEligible).toBe(true);
  });

  it("computes WorkspaceHeader session metrics in a single pass accurately", () => {
    const messages: Message[] = [
      {
        id: "1",
        role: "user",
        content: "Analyze data.csv",
        timestamp: 1,
        files: [{ mimeType: "text/csv", data: "YWJj", name: "data.csv" }],
      },
      {
        id: "2",
        role: "model",
        content: "Summary completed.",
        timestamp: 2,
      },
      {
        id: "3",
        role: "user",
        content: "Plot distribution",
        timestamp: 3,
        files: [
          { mimeType: "image/png", data: "eHl6", name: "a.png" },
          { mimeType: "image/png", data: "eHl6", name: "b.png" },
        ],
      },
    ];

    const metrics = computeSessionHeaderMetrics(messages);
    const joinedLength = messages.map((m) => m.content).join("\n").length;

    expect(metrics).toEqual({
      totalMsgs: 3,
      totalUserMsgs: 2,
      totalAssistantMsgs: 1,
      totalTokens: Math.ceil(joinedLength / 4),
      totalFilesCount: 3,
    });
    expect(computeSessionHeaderMetrics([])).toEqual({
      totalMsgs: 0,
      totalUserMsgs: 0,
      totalAssistantMsgs: 0,
      totalTokens: 0,
      totalFilesCount: 0,
    });
  });
});
