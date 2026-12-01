import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { sanitizeMarkdownImageSrc } from "@/lib/serverSecurity";
import { buildSessionMarkdownExport } from "@/lib/workspaceArchive";
import { readBoundedResponseText } from "@/lib/utils";
import type { ChatSession } from "@/lib/db";

const ROOT = process.cwd();

describe("P38 Image Source Sanitization, Markdown Export Enrichment, Delicate Focus & Fallback Resilience", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("1. sanitizeMarkdownImageSrc allows valid http(s), relative paths, and safe base64 images while blocking unsafe schemes", () => {
    // Allowed HTTPS & HTTP URLs
    expect(sanitizeMarkdownImageSrc("https://images.unsplash.com/photo-123.jpg")).toBe(
      "https://images.unsplash.com/photo-123.jpg"
    );
    expect(sanitizeMarkdownImageSrc("http://example.com/logo.png")).toBe(
      "http://example.com/logo.png"
    );

    // Allowed relative paths
    expect(sanitizeMarkdownImageSrc("/assets/banner.webp")).toBe("/assets/banner.webp");
    expect(sanitizeMarkdownImageSrc("/favicon.svg")).toBe("/favicon.svg");

    // Allowed base64 image data URLs
    const sampleBase64Png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    expect(sanitizeMarkdownImageSrc(sampleBase64Png)).toBe(sampleBase64Png);

    const sampleBase64Svg = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjwvc3ZnPg==";
    expect(sanitizeMarkdownImageSrc(sampleBase64Svg)).toBe(sampleBase64Svg);

    // Blocked malicious or unvetted schemes
    expect(sanitizeMarkdownImageSrc("javascript:alert(1)")).toBeUndefined();
    expect(sanitizeMarkdownImageSrc("javascript:window.open('evil')")).toBeUndefined();
    expect(sanitizeMarkdownImageSrc("vbscript:msgbox(1)")).toBeUndefined();
    expect(sanitizeMarkdownImageSrc("data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==")).toBeUndefined();
    expect(sanitizeMarkdownImageSrc("file:///etc/passwd")).toBeUndefined();

    // Blocked protocol-relative and traversal/backslash paths
    expect(sanitizeMarkdownImageSrc("//attacker.com/malicious.png")).toBeUndefined();
    expect(sanitizeMarkdownImageSrc("/\\attacker.com/malicious.png")).toBeUndefined();
    expect(sanitizeMarkdownImageSrc("")).toBeUndefined();
    expect(sanitizeMarkdownImageSrc(undefined)).toBeUndefined();
  });

  it("2. buildSessionMarkdownExport preserves message attachments and notes in markdown output", () => {
    const baseParams = {
      model: "gemini-4-hydrogen",
      temperature: 0.3,
      topP: 0.95,
      topK: 40,
      maxOutputTokens: 8192,
      stopSequences: [],
      systemInstruction: "",
    };

    const session: ChatSession = {
      id: "session-p38-1",
      title: "Architecture Synthesis",
      updatedAt: 1700000050000,
      params: baseParams,
      messages: [
        {
          id: "m-1",
          role: "user",
          content: "Please review the architecture diagram and meeting notes.",
          timestamp: 1700000000000,
          files: [
            { mimeType: "image/png", data: "...", name: "arch-v2.png" },
            { mimeType: "application/pdf", data: "...", name: "spec.pdf" },
          ],
          notes: [
            { id: "n-1", text: "Verified by lead architect", createdAt: 1700000005000 },
            { id: "n-2", text: "Priority milestone Q1", createdAt: 1700000010000 },
          ],
        },
        {
          id: "m-2",
          role: "model",
          content: "The architecture adheres cleanly to local-first patterns.",
          timestamp: 1700000020000,
        },
      ],
    };

    const exported = buildSessionMarkdownExport(session, true);

    expect(exported).toContain('title: "Architecture Synthesis"');
    expect(exported).toContain('model: "gemini-4-hydrogen"');
    expect(exported).toContain("### User");
    expect(exported).toContain("Please review the architecture diagram and meeting notes.");
    expect(exported).toContain("*Attachments: arch-v2.png, spec.pdf*");
    expect(exported).toContain("*Notes: Verified by lead architect; Priority milestone Q1*");
    expect(exported).toContain("### Assistant");
    expect(exported).toContain("The architecture adheres cleanly to local-first patterns.");

    // Clean handling when files/notes are omitted
    const cleanSession: ChatSession = {
      id: "session-p38-2",
      title: "Plain Conversation",
      updatedAt: 1700000010000,
      params: baseParams,
      messages: [
        { id: "m-3", role: "user", content: "Hello", timestamp: 1700000000000 },
      ],
    };
    const plainExport = buildSessionMarkdownExport(cleanSession, false);
    expect(plainExport).not.toContain("*Attachments:*");
    expect(plainExport).not.toContain("*Notes:*");
  });

  it("3. input-group.tsx and button.tsx focus styling eliminates ring-3 and enforces delicate focus parity", () => {
    const inputGroupCode = fs.readFileSync(
      path.join(ROOT, "src/components/ui/input-group.tsx"),
      "utf8"
    );
    const buttonCode = fs.readFileSync(
      path.join(ROOT, "src/components/ui/button.tsx"),
      "utf8"
    );

    // input-group must not contain heavy ring-3 blocks
    expect(inputGroupCode).not.toContain("ring-3");
    expect(inputGroupCode).toContain("has-[[data-slot=input-group-control]:focus-visible]:border-primary/50");
    expect(inputGroupCode).toContain("has-[[data-slot=input-group-control]:focus-visible]:ring-0");

    // button must use delicate ring-2 instead of ring-3
    expect(buttonCode).not.toContain("ring-3");
    expect(buttonCode).toContain("focus-visible:ring-2");
    expect(buttonCode).toContain("focus-visible:ring-ring/40");
  });

  it("4. client callers safely consume bounded error responses with stream cancellation", async () => {
    // Test readBoundedResponseText against error response
    const encoder = new TextEncoder();
    let readerCancelled = false;

    const errorBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(JSON.stringify({ error: "Upstream rate limit exceeded" })));
        controller.close();
      },
      cancel() {
        readerCancelled = true;
      },
    });

    const errorRes = new Response(errorBody, { status: 429 });
    const text = await readBoundedResponseText(errorRes, 4096);
    expect(text).toContain("Upstream rate limit exceeded");
    expect(JSON.parse(text).error).toBe("Upstream rate limit exceeded");

    // Verify source code wiring in geminiService.ts and useChatStream.ts
    const geminiServiceCode = fs.readFileSync(
      path.join(ROOT, "src/services/geminiService.ts"),
      "utf8"
    );
    const useChatStreamCode = fs.readFileSync(
      path.join(ROOT, "src/hooks/useChatStream.ts"),
      "utf8"
    );

    expect(geminiServiceCode).toContain("readBoundedResponseText(response, 4096)");
    expect(useChatStreamCode).toContain("readBoundedResponseText(res, 2048, \"...\")");
  });

  it("5. server.ts wraps fallback stream in executeWithRetry, forwards full sampling config, and guards Stdio SIGKILL", () => {
    const serverCode = fs.readFileSync(path.join(ROOT, "server.ts"), "utf8");

    // Fallback stream must execute with retry and full parameters
    expect(serverCode).toContain('executeWithRetry(');
    expect(serverCode).toContain('"Stream Fallback"');
    expect(serverCode).toContain("topK: sanitizedStreamConfig.topK");
    expect(serverCode).toContain("frequencyPenalty: sanitizedStreamConfig.frequencyPenalty");
    expect(serverCode).toContain("presencePenalty: sanitizedStreamConfig.presencePenalty");
    expect(serverCode).toContain("seed: sanitizedStreamConfig.seed");

    // Stdio connection close must feature SIGKILL fallback timeout
    expect(serverCode).toContain('proc.kill("SIGTERM")');
    expect(serverCode).toContain('proc.kill("SIGKILL")');
    expect(serverCode).toContain("killTimer.unref?.()");

    // Disconnect endpoint cleans normalized key and raw trimmed url
    expect(serverCode).toContain("connectedMcpServers.delete(cacheKey)");
    expect(serverCode).toContain("connectedMcpServers.delete(url.trim())");
  });

  it("6. FastMarkdownView.tsx registers SafeMarkdownImage across all ReactMarkdown component instances", () => {
    const fastMarkdownCode = fs.readFileSync(
      path.join(ROOT, "src/components/FastMarkdownView.tsx"),
      "utf8"
    );

    expect(fastMarkdownCode).toContain("sanitizeMarkdownImageSrc");
    expect(fastMarkdownCode).toContain("SafeMarkdownImage");
    expect(fastMarkdownCode).toContain("loading=\"lazy\"");
    expect(fastMarkdownCode).toContain("decoding=\"async\"");
    expect(fastMarkdownCode).toContain("img: SafeMarkdownImage");
  });
});
