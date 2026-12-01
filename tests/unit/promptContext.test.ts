import { describe, expect, it } from "vitest";
import {
  AGENTIC_SYSTEM_DIRECTIVE,
  assemblePromptContext,
  pruneHistoryToTokenBudget,
} from "../../src/lib/promptContext";
import {
  buildSessionMarkdownExport,
  createTimestampedSlug,
  decodeBase64ToUint8Array,
  encodeUtf8ToBase64,
  parseAndValidateProjectBundle,
  sanitizeFileSlug,
  serializeProjectBundle,
} from "../../src/lib/workspaceArchive";
import type { ChatSession, KnowledgeItem, Project } from "../../src/lib/db";
import type { Message } from "../../src/services/geminiService";

describe("promptContext & token budget pruner", () => {
  it("filters earlier isBtw turns while preserving active trailing isBtw turn", () => {
    const history: Message[] = [
      { role: "user", content: "Turn 0", timestamp: 1 },
      { role: "model", content: "Reply 0", timestamp: 2 },
      { role: "user", content: "Old side note", isBtw: true, timestamp: 3 },
      { role: "model", content: "Old side answer", isBtw: true, timestamp: 4 },
      { role: "user", content: "Active side question", isBtw: true, timestamp: 5 },
    ];

    const pruned = pruneHistoryToTokenBudget(history, 100_000);
    expect(pruned).toHaveLength(3);
    expect(pruned.map((m) => m.content)).toEqual([
      "Turn 0",
      "Reply 0",
      "Active side question",
    ]);
  });

  it("preserves turn 0, newest middle turns within budget, synthetic notice, and latest turn", () => {
    const history: Message[] = [
      { role: "user", content: "INITIAL_TASK_DIRECTIVE", timestamp: 1 },
      { role: "model", content: "M1_".padEnd(120, "a"), timestamp: 2 },
      { role: "user", content: "M2_".padEnd(120, "b"), timestamp: 3 },
      { role: "model", content: "M3_".padEnd(120, "c"), timestamp: 4 },
      { role: "user", content: "M4_".padEnd(120, "d"), timestamp: 5 },
      { role: "model", content: "RECENT_MIDDLE", timestamp: 6 },
      { role: "user", content: "FINAL_QUESTION", timestamp: 7 },
    ];

    // Budget allows INITIAL_TASK_DIRECTIVE (22) + FINAL_QUESTION (14) + RECENT_MIDDLE (13) < 100,
    // forcing M1..M4 to be pruned while preserving turn 0, notice, RECENT_MIDDLE, and FINAL_QUESTION.
    const pruned = pruneHistoryToTokenBudget(history, 100);
    expect(pruned[0].content).toBe("INITIAL_TASK_DIRECTIVE");
    expect(pruned[1].content).toContain("4 earlier conversational turns have been compacted");
    expect(pruned[2].content).toBe("RECENT_MIDDLE");
    expect(pruned[pruned.length - 1].content).toBe("FINAL_QUESTION");
  });

  it("assembles agentic directive, @mentions, and deduplicated semantic RAG hits", () => {
    const knowledge: KnowledgeItem[] = [
      {
        id: "k-explicit",
        subject: "VectorSpec",
        description: "Vector store schema",
        content: "Dense 128D Float32Array chunks",
        tags: ["Architecture"],
        createdAt: 1,
      },
      {
        id: "k-semantic",
        subject: "CRDT",
        description: "Yjs CRDT spec",
        content: "Offline IndexedDB sync via y-indexeddb",
        tags: ["Architecture"],
        createdAt: 2,
      },
    ];

    const projects: Project[] = [
      {
        id: "proj-1",
        name: "Architecture",
        description: "Core local-first workspace",
        systemPrompt: "Prefer zero-copy Float32Array ops.",
        createdAt: 1,
        updatedAt: 2,
      },
    ];

    const sessions: ChatSession[] = [
      {
        id: "sess-ref",
        title: "Perf Audit",
        messages: [
          { role: "user", content: "Check bundle chunks", timestamp: 10 },
          { role: "model", content: "Lazy loaded rehype-highlight", timestamp: 11 },
        ],
        params: { model: "gemini-flash-latest" } as any,
        updatedAt: 11,
      },
    ];

    const assembled = assemblePromptContext({
      baseSystemInstruction: "You are a senior engineer.",
      isAgenticMode: true,
      lastUserContent:
        'Check @VectorSpec, inspect @draft inside @project, and compare with @session:"Perf Audit".',
      knowledge,
      draftContent: "export const VERSION = 4;",
      projects,
      activeProjectId: "proj-1",
      sessions,
      vectorSearch: () => [
        // Should be deduplicated because k-explicit was explicitly mentioned
        {
          chunk: {
            sourceId: "k-explicit",
            sourceTitle: "VectorSpec",
            text: "Duplicate explicit match",
          },
          score: 0.95,
        },
        {
          chunk: {
            sourceId: "k-semantic",
            sourceTitle: "CRDT",
            text: "Offline IndexedDB sync via y-indexeddb",
          },
          score: 0.82,
        },
      ],
    });

    expect(assembled).toContain("You are a senior engineer.");
    expect(assembled).toContain(AGENTIC_SYSTEM_DIRECTIVE);
    expect(assembled).toContain('<knowledge_artifact subject="VectorSpec">');
    expect(assembled).toContain('<active_workspace_draft trigger="@draft">');
    expect(assembled).toContain("export const VERSION = 4;");
    expect(assembled).toContain('<active_project_container trigger="@project" name="Architecture">');
    expect(assembled).toContain('<referenced_session trigger="@session" title="Perf Audit">');
    expect(assembled).toContain('<vector_match source="CRDT" similarity="82%">');
    expect(assembled).not.toContain("Duplicate explicit match");
  });
});

describe("workspaceArchive utilities", () => {
  it("serializes and validates .uaw-project.json bundles cleanly", () => {
    const project: Project = {
      id: "p1",
      name: "LM Core",
      description: "Core systems",
      systemPrompt: "Stay fast",
      createdAt: 100,
      updatedAt: 200,
    };
    const sessions: ChatSession[] = [
      {
        id: "s1",
        title: "Included Chat",
        projectId: "p1",
        messages: [{ role: "user", content: "Hi", timestamp: 1 }],
        params: { model: "gemini-flash-latest" } as any,
        updatedAt: 200,
      },
      {
        id: "s2",
        title: "Other Project Chat",
        projectId: "p2",
        messages: [{ role: "user", content: "Bye", timestamp: 2 }],
        params: { model: "gemini-flash-latest" } as any,
        updatedAt: 200,
      },
    ];
    const knowledge: KnowledgeItem[] = [
      {
        id: "k1",
        subject: "Spec",
        description: "Included note",
        content: "Details",
        tags: ["lm core"],
        createdAt: 100,
      },
      {
        id: "k2",
        subject: "Unrelated",
        description: "Excluded note",
        content: "Other",
        tags: ["misc"],
        createdAt: 100,
      },
    ];

    const bundle = serializeProjectBundle(project, sessions, knowledge, 999);
    expect(bundle.schema).toBe("uaw-project-v1");
    expect(bundle.sessions).toHaveLength(1);
    expect(bundle.knowledge).toHaveLength(1);

    const parsed = parseAndValidateProjectBundle(JSON.stringify(bundle));
    expect(parsed.project.name).toBe("LM Core");
    expect(parsed.sessions).toHaveLength(1);
    expect(parsed.knowledge).toHaveLength(1);

    expect(() => parseAndValidateProjectBundle('{"project": {}}')).toThrow(
      /Invalid project package format/
    );
  });

  it("builds session markdown exports with optional YAML frontmatter", () => {
    const session: ChatSession = {
      id: "s1",
      title: "Benchmark Run",
      messages: [
        { role: "user", content: "Compare latency", timestamp: 1 },
        { role: "model", content: "TTFT 180ms", timestamp: 2 },
      ],
      params: { model: "gemini-flash-latest", temperature: 0.4 } as any,
      updatedAt: Date.UTC(2026, 0, 15, 12, 0, 0),
    };

    const withMeta = buildSessionMarkdownExport(session, true);
    expect(withMeta).toContain('app: "LM Workspace"');
    expect(withMeta).toContain('model: "gemini-flash-latest"');
    expect(withMeta).toContain("temperature: 0.4");
    expect(withMeta).toContain("# Benchmark Run");
    expect(withMeta).toContain("### User\n\nCompare latency");

    const withoutMeta = buildSessionMarkdownExport(session, false);
    expect(withoutMeta.startsWith("# Benchmark Run")).toBe(true);
    expect(withoutMeta).not.toContain('app: "LM Workspace"');
  });

  it("round-trips UTF-8 multibyte strings across Base64 helpers and formats slugs", () => {
    const text = "LM Workspace — 🚀 αβγ 日本語 context ∆≈√";
    const encoded = encodeUtf8ToBase64(text);
    const decodedBytes = decodeBase64ToUint8Array(encoded);
    const decodedText = new TextDecoder().decode(decodedBytes);
    expect(decodedText).toBe(text);

    expect(sanitizeFileSlug("Hello: World?! / Test")).toBe("Hello_World_Test");
    expect(sanitizeFileSlug("!!!", "fallback_name")).toBe("fallback_name");
    expect(createTimestampedSlug(new Date(2026, 4, 3, 9, 5, 7))).toBe("20260503_090507");
  });
});
