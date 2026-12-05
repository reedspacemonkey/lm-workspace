/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  extractWebDocumentFromHtml,
  parseDuckDuckGoHtmlResults,
  resolveValidatedRedirectTarget,
} from "../../src/lib/serverSecurity";
import { executeSingleAgentToolCall, type ToolExecutionContext } from "../../src/lib/toolExecutor";
import { VirtualShellEngine } from "../../src/lib/wasmShell";

const ROOT = path.resolve(__dirname, "../..");

describe("P56 Lab Drawer Overhaul: Safe Web Reader Backend, wasmsh curl & Shell UX", () => {
  it("resolveValidatedRedirectTarget blocks loopback/private/metadata/unsafe hops and resolves safe relative redirects", () => {
    expect(
      resolveValidatedRedirectTarget("/docs/getting-started", "https://example.com/intro")
    ).toEqual({
      valid: true,
      nextUrl: "https://example.com/docs/getting-started",
    });

    expect(
      resolveValidatedRedirectTarget("https://docs.python.org/3/", "https://example.com")
    ).toEqual({
      valid: true,
      nextUrl: "https://docs.python.org/3/",
    });

    for (const badHop of [
      "http://127.0.0.1:8080/secret",
      "http://localhost:3000/api/health",
      "http://169.254.169.254/latest/meta-data/",
      "http://10.0.0.12/admin",
      "http://192.168.1.1/",
      "javascript:alert(1)",
      "file:///etc/passwd",
      "",
    ]) {
      const result = resolveValidatedRedirectTarget(badHop, "https://example.com/");
      expect(result.valid).toBe(false);
    }
  });

  it("extractWebDocumentFromHtml extracts title, strips scripts/styles, emits Markdown and safe links", () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Example &amp; Docs</title>
          <script>window.evil = true;</script>
          <style>body { color: red; }</style>
        </head>
        <body>
          <h1>Main Heading</h1>
          <p>Read the <a href="/guide/start">Start Guide</a> or avoid <a href="javascript:alert(1)">Bad Link</a>.</p>
          <ul><li>First item</li><li>Second item</li></ul>
        </body>
      </html>
    `;
    const doc = extractWebDocumentFromHtml(html, "https://example.com/home", "text/html");
    expect(doc.title).toBe("Example & Docs");
    expect(doc.markdown).toContain("# Main Heading");
    expect(doc.markdown).toContain("[Start Guide](https://example.com/guide/start)");
    expect(doc.markdown).toContain("- First item");
    expect(doc.markdown).not.toContain("window.evil");
    expect(doc.markdown).not.toContain("color: red");
    expect(doc.text).toContain("Main Heading");
    expect(doc.links).toEqual([
      { label: "Start Guide", url: "https://example.com/guide/start" },
    ]);

    const jsonDoc = extractWebDocumentFromHtml(
      JSON.stringify({ ok: true, count: 3 }),
      "https://api.example.com/data",
      "application/json"
    );
    expect(jsonDoc.markdown).toContain("```json");
    expect(jsonDoc.text).toContain('"count": 3');
  });

  it("parseDuckDuckGoHtmlResults unwraps uddg redirect links and filters unsafe URLs", () => {
    const ddgHtml = `
      <div class="result">
        <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Freact.dev%2Flearn&amp;rut=1">Learn React</a>
        <a class="result__snippet">Official React learning guide.</a>
      </div>
      <div class="result">
        <a class="result__a" href="javascript:alert(1)">Evil Result</a>
        <a class="result__snippet">Should be skipped.</a>
      </div>
      <div class="result">
        <a class="result__a" href="https://vitest.dev/guide/">Vitest Guide</a>
        <div class="result__snippet">Next generation testing framework.</div>
      </div>
    `;
    const results = parseDuckDuckGoHtmlResults(ddgHtml, 10);
    expect(results).toEqual([
      {
        title: "Learn React",
        url: "https://react.dev/learn",
        snippet: "Official React learning guide.",
      },
      {
        title: "Vitest Guide",
        url: "https://vitest.dev/guide/",
        snippet: "Next generation testing framework.",
      },
    ]);
  });

  it("read_url_content routes through POST /api/web/fetch without allorigins.win", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toBe("/api/web/fetch");
      return new Response(
        JSON.stringify({
          ok: true,
          finalUrl: "https://example.com/final",
          title: "Example Final",
          markdown: "# Final Title\n\nClean body text.",
          text: "Final Title Clean body text.",
          links: [{ label: "Docs", url: "https://example.com/docs" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const ctx: ToolExecutionContext = {
      sessions: [],
      knowledge: [],
      appSettings: { customApiAddons: [], mcpServers: [] },
      selfHealTracker: { attempts: 0, maxAttempts: 3 },
      requestToolApproval: async () => true,
      deps: { fetchFn: fetchMock },
    };

    const res = await executeSingleAgentToolCall(
      { name: "read_url_content", args: { url: "https://example.com" } },
      ctx
    );
    expect(res.success).toBe(true);
    expect(res.url).toBe("https://example.com/final");
    expect(res.title).toBe("Example Final");
    expect(String(res.content)).toContain("Clean body text");
  });

  it("wasmShell supports curl (-i, -s, -o, SSRF block) and subdirectory tab completion", async () => {
    const shell = new VirtualShellEngine();
    shell.writeFile("docs/intro.md", "# Intro");

    expect(shell.getTabCompletions("cu")).toContain("curl");
    expect(shell.getTabCompletions("cat docs/in")).toEqual(["docs/intro.md"]);

    const whichRes = await shell.execute("which curl");
    expect(whichRes.exitCode).toBe(0);
    expect(whichRes.stdout.trim()).toBe("/usr/bin/curl");

    const blockedRes = await shell.execute("curl http://127.0.0.1:3000/api/health");
    expect(blockedRes.exitCode).not.toBe(0);
    expect(blockedRes.stderr).toContain("curl:");

    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          status: 200,
          headers: { "content-type": "text/plain" },
          rawExcerpt: "hello world",
          text: "hello world",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    ) as unknown as typeof fetch;

    const headerRes = await shell.execute("curl -i https://example.com", undefined, {
      fetchFn: mockFetch,
    });
    expect(headerRes.exitCode).toBe(0);
    expect(headerRes.stdout).toContain("HTTP/1.1 200 OK");
    expect(headerRes.stdout).toContain("content-type: text/plain");
    expect(headerRes.stdout).toContain("hello world");

    const saveRes = await shell.execute("curl -s -o out.txt https://example.com", undefined, {
      fetchFn: mockFetch,
    });
    expect(saveRes.exitCode).toBe(0);
    expect(saveRes.stdout).toBe("");
    expect(shell.readFile("out.txt")).toContain("hello world");
  });

  it("enforces P56 backend routes, instant Shell mount, sleek Web Reader, and shared Lab expand state", () => {
    const serverSrc = fs.readFileSync(path.join(ROOT, "server.ts"), "utf8");
    const toolSrc = fs.readFileSync(path.join(ROOT, "src/lib/toolExecutor.ts"), "utf8");
    const shellPanelSrc = fs.readFileSync(
      path.join(ROOT, "src/components/WebContainerPanel.tsx"),
      "utf8"
    );
    const readerPanelSrc = fs.readFileSync(
      path.join(ROOT, "src/components/WebBrowserPanel.tsx"),
      "utf8"
    );
    const rightPanelSrc = fs.readFileSync(
      path.join(ROOT, "src/components/RightControlPanel.tsx"),
      "utf8"
    );

    expect(serverSrc).toContain('app.post("/api/web/fetch"');
    expect(serverSrc).toContain('app.post("/api/web/search"');
    expect(serverSrc).toContain("MAX_WEB_REDIRECT_HOPS = 3");
    expect(serverSrc).toContain("WEB_FETCH_TIMEOUT_MS = 12_000");
    expect(serverSrc).toContain("resolveValidatedRedirectTarget");

    expect(toolSrc).not.toContain("allorigins.win");
    expect(readerPanelSrc).not.toContain("allorigins.win");
    expect(readerPanelSrc).toContain("/api/web/fetch");
    expect(readerPanelSrc).toContain("/api/web/search");
    expect(readerPanelSrc).not.toContain("Web Browser & Scraper Console");
    expect(readerPanelSrc).not.toContain("Bypasses standard CORS limits");

    expect(shellPanelSrc).not.toContain("Standalone Tab");
    expect(shellPanelSrc).toContain("const [booting, setBooting] = useState(false)");
    expect(shellPanelSrc).toContain("const [isReady, setIsReady] = useState(true)");
    expect(shellPanelSrc).toContain("const [isVirtualMode, setIsVirtualMode] = useState(true)");
    expect(shellPanelSrc).toContain("handleEnableWebContainer");
    expect(shellPanelSrc).not.toContain("animate-pulse");

    expect(rightPanelSrc).toContain('(rightSidebarTab === "doc" || rightSidebarTab === "lab")');
    expect(rightPanelSrc).toContain("Shell");
    expect(rightPanelSrc).toContain("Web Reader");
  });
});
