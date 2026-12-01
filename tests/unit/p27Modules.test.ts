import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeMcpCacheKey,
  sanitizeGenerationConfig,
  sanitizeSyncRelayFrame,
  createFixedWindowRateLimiter,
} from "@/lib/serverSecurity";

describe("P27 Audit: Backend Rate Limiting, Hardening, SSE Heartbeats & UI 11px Floor", () => {
  it("canonicalizes HTTP(S) URLs and stdio server cache keys via normalizeMcpCacheKey", () => {
    expect(normalizeMcpCacheKey("https://mcp.example.com")).toBe("https://mcp.example.com/");
    expect(normalizeMcpCacheKey("  https://mcp.example.com/  ")).toBe("https://mcp.example.com/");
    expect(normalizeMcpCacheKey("https://mcp.example.com/sse?v=1")).toBe("https://mcp.example.com/sse?v=1");
    expect(normalizeMcpCacheKey(undefined, "stdio", "  npx  ")).toBe("stdio://npx");
    expect(normalizeMcpCacheKey("stdio://uvx", "stdio", "uvx")).toBe("stdio://uvx");
    expect(normalizeMcpCacheKey("", undefined, "")).toBe("");
  });

  it("whitelists generation config parameters and strips unknown or prototype-pollution keys", () => {
    const raw = JSON.parse(
      '{"temperature":0.4,"topP":0.9,"maxOutputTokens":2048,"seed":42,"stopSequences":["END",123,""],"thinkingConfig":{"thinkingLevel":"HIGH"},"responseMimeType":"application/json","__proto__":{"polluted":true},"evilSecret":"drop-me","NaNField":null}'
    );
    const cleaned = sanitizeGenerationConfig(raw);
    expect(cleaned).toBeDefined();
    expect(cleaned?.temperature).toBe(0.4);
    expect(cleaned?.topP).toBe(0.9);
    expect(cleaned?.maxOutputTokens).toBe(2048);
    expect(cleaned?.seed).toBe(42);
    expect(cleaned?.stopSequences).toEqual(["END"]);
    expect(cleaned?.thinkingConfig).toEqual({ thinkingLevel: "HIGH" });
    expect(cleaned?.responseMimeType).toBe("application/json");
    expect(Object.prototype.hasOwnProperty.call(cleaned!, "evilSecret")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(cleaned!, "__proto__")).toBe(false);
    expect(sanitizeGenerationConfig(null)).toBeUndefined();
    expect(sanitizeGenerationConfig(["bad"])).toBeUndefined();
  });

  it("enforces bounded sync relay frame payload sizes in sanitizeSyncRelayFrame", () => {
    const oversizedUpdate = "x".repeat(512 * 1024 + 10);
    expect(
      sanitizeSyncRelayFrame({ type: "YJS_UPDATE", update: oversizedUpdate }, "p1", "room1")
    ).toBeNull();

    const oversizedStateVector = "v".repeat(64 * 1024 + 5);
    expect(
      sanitizeSyncRelayFrame({ type: "YJS_SYNC_STEP1", stateVector: oversizedStateVector }, "p1", "room1")
    ).toBeNull();

    const oversizedPayload = { blob: "a".repeat(33 * 1024) };
    const stripped = sanitizeSyncRelayFrame(
      { type: "SYNC_SIGNAL", action: "ping", payload: oversizedPayload },
      "p1",
      "room1"
    );
    expect(stripped).not.toBeNull();
    expect(stripped?.action).toBe("ping");
    expect(stripped?.payload).toBeUndefined();

    const valid = sanitizeSyncRelayFrame(
      { type: "YJS_UPDATE", update: "AQID", payload: { ok: true } },
      "p1",
      "room1"
    );
    expect(valid?.update).toBe("AQID");
    expect(valid?.payload).toEqual({ ok: true });
  });

  it("enforces fixed-window rate limits with rollover resets and bounded bucket eviction", () => {
    const limiter = createFixedWindowRateLimiter({
      windowMs: 10_000,
      maxRequests: 2,
      maxBuckets: 16,
    });

    const first = limiter.check("10.0.0.1", 1000);
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);

    const second = limiter.check("10.0.0.1", 2000);
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);

    const blocked = limiter.check("10.0.0.1", 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBe(8);

    const afterReset = limiter.check("10.0.0.1", 11_001);
    expect(afterReset.allowed).toBe(true);
    expect(afterReset.remaining).toBe(1);

    for (let i = 0; i < 24; i++) {
      limiter.check(`ip-${i}`, 20_000 + i);
    }
    expect(limiter.size()).toBeLessThanOrEqual(16);
    limiter.reset();
    expect(limiter.size()).toBe(0);
  });

  it("verifies server.ts keep-alive timeouts, rate limiting, SSE keepalives, /api/generate abort signal, and root precompressed static serving", () => {
    const serverSrc = fs.readFileSync(path.join(process.cwd(), "server.ts"), "utf8");
    expect(serverSrc).toContain("server.keepAliveTimeout = 65_000");
    expect(serverSrc).toContain("server.headersTimeout = 66_000");
    expect(serverSrc).toContain("enforceApiRateLimit(llmRateLimiter)");
    expect(serverSrc).toContain("enforceApiRateLimit(mcpRateLimiter)");
    expect(serverSrc).toContain("writeSseStreamChunk");
    expect(serverSrc).toContain("sseKeepaliveTimer");
    expect(serverSrc).toContain('res.write(": keepalive\\n\\n")');
    expect(serverSrc).toContain("abortController.signal");
    expect(serverSrc).toContain("sanitizeGenerationConfig");
    expect(serverSrc).toContain('const cleanRelPath = rawRelPath === "" ? "index.html" : rawRelPath;');
  });

  it("enforces component memoization, useMemo filtering, and zero sub-11px typography across src/", () => {
    const root = process.cwd();
    const scrollTrackSrc = fs.readFileSync(
      path.join(root, "src/components/WorkspaceScrollTrack.tsx"),
      "utf8"
    );
    const attachmentSrc = fs.readFileSync(
      path.join(root, "src/components/MessageAttachmentCard.tsx"),
      "utf8"
    );
    const outlineSrc = fs.readFileSync(
      path.join(root, "src/components/RightPanelOutline.tsx"),
      "utf8"
    );
    const openSourceSrc = fs.readFileSync(
      path.join(root, "src/components/OpenSourceInterfacesModal.tsx"),
      "utf8"
    );
    const knowledgeSrc = fs.readFileSync(
      path.join(root, "src/components/KnowledgeHubDialog.tsx"),
      "utf8"
    );
    const browserSrc = fs.readFileSync(
      path.join(root, "src/components/WebBrowserPanel.tsx"),
      "utf8"
    );

    expect(scrollTrackSrc).toContain("memo(");
    expect(attachmentSrc).toContain("memo(");
    expect(outlineSrc).toContain("useMemo(");
    expect(openSourceSrc).toContain("useMemo(");
    expect(knowledgeSrc).toContain("keywordFilteredKnowledge = useMemo(");
    expect(browserSrc).toContain("filteredBookmarks = useMemo(");

    const componentDir = path.join(root, "src/components");
    for (const file of fs.readdirSync(componentDir)) {
      if (!file.endsWith(".tsx")) continue;
      const content = fs.readFileSync(path.join(componentDir, file), "utf8");
      expect(content, `${file} should not contain text-[10px]`).not.toContain("text-[10px]");
    }
  });
});
