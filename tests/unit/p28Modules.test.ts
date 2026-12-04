import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  resolveRateLimitClientKey,
  formatGeminiMcpFunctionName,
} from "@/lib/serverSecurity";

describe("P28 Audit: Backend Proxy Resilience, MCP Naming, Hoisted Memoization & Recovery Polish", () => {
  it("normalizes forwarded proxy headers, IPv6-mapped IPv4 addresses, and anonymous fallbacks in resolveRateLimitClientKey", () => {
    expect(
      resolveRateLimitClientKey("::ffff:127.0.0.1", "203.0.113.10, 10.0.0.1", "10.0.0.1")
    ).toBe("203.0.113.10");
    expect(
      resolveRateLimitClientKey(undefined, ["::ffff:198.51.100.4", "10.0.0.2"], "10.0.0.2")
    ).toBe("198.51.100.4");
    expect(resolveRateLimitClientKey("::ffff:192.0.2.5", undefined, undefined)).toBe("192.0.2.5");
    expect(resolveRateLimitClientKey("", "   \r\n ", "")).toBe("anonymous");
    expect(resolveRateLimitClientKey(undefined, undefined, undefined)).toBe("anonymous");
    const overlong = "a".repeat(200);
    expect(resolveRateLimitClientKey(overlong).length).toBe(128);
  });

  it("formats Gemini-compliant <=64 char MCP function declarations without collisions in formatGeminiMcpFunctionName", () => {
    const geminiNamePattern = /^[a-zA-Z_][a-zA-Z0-9_.:-]{0,63}$/;

    const simple = formatGeminiMcpFunctionName("mcp_1760000000000", "search_docs");
    expect(simple).toBe("mcp_mcp_1760000000000_search_docs");
    expect(geminiNamePattern.test(simple)).toBe(true);

    const sanitized = formatGeminiMcpFunctionName("srv-1/prod", "github/get issue @v2");
    expect(geminiNamePattern.test(sanitized)).toBe(true);
    expect(sanitized).toBe("mcp_srv_1_prod_github_get_issue__v2");

    const longA = formatGeminiMcpFunctionName(
      "mcp_1760000000000",
      "very_long_enterprise_mcp_tool_name_with_action_alpha_variant_one"
    );
    const longB = formatGeminiMcpFunctionName(
      "mcp_1760000000000",
      "very_long_enterprise_mcp_tool_name_with_action_alpha_variant_two"
    );
    expect(longA.length).toBeLessThanOrEqual(64);
    expect(longB.length).toBeLessThanOrEqual(64);
    expect(geminiNamePattern.test(longA)).toBe(true);
    expect(geminiNamePattern.test(longB)).toBe(true);
    expect(longA).not.toBe(longB);
  });

  it("verifies server.ts proxy trust, abort-aware retry sleeps, fast-fail API key guards, and Live WS limits", () => {
    const serverSrc = fs.readFileSync(path.join(process.cwd(), "server.ts"), "utf8");
    expect(serverSrc).toContain('app.set("trust proxy", 1)');
    expect(serverSrc).toContain("resolveRateLimitClientKey");
    expect(serverSrc).toContain("sleepWithAbort");
    expect(serverSrc).toContain("MAX_LIVE_SESSIONS");
    expect(serverSrc).toContain("activeLiveClosers");
    expect(serverSrc).toContain("Server GEMINI_API_KEY is not configured.");
    expect(serverSrc).toContain("formatGeminiMcpFunctionName");
    expect(serverSrc).toContain("forceExitTimer.unref?.()");

    const toolExecutorSrc = fs.readFileSync(
      path.join(process.cwd(), "src/lib/toolExecutor.ts"),
      "utf8"
    );
    expect(toolExecutorSrc).toContain("formatGeminiMcpFunctionName");
  });

  it("hoists and memoizes DocBuilder & ArtifactRenderer subcomponents and cleans up slash/workbox state", () => {
    const root = process.cwd();
    const docSrc = fs.readFileSync(path.join(root, "src/components/DocBuilder.tsx"), "utf8");
    const docExportIndex = docSrc.indexOf("export const DocBuilder =");
    expect(docExportIndex).toBeGreaterThan(0);

    const docModuleHeader = docSrc.slice(0, docExportIndex);
    const docBody = docSrc.slice(docExportIndex);

    expect(docModuleHeader).toContain("const DocBuilderEquation = memo(");
    expect(docModuleHeader).toContain("const DocBuilderInteractiveBlock = memo(");
    expect(docModuleHeader).toContain("renderDocMathHtml");
    expect(docBody).not.toContain("const DocBuilderEquation =");
    expect(docBody).not.toContain("const RenderInteractiveBlock =");
    expect(docSrc).toContain('aria-label="Copy artifact content"');
    expect(docSrc).toContain("No artifacts in this session yet");

    const artifactSrc = fs.readFileSync(
      path.join(root, "src/components/ArtifactRenderer.tsx"),
      "utf8"
    );
    expect(artifactSrc).toContain("export const ArtifactPreviewSurface = memo(");

    const errorBoundarySrc = fs.readFileSync(
      path.join(root, "src/components/ErrorBoundary.tsx"),
      "utf8"
    );
    expect(errorBoundarySrc).toContain("handleReset");
    expect(errorBoundarySrc).toContain("Try Again");
    expect(errorBoundarySrc).toContain('role="alert"');

    const slashHookSrc = fs.readFileSync(
      path.join(root, "src/hooks/useSlashCommands.ts"),
      "utf8"
    );
    expect(slashHookSrc).toContain("pendingTimerRef");
    expect(slashHookSrc).toContain("scheduleDeferredAction");
    expect(slashHookSrc).toContain("window.clearTimeout(pendingTimerRef.current)");

    const viteSrc = fs.readFileSync(path.join(root, "vite.config.ts"), "utf8");
    expect(viteSrc).not.toContain("generativelanguage.googleapis.com");
  });
});
