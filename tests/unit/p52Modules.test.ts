/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GENERATION_PARAMS,
  isConfiguredModelId,
} from "../../src/constants/models";
import {
  normalizeGenerationParams,
  normalizeLegacyModelId,
} from "../../src/constants/settings";

const ROOT = process.cwd();

describe("P52 Unavailable Model Fallback Normalization & Multi-Tab IndexedDB blocking()", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("falls back removed or unavailable model IDs to gemini-flash-latest while keeping configured runtimes", () => {
    expect(isConfiguredModelId("gemini-flash-latest")).toBe(true);
    expect(isConfiguredModelId("gemini-4-hydrogen")).toBe(true);
    expect(isConfiguredModelId("gemini-3.1-flash-lite")).toBe(true);
    expect(isConfiguredModelId("gemini-pro")).toBe(true);
    expect(isConfiguredModelId("llamacpp-local")).toBe(true);

    expect(isConfiguredModelId("gpt-4o")).toBe(false);
    expect(isConfiguredModelId("claude-3-5-sonnet")).toBe(false);
    expect(isConfiguredModelId("deepseek-chat")).toBe(false);
    expect(isConfiguredModelId("")).toBe(false);
    expect(isConfiguredModelId("   ")).toBe(false);

    // Removed/unavailable models fall back to DEFAULT_GENERATION_PARAMS.model
    expect(normalizeLegacyModelId("gpt-4o")).toBe(DEFAULT_GENERATION_PARAMS.model);
    expect(normalizeLegacyModelId("  claude-3-5-sonnet  ")).toBe(DEFAULT_GENERATION_PARAMS.model);
    expect(normalizeLegacyModelId("deepseek-chat")).toBe(DEFAULT_GENERATION_PARAMS.model);
    expect(normalizeLegacyModelId("hf/meta-llama/Llama-3.1-8B")).toBe(
      DEFAULT_GENERATION_PARAMS.model
    );
    expect(normalizeLegacyModelId("   ")).toBe(DEFAULT_GENERATION_PARAMS.model);

    // Valid configured Gemini & Llama.cpp runtimes remain preserved
    expect(normalizeLegacyModelId("gemini-2.0-flash")).toBe("gemini-flash-latest");
    expect(normalizeLegacyModelId("gemini-3.1-pro-preview")).toBe("gemini-pro-latest");
    expect(normalizeLegacyModelId("gemini-4-hydrogen")).toBe("gemini-4-hydrogen");
    expect(normalizeLegacyModelId("gemini-3.1-flash-lite")).toBe("gemini-3.1-flash-lite");
    expect(normalizeLegacyModelId("llamacpp-local")).toBe("llamacpp-local");
  });

  it("re-runs normalizeThinkingForModel against the resolved fallback model in normalizeGenerationParams", () => {
    const gptFast = normalizeGenerationParams({
      model: "gpt-4o",
      thinking: "fast",
      temperature: 0.5,
    });
    expect(gptFast.model).toBe("gemini-flash-latest");
    // "fast" is only supported on flash-lite models -> re-normalized to "low" on gemini-flash-latest
    expect(gptFast.thinking).toBe("low");
    expect(gptFast.temperature).toBe(0.5);

    const claudeHigh = normalizeGenerationParams({
      model: "claude-3-5-sonnet",
      thinking: "high",
    });
    expect(claudeHigh.model).toBe("gemini-flash-latest");
    expect(claudeHigh.thinking).toBe("high");

    const localHigh = normalizeGenerationParams({
      model: "llamacpp-local",
      thinking: "high",
    });
    expect(localHigh.model).toBe("llamacpp-local");
    expect(localHigh.thinking).toBe("none");

    const legacyLiteFast = normalizeGenerationParams({
      model: "gemini-2.0-flash-lite",
      thinking: "fast",
    });
    expect(legacyLiteFast.model).toBe("gemini-flash-lite-latest");
    expect(legacyLiteFast.thinking).toBe("fast");
  });

  it("closes stale IndexedDB connections via blocking() so multi-tab upgrades never hang", async () => {
    let capturedCallbacks: any = null;
    const firstClose = vi.fn();
    const secondPut = vi.fn().mockResolvedValue(undefined);
    let openCount = 0;

    vi.doMock("idb", () => ({
      openDB: vi.fn((_name: string, _version: number, callbacks: any) => {
        capturedCallbacks = callbacks;
        openCount += 1;
        if (openCount === 1) {
          return Promise.resolve({
            close: firstClose,
            getAllFromIndex: vi.fn().mockResolvedValue([]),
            put: vi.fn().mockRejectedValue(new DOMException("Closing", "InvalidStateError")),
          });
        }
        return Promise.resolve({
          close: vi.fn(),
          getAllFromIndex: vi.fn().mockResolvedValue([]),
          put: secondPut,
        });
      }),
    }));

    const dbModule = await import("../../src/lib/db");
    await dbModule.getDB();
    expect(typeof capturedCallbacks?.blocking).toBe("function");
    expect(typeof capturedCallbacks?.terminated).toBe("function");

    const eventTargetClose = vi.fn();
    capturedCallbacks.blocking(5, 6, { target: { close: eventTargetClose } });
    expect(firstClose).toHaveBeenCalledTimes(1);
    expect(eventTargetClose).toHaveBeenCalledTimes(1);

    // Subsequent DB operation seamlessly reopens a fresh connection after blocking() closed the old one
    await dbModule.saveProfile({
      id: "prof-p52",
      name: "P52",
      params: { ...DEFAULT_GENERATION_PARAMS },
    });
    expect(openCount).toBe(2);
    expect(secondPut).toHaveBeenCalledTimes(1);
  });

  it("preserves historical msg.modelMetadata and notifies cleanly on session model fallback", () => {
    const persistenceSrc = fs.readFileSync(
      path.join(ROOT, "src/hooks/useWorkspacePersistence.ts"),
      "utf-8"
    );
    expect(persistenceSrc).toContain("setMessages(session.messages);");
    expect(persistenceSrc).toContain("const normalizedParams = normalizeGenerationParams(session.params);");
    expect(persistenceSrc).toContain("if (rawModel && rawModel !== normalizedParams.model)");
    expect(persistenceSrc).toContain("toast.info(");
    expect(persistenceSrc).toContain("getModelDisplayName(");

    const dbSrc = fs.readFileSync(path.join(ROOT, "src/lib/db.ts"), "utf-8");
    expect(dbSrc).toContain("blocking(_currentVersion, _blockedVersion, event)");
    expect(dbSrc).toContain("activeDb?.close()");
    expect(dbSrc).toContain("terminated()");
  });
});
