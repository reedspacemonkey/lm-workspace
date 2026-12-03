/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  buildDocSandboxSrcdoc,
  buildLatexPackageFiles,
  renderDocPrintHtml,
  wrapLatexDocumentSource,
} from "../../src/lib/docWorkstation";
import { buildWebArtifactSrcdoc } from "../../src/lib/codeBlockActions";
import {
  executeSingleAgentToolCall,
  MAX_SELF_HEAL_ATTEMPTS,
  type ToolExecutionContext,
} from "../../src/lib/toolExecutor";
import { getWasmShell } from "../../src/lib/webcontainer";

describe("P50 Right Panel Stabilization, VFS Unification & COEP Sandbox Safety", () => {
  it("applies enabledPackages cleanly in wrapLatexDocumentSource and buildLatexPackageFiles", () => {
    const bareWrapped = wrapLatexDocumentSource("\\section{Intro}\nBody.", [
      "amsmath",
      "geometry",
    ]);
    expect(bareWrapped).toContain("\\usepackage{amsmath}");
    expect(bareWrapped).toContain("\\usepackage{geometry}");
    expect(bareWrapped).not.toContain("\\usepackage{hyperref}");
    expect(bareWrapped).not.toContain("\\hypersetup");

    const existingDoc = [
      "\\documentclass{article}",
      "\\usepackage{amsmath}",
      "\\usepackage{listings}",
      "\\begin{document}",
      "Hello",
      "\\end{document}",
    ].join("\n");

    const editedDoc = wrapLatexDocumentSource(existingDoc, ["amsmath", "booktabs"]);
    expect(editedDoc).toContain("\\usepackage{amsmath}");
    expect(editedDoc).toContain("\\usepackage{booktabs}");
    expect(editedDoc).not.toContain("\\usepackage{listings}");

    const files = buildLatexPackageFiles("\\section{Results}", ["amsmath", "hyperref"]);
    expect(files["main.tex"]).toContain("\\usepackage{amsmath}");
    expect(files["main.tex"]).toContain("\\usepackage{hyperref}");
    expect(files["main.tex"]).not.toContain("\\usepackage{listings}");
  });

  it("eliminates third-party un-CORP'd CDN requests in DocWorkstation and CodeBlock sandboxes", () => {
    const docSrcdoc = buildDocSandboxSrcdoc(
      '<script src="https://cdn.tailwindcss.com"></script><div class="p-4">Card</div>'
    );
    expect(docSrcdoc).not.toContain("cdn.tailwindcss.com");
    expect(docSrcdoc).not.toContain("unpkg.com");
    expect(docSrcdoc).not.toContain("cdn.jsdelivr.net");
    expect(docSrcdoc).toContain("window.tailwind");
    expect(docSrcdoc).toContain('<div class="p-4">Card</div>');

    const printHtml = renderDocPrintHtml({
      docType: "markdown",
      docContent: "# Title",
      slides: [],
      parsedElements: [{ id: "md-0", type: "heading", raw: "# Title", displayText: "Title" }],
      comments: {},
      exportDate: "Dec 2, 2026",
    });
    expect(printHtml).not.toContain("cdn.jsdelivr.net");
    expect(printHtml).not.toContain("fonts.googleapis.com");

    const mermaidSrcdoc = buildWebArtifactSrcdoc("graph TD; A-->B;", "mermaid");
    expect(mermaidSrcdoc).not.toContain("cdn.jsdelivr.net");
    expect(mermaidSrcdoc).toContain("mermaid.initialize");

    const pySrcdoc = buildWebArtifactSrcdoc('print("hello")', "python");
    expect(pySrcdoc).not.toContain("cdn.jsdelivr.net");
    expect(pySrcdoc).toContain("loadPyodide");

    const jsxSrcdoc = buildWebArtifactSrcdoc(
      "import React from 'react';\nfunction App() { return <div className='p-4'>Hi</div>; }",
      "jsx"
    );
    expect(jsxSrcdoc).not.toContain("unpkg.com");
    expect(jsxSrcdoc).not.toContain("cdn.tailwindcss.com");
    expect(jsxSrcdoc).toContain("ReactDOM.createRoot");

    const htmlWithTailwind = buildWebArtifactSrcdoc(
      '<html><head><script src="https://cdn.tailwindcss.com"></script></head><body>Hi</body></html>',
      "html"
    );
    expect(htmlWithTailwind).not.toContain("cdn.tailwindcss.com");
    expect(htmlWithTailwind).toContain("window.tailwind");
  });

  it("unifies toolExecutor write_file, read_file, and execute_terminal_command with fallback wasmShell VFS", async () => {
    const dispatchWorkspaceEvent = vi.fn();
    const ctx: ToolExecutionContext = {
      requestToolApproval: vi.fn().mockResolvedValue(true),
      sessions: [],
      knowledge: [],
      appSettings: {
        customApiAddons: [],
        mcpServers: [],
        autonomousSelfHealMode: false,
      },
      selfHealTracker: { attempts: 0, maxAttempts: MAX_SELF_HEAL_ATTEMPTS },
      deps: { dispatchWorkspaceEvent },
    };

    const writeRes = await executeSingleAgentToolCall(
      {
        name: "write_file",
        args: { path: "p50-sync/hello.txt", content: "unified-vfs-ok" },
      },
      ctx
    );
    expect(writeRes.success).toBe(true);
    expect(getWasmShell().readFile("p50-sync/hello.txt")).toBe("unified-vfs-ok");

    const readRes = await executeSingleAgentToolCall(
      { name: "read_file", args: { path: "p50-sync/hello.txt" } },
      ctx
    );
    expect(readRes.content).toBe("unified-vfs-ok");

    const cmdRes = await executeSingleAgentToolCall(
      { name: "execute_terminal_command", args: { command: "cat p50-sync/hello.txt" } },
      ctx
    );
    expect(cmdRes.success).toBe(true);
    expect(cmdRes.output).toContain("unified-vfs-ok");
    expect(dispatchWorkspaceEvent).toHaveBeenCalled();

    // Cleanup synthetic file
    getWasmShell().removePath("p50-sync", true);
  });

  it("preserves right panel tabs, xterm visibility refits, and WebBrowser COEP safeguards in source components", () => {
    const rightPanel = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/RightControlPanel.tsx"),
      "utf-8"
    );
    expect(rightPanel).toContain("hasOpenedDocTab");
    expect(rightPanel).toContain("hasOpenedLabTab");
    expect(rightPanel).toContain("hasOpenedLabBrowser");
    expect(rightPanel).toContain("pt-2 px-2 mb-3");
    expect(rightPanel).toContain("pt-2 px-4 mb-4");

    const docBuilder = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/DocBuilder.tsx"),
      "utf-8"
    );
    expect(docBuilder).toContain("buildLatexPackageFiles(docContent, enabledPackages)");
    expect(docBuilder).toContain("wrapLatexDocumentSource(docContent, enabledPackages)");
    expect(docBuilder).toContain("bg-slate-900 text-slate-100 border-indigo-500/30");

    const webContainerPanel = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/WebContainerPanel.tsx"),
      "utf-8"
    );
    expect(webContainerPanel).toContain("@container flex flex-col");
    expect(webContainerPanel).toContain("terminal.refresh(0, terminal.rows - 1)");
    expect(webContainerPanel).toContain("onOpenPreview");
    expect(webContainerPanel).not.toContain("viewMode === 'browser'");

    const webBrowserPanel = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/WebBrowserPanel.tsx"),
      "utf-8"
    );
    expect(webBrowserPanel).toContain("navHistory");
    expect(webBrowserPanel).toContain("credentialless");
    expect(webBrowserPanel).toContain("isSameOrigin");
    expect(webBrowserPanel).toContain("Switch to Reader Mode");
  });
});
