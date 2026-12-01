import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  WELCOME_GREETINGS_FILE_PATH,
  WELCOME_HEADINGS,
  getWelcomeHeading,
  hasPromptMathSegments,
  parsePromptMathSegments,
  serializePromptMathSegments,
} from "@/lib/workspaceHelpers";

describe("P23 Modules: Inline Math Segment Composer, Opening Greetings & Centered Shell", () => {
  it("parses and round-trips mixed prose, inline $math$, and display $$math$$ without breaking escaped dollars", () => {
    const prompt = "Compute $f(x) = x^2$ plus $$\\int_0^1 t\\,dt$$ for $50 USD and \\$20.";
    const segs = parsePromptMathSegments(prompt);

    expect(segs.map((s) => s.type)).toEqual(["text", "math", "text", "math", "text"]);
    expect(segs[0]).toMatchObject({ type: "text", text: "Compute " });
    expect(segs[1]).toMatchObject({ type: "math", latex: "f(x) = x^2", delimiter: "$" });
    expect(segs[2]).toMatchObject({ type: "text", text: " plus " });
    expect(segs[3]).toMatchObject({ type: "math", latex: "\\int_0^1 t\\,dt", delimiter: "$$" });
    expect(segs[4]).toMatchObject({ type: "text", text: " for $50 USD and \\$20." });

    expect(serializePromptMathSegments(segs)).toBe(prompt);
  });

  it("handles raw LaTeX, placeholder unwrapping, empty math chips, and currency detection safely", () => {
    const rawSegs = parsePromptMathSegments("$$5^2+\\frac53\\cdot21^{2+24}\\cdot21$$");
    expect(rawSegs).toHaveLength(1);
    expect(rawSegs[0]).toMatchObject({
      type: "math",
      delimiter: "$$",
      latex: "5^2+\\frac53\\cdot21^{2+24}\\cdot21",
    });

    const unwrapped = parsePromptMathSegments("$$\\lim_{\\placeholder{x}\\to\\placeholder{0}} x$$");
    expect(unwrapped[0]).toMatchObject({
      type: "math",
      latex: "\\lim_{x\\to0} x",
    });

    // Empty math slots should not inject junk empty $$ delimiters on serialization
    const withEmptyChip = serializePromptMathSegments([
      { id: "1", type: "text", text: "Solve " },
      { id: "2", type: "math", latex: "", delimiter: "$" },
      { id: "3", type: "text", text: "now" },
    ]);
    expect(withEmptyChip).toBe("Solve now");

    expect(hasPromptMathSegments("Solve $x^2=4$")).toBe(true);
    expect(hasPromptMathSegments("Costs $50 today")).toBe(false);
    expect(hasPromptMathSegments("\\frac{a}{b}")).toBe(true);
  });

  it("provides enriched Claude & Unsloth-inspired time-of-day greetings from src/constants/welcomeGreetings.json", () => {
    const root = process.cwd();
    const rawGreetingsJson = fs.readFileSync(path.join(root, WELCOME_GREETINGS_FILE_PATH), "utf8");
    const parsedJson = JSON.parse(rawGreetingsJson);

    for (const bucket of ["morning", "afternoon", "evening", "night"] as const) {
      expect(WELCOME_HEADINGS[bucket].length).toBeGreaterThanOrEqual(6);
      expect(WELCOME_HEADINGS[bucket]).toEqual(parsedJson[bucket]);
      for (const line of WELCOME_HEADINGS[bucket]) {
        expect(line.toLowerCase()).not.toContain("how can we build today");
        expect(line.trim().length).toBeGreaterThan(8);
      }
    }

    expect(getWelcomeHeading(1, 9)).toBe(WELCOME_HEADINGS.morning[1]);
    expect(getWelcomeHeading(0, 23)).toBe(WELCOME_HEADINGS.night[0]);
  });

  it("verifies centered welcome surface, bottom-pinned sidebar archives, and inline math composer wiring", () => {
    const root = process.cwd();
    const welcomeSrc = fs.readFileSync(
      path.join(root, "src/components/WorkspaceWelcomeSurface.tsx"),
      "utf8"
    );
    const sidebarSrc = fs.readFileSync(
      path.join(root, "src/components/WorkspaceSidebar.tsx"),
      "utf8"
    );
    const composerSrc = fs.readFileSync(
      path.join(root, "src/components/ChatComposer.tsx"),
      "utf8"
    );

    expect(welcomeSrc).toContain("justify-start pt-[clamp(2.25rem,9vh,5rem)]");
    expect(welcomeSrc).not.toContain("flex-1 flex flex-col items-center justify-center");

    // Archives footer appears cleanly below the scrollable sessionListRef container
    const scrollIdx = sidebarSrc.indexOf("ref={sessionListRef}");
    const archivesFooterIdx = sidebarSrc.indexOf("Exit Archives");
    expect(scrollIdx).toBeGreaterThan(-1);
    expect(archivesFooterIdx).toBeGreaterThan(scrollIdx);
    expect(sidebarSrc).toContain("shrink-0 border-t border-border/30 px-3 py-2.5");

    // InlineMathComposer replaces stacked Textarea + EquationEditor cleanly and forwards clipboard paste
    expect(composerSrc).toContain("mathComposerOpen ? (");
    expect(composerSrc).toContain("<InlineMathComposer");
    expect(composerSrc).toContain("onPaste={handlePaste}");
    expect(composerSrc).not.toContain("<EquationEditor");

    // Empty chat screen avoids reserving right scroll-track margin so welcome surface centers optically
    const appSrc = fs.readFileSync(path.join(root, "src/App.tsx"), "utf8");
    expect(appSrc).toContain("{messages.length > 0 && (");
    expect(appSrc).toContain("<WorkspaceScrollTrack");
  });
});
