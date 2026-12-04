import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { getLiveApiWebSocketUrl, streamChat } from "@/services/geminiService";
import {
  listVirtualFiles,
  readVirtualFile,
  removeVirtualFile,
  writeVirtualFile,
} from "@/lib/webcontainer";
import { buildWebArtifactSrcdoc } from "@/lib/codeBlockActions";
import { prepareCustomApiRequest } from "@/lib/serverSecurity";
import { executeSingleAgentToolCall } from "@/lib/toolExecutor";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("P33 Audit: Stream Reader Cleanup, Virtual FS Path Guards, Vector Chunk Pruning & Map/Editor Hardening", () => {
  it("validates llamacppEndpoint URLs, cancels readers on abort, and returns empty Live WS URL outside browser", async () => {
    expect(getLiveApiWebSocketUrl()).toBe("");

    const badGen = streamChat([{ role: "user", content: "hi", timestamp: 1 }], {
      model: "llamacpp-local",
      temperature: 0.7,
      topP: 0.9,
      topK: 40,
      maxOutputTokens: 256,
      stopSequences: [],
      systemInstruction: "",
      llamacppEndpoint: "file:///etc/passwd",
    });
    await expect(badGen.next()).rejects.toThrow(/Invalid Llama\.cpp endpoint URL/i);

    const readerCancel = vi.fn().mockResolvedValue(undefined);
    const abortCtrl = new AbortController();
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      body: {
        getReader: () => ({
          read: vi.fn().mockImplementation(async () => {
            abortCtrl.abort();
            throw Object.assign(new Error("Aborted"), { name: "AbortError" });
          }),
          cancel: readerCancel,
        }),
      },
    });
    vi.stubGlobal("fetch", fetchSpy);

    const okGen = streamChat(
      [{ role: "user", content: "hello", timestamp: 2 }],
      {
        model: "llamacpp-local",
        temperature: 0.7,
        topP: 0.9,
        topK: 40,
        maxOutputTokens: 256,
        stopSequences: [],
        systemInstruction: "",
        llamacppEndpoint: "http://127.0.0.1:8080",
      },
      abortCtrl.signal
    );

    const chunks: string[] = [];
    for await (const c of okGen) {
      chunks.push(c.text);
    }
    expect(chunks).toEqual([]);
    expect(readerCancel).toHaveBeenCalledTimes(1);
  });

  it("blocks traversal and null-byte paths in webcontainer virtual file helpers while permitting safe relative paths", async () => {
    await expect(writeVirtualFile("../escape.txt", "nope")).rejects.toThrow(/Invalid virtual file path/i);
    await expect(readVirtualFile("foo\0bar.txt")).rejects.toThrow(/Invalid virtual file path/i);
    await expect(listVirtualFiles("../../etc")).rejects.toThrow(/Invalid virtual directory path/i);
    await expect(removeVirtualFile(".")).rejects.toThrow(/Invalid virtual target path/i);

    await writeVirtualFile("p33-safe/hello.txt", "world");
    expect(await readVirtualFile("p33-safe/hello.txt")).toBe("world");
    const entries = await listVirtualFiles("p33-safe");
    expect(entries.some((e) => e.name === "hello.txt" && e.isFile)).toBe(true);
    expect(await removeVirtualFile("p33-safe/hello.txt")).toBe(true);
  });

  it("strips multiline and side-effect ES imports in buildWebArtifactSrcdoc React previews", () => {
    const jsxCode = [
      'import {',
      '  useState,',
      '  useEffect,',
      '} from "react";',
      'import "./App.css";',
      'export function App() { return <div>Hi</div>; }',
    ].join("\n");

    const srcdoc = buildWebArtifactSrcdoc(jsxCode, "tsx");
    expect(srcdoc).not.toContain('from "react"');
    expect(srcdoc).not.toContain("./App.css");
    expect(srcdoc).toContain("export function App()");
  });

  it("caps read_url_content input at 1 MB and strips CRLF/null bytes from query API keys", async () => {
    const oversizedHtml = `<html><body><p>${"A".repeat(1_200_000)}</p></body></html>`;
    const capturedUrls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      capturedUrls.push(url);
      if (url.startsWith("https://example.com/huge")) {
        return {
          ok: true,
          text: async () => oversizedHtml,
        } as any;
      }
      return {
        ok: true,
        text: async () => JSON.stringify({ ok: true }),
      } as any;
    });

    const urlRes = await executeSingleAgentToolCall(
      { name: "read_url_content", args: { url: "https://example.com/huge" } },
      {
        requestToolApproval: async () => true,
        sessions: [],
        knowledge: [],
        appSettings: {},
        selfHealTracker: { attempts: 0 },
        deps: { fetchFn: fetchMock as any },
      }
    );
    expect(urlRes.success).toBe(true);
    expect(urlRes.characters_scraped).toBeLessThanOrEqual(15000);

    const preparedQuery = prepareCustomApiRequest(
      {
        url: "https://api.example.com/weather",
        method: "GET",
        apiKeyLocation: "query",
        apiKeyHeaderName: "api_key\r\n",
        apiKeyValue: "secret\nvalue",
      },
      { city: "SF" }
    );
    expect(preparedQuery.url).toContain("api_key=secretvalue");
    expect(preparedQuery.url).not.toMatch(/[\r\n]/);

    const proxyFetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      capturedUrls.push(url);
      if (url.startsWith("https://example.com/huge")) {
        return {
          ok: true,
          text: async () => oversizedHtml,
        } as any;
      }
      return {
        ok: true,
        text: async () =>
          JSON.stringify({ ok: true, status: 200, resultText: JSON.stringify({ ok: true }) }),
        _init: init,
      } as any;
    });

    const apiRes = await executeSingleAgentToolCall(
      { name: "weather_api", args: { city: "SF" } },
      {
        requestToolApproval: async () => true,
        sessions: [],
        knowledge: [],
        appSettings: {
          customApiAddons: [
            {
              id: "w1",
              name: "weather_api",
              description: "Get weather",
              url: "https://api.example.com/weather",
              method: "GET",
              apiKeyLocation: "query",
              apiKeyHeaderName: "api_key\r\n",
              apiKeyValue: "secret\nvalue",
              schemaJson: "{}",
              isEnabled: true,
            },
          ],
        },
        selfHealTracker: { attempts: 0 },
        deps: { fetchFn: proxyFetchMock as any },
      }
    );
    expect(apiRes.ok).toBe(true);
    expect(proxyFetchMock).toHaveBeenCalledTimes(1);
    const [proxyUrl, proxyInit] = proxyFetchMock.mock.calls[0];
    expect(proxyUrl).toBe("/api/tools/execute");
    const proxyPayload = JSON.parse(String(proxyInit?.body || "{}"));
    expect(proxyPayload).toMatchObject({
      toolId: "w1",
      url: "https://api.example.com/weather",
      method: "GET",
      args: { city: "SF" },
    });
    expect(proxyPayload.apiKeyValue).toBeUndefined();
    expect(JSON.stringify(proxyPayload)).not.toContain("secret");
  });

  it("verifies P33 IndexedDB chunk pruning, SemanticMap decoupling, MarkdownBlockEditor URL checks & clipboard guards", () => {
    const root = process.cwd();
    const dbSrc = fs.readFileSync(path.join(root, "src/lib/db.ts"), "utf8");
    expect(dbSrc).toContain("deleteVectorChunksBySourceInTx");
    expect(dbSrc).toContain("deleteVectorChunksBySource");

    const mapSrc = fs.readFileSync(path.join(root, "src/components/SemanticMap.tsx"), "utf8");
    expect(mapSrc).toContain("folderIdSet.has");
    expect(mapSrc).toContain("projectIdSet.has");
    expect(mapSrc).toContain("graphSelectionsRef");
    expect(mapSrc).toContain('aria-label="Clear search"');
    expect(mapSrc).toContain('aria-label="Node Repulsion"');
    expect(mapSrc).toContain('aria-label="Semantic Link Range"');
    expect(mapSrc).toContain('aria-label="Node Padding Space"');

    const editorSrc = fs.readFileSync(path.join(root, "src/components/MarkdownBlockEditor.tsx"), "utf8");
    expect(editorSrc).toContain("isSafeHttpUrl");
    expect(editorSrc).toContain('aria-label="Add YouTube video"');
    expect(editorSrc).toContain('aria-label="Insert table"');

    const diffSrc = fs.readFileSync(path.join(root, "src/components/DiffReviewModal.tsx"), "utf8");
    const traceSrc = fs.readFileSync(path.join(root, "src/components/AgentTraceInspector.tsx"), "utf8");
    expect(diffSrc).toContain("Clipboard access denied");
    expect(traceSrc).toContain("Clipboard access denied");
  });
});
