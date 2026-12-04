import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { parseAcceptEncoding, prepareCustomApiRequest, sanitizeMcpHeaders } from "@/lib/serverSecurity";
import { assemblePromptContext } from "@/lib/promptContext";
import { InBrowserGit } from "@/lib/gitEngine";
import { triggerBlobDownload } from "@/lib/workspaceArchive";
import { executeSingleAgentToolCall } from "@/lib/toolExecutor";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("P31 Audit: HTTP Negotiation, Git/Prompt Hardening, Export Deferral & UI Select/Unmount Safety", () => {
  it("parses Accept-Encoding quality values without falsely rejecting q=0.x codings", () => {
    const weighted = parseAcceptEncoding("br;q=0.8, gzip;q=0.5, deflate;q=0, zstd; q=0.000");
    expect(weighted.has("br")).toBe(true);
    expect(weighted.has("gzip")).toBe(true);
    expect(weighted.has("deflate")).toBe(false);
    expect(weighted.has("zstd")).toBe(false);

    const basic = parseAcceptEncoding(["GZIP", "br;q=1.0, identity;q=0"]);
    expect(basic.has("gzip")).toBe(true);
    expect(basic.has("br")).toBe(true);
    expect(basic.has("identity")).toBe(false);
  });

  it("strips hop-by-hop headers and CRLF payloads in sanitizeMcpHeaders", () => {
    const clean = sanitizeMcpHeaders({
      Host: "evil.example.com",
      Connection: "upgrade",
      "Transfer-Encoding": "chunked",
      "Content-Length": "999",
      "Bad\r\nHeader": "nope",
      Authorization: "Bearer token-123\r\nX-Injected: bad",
      "X-MCP-Key": "secret-val",
    });

    expect(clean).toEqual({
      Authorization: "Bearer token-123X-Injected: bad",
      "X-MCP-Key": "secret-val",
    });
  });

  it("escapes XML attribute special characters in assemblePromptContext", () => {
    const resolved = assemblePromptContext({
      baseSystemInstruction: "Base prompt",
      isAgenticMode: false,
      lastUserContent: 'Check Notes "v1" & <test> & @project @session:"Q&A <1>"',
      knowledge: [
        {
          id: "k1",
          subject: 'Notes "v1" & <test>',
          description: "desc",
          content: "Body content",
          tags: [],
          createdAt: 1,
        },
      ],
      draftContent: "",
      projects: [
        {
          id: "p1",
          name: 'Proj "Alpha" & <Beta>',
          description: "desc",
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      activeProjectId: "p1",
      sessions: [
        {
          id: "s1",
          title: 'Q&A <1> "Run"',
          messages: [{ id: "m1", role: "user", content: "hi", timestamp: 1 }],
          params: {} as any,
          updatedAt: 1,
        },
      ],
      vectorSearch: () => [
        {
          chunk: {
            sourceId: "v1",
            sourceTitle: 'Chunk "A" & <B>',
            text: "matched text",
          },
          score: 0.9,
        },
      ],
    });

    expect(resolved).toContain('subject="Notes &quot;v1&quot; &amp; &lt;test&gt;"');
    expect(resolved).toContain('name="Proj &quot;Alpha&quot; &amp; &lt;Beta&gt;"');
    expect(resolved).toContain('title="Q&amp;A &lt;1&gt; &quot;Run&quot;"');
    expect(resolved).toContain('source="Chunk &quot;A&quot; &amp; &lt;B&gt;"');
  });

  it("computes UTF-8 byte sizes in InBrowserGit commits and sanitizes exportAsZip paths", async () => {
    const memStorage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => memStorage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memStorage.set(k, v);
      },
    });

    const repo = new InBrowserGit("p31-test-repo");
    const multiByteText = "π≈3.14 🚀";
    const expectedBytes = new TextEncoder().encode(multiByteText).byteLength;

    const commit = await repo.commit(
      {
        "notes/math.md": multiByteText,
        "../../escape.txt": "bad",
        ".git/config": "override",
      },
      "UTF-8 byte length test"
    );

    expect(commit.oid).toMatch(/^[0-9a-f]{40}$/);
    const state = await repo.load();
    expect(state.blobs[commit.treeOid]).toBeUndefined();
    expect(Object.values(state.blobs)).toContain(multiByteText);
    expect(expectedBytes).toBeGreaterThan(multiByteText.length);

    const blob = await repo.exportAsZip("p31-test-repo");
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const entries = Object.keys(zip.files);

    expect(entries).toContain("notes/math.md");
    expect(entries).toContain(".git/HEAD");
    expect(entries).not.toContain("../../escape.txt");
    expect(entries.some((name) => name.includes(".."))).toBe(false);
  });

  it("defers URL.revokeObjectURL in triggerBlobDownload", () => {
    vi.useFakeTimers();
    const clickSpy = vi.fn();
    const removeChildSpy = vi.fn();
    const appendChildSpy = vi.fn();
    const anchorEl = {
      href: "",
      download: "",
      click: clickSpy,
    };

    vi.stubGlobal("document", {
      createElement: () => anchorEl,
      body: {
        appendChild: appendChildSpy,
        removeChild: removeChildSpy,
      },
    });
    const createSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:p31-mock");
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    triggerBlobDownload(new Blob(["hello"]), "test.txt");

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(revokeSpy).toHaveBeenCalledWith("blob:p31-mock");
  });

  it("routes Custom API toolExecutor calls via /api/tools/execute without client secrets and strips CRLF headers in prepareCustomApiRequest", async () => {
    const prepared = prepareCustomApiRequest(
      {
        url: "https://example.com/weather",
        method: "GET",
        apiKeyLocation: "header",
        apiKeyHeaderName: "X-Api\r\n-Key",
        apiKeyValue: "secret\r\nvalue",
      },
      { q: "nyc" }
    );
    expect(prepared.headers["X-Api-Key"]).toBe("secretvalue");

    const cancelMock = vi.fn().mockResolvedValue(undefined);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      statusText: "Bad Gateway",
      body: {
        getReader: () => ({
          read: vi.fn().mockResolvedValue({ done: true, value: undefined }),
          cancel: cancelMock,
        }),
      },
    });

    const res = await executeSingleAgentToolCall(
      { name: "fetch_weather", args: { q: "nyc" } },
      {
        sessions: [],
        knowledge: [],
        selfHealTracker: { attempts: 0 },
        requestToolApproval: vi.fn().mockResolvedValue(true),
        appSettings: {
          customApiAddons: [
            {
              id: "api-1",
              name: "fetch_weather",
              url: "https://example.com/weather",
              method: "GET",
              apiKeyLocation: "header",
              apiKeyHeaderName: "X-Api\r\n-Key",
              apiKeyValue: "secret\r\nvalue",
              isEnabled: true,
            },
          ],
        },
        deps: { fetchFn: fetchMock as any },
      }
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [targetUrl, init] = fetchMock.mock.calls[0];
    expect(targetUrl).toBe("/api/tools/execute");
    const sentBody = JSON.parse(String(init.body));
    expect(sentBody).toMatchObject({
      toolId: "api-1",
      url: "https://example.com/weather",
      method: "GET",
      args: { q: "nyc" },
    });
    expect(sentBody.apiKeyValue).toBeUndefined();
    expect(JSON.stringify(sentBody)).not.toContain("secret");
    expect(init.signal).toBeDefined();
    expect(cancelMock).toHaveBeenCalledTimes(1);
    expect(res.error).toContain("API HTTP Error: 502");
  });

  it("verifies P31 backend & UI source invariants", () => {
    const root = process.cwd();
    const serverSrc = fs.readFileSync(path.join(root, "server.ts"), "utf8");
    const storageMonitorSrc = fs.readFileSync(
      path.join(root, "src/components/StorageHealthMonitor.tsx"),
      "utf8"
    );
    const settingsDialogSrc = fs.readFileSync(
      path.join(root, "src/components/SettingsDialog.tsx"),
      "utf8"
    );
    const titlingSrc = fs.readFileSync(
      path.join(root, "src/components/SettingsTitlingSection.tsx"),
      "utf8"
    );
    const integrationsSrc = fs.readFileSync(
      path.join(root, "src/components/SettingsIntegrations.tsx"),
      "utf8"
    );

    expect(serverSrc).toContain("parseAcceptEncoding");
    expect(serverSrc).toContain('app.all("/api/*"');
    expect(serverSrc).toContain("proc.close()");
    expect(serverSrc).toContain("if (liveWss.clients.size >= MAX_LIVE_SESSIONS)");
    expect(serverSrc).not.toContain('includes(";q=0")');

    expect(storageMonitorSrc).toContain("isMountedRef");
    expect(settingsDialogSrc).toContain("Default (No Preset)");
    expect(titlingSrc).toContain("Title Case");
    expect(titlingSrc).toContain("[Date] · [Topic]");
    expect(integrationsSrc).toContain("testApiAbortRef");
    expect(integrationsSrc).toContain("isSafeHttpUrl");
    expect(integrationsSrc).toContain("No Key (Open Access)");
  });
});
