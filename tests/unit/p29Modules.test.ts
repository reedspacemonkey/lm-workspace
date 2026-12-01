import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeChatContents,
  sanitizeGeminiFunctionName,
  isAllowedWsOrigin,
  sanitizeMarkdownHref,
} from "@/lib/serverSecurity";
import { waitWithAbort } from "@/services/geminiService";

function findButtonsMissingType(source: string): number {
  let missing = 0;
  const openTagRegex = /<button(?=[\s>])/g;
  let match: RegExpExecArray | null;
  while ((match = openTagRegex.exec(source)) !== null) {
    let i = match.index + 7;
    let braceDepth = 0;
    let quote: string | null = null;
    while (i < source.length) {
      const ch = source[i];
      if (quote) {
        if (ch === "\\" && i + 1 < source.length) {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'" || ch === "`") {
          quote = ch;
        } else if (ch === "{") {
          braceDepth += 1;
        } else if (ch === "}") {
          braceDepth = Math.max(0, braceDepth - 1);
        } else if (ch === ">" && braceDepth === 0) {
          break;
        }
      }
      i += 1;
    }
    const tagChunk = source.slice(match.index, i + 1);
    if (!/\btype\s*=/.test(tagChunk)) {
      missing += 1;
    }
  }
  return missing;
}

describe("P29 Audit: Payload Validation, Bounded Streams, Origin Checks, Link Safety & Timer/UI Polish", () => {
  it("normalizes valid turns and drops malformed or empty entries in normalizeChatContents", () => {
    const normalized = normalizeChatContents([
      null,
      "invalid-turn",
      ["array-turn"],
      { role: "user", content: "" },
      { role: "user", content: "Hello world" },
      { role: "model", content: "Hi!", toolCalls: [{ name: "search", args: {} }] },
      {
        role: "assistant",
        content: "",
        files: [
          { mimeType: "image/png", data: "AAAA" },
          { mimeType: "", data: "ignored" },
        ],
        toolResponses: [{ name: "search", response: { ok: true } }],
      },
    ]);

    expect(normalized).toHaveLength(3);
    expect(normalized[0]).toEqual({ role: "user", parts: [{ text: "Hello world" }] });
    expect(normalized[1]).toEqual({
      role: "model",
      parts: [{ text: "Hi!" }, { functionCall: { name: "search", args: {} } }],
    });
    expect(normalized[2]).toEqual({
      role: "user",
      parts: [
        { inlineData: { mimeType: "image/png", data: "AAAA" } },
        { functionResponse: { name: "search", response: { ok: true } } },
      ],
    });
    expect(normalizeChatContents("not-an-array")).toEqual([]);
  });

  it("enforces Gemini <=64-char identifier rules in sanitizeGeminiFunctionName", () => {
    const geminiNamePattern = /^[a-zA-Z_][a-zA-Z0-9_.:-]{0,63}$/;

    expect(sanitizeGeminiFunctionName("")).toBe("custom_tool");
    expect(sanitizeGeminiFunctionName("  fetch_weather_v2  ")).toBe("fetch_weather_v2");
    expect(sanitizeGeminiFunctionName("123-api/call?foo=bar")).toBe("fn_123-api_call_foo_bar");

    const nameA = sanitizeGeminiFunctionName(
      "enterprise_custom_http_connector_endpoint_with_very_long_name_variant_alpha"
    );
    const nameB = sanitizeGeminiFunctionName(
      "enterprise_custom_http_connector_endpoint_with_very_long_name_variant_beta"
    );
    expect(nameA.length).toBeLessThanOrEqual(64);
    expect(nameB.length).toBeLessThanOrEqual(64);
    expect(geminiNamePattern.test(nameA)).toBe(true);
    expect(geminiNamePattern.test(nameB)).toBe(true);
    expect(nameA).not.toBe(nameB);
  });

  it("validates WebSocket origins across matching, forwarded, loopback, and cross-site headers", () => {
    expect(isAllowedWsOrigin(undefined, "workspace.example.com")).toBe(true);
    expect(isAllowedWsOrigin("https://workspace.example.com", "workspace.example.com:3000")).toBe(
      true
    );
    expect(
      isAllowedWsOrigin(
        "https://app.example.com",
        "127.0.0.1:3000",
        "app.example.com, edge-proxy.internal"
      )
    ).toBe(true);
    expect(isAllowedWsOrigin("http://127.0.0.1:5173", "localhost:3000")).toBe(true);
    expect(isAllowedWsOrigin("https://untrusted.example.org", "workspace.example.com")).toBe(false);
    expect(isAllowedWsOrigin("not-a-url", "workspace.example.com")).toBe(false);
  });

  it("permits safe links and filters unsafe schemes in sanitizeMarkdownHref", () => {
    expect(sanitizeMarkdownHref("https://ai.google.dev/docs")).toBe("https://ai.google.dev/docs");
    expect(sanitizeMarkdownHref("http://localhost:3000/api/health")).toBe(
      "http://localhost:3000/api/health"
    );
    expect(sanitizeMarkdownHref("mailto:team@example.com")).toBe("mailto:team@example.com");
    expect(sanitizeMarkdownHref("tel:+15550100")).toBe("tel:+15550100");
    expect(sanitizeMarkdownHref("#section-heading")).toBe("#section-heading");
    expect(sanitizeMarkdownHref("/docs/overview")).toBe("/docs/overview");

    expect(sanitizeMarkdownHref("javascript:alert(1)")).toBeUndefined();
    expect(sanitizeMarkdownHref("  JaVaScRiPt:\talert(1)")).toBeUndefined();
    expect(sanitizeMarkdownHref("vbscript:msgbox(1)")).toBeUndefined();
    expect(sanitizeMarkdownHref("data:text/html,<script>alert(1)</script>")).toBeUndefined();
    expect(sanitizeMarkdownHref("//protocol-relative.example.com")).toBeUndefined();
    expect(sanitizeMarkdownHref(undefined)).toBeUndefined();
  });

  it("resolves waitWithAbort immediately when pre-aborted or aborted mid-wait", async () => {
    const preAborted = new AbortController();
    preAborted.abort();
    const t0 = Date.now();
    await waitWithAbort(5000, preAborted.signal);
    expect(Date.now() - t0).toBeLessThan(100);

    const midController = new AbortController();
    const t1 = Date.now();
    setTimeout(() => midController.abort(), 15);
    await waitWithAbort(5000, midController.signal);
    expect(Date.now() - t1).toBeLessThan(200);
  });

  it("enforces bounded server handlers, stream cleanup, safe markdown links, and explicit button types", () => {
    const root = process.cwd();
    const serverSrc = fs.readFileSync(path.join(root, "server.ts"), "utf8");
    expect(serverSrc).toContain("normalizeChatContents");
    expect(serverSrc).toContain("sanitizeGeminiFunctionName");
    expect(serverSrc).toContain("isAllowedWsOrigin");
    expect(serverSrc).toContain("liveUpgradeRateLimiter");
    expect(serverSrc).toContain("MAX_MCP_HTTP_RESPONSE_BYTES");

    const toolExecutorSrc = fs.readFileSync(path.join(root, "src/lib/toolExecutor.ts"), "utf8");
    expect(toolExecutorSrc).toContain("sanitizeGeminiFunctionName(addon.name) === name");

    const runnerSrc = fs.readFileSync(path.join(root, "src/lib/chatStreamRunner.ts"), "utf8");
    expect(runnerSrc).toContain("cancelAnimationFrame(rafId)");
    expect(runnerSrc).toContain("cancelAnimationFrame(rafIdMain)");

    const streamHookSrc = fs.readFileSync(path.join(root, "src/hooks/useChatStream.ts"), "utf8");
    expect(streamHookSrc).toContain("draftAbortRef");
    expect(streamHookSrc).toContain("compactAbortRef");

    const markdownSrc = fs.readFileSync(
      path.join(root, "src/components/FastMarkdownView.tsx"),
      "utf8"
    );
    expect(markdownSrc).toContain("SafeMarkdownLink");
    expect(markdownSrc).toContain("sanitizeMarkdownHref");

    const browserSrc = fs.readFileSync(
      path.join(root, "src/components/WebBrowserPanel.tsx"),
      "utf8"
    );
    expect(browserSrc).toContain("scrapeAbortRef");
    expect(browserSrc).toContain("scrapeSeqRef");
    expect(browserSrc).toContain("navigateToRef");

    const componentsDir = path.join(root, "src/components");
    const tsxFiles = fs
      .readdirSync(componentsDir)
      .filter((file) => file.endsWith(".tsx"));
    const totalMissingType = tsxFiles.reduce((sum, file) => {
      const content = fs.readFileSync(path.join(componentsDir, file), "utf8");
      return sum + findButtonsMissingType(content);
    }, 0);
    expect(totalMissingType).toBe(0);
  });
});
