import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { copyToClipboard } from "@/lib/utils";
import {
  escapeHtml,
  renderDocPrintHtml,
  sanitizePrintableHtmlFragment,
} from "@/lib/docWorkstation";
import {
  parseAndValidateProjectBundle,
  parseKnowledgeImportPayload,
} from "@/lib/workspaceArchive";
import { VirtualShellEngine } from "@/lib/wasmShell";
import * as dbModule from "@/lib/db";
import { vectorIndex } from "@/lib/vectorRAG";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("P34 Audit: Clipboard Fallback, Print XSS Defense, Archive Guards, Worker/Stdio Hardening & Accessibility", () => {
  it("copyToClipboard handles Clipboard API success, execCommand fallback, and SSR safely", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copyToClipboard("hello world")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("hello world");

    const appended: any[] = [];
    const removed: any[] = [];
    const execCommand = vi.fn().mockReturnValue(true);
    const fakeTextarea = {
      value: "",
      style: {} as Record<string, string>,
      setAttribute: vi.fn(),
      select: vi.fn(),
    };
    vi.stubGlobal("navigator", {
      clipboard: {
        writeText: vi.fn().mockRejectedValue(new Error("NotAllowedError")),
      },
    });
    vi.stubGlobal("document", {
      createElement: vi.fn(() => fakeTextarea),
      body: {
        appendChild: (node: any) => appended.push(node),
        removeChild: (node: any) => removed.push(node),
      },
      execCommand,
    });

    expect(await copyToClipboard("fallback text")).toBe(true);
    expect(fakeTextarea.value).toBe("fallback text");
    expect(fakeTextarea.select).toHaveBeenCalledTimes(1);
    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(appended).toHaveLength(1);
    expect(removed).toHaveLength(1);

    vi.stubGlobal("navigator", undefined);
    vi.stubGlobal("document", undefined);
    expect(await copyToClipboard("ssr")).toBe(false);
  });

  it("escapes HTML across print exports and strips script/event/javascript payloads from html_jsx print output", () => {
    expect(escapeHtml(`<img src="x" onerror='alert(1)'> & ok`)).toBe(
      "&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt; &amp; ok"
    );

    const dirtyFragment =
      '<div onclick="alert(1)">Hello</div><script>alert(2)</script><script src="x.js"/><a href="javascript:alert(3)">Link</a>';
    const cleanedFragment = sanitizePrintableHtmlFragment(dirtyFragment);
    expect(cleanedFragment).not.toContain("<script");
    expect(cleanedFragment).not.toContain("onclick=");
    expect(cleanedFragment).not.toContain("javascript:");
    expect(cleanedFragment).toContain("<div>Hello</div>");
    expect(cleanedFragment).toContain('href="#"');

    const mdPrint = renderDocPrintHtml({
      docType: "markdown",
      docContent: "",
      slides: [],
      parsedElements: [
        { id: "e1", type: "heading", raw: "######## Deep <script>x</script>", displayText: "Deep <script>x</script>" },
        { id: "e2", type: "paragraph", raw: "Body", displayText: '<img src=x onerror=alert(1)>' },
      ],
      comments: {
        e1: ['Note <script>evil()</script>'],
      },
      exportDate: '<b onclick="bad()">Today</b>',
    });
    expect(mdPrint).not.toContain("<script>x</script>");
    expect(mdPrint).not.toContain("<script>evil()</script>");
    expect(mdPrint).not.toContain('<img src=x onerror=alert(1)>');
    expect(mdPrint).toContain("<h6>Deep &lt;script&gt;x&lt;/script&gt;</h6>");
    expect(mdPrint).toContain("&lt;b onclick=&quot;bad()&quot;&gt;Today&lt;/b&gt;");

    const slidePrint = renderDocPrintHtml({
      docType: "slides",
      docContent: "",
      slides: ["# Title <script>alert(1)</script>\n- Item <svg onload=alert(1)>"],
      parsedElements: [],
      comments: {},
      exportDate: "2026-11-25",
    });
    expect(slidePrint).not.toContain("<script>alert(1)</script>");
    expect(slidePrint).toContain("&lt;svg onload=alert(1)&gt;");

    const htmlPrint = renderDocPrintHtml({
      docType: "html_jsx",
      docContent: '<p onmouseover="evil()">Safe</p><script>steal()</script><a href="javascript:steal()">go</a>',
      slides: [],
      parsedElements: [],
      comments: {},
      exportDate: "2026-11-25",
    });
    expect(htmlPrint).not.toContain("<script>steal()");
    expect(htmlPrint).not.toContain("onmouseover=");
    expect(htmlPrint).not.toContain("javascript:steal");
    expect(htmlPrint).toContain("<p>Safe</p>");
  });

  it("validates knowledge import & project bundle JSON with domain errors and rejects non-object roots", () => {
    expect(() => parseKnowledgeImportPayload("{bad json")).toThrow(
      /Invalid JSON in knowledge import payload/i
    );
    expect(() => parseKnowledgeImportPayload(JSON.stringify({ wrong: true }))).toThrow(
      /Invalid knowledge export format/i
    );

    expect(() => parseAndValidateProjectBundle("{bad json")).toThrow(
      /Invalid JSON in project package/i
    );
    expect(() => parseAndValidateProjectBundle(JSON.stringify([{ name: "array" }]))).toThrow(
      /Invalid project package format/i
    );
    expect(() => parseAndValidateProjectBundle(JSON.stringify({ project: [] }))).toThrow(
      /Invalid project package format/i
    );
  });

  it("caps VirtualShellEngine grep pattern length at 256 characters", async () => {
    const shell = new VirtualShellEngine();
    shell.writeFile("sample.txt", "alpha\nbeta\ngamma\n");
    const longPattern = "a".repeat(257);
    const res = await shell.execute(`grep ${longPattern} sample.txt`);
    expect(res.exitCode).toBe(2);
    expect(res.stderr).toContain("256 chars");
  });

  it("self-heals corrupt legacy vector cache in localStorage during hydrateFromDB", async () => {
    const removeItem = vi.fn();
    vi.stubGlobal("indexedDB", {} as any);
    vi.stubGlobal("localStorage", {
      getItem: vi.fn((key: string) =>
        key === "uaw_vector_chunks_cache" ? "{corrupt_json" : null
      ),
      removeItem,
      setItem: vi.fn(),
    });
    vi.spyOn(dbModule, "getVectorChunks").mockResolvedValue([]);

    (vectorIndex as any).isHydrated = false;
    (vectorIndex as any).hydrationPromise = null;
    (vectorIndex as any).chunks = [];

    const hydrated = await vectorIndex.hydrateFromDB();
    expect(hydrated).toBe(false);
    expect(removeItem).toHaveBeenCalledWith("uaw_vector_chunks_cache");
  });

  it("enforces zero raw clipboard calls, full Slider aria-labels, and MCP/stdio/Pyodide error invariants", () => {
    const root = process.cwd();
    const walkTs = (dir: string, acc: string[] = []): string[] => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walkTs(full, acc);
        else if (/\.(ts|tsx)$/.test(ent.name)) acc.push(full);
      }
      return acc;
    };

    const srcFiles = walkTs(path.join(root, "src"));
    for (const file of srcFiles) {
      const text = fs.readFileSync(file, "utf8");
      if (!file.endsWith(path.join("src", "lib", "utils.ts"))) {
        expect(text, `Raw navigator.clipboard.writeText found in ${file}`).not.toMatch(
          /navigator\.clipboard\s*\.\s*writeText/
        );
      }
      const sliderMatches = text.match(/<Slider\b[^>]*>/g) || [];
      for (const tag of sliderMatches) {
        expect(tag, `Missing aria-label on Slider in ${file}`).toMatch(
          /\baria-label(?:ledby)?=/
        );
      }
    }

    const mcpClientSrc = fs.readFileSync(path.join(root, "src/lib/mcpClient.ts"), "utf8");
    expect(mcpClientSrc).toContain("sanitizeMcpHeaders");
    expect(mcpClientSrc).toContain("proxyRes.body?.cancel");
    expect(mcpClientSrc).toContain("EventSource.CLOSED");

    const serverSrc = fs.readFileSync(path.join(root, "server.ts"), "utf8");
    expect(serverSrc).toContain('spawned.stdin.on("error"');
    expect(serverSrc).toContain('spawned.stdout.on("error"');
    expect(serverSrc).toContain('spawned.stderr.on("error"');
    expect(serverSrc).toContain("this.child = null");

    const pythonSrc = fs.readFileSync(path.join(root, "src/lib/pythonRunner.ts"), "utf8");
    expect(pythonSrc).toContain('typeof e.data !== "object"');
    expect(pythonSrc).toContain("Failed to dispatch Python payload to sandbox worker");
  });
});
