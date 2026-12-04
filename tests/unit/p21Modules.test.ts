import React from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_APP_SETTINGS,
  normalizeAppSettings,
} from "@/constants/settings";
import { assemblePromptContext } from "@/lib/promptContext";
import {
  calculateDetailedContextBudget,
  detectPromptMathDelimiter,
  sanitizeMathLatexForPrompt,
  syncEditableLatexIntoPrompt,
} from "@/lib/workspaceHelpers";
import {
  SYSTEM_INSTRUCTION_ELEMENTS,
  SettingsSystemPromptSection,
} from "@/components/SettingsSystemPromptSection";
import { SettingsDialog } from "@/components/SettingsDialog";

describe("P21 Modules: System Instruction Toggles, Math Sanitization & Settings Hook Integrity", () => {
  it("exposes all 10 granular system instruction toggles defaulting to true", () => {
    expect(SYSTEM_INSTRUCTION_ELEMENTS).toHaveLength(10);
    const normalized = normalizeAppSettings(null);
    for (const item of SYSTEM_INSTRUCTION_ELEMENTS) {
      expect(DEFAULT_APP_SETTINGS[item.key]).toBe(true);
      expect(normalized[item.key]).toBe(true);
    }

    const overridden = normalizeAppSettings({
      sysIncludeBaseInstruction: false,
      sysIncludeSemanticRag: false,
    });
    expect(overridden.sysIncludeBaseInstruction).toBe(false);
    expect(overridden.sysIncludeSemanticRag).toBe(false);
    expect(overridden.sysIncludeDraftContext).toBe(true);
  });

  it("gates each element independently in assemblePromptContext", () => {
    const baseInput = {
      baseSystemInstruction: "BASE_SYSTEM_GUIDE",
      isAgenticMode: true,
      lastUserContent:
        'Check @alpha @draft @project @session:"Earlier Run" for vectors',
      knowledge: [
        {
          id: "k1",
          subject: "alpha",
          description: "desc",
          content: "ALPHA_KB_CONTENT",
          tags: [],
          createdAt: 1,
        },
      ],
      draftContent: "LIVE_DRAFT_BODY",
      projects: [
        {
          id: "p1",
          name: "CoreProj",
          description: "PROJ_DESC",
          systemPrompt: "PROJ_SYS",
          color: "#000",
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      activeProjectId: "p1",
      sessions: [
        {
          id: "s1",
          title: "Earlier Run",
          messages: [
            { role: "user" as const, content: "SESSION_EXCERPT", timestamp: 1 },
          ],
          createdAt: 1,
          updatedAt: 1,
          params: {} as any,
        },
      ],
      vectorSearch: () => [
        {
          chunk: {
            sourceId: "k2",
            sourceTitle: "VecNote",
            text: "SEMANTIC_VECTOR_HIT",
          },
          score: 0.91,
        },
      ],
    };

    const full = assemblePromptContext(baseInput);
    expect(full).toContain("BASE_SYSTEM_GUIDE");
    expect(full).toContain("AUTONOMOUS AGENTIC CODE INTERPRETER MODE");
    expect(full).toContain("ALPHA_KB_CONTENT");
    expect(full).toContain("LIVE_DRAFT_BODY");
    expect(full).toContain("PROJ_SYS");
    expect(full).toContain("SESSION_EXCERPT");
    expect(full).toContain("SEMANTIC_VECTOR_HIT");

    const bare = assemblePromptContext({
      ...baseInput,
      elements: {
        includeBaseInstruction: false,
        includeAgenticDirective: false,
        includeKnowledgeMentions: false,
        includeDraftContext: false,
        includeProjectContext: false,
        includeSessionMentions: false,
        includeSemanticRag: false,
      },
    });
    expect(bare).toBe("");

    const baseOnly = assemblePromptContext({
      ...baseInput,
      elements: {
        includeBaseInstruction: true,
        includeAgenticDirective: false,
        includeKnowledgeMentions: false,
        includeDraftContext: false,
        includeProjectContext: false,
        includeSessionMentions: false,
        includeSemanticRag: false,
      },
    });
    expect(baseOnly).toBe("BASE_SYSTEM_GUIDE");
  });

  it("updates calculateDetailedContextBudget when systemElements are disabled", () => {
    const common = {
      input: 'Check @alpha @draft @project @session:"Earlier Run"',
      attachedFiles: [],
      messages: [],
      systemInstruction: "A".repeat(400),
      steeringPrompt: "B".repeat(200),
      knowledge: [{ subject: "alpha", content: "K".repeat(400) }],
      draftContent: "D".repeat(400),
      activeProject: {
        name: "Core",
        description: "P".repeat(200),
        systemPrompt: "S".repeat(200),
      },
      sessions: [
        {
          title: "Earlier Run",
          messages: [{ role: "user" as const, content: "M".repeat(200), timestamp: 1 }],
        },
      ],
    };

    const allOn = calculateDetailedContextBudget(common);
    expect(allOn.systemPromptTokens).toBeGreaterThan(100);
    expect(allOn.knowledgeBaseRefsCount).toBe(4);
    expect(allOn.knowledgeBaseTokens).toBeGreaterThan(200);

    const allOff = calculateDetailedContextBudget({
      ...common,
      systemElements: {
        includeBaseInstruction: false,
        includeSteeringPrompt: false,
        includeKnowledgeMentions: false,
        includeDraftContext: false,
        includeProjectContext: false,
        includeSessionMentions: false,
      },
    });
    expect(allOff.systemPromptTokens).toBe(0);
    expect(allOff.knowledgeBaseRefsCount).toBe(0);
    expect(allOff.knowledgeBaseTokens).toBe(0);
  });

  it("sanitizes MathLive placeholder artifacts and handles $ / $$ delimiter conversion", () => {
    expect(sanitizeMathLatexForPrompt("\\placeholder{}")).toBe("");
    expect(
      sanitizeMathLatexForPrompt("\\lim_{\\placeholder{x}\\to\\placeholder{0}}")
    ).toBe("\\lim_{x\\to0}");
    expect(
      sanitizeMathLatexForPrompt("\\frac{\\placeholder{}}{\\placeholder{}}")
    ).toBe("\\frac{}{}");

    expect(detectPromptMathDelimiter("Solve $E = mc^2$")).toBe("$");
    expect(detectPromptMathDelimiter("Solve $$\\int_0^1 x\\,dx$$")).toBe("$$");
    expect(detectPromptMathDelimiter("Plain prompt")).toBeNull();

    expect(
      syncEditableLatexIntoPrompt(
        "",
        "\\lim_{\\placeholder{x}\\to\\placeholder{\\infty}} f(x)",
        "$"
      )
    ).toBe("$\\lim_{x\\to\\infty} f(x)$");

    expect(
      syncEditableLatexIntoPrompt("Solve $x^2$ now", "x^2 + 1", "$$")
    ).toBe("Solve $$x^2 + 1$$ now");
  });

  it("renders SettingsSystemPromptSection and SettingsDialog without Invalid hook call warnings", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const sectionHtml = renderToString(
        React.createElement(SettingsSystemPromptSection, {
          appSettings: DEFAULT_APP_SETTINGS,
          setAppSettings: () => {},
        })
      );
      expect(sectionHtml).toContain("System Instruction Elements");
      expect(sectionHtml).toContain("10 / 10 active");

      const dialogHtml = renderToString(
        React.createElement(SettingsDialog, {
          open: true,
          onOpenChange: () => {},
          appSettings: DEFAULT_APP_SETTINGS,
          setAppSettings: () => {},
          settingsSearchQuery: "",
          setSettingsSearchQuery: () => {},
          profiles: [],
          setProfiles: () => {},
          testTitlingPrompt: "Test prompt",
          setTestTitlingPrompt: () => {},
          customSlashCommands: [],
          newSlashCommand: "",
          setNewSlashCommand: () => {},
          newSlashLabel: "",
          setNewSlashLabel: () => {},
          newSlashDescription: "",
          setNewSlashDescription: () => {},
          newSlashPrompt: "",
          setNewSlashPrompt: () => {},
          addCustomSlashCommand: () => {},
          removeCustomSlashCommand: () => {},
          params: {
            model: "gemini-flash-latest",
            temperature: 1,
            topP: 0.95,
            topK: 40,
            maxOutputTokens: 8192,
            stopSequences: [],
            systemInstruction: "",
          },
          handleParamChange: () => {},
          isAgenticMode: false,
          toggleAgenticMode: () => {},
          sessions: [],
          setSessions: () => {},
          folders: [],
          setFolders: () => {},
          knowledge: [],
          setKnowledge: () => {},
          downloadFolderAsZip: () => {},
        })
      );
      expect(typeof dialogHtml).toBe("string");

      const allLogs = [
        ...errorSpy.mock.calls.flat().map(String),
        ...warnSpy.mock.calls.flat().map(String),
      ].join("\n");
      expect(allLogs).not.toMatch(/Invalid hook call/i);
    } finally {
      errorSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
