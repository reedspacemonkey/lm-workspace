import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { printHtmlDocument } from "@/lib/printFrame";
import {
  computeCosineSimilarity,
  scoreVectorsBatchWebGpu,
} from "@/lib/vectorRAG";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("P32 Audit: Print Timer Disposal, WebGPU Cleanup, Backend Sync/Live Lifecycle & UI Safety", () => {
  it("cancels the 60s fallback timer when afterprint fires early in printHtmlDocument", () => {
    vi.useFakeTimers();

    const winListeners = new Map<string, () => void>();
    const removeListenerSpy = vi.fn((event: string) => {
      winListeners.delete(event);
    });
    const removeSpy = vi.fn();

    const docMock = {
      open: vi.fn(),
      write: vi.fn(),
      close: vi.fn(),
    };

    const iframeMock: any = {
      style: {},
      setAttribute: vi.fn(),
      remove: removeSpy,
      onload: null as (() => void) | null,
      contentDocument: docMock,
      contentWindow: {
        document: docMock,
        addEventListener: (event: string, cb: () => void) => {
          winListeners.set(event, cb);
        },
        removeEventListener: removeListenerSpy,
        focus: vi.fn(),
        print: vi.fn(),
      },
    };

    vi.stubGlobal("document", {
      createElement: () => iframeMock,
      body: {
        appendChild: vi.fn(),
      },
    });

    printHtmlDocument("<html><body>Hello</body></html>");
    expect(typeof iframeMock.onload).toBe("function");

    iframeMock.onload?.();
    expect(winListeners.has("afterprint")).toBe(true);

    // Fire afterprint immediately before 60s expires
    winListeners.get("afterprint")?.();
    expect(iframeMock.onload).toBeNull();
    expect(removeListenerSpy).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(300);
    expect(removeSpy).toHaveBeenCalledTimes(1);
    // Zero lingering fallback timers should remain queued
    expect(vi.getTimerCount()).toBe(0);
  });

  it("guards non-finite dot products and destroys GPU buffers in finally when WebGPU mapAsync fails", async () => {
    const nanVec = new Float32Array(128);
    nanVec[0] = Number.NaN;
    const unitVec = new Float32Array(128);
    unitVec[0] = 1;
    expect(computeCosineSimilarity(nanVec, unitVec)).toBe(0);

    const destroyedBuffers: string[] = [];
    const makeBuffer = (label: string) => ({
      destroy: () => destroyedBuffers.push(label),
      mapAsync: vi.fn().mockRejectedValue(new Error("GPU device lost")),
      unmap: vi.fn(),
      getMappedRange: vi.fn(),
    });

    let bufferIdx = 0;
    const bufferLabels = ["params", "query", "matrix", "score", "read"];
    const mockDevice = {
      createBuffer: vi.fn(() => makeBuffer(bufferLabels[bufferIdx++] || "extra")),
      queue: { writeBuffer: vi.fn(), submit: vi.fn() },
      createShaderModule: vi.fn(() => ({})),
      createComputePipeline: vi.fn(() => ({ getBindGroupLayout: vi.fn(() => ({})) })),
      createBindGroup: vi.fn(() => ({})),
      createCommandEncoder: vi.fn(() => ({
        beginComputePass: () => ({
          setPipeline: vi.fn(),
          setBindGroup: vi.fn(),
          dispatchWorkgroups: vi.fn(),
          end: vi.fn(),
        }),
        copyBufferToBuffer: vi.fn(),
        finish: vi.fn(() => ({})),
      })),
    };

    vi.stubGlobal("GPUBufferUsage", {
      UNIFORM: 1,
      STORAGE: 2,
      COPY_DST: 4,
      COPY_SRC: 8,
      MAP_READ: 16,
    });
    vi.stubGlobal("GPUMapMode", { READ: 1 });
    vi.stubGlobal("navigator", {
      gpu: {
        requestAdapter: vi.fn().mockResolvedValue({
          info: { description: "MockGPU" },
          requestDevice: vi.fn().mockResolvedValue(mockDevice),
        }),
      },
    });

    const query = new Float32Array(128).fill(0);
    query[0] = 1;
    const result = await scoreVectorsBatchWebGpu(query, [unitVec]);

    expect(result.backend).toBe("cpu-simd");
    expect(result.scores[0]).toBeCloseTo(1, 5);
    expect(destroyedBuffers).toEqual(["params", "query", "matrix", "score", "read"]);
  });

  it("verifies P32 backend WebSocket/tool hardening, shell unmount cleanup, KaTeX bounds & Switch aria-labels", () => {
    const root = process.cwd();
    const serverSrc = fs.readFileSync(path.join(root, "server.ts"), "utf8");
    const shellHookSrc = fs.readFileSync(path.join(root, "src/hooks/useWorkspaceShell.ts"), "utf8");
    const llamaSrc = fs.readFileSync(path.join(root, "src/components/RightPanelLlamaSection.tsx"), "utf8");

    // Backend P32 invariants
    expect(serverSrc).toContain("seenFunctionNames");
    expect(serverSrc).toContain("!Array.isArray(parsedSchema)");
    expect(serverSrc).toContain('previousPeer.ws.close(4000, "Replaced by newer peer connection")');
    expect(serverSrc).toContain("currentRoom.get(peerId)?.ws === clientWs");
    expect(serverSrc).toContain("onerror:");
    expect(serverSrc).toContain("onclose:");

    // Shell drag unmount cleanup
    expect(shellHookSrc).toContain("activeDragCleanupRef");

    // Llama.cpp endpoint probe hardening
    expect(llamaSrc).toContain("isSafeHttpUrl");
    expect(llamaSrc).toContain("probeAbortRef");
    expect(llamaSrc).toContain("LLAMA_PROBE_TIMEOUT_MS");
    expect(llamaSrc).toContain("lastCheckedAt");
    expect(llamaSrc).not.toContain("{new Date().toLocaleTimeString()}");

    // KaTeX trust: false + maxExpand: 1000 everywhere
    const katexFiles = [
      "src/components/DocBuilder.tsx",
      "src/components/FastMarkdownView.tsx",
      "src/components/MathPreview.tsx",
      "src/components/EquationEditor.tsx",
    ];
    for (const rel of katexFiles) {
      const src = fs.readFileSync(path.join(root, rel), "utf8");
      const matches = src.match(/katex\.renderToString\(/g) || [];
      const trustMatches = src.match(/trust:\s*false/g) || [];
      const expandMatches = src.match(/maxExpand:\s*1000/g) || [];
      expect(matches.length).toBeGreaterThan(0);
      expect(trustMatches.length).toBe(matches.length);
      expect(expandMatches.length).toBe(matches.length);
    }

    // All Switch instances in hardened UI files include aria-label
    const switchFiles = [
      "src/components/SettingsDialog.tsx",
      "src/components/RightControlPanel.tsx",
      "src/components/RightPanelPresets.tsx",
      "src/components/SettingsExportSection.tsx",
      "src/components/SettingsSlashSection.tsx",
      "src/components/SettingsSystemPromptSection.tsx",
      "src/components/SettingsIntegrations.tsx",
    ];
    for (const rel of switchFiles) {
      const src = fs.readFileSync(path.join(root, rel), "utf8");
      const switches = src.match(/<Switch\b[\s\S]*?\/>/g) || [];
      expect(switches.length).toBeGreaterThan(0);
      for (const sw of switches) {
        expect(sw).toContain("aria-label=");
      }
    }

    const settingsDataSrc = fs.readFileSync(
      path.join(root, "src/components/SettingsDataSection.tsx"),
      "utf8"
    );
    expect(settingsDataSrc).toContain("triggerBlobDownload");
    expect(settingsDataSrc).not.toContain("data:text/json;charset=utf-8");

    const artifactRendererSrc = fs.readFileSync(
      path.join(root, "src/components/ArtifactRenderer.tsx"),
      "utf8"
    );
    expect(artifactRendererSrc).toContain("triggerBlobDownload");
    expect(artifactRendererSrc).not.toContain("URL.revokeObjectURL");
  });
});
