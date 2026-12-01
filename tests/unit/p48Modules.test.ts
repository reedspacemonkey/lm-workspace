import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildSessionMarkdownExport } from "@/lib/workspaceArchive";
import type { ChatSession } from "@/lib/db";

const ROOT = process.cwd();

describe("P48 Workspace Cleanup, UI Deduplication, Export Alignment & Ledger Hygiene", () => {
  it("1. MessageBubble.tsx renders only one Add inline note button (no duplicate on model messages)", () => {
    const bubbleCode = fs.readFileSync(
      path.join(ROOT, "src/components/MessageBubble.tsx"),
      "utf8"
    );

    const ariaMatches = bubbleCode.match(/aria-label="Add inline note"/g) ?? [];
    const tooltipMatches = bubbleCode.match(/<TooltipContent>Add inline note<\/TooltipContent>/g) ?? [];
    expect(ariaMatches).toHaveLength(1);
    expect(tooltipMatches).toHaveLength(1);
  });

  it("2. WorkspaceHeader.tsx delegates Markdown export to buildSessionMarkdownExport (preserving attachments and notes)", () => {
    const headerCode = fs.readFileSync(
      path.join(ROOT, "src/components/WorkspaceHeader.tsx"),
      "utf8"
    );

    expect(headerCode).toContain("buildSessionMarkdownExport");
    expect(headerCode).not.toContain('m.role.toUpperCase()}\\n\\n${m.content}');

    const session: ChatSession = {
      id: "unsaved-chat",
      title: "Untitled Chat",
      updatedAt: 1700000050000,
      params: {
        model: "gemini-4-hydrogen",
        temperature: 0.7,
        topP: 0.95,
        topK: 40,
        maxOutputTokens: 8192,
        stopSequences: [],
        systemInstruction: "",
      },
      messages: [
        {
          id: "u1",
          role: "user",
          content: "Summarize attached log",
          timestamp: 1700000000000,
          files: [{ mimeType: "text/plain", data: "aGVsbG8=", name: "build.log" }],
        },
        {
          id: "m1",
          role: "model",
          content: "Build succeeded cleanly.",
          timestamp: 1700000010000,
          notes: [{ id: "n1", text: "Verified CI run", createdAt: 1700000020000 }],
        },
      ],
    };

    const md = buildSessionMarkdownExport(session, true);
    expect(md).toContain("*Attachments: build.log*");
    expect(md).toContain("*Notes: Verified CI run*");
    expect(md).toContain("### User");
    expect(md).toContain("### Assistant");
  });

  it("3. Dead code & legacy screenshot cleanup removes DraftEditor and public/assets/aistudio while preserving dummy-node-domexception", () => {
    expect(fs.existsSync(path.join(ROOT, "src/components/DraftEditor.tsx"))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, "public/assets/aistudio"))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, "dummy-node-domexception"))).toBe(true);

    const viteConfig = fs.readFileSync(path.join(ROOT, "vite.config.ts"), "utf8");
    expect(viteConfig).not.toContain("assets/aistudio");

    const pkg = fs.readFileSync(path.join(ROOT, "package.json"), "utf8");
    expect(pkg).toContain("file:./dummy-node-domexception");
  });

  it("4. Task ledgers and agent docs stay clean of inline [x] items and stale runtime contradictions", () => {
    const roadmap = fs.readFileSync(path.join(ROOT, "Roadmap.md"), "utf8");
    const tasks = fs.readFileSync(path.join(ROOT, "agent/tasks.md"), "utf8");
    const agents = fs.readFileSync(path.join(ROOT, "AGENTS.md"), "utf8");
    const sysInst = fs.readFileSync(path.join(ROOT, "agent/.system-instruction.md"), "utf8");
    const llmFlows = fs.readFileSync(path.join(ROOT, "agent/docs/llm-and-rag-flows.md"), "utf8");

    expect(roadmap).not.toMatch(/^- \[x\]/m);
    expect(roadmap).toContain("agent/tasks.md");
    expect(tasks).not.toMatch(/^- \[x\]/m);
    expect(agents).toContain("Task Ledger Hygiene");
    expect(sysInst).toContain("uaw-db` v5");
    expect(sysInst).not.toContain("not yet configured in `package.json`");
    expect(llmFlows).not.toContain("client-side simulated");
    expect(llmFlows).toContain("Llama.cpp (Local)");
  });
});
