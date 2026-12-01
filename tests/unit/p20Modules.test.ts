import { describe, expect, it } from "vitest";
import {
  MODELS,
  formatModelContextBadge,
  getModelContextWindowLimit,
  getModelDisplayName,
} from "@/constants/models";
import { BASE_SLASH_COMMANDS } from "@/constants/presets";
import { filterSlashCommands } from "@/lib/slashCommands";
import {
  calculateDetailedContextBudget,
  formatCompactTokenCount,
  getWelcomeHeading,
} from "@/lib/workspaceHelpers";
import type { Message } from "@/services/geminiService";

describe("P20 Modules: Model Names, Slash Search Declutter, Context Breakdown & Welcome Headings", () => {
  it("names Google Gemini models by concrete release versions rather than generic '(Latest)'", () => {
    const googleModels = MODELS.filter((m) => m.provider === "google");
    expect(googleModels.some((m) => /\(Latest\)/i.test(m.name))).toBe(false);

    expect(getModelDisplayName("gemini-flash-latest")).toBe("Gemini 4 Hydrogen");
    expect(getModelDisplayName("gemini-pro-latest")).toBe("Gemini 4 Argon");
    expect(getModelDisplayName("gemini-flash-lite-latest")).toBe("Gemini 3.1 Flash Lite");
    expect(getModelDisplayName("gemini-4-carbon")).toBe("Gemini 4 Carbon");
    expect(getModelDisplayName("gemini-4-hydrogen")).toBe("Gemini 4 Hydrogen");

    expect(getModelContextWindowLimit("gemini-flash-latest")).toBe(1048576);
    expect(getModelContextWindowLimit("gemini-pro-latest")).toBe(2097152);
    expect(formatModelContextBadge(1048576)).toBe("1M");
    expect(formatModelContextBadge(2097152)).toBe("2M");
    expect(formatModelContextBadge(200000)).toBe("200k");
  });

  it("shows only primary slash commands on bare '/' while keeping all commands searchable", () => {
    const bare = filterSlashCommands(BASE_SLASH_COMMANDS, "/");
    expect(bare.length).toBeGreaterThan(0);
    expect(bare.length).toBeLessThan(BASE_SLASH_COMMANDS.length);
    expect(bare.some((c) => c.command === "/clear" && c.label === "New Chat")).toBe(true);
    expect(bare.some((c) => c.command === "/title")).toBe(false);
    expect(bare.some((c) => c.command === "/diff")).toBe(false);

    const searchTitle = filterSlashCommands(BASE_SLASH_COMMANDS, "/ti");
    expect(searchTitle.map((c) => c.command)).toContain("/title");

    const searchNewAlias = filterSlashCommands(BASE_SLASH_COMMANDS, "/new");
    expect(searchNewAlias.map((c) => c.command)).toContain("/clear");
  });

  it("computes Context In, Context Out, and granular Context In breakdown accurately", () => {
    const messages: Message[] = [
      {
        id: "u1",
        role: "user",
        content: "Summarize @architecture with attached spec.",
        timestamp: 1000,
        files: [
          { mimeType: "text/plain", data: "x".repeat(400), name: "spec.txt" },
        ],
      },
      {
        id: "m1",
        role: "model",
        content: "Summary completed.",
        timestamp: 2000,
        timing: { ttft: 100, total: 500, tokens: 64 },
      },
    ];

    const breakdown = calculateDetailedContextBudget({
      input: "Compare @architecture and @draft against screenshot",
      attachedFiles: [
        { mimeType: "image/png", data: "y".repeat(500), name: "screen.png" },
        { mimeType: "application/pdf", data: "z".repeat(300), name: "notes.pdf" },
      ],
      messages,
      systemInstruction: "Be concise.",
      steeringPrompt: "Use bullet points.",
      knowledge: [
        { subject: "architecture", content: "Event-driven IndexedDB store." },
      ],
      draftContent: "Draft architectural notes section.",
      indexedChunkCount: 7,
      maxOutputTokens: 4096,
      modelWindowLimit: 1048576,
    });

    expect(breakdown.draftTextTokens).toBeGreaterThan(0);
    expect(breakdown.attachmentDocsCount).toBe(2); // spec.txt + notes.pdf
    expect(breakdown.attachmentDocsTokens).toBe(40 + 30);
    expect(breakdown.mediaCount).toBe(1); // screen.png
    expect(breakdown.mediaTokens).toBe(50);
    expect(breakdown.knowledgeBaseRefsCount).toBe(2); // @architecture + @draft
    expect(breakdown.knowledgeBaseTokens).toBeGreaterThan(0);
    expect(breakdown.indexedChunkCount).toBe(7);
    expect(breakdown.historyInTokens).toBeGreaterThan(0);
    expect(breakdown.systemPromptTokens).toBeGreaterThan(0);
    expect(breakdown.totalContextInTokens).toBe(
      breakdown.draftTextTokens +
        breakdown.attachmentDocsTokens +
        breakdown.mediaTokens +
        breakdown.knowledgeBaseTokens +
        breakdown.historyInTokens +
        breakdown.systemPromptTokens
    );
    expect(breakdown.generatedOutTokens).toBe(64);
    expect(breakdown.modelTurnCount).toBe(1);
    expect(breakdown.maxOutputTokensLimit).toBe(4096);
    expect(breakdown.totalContextTokens).toBe(
      breakdown.totalContextInTokens + breakdown.generatedOutTokens
    );
    expect(formatCompactTokenCount(1450)).toBe("1.5k");
    expect(formatCompactTokenCount(950)).toBe("950");
  });

  it("returns varied engineering welcome headings without 'How can we build today?'", () => {
    const samples = new Set<string>();
    for (const hour of [8, 14, 19, 23]) {
      for (let seed = 0; seed < 3; seed++) {
        const heading = getWelcomeHeading(seed, hour);
        expect(heading).not.toBe("How can we build today?");
        expect(heading.trim().length).toBeGreaterThan(8);
        samples.add(heading);
      }
    }
    expect(samples.size).toBeGreaterThanOrEqual(8);
  });
});
