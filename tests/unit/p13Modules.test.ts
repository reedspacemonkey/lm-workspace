import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  buildFolderBackupPayload,
  buildPastedTextAttachment,
  buildSessionsZipBlob,
  buildSessionTranscriptAttachment,
  getNestedFolderIds,
  parseKnowledgeImportPayload,
} from "../../src/lib/workspaceArchive";
import {
  removeCustomSlashCommandEntry,
  upsertCustomSlashCommand,
  type CustomSlashCommand,
} from "../../src/lib/slashCommands";
import { DEFAULT_GENERATION_PARAMS } from "../../src/constants/models";
import type { ChatSession, Folder } from "../../src/lib/db";

const makeSession = (overrides: Partial<ChatSession> = {}): ChatSession => ({
  id: overrides.id ?? "sess-1234-abcd",
  title: overrides.title ?? "Architecture Review",
  messages: overrides.messages ?? [
    { role: "user", content: "Check bottlenecks", timestamp: 1000 },
    { role: "model", content: "Reviewed modules.", timestamp: 2000 },
  ],
  params: overrides.params ?? { ...DEFAULT_GENERATION_PARAMS },
  updatedAt: overrides.updatedAt ?? 1700000000000,
  folderId: overrides.folderId,
  projectId: overrides.projectId,
});

describe("workspaceArchive P13 folder, knowledge & attachment helpers", () => {
  it("resolves nested folder hierarchies safely including cyclic parentId graphs", () => {
    const folders: Pick<Folder, "id" | "parentId">[] = [
      { id: "root", parentId: undefined },
      { id: "child-a", parentId: "root" },
      { id: "child-b", parentId: "root" },
      { id: "grandchild", parentId: "child-a" },
      { id: "unrelated", parentId: undefined },
      // Cycle guard check
      { id: "cyc-1", parentId: "cyc-2" },
      { id: "cyc-2", parentId: "cyc-1" },
    ];

    expect(getNestedFolderIds(folders, "root").sort()).toEqual([
      "child-a",
      "child-b",
      "grandchild",
      "root",
    ]);
    expect(getNestedFolderIds(folders, "cyc-1").sort()).toEqual(["cyc-1", "cyc-2"]);
  });

  it("builds full and nested folder backup payloads accurately", () => {
    const folders: Folder[] = [
      { id: "f1", name: "Research", createdAt: 1 },
      { id: "f2", name: "Benchmarks", parentId: "f1", createdAt: 2 },
      { id: "f3", name: "Archive", createdAt: 3 },
    ];
    const s1 = makeSession({ id: "s1", folderId: "f1" });
    const s2 = makeSession({ id: "s2", folderId: "f2" });
    const s3 = makeSession({ id: "s3", folderId: "f3" });

    const fullPayload = buildFolderBackupPayload(folders, [s1, s2, s3]);
    expect(fullPayload.type).toBe("lm-workspace-full-backup");
    expect(fullPayload.folder).toBeUndefined();
    expect(fullPayload.sessions).toHaveLength(3);

    const folderPayload = buildFolderBackupPayload(folders, [s1, s2, s3], "f1");
    expect(folderPayload.type).toBe("lm-workspace-folder-backup");
    expect(folderPayload.folder).toBe("Research");
    expect(folderPayload.sessions.map((s) => s.id)).toEqual(["s1", "s2"]);
  });

  it("generates ZIP archives containing optional backup.json and per-chat markdown files", async () => {
    const s1 = makeSession({ id: "abcd1111", title: "API Design!" });
    const s2 = makeSession({ id: "efgh2222", title: "SQL Plan" });

    const blob = await buildSessionsZipBlob({
      sessions: [s1, s2],
      includeMetadata: true,
      jsonBackup: { type: "lm-workspace-full-backup", sessions: [s1, s2] },
    });

    expect(blob).toBeInstanceOf(Blob);
    const loaded = await JSZip.loadAsync(await blob.arrayBuffer());
    const fileNames = Object.keys(loaded.files);

    expect(fileNames).toContain("backup.json");
    expect(fileNames).toContain("chats/API_Design_abcd.md");
    expect(fileNames).toContain("chats/SQL_Plan_efgh.md");

    const mdContent = await loaded.files["chats/API_Design_abcd.md"].async("string");
    expect(mdContent).toContain("# API Design!");
    expect(mdContent).toContain("Check bottlenecks");
  });

  it("parses and normalizes knowledge base arrays and wrapped export objects", () => {
    const wrapped = JSON.stringify({
      version: 1,
      knowledge: [
        { subject: "  ts-patterns  ", content: "Use discriminated unions.", tags: ["ts", 42] },
        { subject: "", content: "ignored empty subject" },
        null,
      ],
    });
    const parsedWrapped = parseKnowledgeImportPayload(wrapped);
    expect(parsedWrapped).toHaveLength(1);
    expect(parsedWrapped[0].subject).toBe("ts-patterns");
    expect(parsedWrapped[0].description).toBe("No description provided.");
    expect(parsedWrapped[0].tags).toEqual(["ts"]);
    expect(typeof parsedWrapped[0].id).toBe("string");

    const rawArray = JSON.stringify([
      { id: "k1", subject: "rag", description: "Vector store", content: "Float32", createdAt: 10 },
    ]);
    const parsedArray = parseKnowledgeImportPayload(rawArray);
    expect(parsedArray).toHaveLength(1);
    expect(parsedArray[0].id).toBe("k1");

    expect(() => parseKnowledgeImportPayload('{"invalid": true}')).toThrow();
  });

  it("builds UTF-8 Base64 attachments for session transcripts and pasted text snippets", () => {
    const session = makeSession({
      title: "Unicode λ Review",
      messages: [{ role: "user", content: "Solve λx.x", timestamp: 100 }],
    });
    const sessionAtt = buildSessionTranscriptAttachment(session);
    expect(sessionAtt.mimeType).toBe("text/plain");
    expect(sessionAtt.name).toMatch(/^Chat - .*\.txt$/);
    const decodedSession = new TextDecoder().decode(
      Uint8Array.from(atob(sessionAtt.data), (c) => c.charCodeAt(0))
    );
    expect(decodedSession).toContain("# Chat Transcript: Unicode λ Review");
    expect(decodedSession).toContain("Solve λx.x");

    const pasteAtt = buildPastedTextAttachment("Line 1\nLine 2 summary", "11/14/2026");
    expect(pasteAtt.mimeType).toBe("text/plain");
    expect(pasteAtt.name).toBe("Paste 11/14/2026 - Line 1 Line 2 summar.txt");
    expect(atob(pasteAtt.data)).toBe("Line 1\nLine 2 summary");
  });
});

describe("slashCommands P13 custom shortcut helpers", () => {
  it("upserts with automatic slash prefix, deduplicates, and removes cleanly", () => {
    const initial: CustomSlashCommand[] = [
      { command: "/old", label: "Old", description: "Desc", promptText: "Run old" },
    ];

    expect(
      upsertCustomSlashCommand(initial, {
        command: "   ",
        label: "X",
        description: "",
        promptText: "Y",
      })
    ).toBeNull();

    const firstAdd = upsertCustomSlashCommand(initial, {
      command: "proofread",
      label: "",
      description: "Grammar check",
      promptText: "Proofread this:",
    });
    expect(firstAdd).not.toBeNull();
    expect(firstAdd!.added.command).toBe("/proofread");
    expect(firstAdd!.added.label).toBe("proofread");
    expect(firstAdd!.next).toHaveLength(2);

    const updated = upsertCustomSlashCommand(firstAdd!.next, {
      command: "/proofread",
      label: "Polish Draft",
      description: "Strict copyedit",
      promptText: "Copyedit carefully:",
    });
    expect(updated!.next).toHaveLength(2);
    expect(updated!.next.find((c) => c.command === "/proofread")?.label).toBe("Polish Draft");

    const afterRemove = removeCustomSlashCommandEntry(updated!.next, "/old");
    expect(afterRemove).toHaveLength(1);
    expect(afterRemove[0].command).toBe("/proofread");
  });
});
