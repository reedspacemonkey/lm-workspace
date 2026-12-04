import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { readBoundedResponseText } from "@/lib/utils";
import { prepareCustomApiRequest } from "@/lib/serverSecurity";
import { triggerBlobDownload } from "@/lib/workspaceArchive";
import { executeSingleAgentToolCall } from "@/lib/toolExecutor";

const ROOT = process.cwd();

function collectTsFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe("P37 Bounded HTTP Streams, Deferred Downloads, Sanitized Requests & Input Focus", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("streams bounded HTTP text and cancels excess chunks without buffering the full payload", async () => {
    const encoder = new TextEncoder();
    let cancelled = false;
    let pullCount = 0;

    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pullCount++;
        if (pullCount === 1) {
          controller.enqueue(encoder.encode("hello "));
        } else if (pullCount === 2) {
          controller.enqueue(encoder.encode("world-overflow-bytes"));
        } else {
          controller.enqueue(encoder.encode("should-never-be-pulled"));
          controller.close();
        }
      },
      cancel() {
        cancelled = true;
      },
    });

    const res = new Response(stream);
    const result = await readBoundedResponseText(res, 11, "...[truncated]");

    expect(result).toBe("hello world...[truncated]");
    expect(cancelled).toBe(true);
    expect(pullCount).toBeLessThanOrEqual(2);

    // Fallback when body stream is unavailable
    const fallbackRes = {
      body: null,
      text: async () => "abcdefghij",
    };
    await expect(readBoundedResponseText(fallbackRes, 5, "!")).resolves.toBe("abcde!");
  });

  it("sanitizes header/query credentials and rejects unsafe custom API schemes", () => {
    const getReq = prepareCustomApiRequest(
      {
        url: "https://api.example.com/v1/search?lang=en",
        method: "GET",
        apiKeyLocation: "query",
        apiKeyHeaderName: "api\r\n_key\0",
        apiKeyValue: "secret\r\nvalue\0",
      },
      { q: "test" }
    );
    expect(getReq.method).toBe("GET");
    expect(getReq.url).toContain("lang=en");
    expect(getReq.url).toContain("api_key=secretvalue");
    expect(getReq.url).toContain("q=test");
    expect(getReq.url).not.toMatch(/[\r\n\0]/);
    expect(getReq.body).toBeUndefined();

    const postReq = prepareCustomApiRequest(
      {
        url: "https://api.example.com/v1/items",
        method: "POST",
        apiKeyLocation: "header",
        apiKeyHeaderName: "X-Api-Key\r\n",
        apiKeyValue: "tok\r\n123",
      },
      { name: "widget" }
    );
    expect(postReq.method).toBe("POST");
    expect(postReq.headers["X-Api-Key"]).toBe("tok123");
    expect(postReq.body).toBe('{"name":"widget"}');

    expect(() =>
      prepareCustomApiRequest({ url: "javascript:alert(1)", method: "GET" }, {})
    ).toThrow(/http:\/\/ or https:\/\//);
  });

  it("eliminates synchronous URL.revokeObjectURL calls on downloads and defers revocation cleanly", () => {
    const srcFiles = collectTsFiles(path.join(ROOT, "src"));
    const syncRevokeSites: string[] = [];

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, "utf8");
      if (/\.click\(\)\s*;\s*\n\s*URL\.revokeObjectURL\(/.test(content)) {
        syncRevokeSites.push(path.relative(ROOT, file));
      }
    }
    expect(syncRevokeSites).toEqual([]);

    vi.useFakeTimers();
    const clickSpy = vi.fn();
    const createObjectURL = vi.fn(() => "blob:mock-p37");
    const revokeObjectURL = vi.fn();

    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    vi.stubGlobal("document", {
      body: null,
      createElement: () => ({ href: "", download: "", click: clickSpy }),
    });

    triggerBlobDownload(new Blob(["ok"], { type: "text/plain" }), "sample.txt");

    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-p37");
  });

  it("enforces delicate focus styling without heavy rings on Input and Textarea primitives", () => {
    const inputSource = fs.readFileSync(path.join(ROOT, "src/components/ui/input.tsx"), "utf8");
    const textareaSource = fs.readFileSync(path.join(ROOT, "src/components/ui/textarea.tsx"), "utf8");

    for (const source of [inputSource, textareaSource]) {
      expect(source).toContain("focus-visible:border-primary/50");
      expect(source).toContain("focus-visible:ring-0");
      expect(source).not.toMatch(/focus(?:-visible)?:ring-[1-9]/);
    }
  });

  it("wires bounded stream reads & server-proxy execution in toolExecutor, SettingsIntegrations, WebBrowserPanel & mcpClient", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      statusText: "OK",
      body: null,
      text: async () =>
        JSON.stringify({ ok: true, status: 200, resultText: JSON.stringify({ ok: true }) }),
    })) as unknown as typeof fetch;

    const result = await executeSingleAgentToolCall(
      { name: "weather_api", args: { city: "Seattle" } },
      {
        sessions: [],
        knowledge: [],
        selfHealTracker: { attempts: 0 },
        appSettings: {
          customApiAddons: [
            {
              id: "c1",
              name: "weather_api",
              url: "https://api.example.com/weather",
              method: "GET",
              apiKeyLocation: "query",
              apiKeyHeaderName: "key\n",
              apiKeyValue: "abc\r\n",
              isEnabled: true,
            },
          ],
          mcpServers: [],
        },
        requestToolApproval: async () => true,
        deps: { fetchFn: fetchMock },
      }
    );

    expect(result).toMatchObject({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = (fetchMock as any).mock.calls[0];
    expect(calledUrl).toBe("/api/tools/execute");
    const bodyJson = JSON.parse(String(calledInit?.body || "{}"));
    expect(bodyJson).toMatchObject({
      toolId: "c1",
      url: "https://api.example.com/weather",
      method: "GET",
      args: { city: "Seattle" },
    });
    expect(bodyJson.apiKeyValue).toBeUndefined();
    expect(JSON.stringify(bodyJson)).not.toContain("abc");

    for (const relPath of [
      "src/components/SettingsIntegrations.tsx",
      "src/components/WebBrowserPanel.tsx",
      "src/lib/mcpClient.ts",
      "src/lib/toolExecutor.ts",
    ]) {
      const code = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(code).toContain("readBoundedResponseText");
    }

    const integrationsSource = fs.readFileSync(
      path.join(ROOT, "src/components/SettingsIntegrations.tsx"),
      "utf8"
    );
    expect(integrationsSource).toContain("AbortSignal.timeout(5000)");
    expect(integrationsSource).toContain("r.body?.cancel");
  });

  it("ensures server.ts cancels MCP stream readers in finally and guards /api/generate empty text", () => {
    const serverSource = fs.readFileSync(path.join(ROOT, "server.ts"), "utf8");
    expect(serverSource).toContain("text: response?.text ?? \"\"");
    expect(serverSource).toMatch(/try\s*\{\s*while\s*\(true\)\s*\{[\s\S]*?reader\.read\(\)[\s\S]*?\}\s*finally\s*\{\s*await reader\.cancel\(\)\.catch\(\(\) => \{\}\);\s*\}/);
  });
});
