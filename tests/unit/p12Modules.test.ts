import { describe, expect, it } from "vitest";
import {
  DEFAULT_APP_SETTINGS,
  normalizeAppSettings,
  normalizeLegacyModelId,
} from "../../src/constants/settings";
import {
  buildContextCompactionPlan,
  extractLatestCodeBlock,
  findLatestTraceMessage,
  parseSlashInput,
  resolveTitleSubcommandMode,
} from "../../src/lib/slashCommands";
import {
  applyStreamPatch,
  createPendingModelMessage,
} from "../../src/lib/chatStreamRunner";
import { DEFAULT_GENERATION_PARAMS } from "../../src/constants/models";
import type { Message } from "../../src/services/geminiService";

describe("settings normalization & legacy model aliasing", () => {
  it("normalizes partial settings, legacy sidebar widths, and forces exclusiveSidebars migration", () => {
    const normalizedDefault = normalizeAppSettings(undefined);
    expect(normalizedDefault.sidebarExpandWidth).toBe(11);
    expect(normalizedDefault.exclusiveSidebars).toBe(true);
    expect(normalizedDefault._migratedExclusiveTrue).toBe(true);
    expect(normalizedDefault.customApiAddons).toEqual([]);
    expect(normalizedDefault.mcpServers).toEqual([]);

    const legacyWidth = normalizeAppSettings({
      sidebarExpandWidth: 20,
      exclusiveSidebars: false,
      _migratedExclusiveTrue: true,
      customApiAddons: null as any,
    });
    expect(legacyWidth.sidebarExpandWidth).toBe(11);
    expect(legacyWidth.exclusiveSidebars).toBe(false);
    expect(legacyWidth.customApiAddons).toEqual([]);

    const unmigratedExclusive = normalizeAppSettings({
      sidebarExpandWidth: 15,
      exclusiveSidebars: false,
    });
    expect(unmigratedExclusive.sidebarExpandWidth).toBe(11);
    expect(unmigratedExclusive.exclusiveSidebars).toBe(true);
    expect(unmigratedExclusive._migratedExclusiveTrue).toBe(true);
    expect(unmigratedExclusive.chatTitlingMode).toBe(
      DEFAULT_APP_SETTINGS.chatTitlingMode
    );
  });

  it("maps legacy Gemini model IDs while preserving current and unknown models", () => {
    expect(normalizeLegacyModelId(undefined)).toBe("gemini-flash-latest");
    expect(normalizeLegacyModelId("gemini-2.0-flash")).toBe(
      "gemini-flash-latest"
    );
    expect(normalizeLegacyModelId("gemini-3.1-pro-preview")).toBe(
      "gemini-pro-latest"
    );
    expect(normalizeLegacyModelId("gemini-3.1-flash-lite-preview")).toBe(
      "gemini-flash-lite-latest"
    );
    expect(normalizeLegacyModelId("llamacpp-local")).toBe("llamacpp-local");
  });
});

describe("slashCommands helpers", () => {
  it("parses slash commands and positional arguments cleanly", () => {
    expect(parseSlashInput("plain text prompt")).toBeNull();
    expect(parseSlashInput("  /Help ")).toEqual({
      command: "/help",
      args: [],
      rawArgs: "",
    });
    expect(parseSlashInput("/title   llm  fast  ")).toEqual({
      command: "/title",
      args: ["llm", "fast"],
      rawArgs: "llm  fast",
    });
  });

  it("extracts the newest fenced code block and latest trace message", () => {
    const msgs: Message[] = [
      { role: "user", content: "Write TS", timestamp: 1 },
      {
        role: "model",
        content: "First:\n```ts\nconst a = 1;\n```",
        timestamp: 2,
        timing: { ttft: 50, total: 200 },
      },
      { role: "user", content: "Update it", timestamp: 3 },
      {
        role: "model",
        content: "Second:\n```tsx\nexport const b = 2;\n```",
        timestamp: 4,
      },
    ];

    expect(extractLatestCodeBlock(msgs)).toBe("export const b = 2;\n");
    expect(extractLatestCodeBlock([])).toBe("");

    const traceHit = findLatestTraceMessage(msgs);
    expect(traceHit).not.toBeNull();
    expect(traceHit?.turnIndex).toBe(1);
    expect(traceHit?.message.timing?.total).toBe(200);
  });

  it("resolves /title subcommand aliases and builds compaction plans", () => {
    expect(resolveTitleSubcommandMode("ai")).toBe("llm");
    expect(resolveTitleSubcommandMode("nlp")).toBe("script");
    expect(resolveTitleSubcommandMode("date")).toBe("date_script");
    expect(resolveTitleSubcommandMode("config")).toBe("settings");
    expect(resolveTitleSubcommandMode("unknown", "date_prompt")).toBe(
      "date_prompt"
    );

    const tooShort = buildContextCompactionPlan([
      { role: "user", content: "Hi", timestamp: 1 },
      { role: "model", content: "Hello", timestamp: 2 },
    ]);
    expect(tooShort.canCompact).toBe(false);

    const exactThree = buildContextCompactionPlan([
      { role: "user", content: "A", timestamp: 1 },
      { role: "model", content: "B", timestamp: 2 },
      { role: "user", content: "C", timestamp: 3 },
    ]);
    expect(exactThree.canCompact).toBe(false);

    const compactable = buildContextCompactionPlan([
      { role: "user", content: "Root goal", timestamp: 1 },
      { role: "model", content: "Step 1 details".repeat(10), timestamp: 2 },
      { role: "user", content: "Step 2 question", timestamp: 3 },
      { role: "model", content: "Latest answer", timestamp: 4 },
      { role: "user", content: "Latest follow-up", timestamp: 5 },
    ]);
    expect(compactable.canCompact).toBe(true);
    expect(compactable.middleTurns).toHaveLength(2);
    expect(compactable.recentTurns).toHaveLength(2);
    expect(compactable.estimatedOriginalTokens).toBeGreaterThan(20);
    expect(compactable.distillationPrompt).toContain("<compacted_context>");
    expect(compactable.distillationPrompt).toContain("Step 1 details");
  });
});

describe("chatStreamRunner message helpers", () => {
  it("creates pending model placeholders and applies immutable stream patches", () => {
    const history: Message[] = [
      { role: "user", content: "Side question", isBtw: true, timestamp: 10 },
    ];
    const pending = createPendingModelMessage(
      history,
      DEFAULT_GENERATION_PARAMS,
      true,
      "gemini-pro-latest"
    );
    expect(pending.role).toBe("model");
    expect(pending.isBtw).toBe(true);
    expect(pending.isComparison).toBe(true);
    expect(pending.compareModel).toBe("gemini-pro-latest");
    expect(pending.content).toBe("");
    expect(pending.contentCompare).toBe("");

    const initialList = [...history, pending];
    const patched = applyStreamPatch(initialList, {
      content: "Partial output",
      timing: { ttft: 45, total: 120, tokens: 8 },
    });
    expect(patched).not.toBe(initialList);
    expect(patched[1].content).toBe("Partial output");
    expect(patched[1].timing?.tokens).toBe(8);
    expect(initialList[1].content).toBe("");

    expect(applyStreamPatch([], { content: "noop" })).toEqual([]);
  });
});
