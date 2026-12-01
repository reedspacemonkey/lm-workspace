/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from "vitest";
import {
  buildPythonSelfHealPrompt,
  buildWebArtifactSrcdoc,
  classifyCodeLanguage,
} from "../../src/lib/codeBlockActions";
import {
  computeProjectSessionCounts,
  parseWorkspaceBackupJson,
} from "../../src/lib/workspaceHelpers";

describe("P16 Code Block Actions & Workspace Helpers", () => {
  it("classifies Python, web artifacts, and Node/shell languages accurately", () => {
    expect(classifyCodeLanguage("PY")).toEqual({
      langLower: "py",
      isPython: true,
      isWebArtifact: false,
      isNodeOrShell: false,
    });

    expect(classifyCodeLanguage("tsx")).toEqual({
      langLower: "tsx",
      isPython: false,
      isWebArtifact: true,
      isNodeOrShell: false,
    });

    expect(classifyCodeLanguage("bash")).toEqual({
      langLower: "bash",
      isPython: false,
      isWebArtifact: false,
      isNodeOrShell: true,
    });

    expect(classifyCodeLanguage("rust")).toEqual({
      langLower: "rust",
      isPython: false,
      isWebArtifact: false,
      isNodeOrShell: false,
    });
  });

  it("builds sandbox srcdoc templates for HTML, SVG, Mermaid, Python, and React/JSX", () => {
    expect(buildWebArtifactSrcdoc("<h1>Hello</h1>", "html")).toBe("<h1>Hello</h1>");

    const svgDoc = buildWebArtifactSrcdoc('<svg viewBox="0 0 10 10"></svg>', "svg");
    expect(svgDoc).toContain('<svg viewBox="0 0 10 10"></svg>');
    expect(svgDoc).toContain("height:100vh");

    const mermaidDoc = buildWebArtifactSrcdoc("graph TD; A-->B;", "mermaid");
    expect(mermaidDoc).toContain('class="mermaid">graph TD; A-->B;</div>');
    expect(mermaidDoc).toContain("mermaid.initialize");

    const pyCode = 'print("hi\\nworld")';
    const pyDoc = buildWebArtifactSrcdoc(pyCode, "python");
    expect(pyDoc).toContain("loadPyodide");
    expect(pyDoc).toContain(JSON.stringify(pyCode));

    const jsxDoc = buildWebArtifactSrcdoc(
      "import React from 'react';\nfunction App() { return <div />; }",
      "jsx"
    );
    expect(jsxDoc).toContain("// Mocking imports not fully supported");
    expect(jsxDoc).not.toContain("import React from 'react'");
    expect(jsxDoc).toContain("ReactDOM.createRoot");
  });

  it("formats Python self-heal diagnostic prompts and caps long stderr output", () => {
    const prompt = buildPythonSelfHealPrompt("x = 1 / 0", "ZeroDivisionError: " + "E".repeat(200), 40);
    expect(prompt).toContain("```python\nx = 1 / 0\n```");
    expect(prompt).toContain("```text\nZeroDivisionError: " + "E".repeat(21) + "\n```");
    expect(prompt.length).toBeLessThan(350);
  });

  it("computes unarchived session counts by project in a single pass", () => {
    const summary = computeProjectSessionCounts([
      { projectId: "p1", isArchived: false },
      { projectId: "p1" },
      { projectId: "p1", isArchived: true },
      { projectId: "p2", isArchived: false },
      { isArchived: false },
      { isArchived: true },
    ]);

    expect(summary.totalUnarchived).toBe(4);
    expect(summary.byProjectId).toEqual({
      p1: 2,
      p2: 1,
    });
  });

  it("validates structured workspace backups, legacy session arrays, and invalid JSON", () => {
    const structured = parseWorkspaceBackupJson(
      JSON.stringify({
        sessions: [{ id: "s1" }],
        folders: [{ id: "f1" }],
        knowledge: [],
        profiles: [{ id: "pr1" }],
      })
    );
    expect(structured).toEqual({
      sessions: [{ id: "s1" }],
      folders: [{ id: "f1" }],
      knowledge: [],
      profiles: [{ id: "pr1" }],
    });

    const legacy = parseWorkspaceBackupJson(JSON.stringify([{ id: "legacy-s1" }]));
    expect(legacy).toEqual({ sessions: [{ id: "legacy-s1" }] });

    expect(parseWorkspaceBackupJson("{}")).toBeNull();
    expect(parseWorkspaceBackupJson("not json")).toBeNull();
    expect(parseWorkspaceBackupJson("42")).toBeNull();
  });
});
