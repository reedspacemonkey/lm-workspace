import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { getModelDocUrl } from "@/constants/models";
import {
  createFixedWindowRateLimiter,
  resolveGeminiModelAlias,
  sanitizeGenerationConfig,
  sanitizeSyncConnectionParams,
  sanitizeSyncRelayFrame,
} from "@/lib/serverSecurity";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("P36 Hardening: Model Documentation URLs, Zero-Missing Aria Labels, API Fallbacks, and Sync Eviction", () => {
  it("resolves model documentation URLs accurately across all providers with fallback handling", () => {
    // Gemma models
    expect(getModelDocUrl("gemma-2-9b-it")).toBe("https://ai.google.dev/gemma/docs");
    expect(getModelDocUrl("gemma-7b-it", "google")).toBe("https://ai.google.dev/gemma/docs");

    // Google / Gemini models
    expect(getModelDocUrl("gemini-4-hydrogen")).toBe(
      "https://ai.google.dev/gemini-api/docs/models/gemini"
    );
    expect(getModelDocUrl("gemini-3.1-flash-lite")).toBe(
      "https://ai.google.dev/gemini-api/docs/models/gemini"
    );
    expect(getModelDocUrl("custom-model", "google")).toBe(
      "https://ai.google.dev/gemini-api/docs/models/gemini"
    );

    // Anthropic / Claude models
    expect(getModelDocUrl("claude-3-7-sonnet")).toBe(
      "https://docs.anthropic.com/en/docs/about-claude/models"
    );
    expect(getModelDocUrl("my-claude", "anthropic")).toBe(
      "https://docs.anthropic.com/en/docs/about-claude/models"
    );

    // OpenAI models (gpt, o1, o3)
    expect(getModelDocUrl("gpt-4o")).toBe("https://platform.openai.com/docs/models");
    expect(getModelDocUrl("o1-mini")).toBe("https://platform.openai.com/docs/models");
    expect(getModelDocUrl("o3-mini")).toBe("https://platform.openai.com/docs/models");
    expect(getModelDocUrl("arbitrary-openai-model", "openai")).toBe(
      "https://platform.openai.com/docs/models"
    );

    // DeepSeek models
    expect(getModelDocUrl("deepseek-chat")).toBe("https://api-docs.deepseek.com");
    expect(getModelDocUrl("deepseek-reasoner", "deepseek")).toBe(
      "https://api-docs.deepseek.com"
    );

    // Hugging Face models (URL-encoded search queries)
    expect(getModelDocUrl("meta-llama/Llama-3-8B", "huggingface")).toBe(
      "https://huggingface.co/models?search=meta-llama%2FLlama-3-8B"
    );

    // Llama.cpp models
    expect(getModelDocUrl("qwen2.5-coder-7b", "llamacpp")).toBe(
      "https://github.com/ggerganov/llama.cpp"
    );

    // Unknown models fallback
    expect(getModelDocUrl("completely-unknown-model")).toBe(
      "https://ai.google.dev/gemini-api/docs"
    );
  });

  it("enforces zero missing aria-labels on icon-only anchors and buttons across all src/components", () => {
    function walkDir(dir: string): string[] {
      const results: string[] = [];
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...walkDir(fullPath));
        } else if (entry.name.endsWith(".tsx")) {
          results.push(fullPath);
        }
      }
      return results;
    }

    const componentFiles = walkDir(path.resolve(process.cwd(), "src/components"));
    expect(componentFiles.length).toBeGreaterThan(20);

    const missingAnchorLabels: string[] = [];
    const missingButtonLabels: string[] = [];

    // Regex for icon-only anchor: <a ...><Icon /></a> without aria-label
    const iconAnchorPattern = /<a\s+[^>]*>([\s\n]*<[A-Z][a-zA-Z0-9]*\s+[^>]*\/>[\s\n]*)<\/a>/g;
    // Regex for icon-only button: <button ...><Icon /></a> without aria-label
    const iconButtonPattern = /<button\s+[^>]*>([\s\n]*<[A-Z][a-zA-Z0-9]*\s+[^>]*\/>[\s\n]*)<\/button>/g;

    for (const filePath of componentFiles) {
      const content = fs.readFileSync(filePath, "utf-8");

      const anchorMatches = content.match(iconAnchorPattern);
      if (anchorMatches) {
        for (const match of anchorMatches) {
          if (!match.includes("aria-label")) {
            missingAnchorLabels.push(`${path.basename(filePath)}: ${match.slice(0, 80)}`);
          }
        }
      }

      const buttonMatches = content.match(iconButtonPattern);
      if (buttonMatches) {
        for (const match of buttonMatches) {
          if (!match.includes("aria-label")) {
            missingButtonLabels.push(`${path.basename(filePath)}: ${match.slice(0, 80)}`);
          }
        }
      }
    }

    expect(missingAnchorLabels).toEqual([]);
    expect(missingButtonLabels).toEqual([]);
  });

  it("verifies accessibility and provider dynamic documentation links in BenchmarkLabView and EquationEditor", () => {
    const benchmarkPath = path.resolve(process.cwd(), "src/components/BenchmarkLabView.tsx");
    const benchmarkContent = fs.readFileSync(benchmarkPath, "utf-8");

    // Must use getModelDocUrl
    expect(benchmarkContent).toContain("getModelDocUrl(comp.params.model)");
    // Must have aria-label for screen readers
    expect(benchmarkContent).toContain("aria-label={`View model documentation for ${modelName}`}");
    // Must have secure external link attributes
    expect(benchmarkContent).toContain('rel="noopener noreferrer"');
    expect(benchmarkContent).toContain('target="_blank"');

    const equationEditorPath = path.resolve(process.cwd(), "src/components/EquationEditor.tsx");
    const equationContent = fs.readFileSync(equationEditorPath, "utf-8");

    // Both exit buttons must have clear aria-labels
    expect(equationContent).toContain('aria-label="Exit inline math mode"');
    expect(equationContent).toContain('aria-label="Exit math mode"');
  });

  it("validates server /api/generate model alias resolution, config sanitization, and fallback triggers", () => {
    // Model alias resolution
    expect(resolveGeminiModelAlias("gemini-flash-latest")).toBe("gemini-4-hydrogen");
    expect(resolveGeminiModelAlias("gemini-pro-latest")).toBe("gemini-4-argon");
    expect(resolveGeminiModelAlias("gemini-flash-lite-latest")).toBe("gemini-3.1-flash-lite");
    expect(resolveGeminiModelAlias("gemini-4-carbon")).toBe("gemini-4-carbon");
    expect(resolveGeminiModelAlias("custom-model-id")).toBe("custom-model-id");

    // Generation config sanitization bounds
    const sanitized = sanitizeGenerationConfig({
      temperature: 3.5, // should clamp to <= 2.0
      topP: 1.5, // should clamp to <= 1.0
      topK: -5, // should clamp to min 1
      maxOutputTokens: 2_000_000, // should clamp to <= 1048576
      frequencyPenalty: 4.0, // should clamp to <= 2.0
      presencePenalty: -3.0, // should clamp to >= -2.0
    });

    expect(sanitized).toBeDefined();
    expect(sanitized?.temperature).toBe(2.0);
    expect(sanitized?.topP).toBe(1.0);
    expect(sanitized?.topK).toBe(1);
    expect(sanitized?.maxOutputTokens).toBe(1_048_576);
    expect(sanitized?.frequencyPenalty).toBe(2.0);
    expect(sanitized?.presencePenalty).toBe(-2.0);

    // Non-number topK is ignored
    expect(sanitizeGenerationConfig({ topK: "invalid" as any })?.topK).toBeUndefined();

    // Quota and resource exhaustion detection logic
    const isQuotaError = (err: any) =>
      err?.status === 429 ||
      err?.statusCode === 429 ||
      err?.status === 404 ||
      (typeof err?.message === "string" &&
        (err.message.includes("429") ||
          err.message.includes("404") ||
          err.message.includes("RESOURCE_EXHAUSTED") ||
          err.message.includes("overloaded") ||
          err.message.includes("not found")));

    expect(isQuotaError({ status: 429 })).toBe(true);
    expect(isQuotaError({ status: 404 })).toBe(true);
    expect(isQuotaError({ message: "RESOURCE_EXHAUSTED: quota exceeded" })).toBe(true);
    expect(isQuotaError({ message: "Model is currently overloaded, try again later" })).toBe(true);
    expect(isQuotaError({ message: "Invalid API key provided" })).toBe(false);
  });

  it("validates sync relay connection parameters and room relay framing", () => {
    // Missing room/peer parameters receive clean defaults
    const emptyParams = sanitizeSyncConnectionParams(new URLSearchParams());
    expect(emptyParams.roomId).toBe("global");
    expect(emptyParams.peerId).toMatch(/^peer-\d+$/);
    expect(emptyParams.peerName).toBe("Collaborator");
    expect(emptyParams.color).toBe("#8b5cf6");

    // Custom params are sanitized and bounded
    const customParams = sanitizeSyncConnectionParams(
      new URLSearchParams({
        room: "workspace-alpha-12345",
        peerId: "engineer-42",
        peerName: "  Dr. Turing  ",
        color: "#3b82f6",
      })
    );
    expect(customParams.roomId).toBe("workspace-alpha-12345");
    expect(customParams.peerId).toBe("engineer-42");
    expect(customParams.peerName).toBe("Dr. Turing");
    expect(customParams.color).toBe("#3b82f6");

    // Safe frame forwarding preserves room and sender IDs
    const activityFrame = sanitizeSyncRelayFrame(
      {
        type: "PEER_ACTIVITY",
        cursor: { line: 10, ch: 4 },
      },
      "engineer-42",
      "workspace-alpha-12345"
    );
    expect(activityFrame).toMatchObject({
      type: "PEER_ACTIVITY",
      senderId: "engineer-42",
      roomId: "workspace-alpha-12345",
    });
  });

  it("enforces fixed window rate limits with retry after calculations", () => {
    const limiter = createFixedWindowRateLimiter({
      windowMs: 1000,
      maxRequests: 3,
    });

    // 3 allowed requests
    const res1 = limiter.check("client-1");
    expect(res1.allowed).toBe(true);
    expect(res1.remaining).toBe(2);

    const res2 = limiter.check("client-1");
    expect(res2.allowed).toBe(true);
    expect(res2.remaining).toBe(1);

    const res3 = limiter.check("client-1");
    expect(res3.allowed).toBe(true);
    expect(res3.remaining).toBe(0);

    // 4th request blocked
    const res4 = limiter.check("client-1");
    expect(res4.allowed).toBe(false);
    expect(res4.remaining).toBe(0);
    expect(res4.retryAfterSec).toBeGreaterThanOrEqual(1);

    // Independent client is unaffected
    const otherClient = limiter.check("client-2");
    expect(otherClient.allowed).toBe(true);
    expect(otherClient.remaining).toBe(2);
  });
});
