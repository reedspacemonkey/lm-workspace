import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractChatArtifacts } from "@/lib/docWorkstation";
import {
  DEFAULT_APP_SETTINGS,
  normalizeAppSettings,
  normalizeGenerationParams,
} from "@/constants/settings";
import {
  DEFAULT_GENERATION_PARAMS,
  MODEL_DETAILS,
  MODELS,
  PROVIDERS,
} from "@/constants/models";
import { streamChat, NON_GOOGLE_PROVIDERS } from "@/services/geminiService";
import type { Message } from "@/lib/db";

const ROOT = process.cwd();

describe("P49 Critical Data-Contract, Crash, Sync & Provider Audit Fixes", () => {
  it("1. extractChatArtifacts reads Message.content and covers unsaved/live chat wires", () => {
    const unsavedMessages: Message[] = [
      {
        id: "u-live",
        role: "user",
        content: "Generate a dashboard card",
        timestamp: 1000,
      },
      {
        id: "m-live",
        role: "model",
        content:
          '<artifact title="Live Unsaved Widget" type="html"><div class="p-4">Hello live chat</div></artifact>',
        timestamp: 2000,
      },
    ];

    const artifacts = extractChatArtifacts(unsavedMessages, "");
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0]).toMatchObject({
      title: "Live Unsaved Widget",
      docType: "html_jsx",
      sourceMessageId: "m-live",
    });

    const docBuilderSrc = fs.readFileSync(
      path.join(ROOT, "src/components/DocBuilder.tsx"),
      "utf8"
    );
    expect(docBuilderSrc).toContain("sessions: ChatSession[];");
    expect(docBuilderSrc).toContain("messages?: Message[];");
    expect(docBuilderSrc).not.toContain("sessions: any[];");

    const rcpSrc = fs.readFileSync(
      path.join(ROOT, "src/components/RightControlPanel.tsx"),
      "utf8"
    );
    expect(rcpSrc).toContain("<DocBuilder");
    expect(rcpSrc).toContain("messages={messages}");
  });

  it("2. Unified Artifacts drawer routes clicks to RightControlPanel -> DocBuilder with single-toast draft updates", () => {
    const appSrc = fs.readFileSync(path.join(ROOT, "src/App.tsx"), "utf8");
    expect(appSrc).not.toContain("w-[50vw]");
    expect(appSrc).not.toContain("<ArtifactRenderer");
    expect(appSrc).toContain("handleDraftChange={handleDraftChange}");
    expect(appSrc).toContain("requestedArtifact={requestedArtifact}");
    expect(appSrc).not.toContain("Applied artifact changes to active document draft!");

    const docBuilderSrc = fs.readFileSync(
      path.join(ROOT, "src/components/DocBuilder.tsx"),
      "utf8"
    );
    expect(docBuilderSrc).toContain("overflow-x-auto");
  });

  it("3. normalizeGenerationParams recovers legacy/imported sessions missing stopSequences or defaults", () => {
    const legacy = normalizeGenerationParams({
      model: "gemini-1.5-flash",
      temperature: 0.3,
      // stopSequences, safetySettings, topK, maxOutputTokens intentionally omitted
    } as any);

    expect(legacy.model).toBe("gemini-flash-latest");
    expect(legacy.temperature).toBe(0.3);
    expect(Array.isArray(legacy.stopSequences)).toBe(true);
    expect(legacy.stopSequences).toEqual([]);
    expect(Array.isArray(legacy.safetySettings)).toBe(true);
    expect(legacy.topK).toBe(DEFAULT_GENERATION_PARAMS.topK);

    const corrupt = normalizeGenerationParams({
      stopSequences: "BAD" as any,
      temperature: Number.NaN,
      thinking: "fast",
      model: "gemini-pro-latest",
    });
    expect(corrupt.stopSequences).toEqual([]);
    expect(corrupt.temperature).toBe(DEFAULT_GENERATION_PARAMS.temperature);
    expect(corrupt.thinking).toBe("low");

    const rcpSrc = fs.readFileSync(
      path.join(ROOT, "src/components/RightControlPanel.tsx"),
      "utf8"
    );
    expect(rcpSrc).toContain("Array.isArray(params?.stopSequences)");
  });

  it("4. collabSync persists per-tab peerId in sessionStorage and halts auto-reconnect on close code 4000", () => {
    const collabSrc = fs.readFileSync(
      path.join(ROOT, "src/lib/collabSync.ts"),
      "utf8"
    );
    expect(collabSrc).toContain('sessionStorage.getItem("uaw-collab-peer-id")');
    expect(collabSrc).toContain('sessionStorage.setItem("uaw-collab-peer-id", id)');
    expect(collabSrc).not.toContain('localStorage.getItem("uaw-collab-peer-id")');
    expect(collabSrc).toContain("event?.code === 4000");

    const serverSrc = fs.readFileSync(path.join(ROOT, "server.ts"), "utf8");
    expect(serverSrc).toContain('close(4000, "Replaced by newer peer connection")');
  });

  it("5. Settings reset uses full DEFAULT_APP_SETTINGS and enum schemas normalize legacy aliases", () => {
    const settingsDataSrc = fs.readFileSync(
      path.join(ROOT, "src/components/SettingsDataSection.tsx"),
      "utf8"
    );
    expect(settingsDataSrc).toContain("DEFAULT_APP_SETTINGS");
    expect(settingsDataSrc).toContain("...DEFAULT_APP_SETTINGS");

    const migrated = normalizeAppSettings({
      pasteFormatMode: "inline" as any,
      attachmentStyle: "compact" as any,
      promptHistoryNavLimitType: "count" as any,
      promptHistoryNavLimitVal: 9999,
      pasteAttachmentMinLength: 10,
    });
    expect(migrated.pasteFormatMode).toBe("text");
    expect(migrated.attachmentStyle).toBe("badge");
    expect(migrated.promptHistoryNavLimitType).toBe("words");
    expect(migrated.promptHistoryNavLimitVal).toBe(200);
    expect(migrated.pasteAttachmentMinLength).toBe(100);

    const legacyMinimal = normalizeAppSettings({
      attachmentStyle: "inline" as any,
      promptHistoryNavLimitType: "always" as any,
    });
    expect(legacyMinimal.attachmentStyle).toBe("minimal");
    expect(legacyMinimal.promptHistoryNavLimitType).toBe("chars");
    expect(DEFAULT_APP_SETTINGS.pasteFormatMode).toBe("attachment");
  });

  it("6. Non-Google mock provider stubs are removed and unconfigured models fail explicitly", async () => {
    expect(PROVIDERS.map((p) => p.id)).toEqual(["google", "llamacpp"]);
    expect(MODELS.every((m) => m.provider === "google" || m.provider === "llamacpp")).toBe(true);
    expect(MODEL_DETAILS["llamacpp-local"]).toBeDefined();
    expect(Object.keys(NON_GOOGLE_PROVIDERS)).toEqual(["llamacpp-local"]);

    for (const badModel of ["gpt-4o", "claude-3-5-sonnet", "deepseek-r1", "gemma-3n"]) {
      const iter = streamChat(
        [{ role: "user", content: "Hello", timestamp: Date.now() }],
        { ...DEFAULT_GENERATION_PARAMS, model: badModel }
      );
      await expect(iter.next()).rejects.toThrow(/not configured/i);
    }
  });
});
