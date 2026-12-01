import { describe, expect, it, vi } from "vitest";
import { VirtualShellEngine } from "@/lib/wasmShell";
import {
  DOC_WORKSTATION_TEMPLATES,
  extractChatArtifacts,
} from "@/lib/docWorkstation";
import { getModelDocUrl } from "@/constants/models";

describe("P22 Modules: wasmsh Shell, Chat Artifacts Extractor & Model Doc Links", () => {
  it("executes POSIX filesystem operations, pipes, redirections, and tab completion in VirtualShellEngine", async () => {
    const shell = new VirtualShellEngine(false);
    expect(shell.cwd).toBe("/workspace");

    const lsRes = await shell.execute("ls");
    expect(lsRes.exitCode).toBe(0);
    expect(lsRes.stdout).toContain("README.md");
    expect(lsRes.stdout).toContain("main.py");

    await shell.execute("mkdir -p src/utils && cd src/utils");
    expect(shell.cwd).toBe("/workspace/src/utils");

    await shell.execute('echo "alpha beta" > notes.txt');
    await shell.execute('echo "gamma alpha" >> notes.txt');
    const pipeRes = await shell.execute("cat notes.txt | grep alpha | wc -l");
    expect(pipeRes.exitCode).toBe(0);
    expect(pipeRes.stdout.trim()).toBe("2");

    const completions = shell.getTabCompletions("cat no");
    expect(completions).toContain("notes.txt");

    const rmRes = await shell.execute("rm notes.txt && cd /workspace");
    expect(rmRes.exitCode).toBe(0);
    expect(shell.cwd).toBe("/workspace");

    const badRes = await shell.execute("nonexistent_binary");
    expect(badRes.exitCode).toBe(127);
    expect(badRes.stderr).toContain("command not found");
  });

  it("bridges python3 scripts, inline code, REPL mode, and node execution cleanly", async () => {
    const shell = new VirtualShellEngine(false);
    const mockPy = vi.fn(async (code: string) => ({
      stdout: `executed:${code.trim()}\n`,
      stderr: "",
      result: null,
    }));

    const pyInline = await shell.execute('python3 -c "print(6 * 7)"', mockPy);
    expect(pyInline.exitCode).toBe(0);
    expect(pyInline.stdout).toContain("executed:print(6 * 7)");
    expect(mockPy).toHaveBeenCalledTimes(1);

    const pyFile = await shell.execute("python3 main.py", mockPy);
    expect(pyFile.exitCode).toBe(0);
    expect(pyFile.stdout).toContain("import sys, math");

    const pyRepl = await shell.execute("python3", mockPy);
    expect(pyRepl.enterPythonRepl).toBe(true);

    const nodeFile = await shell.execute("node index.js");
    expect(nodeFile.exitCode).toBe(0);
    expect(nodeFile.stdout).toContain("Workspace sum: 15");

    const nodeEval = await shell.execute('node -e "console.log(21 * 2)"');
    expect(nodeEval.exitCode).toBe(0);
    expect(nodeEval.stdout.trim()).toBe("42");
  });

  it("extracts chat-created artifacts and versions without injecting hardcoded boilerplate on empty chats", () => {
    expect(extractChatArtifacts([], "")).toEqual([]);
    expect(extractChatArtifacts([], DOC_WORKSTATION_TEMPLATES.markdown)).toEqual([]);

    const artifacts = extractChatArtifacts(
      [
        {
          id: "u1",
          role: "user",
          content: "Build a widget and a report",
          timestamp: 100,
        },
        {
          id: "m1",
          role: "model",
          content: [
            '<artifact title="Metrics Card" type="html"><div class="p-4">v1</div></artifact>',
            "",
            "```python",
            "def fib(n):",
            "    return n if n < 2 else fib(n - 1) + fib(n - 2)",
            "print(fib(10))",
            "```",
          ].join("\n"),
          timestamp: 200,
        },
        {
          id: "m2",
          role: "model",
          content: '<artifact title="Metrics Card" type="html"><div class="p-4">v2</div></artifact>',
          timestamp: 300,
        },
      ],
      ""
    );

    expect(artifacts).toHaveLength(3);
    expect(artifacts[0]).toMatchObject({
      title: "Metrics Card",
      docType: "html_jsx",
      version: 1,
    });
    expect(artifacts[1]).toMatchObject({
      docType: "markdown",
      language: "python",
      version: 1,
    });
    expect(artifacts[2]).toMatchObject({
      title: "Metrics Card",
      docType: "html_jsx",
      version: 2,
    });
  });

  it("routes Gemini models to official Google AI docs rather than Hugging Face", () => {
    expect(getModelDocUrl("gemini-flash-latest", "google")).toBe(
      "https://ai.google.dev/gemini-api/docs/models/gemini"
    );
    expect(getModelDocUrl("gemini-pro-latest", "google")).toBe(
      "https://ai.google.dev/gemini-api/docs/models/gemini"
    );
    expect(getModelDocUrl("gemma-3-27b-it", "google")).toBe(
      "https://ai.google.dev/gemma/docs"
    );
    expect(getModelDocUrl("claude-3-7-sonnet-latest", "anthropic")).toBe(
      "https://docs.anthropic.com/en/docs/about-claude/models"
    );
    expect(getModelDocUrl("gpt-4o", "openai")).toBe(
      "https://platform.openai.com/docs/models"
    );
    expect(getModelDocUrl("meta-llama/Llama-3.3-70B", "huggingface")).toContain(
      "huggingface.co/models?search="
    );
  });
});
