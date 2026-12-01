/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseWorkspaceBackupJson } from "../../src/lib/workspaceHelpers";
import {
  buildSessionsZipBlob,
  parseAndValidateProjectBundle,
  parseKnowledgeImportPayload,
} from "../../src/lib/workspaceArchive";
import { executeSingleAgentToolCall, type ToolExecutionContext } from "../../src/lib/toolExecutor";

describe("P41 Backup Sanitization, ZIP Slugs, Stream Guards & Workstation Bounds", () => {
  it("parseWorkspaceBackupJson strips null, primitives, and nested arrays while preserving empty arrays", () => {
    const legacy = parseWorkspaceBackupJson(
      JSON.stringify([null, 42, "bad", ["nested"], { id: "s1", messages: [] }])
    );
    expect(legacy).toEqual({
      sessions: [{ id: "s1", messages: [] }],
    });

    const structured = parseWorkspaceBackupJson(
      JSON.stringify({
        sessions: [null, { id: "s2" }, ["arr"]],
        folders: ["bad", { id: "f1" }],
        knowledge: [],
        profiles: [false, { id: "p1" }],
      })
    );
    expect(structured).toEqual({
      sessions: [{ id: "s2" }],
      folders: [{ id: "f1" }],
      knowledge: [],
      profiles: [{ id: "p1" }],
    });
  });

  it("parseKnowledgeImportPayload & parseAndValidateProjectBundle reject nested arrays and non-finite timestamps", () => {
    const knowledge = parseKnowledgeImportPayload(
      JSON.stringify([
        ["nested"],
        null,
        { id: "  k-1  ", subject: "  Physics  ", createdAt: Number.POSITIVE_INFINITY, content: "c" },
      ])
    );
    expect(knowledge).toHaveLength(1);
    expect(knowledge[0].id).toBe("k-1");
    expect(knowledge[0].subject).toBe("Physics");
    expect(Number.isFinite(knowledge[0].createdAt)).toBe(true);

    const bundle = parseAndValidateProjectBundle(
      JSON.stringify({
        project: { id: "p1", name: "Proj", description: "", systemInstruction: "", createdAt: 1, updatedAt: 1 },
        sessions: [Object.assign(["arr"], { messages: [] }), { id: "s1", messages: [] }],
        knowledge: [Object.assign(["arr"], { content: "x" }), { id: "k1", content: "ok" }],
      })
    );
    expect(bundle.sessions).toHaveLength(1);
    expect(bundle.knowledge).toHaveLength(1);
  });

  it("buildSessionsZipBlob neutralizes path-traversal characters inside session IDs", async () => {
    const blob = await buildSessionsZipBlob({
      sessions: [
        {
          id: "../../etc/passwd",
          title: "Test Session",
          messages: [],
          updatedAt: 1,
          params: {} as any,
        },
      ],
    });
    const JSZip = (await import("jszip")).default;
    const loaded = await JSZip.loadAsync(await blob.arrayBuffer());
    const entries = Object.keys(loaded.files);
    expect(entries.some((name) => name.includes(".."))).toBe(false);
    expect(entries.some((name) => name.startsWith("chats/Test_Session_"))).toBe(true);
  });

  it("read_url_content surfaces clean errors when CORS proxy returns non-JSON HTML", async () => {
    const ctx: ToolExecutionContext = {
      sessions: [],
      knowledge: [],
      appSettings: { customApiAddons: [], mcpServers: [] },
      selfHealTracker: { attempts: 0, maxAttempts: 3 },
      requestToolApproval: async () => true,
      deps: {
        fetchFn: (async (url: string) => {
          if (url.includes("allorigins.win")) {
            return new Response("<html>Bad Gateway</html>", { status: 200 });
          }
          return new Response("Forbidden", { status: 403 });
        }) as typeof fetch,
      },
    };

    const res = await executeSingleAgentToolCall(
      { name: "read_url_content", args: { url: "https://example.com/article" } },
      ctx
    );
    expect(res.success).toBe(false);
    expect(String(res.error || "")).toContain("CORS proxy returned non-JSON payload");
  });

  it("enforces P41 backend, Yjs, SymPy, and workstation safeguards across source files", () => {
    const root = path.resolve(__dirname, "../..");
    const serverSrc = fs.readFileSync(path.join(root, "server.ts"), "utf8");
    const yjsSrc = fs.readFileSync(path.join(root, "src/lib/yjsDraft.ts"), "utf8");
    const pythonSrc = fs.readFileSync(path.join(root, "src/lib/pythonRunner.ts"), "utf8");
    const artifactSrc = fs.readFileSync(path.join(root, "src/components/ArtifactRenderer.tsx"), "utf8");
    const settingsIntSrc = fs.readFileSync(
      path.join(root, "src/components/SettingsIntegrations.tsx"),
      "utf8"
    );
    const versionModalSrc = fs.readFileSync(
      path.join(root, "src/components/DocVersionHistoryModal.tsx"),
      "utf8"
    );
    const docBuilderSrc = fs.readFileSync(path.join(root, "src/components/DocBuilder.tsx"), "utf8");

    expect(serverSrc).toContain("params.toolsJson.length <= 256 * 1024");
    expect(serverSrc).toContain("msg.id !== undefined &&");
    expect(serverSrc).toContain("msg.id !== null");

    expect(yjsSrc).toContain('typeof event.data !== "string" || event.data.length > 2 * 1024 * 1024');
    expect(yjsSrc).toContain("msg.updateB64.length <= 1024 * 1024");

    expect(pythonSrc).toContain("if (parsed && typeof parsed === \"object\" && !Array.isArray(parsed))");
    expect(pythonSrc).toContain('typeof parsed.error === "string" && parsed.error.trim()');

    expect(artifactSrc).toContain("window.setTimeout(applySrcdoc, 250)");
    expect(artifactSrc).toContain('rawExt.replace(/[^a-zA-Z0-9_-]/g, "") || "txt"');

    expect(settingsIntSrc).toContain("!Array.isArray(schema.properties)");
    expect(versionModalSrc).toContain("let cancelled = false;");
    expect(docBuilderSrc).toContain(".slice(0, 50)");
  });
});
