import { describe, expect, it } from "vitest";
import {
  DEFAULT_APP_SETTINGS,
  normalizeAppSettings,
} from "@/constants/settings";
import {
  extractEditableLatex,
  stripMathFromPrompt,
  syncEditableLatexIntoPrompt,
} from "@/lib/workspaceHelpers";

describe("P19 Modules: WYSIWYG Math Prompt Sync & Optional Shortcut Settings", () => {
  it("extracts active block, inline, or raw LaTeX expressions accurately", () => {
    expect(extractEditableLatex("")).toBe("");
    expect(extractEditableLatex("Explain gradient descent")).toBe("");
    expect(extractEditableLatex("$$\\frac{a}{b}$$")).toBe("\\frac{a}{b}");
    expect(
      extractEditableLatex("First $$x^2$$ then solve $$\\int_0^1 x\\,dx$$")
    ).toBe("\\int_0^1 x\\,dx");
    expect(extractEditableLatex("Evaluate $E = mc^2$ please")).toBe("E = mc^2");
    expect(extractEditableLatex("\\frac{d}{dx} \\sin(x)")).toBe(
      "\\frac{d}{dx} \\sin(x)"
    );
  });

  it("syncs interactive MathLive LaTeX edits into composer prompts cleanly", () => {
    expect(syncEditableLatexIntoPrompt("", "\\frac{a}{b}")).toBe(
      "$$\\frac{a}{b}$$"
    );
    expect(syncEditableLatexIntoPrompt("Solve:", "\\frac{a}{b}")).toBe(
      "Solve: $$\\frac{a}{b}$$"
    );
    expect(
      syncEditableLatexIntoPrompt("Check $x^2$ please", "x^2 + 1")
    ).toBe("Check $x^2 + 1$ please");
    expect(
      syncEditableLatexIntoPrompt("Derive $$a^2$$ and $$b^2$$.", "c^2")
    ).toBe("Derive $$a^2$$ and $$c^2$$.");
    expect(
      syncEditableLatexIntoPrompt("Solve $$\\frac{a}{b}$$ step by step", "")
    ).toBe("Solve step by step");
    expect(syncEditableLatexIntoPrompt("\\frac{a}{b}", "")).toBe("");
  });

  it("strips delimited and pure raw LaTeX cleanly via stripMathFromPrompt", () => {
    expect(
      stripMathFromPrompt("Find $$\\int x\\,dx$$ and check $x > 0$ today")
    ).toBe("Find and check today");
    expect(stripMathFromPrompt("\\frac{a}{b}")).toBe("");
    expect(stripMathFromPrompt("Plain text only")).toBe("Plain text only");
  });

  it("defaults optional Mac math shortcut bar to false across defaults and normalization", () => {
    expect(DEFAULT_APP_SETTINGS.showMathMacShortcutBar).toBe(false);
    expect(normalizeAppSettings(null).showMathMacShortcutBar).toBe(false);
    expect(
      normalizeAppSettings({ mathMacShortcutsEnabled: true })
        .showMathMacShortcutBar
    ).toBe(false);
    expect(
      normalizeAppSettings({
        mathMacShortcutsEnabled: true,
        showMathMacShortcutBar: true,
      }).showMathMacShortcutBar
    ).toBe(true);
  });
});
