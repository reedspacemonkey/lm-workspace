/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from "vitest";
import {
  buildBenchmarkCsv,
  computeBenchmarkMetrics,
} from "../../src/lib/workspaceHelpers";

describe("P15 Benchmark Metrics & CSV Export", () => {
  it("computes TTFT, TPS, fastest competitor, and highest throughput cleanly", () => {
    const summary = computeBenchmarkMetrics(
      [
        { id: "c1", params: { model: "gemini-flash-latest", thinking: "low" } },
        { id: "c2", params: { model: "gemini-pro-latest", thinking: "high" } },
      ],
      {
        c1: { content: "A".repeat(400), timing: { ttft: 300, total: 2000, tokens: 120 } },
        c2: { content: "B".repeat(200), timing: { ttft: 800, total: 1000, tokens: 80 } },
      },
      (id) => (id === "gemini-flash-latest" ? "Gemini Flash" : "Gemini Pro")
    );

    expect(summary.metrics).toHaveLength(2);
    expect(summary.fastestCompId).toBe("c1");
    expect(summary.highestTpsCompId).toBe("c2");
    expect(summary.byId["c1"].tps).toBe(60);
    expect(summary.byId["c2"].tps).toBe(80);
    expect(summary.maxTps).toBe(80);
    expect(summary.maxTtft).toBeCloseTo(0.8);
  });

  it("falls back to character/4 token estimation when timing tokens are absent", () => {
    const summary = computeBenchmarkMetrics(
      [{ id: "c1", params: { model: "gpt-4o", thinking: undefined } }],
      { c1: { content: "x".repeat(400), timing: { ttft: 500, total: 2500 } } }
    );

    expect(summary.byId["c1"].tokens).toBe(100);
    expect(summary.byId["c1"].tps).toBe(40);
    expect(summary.byId["c1"].thinking).toBe("none");
  });

  it("ignores competitors without results and maintains safe maxTtft floor", () => {
    const summary = computeBenchmarkMetrics(
      [{ id: "pending", params: { model: "gemini-flash-latest", thinking: "none" } }],
      {}
    );

    expect(summary.metrics).toHaveLength(0);
    expect(summary.fastestCompId).toBeNull();
    expect(summary.highestTpsCompId).toBeNull();
    expect(summary.maxTtft).toBe(0.1);
  });

  it("generates RFC-4180 escaped CSV rows from benchmark metrics", () => {
    const csv = buildBenchmarkCsv([
      {
        id: "c1",
        index: 0,
        modelId: "custom",
        modelName: 'Model "Alpha", v2',
        thinking: "medium",
        ttft: 0.42,
        totalTime: 1.5,
        tps: 92.345,
        tokens: 139,
      },
    ]);

    expect(csv).toBe(
      'Competitor,Model,Thinking,TTFT (s),Total Time (s),TPS,Tokens\nCompetitor 1,"Model ""Alpha"", v2",medium,0.42,1.50,92.34,139\n'
    );
  });
});
