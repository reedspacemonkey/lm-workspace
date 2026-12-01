/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from "vitest";
import {
  extractKnowledgeCandidate,
  collectUniqueUserPrompts,
} from "../../src/lib/workspaceHelpers";
import {
  filterSlashCommands,
  findMatchingProject,
  type SlashCommandEntry,
} from "../../src/lib/slashCommands";
import type { KnowledgeItem } from "../../src/lib/db";
import type { Message } from "../../src/services/geminiService";

describe("P14 Workspace Helpers — Knowledge Auto-Capture & Prompt History", () => {
  it("extracts substantial code snippets into knowledge candidates and skips duplicates/short blocks", () => {
    const existing: KnowledgeItem[] = [];
    const shortReply = "Here is a tiny helper:\n```ts\nconst x = 1;\n```";
    expect(extractKnowledgeCandidate(shortReply, "Short?", existing)).toBeNull();

    const longBody = [
      "// Pipeline Steps",
      ...Array.from({ length: 5 }, (_, i) => `export const step${i} = (n: number) => n + ${i};`),
    ].join("\n");
    const codeReply = `Here is the implementation:\n\n\`\`\`ts\n${longBody}\n\`\`\``;
    const candidate = extractKnowledgeCandidate(codeReply, "Write pipeline steps", existing, 123456);
    expect(candidate).not.toBeNull();
    expect(candidate?.subject).toBe("pipeline-steps");
    expect(candidate?.tags).toContain("ts");
    expect(candidate?.content).toContain("export const step0");

    // Duplicate check by slug or body
    const dupBySlug: KnowledgeItem[] = [
      {
        id: "k1",
        subject: "pipeline-steps",
        description: "existing",
        content: "different",
        tags: [],
        createdAt: 1,
      },
    ];
    expect(extractKnowledgeCandidate(codeReply, "Write pipeline steps", dupBySlug, 123456)).toBeNull();
  });

  it("extracts formula blocks and structured markdown guides", () => {
    const formula =
      "Consider the normalized Gaussian identity below:\n$$\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi} \\quad\\text{where standard Gaussian normalization holds across dimensions}$$";
    const mathCandidate = extractKnowledgeCandidate(formula, "Gaussian integral identity", [], 999);
    expect(mathCandidate).not.toBeNull();
    expect(mathCandidate?.tags).toContain("math");

    const guideBody =
      "## IndexedDB Local-First Sync Guide\n" +
      "Always persist structured documents in IndexedDB with atomic object store transactions and cross-tab BroadcastChannel envelopes so state converges without race conditions across active tabs.";
    const guideCandidate = extractKnowledgeCandidate(guideBody, "How to sync", [], 999);
    expect(guideCandidate).not.toBeNull();
    expect(guideCandidate?.subject).toBe("indexeddb-local-first-sy");
    expect(guideCandidate?.tags).toContain("guide");
  });

  it("falls back to timestamped snippet slug when heading/code title has no ASCII alphanumerics", () => {
    const unicodeGuide =
      "## 日本語ガイド\n" +
      "ローカルファースト設計ではIndexedDBとBroadcastChannelを活用してオフライン永続化とマルチタブ同期を安全に実現できます。".repeat(3);
    const res = extractKnowledgeCandidate(unicodeGuide, "説明", [], 46656);
    expect(res).not.toBeNull();
    expect(res?.subject).toMatch(/^snippet-/);
  });

  it("collects unique user prompts ordered newest-first while preserving file attachments", () => {
    const attachment = { mimeType: "text/plain", data: "YWJj", name: "note.txt" };
    const sessions: { updatedAt?: number; messages: Message[] }[] = [
      {
        updatedAt: 100,
        messages: [
          { role: "user", content: "  First prompt  ", timestamp: 100 },
          { role: "model", content: "First reply", timestamp: 110 },
          { role: "user", content: "Repeated prompt", timestamp: 200 },
        ],
      },
    ];
    const activeMessages: Message[] = [
      { role: "user", content: "Repeated prompt", timestamp: 500, files: [attachment] },
      { role: "user", content: "Latest prompt", timestamp: 600 },
    ];

    const history = collectUniqueUserPrompts(sessions, activeMessages, 700);
    expect(history.map((h) => h.content)).toEqual([
      "Latest prompt",
      "Repeated prompt",
      "First prompt",
    ]);
    expect(history[1].files).toEqual([attachment]);
  });
});

describe("P14 Slash Command & Project Matching Helpers", () => {
  const sampleCommands: SlashCommandEntry[] = [
    { command: "/help", label: "Help", description: "Show commands", aliases: ["/commands"] },
    { command: "/compact", label: "Compact", description: "Condense history" },
    { command: "/map", label: "Semantic Map", description: "Open 2D map", aliases: ["/graph"] },
  ];

  it("filters trailing slash queries by command or alias and respects simple mode", () => {
    expect(filterSlashCommands(sampleCommands, "/map").map((c) => c.command)).toEqual(["/map"]);
    expect(filterSlashCommands(sampleCommands, "check /gra").map((c) => c.command)).toEqual(["/map"]);
    expect(filterSlashCommands(sampleCommands, "no slash here")).toEqual([]);
    expect(filterSlashCommands(sampleCommands, "/map", true)).toEqual([]);
  });

  it("matches projects by exact id, exact name, or partial case-insensitive name", () => {
    const projects = [
      { id: "proj-alpha", name: "Alpha Research" },
      { id: "proj-beta", name: "Beta Sandbox" },
    ];

    expect(findMatchingProject(projects, "proj-alpha")?.id).toBe("proj-alpha");
    expect(findMatchingProject(projects, "beta sandbox")?.id).toBe("proj-beta");
    expect(findMatchingProject(projects, "research")?.id).toBe("proj-alpha");
    expect(findMatchingProject(projects, "   ")).toBeUndefined();
  });
});
