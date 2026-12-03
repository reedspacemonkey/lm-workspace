/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  sanitizeVirtualFsSnapshot,
  VirtualShellEngine,
} from "../../src/lib/wasmShell";
import {
  InBrowserGit,
  parseValidGitRepoState,
} from "../../src/lib/gitEngine";
import {
  buildFolderBackupPayload,
  buildSessionsZipBlob,
} from "../../src/lib/workspaceArchive";
import { parseWorkspaceBackupJson } from "../../src/lib/workspaceHelpers";
import { computeSessionSignature } from "../../src/lib/vectorRAG";
import { callMcpSSE } from "../../src/lib/mcpClient";
import {
  resolveThinkingLevelName,
  resolveThinkingMaxOutputTokens,
} from "../../src/lib/serverSecurity";
import { hasPythonStderrError } from "../../src/lib/toolExecutor";
import { buildNewBenchmarkCompetitorParams } from "../../src/components/RightPanelBenchmarking";
import type { ChatSession } from "../../src/lib/db";

describe("P51 IndexedDB VFS/Git Migration, Incremental RAG & Edge-Case Hardening", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("sanitizes VFS/Git snapshots against prototype pollution and includes them in workspace backups", async () => {
    const dirtyVfs = JSON.parse(
      '{"__proto__":{"type":"file","content":"bad"},"/workspace/notes.md":{"type":"file","name":"notes.md","content":"hello","mtime":123},"relative/path":{"type":"file","content":"skip"}}'
    );
    const cleanVfs = sanitizeVirtualFsSnapshot(dirtyVfs);
    expect(Object.keys(cleanVfs)).toEqual(["/workspace/notes.md"]);
    expect(cleanVfs["/workspace/notes.md"]?.content).toBe("hello");

    const shell = new VirtualShellEngine();
    await shell.importSnapshot({
      "/workspace/demo.txt": {
        type: "file",
        content: "idb-ready",
        updatedAt: 1000,
      },
    });
    expect(shell.readFile("/workspace/demo.txt")).toBe("idb-ready");
    expect(shell.exportSnapshot()["/workspace/demo.txt"]?.content).toBe("idb-ready");

    const repo = new InBrowserGit("doc-p51");
    await repo.commit({ "main.md": "Body text" }, "Initial commit");
    const repoState = await repo.load();
    expect(parseValidGitRepoState(repoState)?.id).toBe("doc-p51");
    expect(parseValidGitRepoState({ id: "", commits: {} })).toBeNull();

    const backupPayload = buildFolderBackupPayload([], [], undefined, {
      workspaceFiles: shell.exportSnapshot(),
      gitRepos: [repoState],
    });
    expect(backupPayload.workspaceFiles?.["/workspace/demo.txt"]?.content).toBe("idb-ready");
    expect(backupPayload.gitRepos?.[0]?.id).toBe("doc-p51");

    const parsedBackup = parseWorkspaceBackupJson(JSON.stringify(backupPayload));
    expect(parsedBackup.workspaceFiles?.["/workspace/demo.txt"]?.content).toBe("idb-ready");
    expect(parsedBackup.gitRepos?.[0]?.id).toBe("doc-p51");

    const zipBlob = await buildSessionsZipBlob({
      sessions: [],
      includeMetadata: true,
      workspaceFiles: shell.exportSnapshot(),
      gitRepos: [repoState],
    });
    expect(zipBlob.size).toBeGreaterThan(0);
  });

  it("excludes volatile updatedAt from computeSessionSignature while detecting content or title changes", () => {
    const baseSession: ChatSession = {
      id: "sess-p51",
      title: "Architecture Audit",
      updatedAt: 2000,
      messages: [
        { role: "user", content: "Explain IndexedDB upgrades", timestamp: 1001 },
        { role: "model", content: "Use versioned object stores.", timestamp: 1002 },
      ],
      params: {} as any,
      isPinned: false,
    };

    const repinnedOnly: ChatSession = {
      ...baseSession,
      updatedAt: 999999,
      isPinned: true,
    };
    expect(computeSessionSignature(baseSession)).toBe(computeSessionSignature(repinnedOnly));

    const renamedSession: ChatSession = {
      ...baseSession,
      title: "Renamed Architecture Audit",
    };
    expect(computeSessionSignature(baseSession)).not.toBe(
      computeSessionSignature(renamedSession)
    );

    const editedMessage: ChatSession = {
      ...baseSession,
      messages: [
        baseSession.messages[0],
        { role: "model", content: "Use versioned object stores with indexes.", timestamp: 1002 },
      ],
    };
    expect(computeSessionSignature(baseSession)).not.toBe(
      computeSessionSignature(editedMessage)
    );
  });

  it("routes callMcpSSE through /api/mcp/call first with sanitized headers", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => "application/json" },
      text: async () => JSON.stringify({ result: { content: [{ type: "text", text: "ok" }] } }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const res = await callMcpSSE(
      "https://mcp.example.com/sse",
      "list_issues",
      { repo: "lm-workspace" },
      {
        Authorization: "Bearer token-123",
        Host: "evil.internal",
        "X-Bad": "val\r\nInjected: yes",
      }
    );

    expect(res).toEqual({ content: [{ type: "text", text: "ok" }] });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [endpoint, init] = mockFetch.mock.calls[0];
    expect(endpoint).toBe("/api/mcp/call");
    const sentBody = JSON.parse(String(init.body));
    expect(sentBody.url).toBe("https://mcp.example.com/sse");
    expect(sentBody.toolName).toBe("list_issues");
    expect(sentBody.headers).toEqual({
      Authorization: "Bearer token-123",
      "X-Bad": "valInjected: yes",
    });
  });

  it("preserves safe maxOutputTokens during thinking and fallback tier + catches Traceback/SystemExit/KeyboardInterrupt", () => {
    expect(resolveThinkingMaxOutputTokens(8192, "HIGH")).toBe(8192);
    expect(resolveThinkingMaxOutputTokens(512, "HIGH")).toBe(2048);
    expect(resolveThinkingMaxOutputTokens(256, "MINIMAL")).toBe(1024);
    expect(resolveThinkingMaxOutputTokens(512, undefined)).toBe(512);
    expect(resolveThinkingMaxOutputTokens(undefined, "MEDIUM")).toBeUndefined();
    expect(resolveThinkingLevelName("fast", "gemini-3.1-flash-lite")).toBe("MINIMAL");
    expect(resolveThinkingLevelName("medium", "gemini-3.1-flash-lite")).toBe("MEDIUM");

    expect(
      hasPythonStderrError('Traceback (most recent call last):\n  File "<exec>", line 1\nZeroDivisionError: division by zero')
    ).toBe(true);
    expect(hasPythonStderrError("SystemExit: 2")).toBe(true);
    expect(hasPythonStderrError("KeyboardInterrupt")).toBe(true);
    expect(hasPythonStderrError("CustomValidationException: bad input")).toBe(true);
    expect(hasPythonStderrError("SyntaxError: invalid syntax")).toBe(true);
    expect(hasPythonStderrError("DeprecationWarning: feature will be removed")).toBe(false);
    expect(hasPythonStderrError("")).toBe(false);
  });

  it("preserves active tool toggles for new benchmark competitors and enforces P51 source invariants", () => {
    const clonedParams = buildNewBenchmarkCompetitorParams({
      googleSearch: true,
      enablePython: true,
      enableWorkspace: true,
      enableUrlReader: false,
      enableGraphing: false,
      enableHtmlWidget: true,
      enableWorkspaceDocs: true,
    });
    expect(clonedParams.googleSearch).toBe(true);
    expect(clonedParams.enablePython).toBe(true);
    expect(clonedParams.enableWorkspace).toBe(true);
    expect(clonedParams.enableUrlReader).toBe(false);
    expect(clonedParams.enableGraphing).toBe(false);
    expect(clonedParams.enableHtmlWidget).toBe(true);
    expect(clonedParams.enableWorkspaceDocs).toBe(true);

    const dbSrc = fs.readFileSync(path.resolve(process.cwd(), "src/lib/db.ts"), "utf-8");
    expect(dbSrc).toContain("const DB_VERSION = 6;");
    expect(dbSrc).toContain("'workspace_vfs'");
    expect(dbSrc).toContain("'git_repos'");
    expect(dbSrc).toContain("upsertVectorChunksForSource");
    expect(dbSrc).toContain("tx.objectStore('sessions').index('by-folder')");

    const ragSrc = fs.readFileSync(path.resolve(process.cwd(), "src/lib/vectorRAG.ts"), "utf-8");
    expect(ragSrc).toContain("upsertVectorChunksForSource");
    expect(ragSrc).toContain("deleteVectorChunksBySource");
    expect(ragSrc).toContain("persistIncrementalSources");

    const chatStreamSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/hooks/useChatStream.ts"),
      "utf-8"
    );
    expect(chatStreamSrc).toContain("requestAnimationFrame");
    expect(chatStreamSrc).toContain("flushResultsNow");

    const settingsIntSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/SettingsIntegrations.tsx"),
      "utf-8"
    );
    expect(settingsIntSrc).not.toContain("enableHtmlWidget: v");

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), "server.ts"), "utf-8");
    expect(serverSrc).toContain("resolveThinkingMaxOutputTokens");
    expect(serverSrc).toContain("fallbackThinkingLevel");

    const crudSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/hooks/useWorkspaceCrud.ts"),
      "utf-8"
    );
    expect(crudSrc).toContain("validFolderIds.has(s.folderId)");

    const appSrc = fs.readFileSync(path.resolve(process.cwd(), "src/App.tsx"), "utf-8");
    expect(appSrc).toContain("prevSelectedKnowledgeIdRef");
  });
});
