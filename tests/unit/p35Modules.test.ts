import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  hasUnsafeRegexQuantifiers,
  sanitizeSyncRelayFrame,
} from "@/lib/serverSecurity";
import { VirtualShellEngine } from "@/lib/wasmShell";
import { parseDocCheckpoints } from "@/lib/docWorkstation";
import { InBrowserGit } from "@/lib/gitEngine";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("P35 Hardening: Sync Relay Protocol, ReDoS & Scoped JS Sandbox, Storage Parsers, External Links & Accessibility", () => {
  it("preserves store, id, peerId, and Yjs base64 deltas in sanitizeSyncRelayFrame while filtering invalid stores", () => {
    const syncSignal = sanitizeSyncRelayFrame(
      {
        type: "SYNC_SIGNAL",
        store: "sessions",
        id: "sess-42",
        timestamp: 1700000000000,
      },
      "peer-alpha",
      "room-1"
    );
    expect(syncSignal).toEqual({
      type: "SYNC_SIGNAL",
      senderId: "peer-alpha",
      peerId: "peer-alpha",
      roomId: "room-1",
      timestamp: 1700000000000,
      store: "sessions",
      id: "sess-42",
    });

    const invalidStoreFrame = sanitizeSyncRelayFrame(
      {
        type: "SYNC_SIGNAL",
        store: "__proto__",
        id: "x",
      },
      "peer-alpha",
      "room-1"
    );
    expect(invalidStoreFrame?.store).toBeUndefined();

    const yjsUpdate = sanitizeSyncRelayFrame(
      {
        type: "YJS_UPDATE",
        docId: "uaw-yjs-1",
        updateB64: "AQID",
      },
      "peer-beta",
      "room-1"
    );
    expect(yjsUpdate?.updateB64).toBe("AQID");
    expect(yjsUpdate?.docId).toBe("uaw-yjs-1");

    const yjsStep1 = sanitizeSyncRelayFrame(
      {
        type: "YJS_SYNC_STEP1",
        docId: "uaw-yjs-1",
        stateVectorB64: "AA==",
      },
      "peer-beta",
      "room-1"
    );
    expect(yjsStep1?.stateVectorB64).toBe("AA==");

    expect(
      sanitizeSyncRelayFrame(
        {
          type: "YJS_UPDATE",
          updateB64: "A".repeat(512 * 1024 + 1),
        },
        "peer-beta",
        "room-1"
      )
    ).toBeNull();
  });

  it("detects nested ReDoS quantifiers and blocks unsafe grep patterns cleanly", async () => {
    expect(hasUnsafeRegexQuantifiers("(a+)+$")).toBe(true);
    expect(hasUnsafeRegexQuantifiers("([a-z]+)*b")).toBe(true);
    expect(hasUnsafeRegexQuantifiers("(foo|bar+){2,}")).toBe(true);
    expect(hasUnsafeRegexQuantifiers("a++")).toBe(true);

    expect(hasUnsafeRegexQuantifiers("^hello\\s+world$")).toBe(false);
    expect(hasUnsafeRegexQuantifiers("\\(a+\\)+")).toBe(false);
    expect(hasUnsafeRegexQuantifiers("[a-z0-9_]+")).toBe(false);

    const shell = new VirtualShellEngine();
    shell.writeFile("data.txt", "aaaaaaaaaaaaaaaaaaaaaaaaaaaa!\nhello world\n");

    const blocked = await shell.execute("grep '(a+)+$' data.txt");
    expect(blocked.exitCode).toBe(2);
    expect(blocked.stderr).toContain("unsafe nested quantifier");

    const allowed = await shell.execute("grep 'hello\\s+world' data.txt");
    expect(allowed.exitCode).toBe(0);
    expect(allowed.stdout).toBe("hello world\n");
  });

  it("shadows host browser globals in scoped JS execution and safely serializes circular and BigInt values", async () => {
    const shell = new VirtualShellEngine();

    const isolation = await shell.execute(
      `node -e "console.log(typeof window, typeof document, typeof fetch, typeof localStorage, typeof globalThis)"`
    );
    expect(isolation.exitCode).toBe(0);
    expect(isolation.stdout.trim()).toBe(
      "undefined undefined undefined undefined undefined"
    );

    const circular = await shell.execute(
      `node -e "const o = { a: 1, big: 42n }; o.self = o; console.log(o);"`
    );
    expect(circular.exitCode).toBe(0);
    expect(circular.stdout).toContain("[Circular]");
    expect(circular.stdout).toContain("42n");
  });

  it("validates checkpoint JSON arrays cleanly via parseDocCheckpoints", () => {
    expect(parseDocCheckpoints(null)).toEqual([]);
    expect(parseDocCheckpoints("{bad-json")).toEqual([]);
    expect(parseDocCheckpoints(JSON.stringify({ id: "not-array" }))).toEqual([]);

    const mixed = JSON.stringify([
      null,
      { id: 123, content: "bad-id" },
      { id: "cp-1", content: "# Valid", docType: "latex", timestamp: 1234 },
      { id: "cp-2", content: "Slide deck", docType: "unknown_type" },
    ]);
    const parsed = parseDocCheckpoints(mixed);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      id: "cp-1",
      label: "Revision",
      docType: "latex",
      content: "# Valid",
      charCount: 7,
    });
    expect(parsed[1].docType).toBe("markdown");
  });

  it("falls back safely in InBrowserGit.load when localStorage contains malformed or wrong-shaped state", async () => {
    vi.stubGlobal("localStorage", {
      getItem: vi.fn(() => JSON.stringify({ head: "refs/heads/main", branches: [] })),
      setItem: vi.fn(),
    });
    const repo = new InBrowserGit("corrupt-shape-test");
    const loaded = await repo.load();
    expect(loaded.head).toBe("refs/heads/main");
    expect(loaded.branches).toEqual({ main: "" });
    expect(loaded.commits).toEqual({});
  });

  it("enforces external link rel='noopener noreferrer', slide/dismiss aria-labels, and dev+prod API 404 fallback", () => {
    const root = process.cwd();
    const walkTsx = (dir: string, acc: string[] = []): string[] => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walkTsx(full, acc);
        else if (/\.(ts|tsx)$/.test(ent.name)) acc.push(full);
      }
      return acc;
    };

    for (const file of walkTsx(path.join(root, "src"))) {
      const text = fs.readFileSync(file, "utf8");
      const lines = text.split("\n");
      lines.forEach((line, idx) => {
        if (line.includes('target="_blank"') || line.includes("target='_blank'")) {
          const context = lines.slice(Math.max(0, idx - 2), idx + 4).join(" ");
          expect(context, `Missing noopener noreferrer near ${file}:${idx + 1}`).toContain(
            "noopener"
          );
          expect(context, `Missing noreferrer near ${file}:${idx + 1}`).toContain(
            "noreferrer"
          );
        }
      });
    }

    const docBuilderSrc = fs.readFileSync(
      path.join(root, "src/components/DocBuilder.tsx"),
      "utf8"
    );
    expect(docBuilderSrc).toContain('aria-label="Previous slide"');
    expect(docBuilderSrc).toContain('aria-label="Next slide"');

    const eqSrc = fs.readFileSync(
      path.join(root, "src/components/EquationEditor.tsx"),
      "utf8"
    );
    expect(eqSrc).toContain('aria-label="Dismiss SymPy result"');

    const serverSrc = fs.readFileSync(path.join(root, "server.ts"), "utf8");
    const api404Idx = serverSrc.indexOf('app.all("/api/*"');
    const devBranchIdx = serverSrc.indexOf("if (!isProd)");
    expect(api404Idx).toBeGreaterThan(-1);
    expect(devBranchIdx).toBeGreaterThan(api404Idx);
  });
});
