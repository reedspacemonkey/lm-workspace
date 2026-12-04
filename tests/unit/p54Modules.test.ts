/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computeMentionSuggestions } from "../../src/lib/workspaceHelpers";

const ROOT = process.cwd();

function readComponent(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf-8");
}

describe("P54 Tooltip Diet, Mention Empty State & Sidebar Polish", () => {
  it("computes @ mention suggestions cleanly for empty and populated workspaces", () => {
    expect(
      computeMentionSuggestions({
        mentionSearch: null,
        knowledge: [],
        draftContent: "",
        activeProjectObj: null,
        otherSessions: [],
      })
    ).toBeNull();

    const emptyAt = computeMentionSuggestions({
      mentionSearch: "",
      knowledge: [],
      draftContent: "   ",
      activeProjectObj: null,
      otherSessions: [],
    });
    expect(emptyAt).toEqual({
      filteredKnowledge: [],
      matchDraft: false,
      matchProject: false,
      filteredSessions: [],
      hasAny: false,
    });

    const populated = computeMentionSuggestions({
      mentionSearch: "arch",
      knowledge: [
        { id: "k1", subject: "Architecture", description: "System notes" },
        { id: "k2", subject: "Recipes", description: "Cooking" },
      ],
      draftContent: "# Working Draft",
      activeProjectObj: { name: "Archive Alpha" },
      otherSessions: [
        { id: "s2", title: "Search Tuning", messages: [] },
        { id: "s3", title: "Random Chat", messages: [] },
      ],
    });
    expect(populated?.filteredKnowledge.map((k) => k.id)).toEqual(["k1"]);
    expect(populated?.matchDraft).toBe(false);
    expect(populated?.matchProject).toBe(true);
    expect(populated?.filteredSessions.map((s) => s.id)).toEqual(["s2"]);
    expect(populated?.hasAny).toBe(true);

    const draftMatch = computeMentionSuggestions({
      mentionSearch: "dra",
      knowledge: [],
      draftContent: "Non-empty draft",
      activeProjectObj: null,
      otherSessions: [],
    });
    expect(draftMatch?.matchDraft).toBe(true);
    expect(draftMatch?.hasAny).toBe(true);
  });

  it("removes tooltips from text-labeled tabs, Style button, Steering Prompt chips, and Session Title while preserving (i) and Context Budget tooltips", () => {
    const rightPanel = readComponent("src/components/RightControlPanel.tsx");
    const topTabsSection = rightPanel.slice(
      rightPanel.indexOf('setRightSidebarTab("session")'),
      rightPanel.indexOf('aria-label="Workstations menu"')
    );
    expect(topTabsSection).not.toContain("<Tooltip");
    expect(topTabsSection).not.toContain("title=");

    const subTabsSection = rightPanel.slice(
      rightPanel.indexOf('setSessionSubTab("params")'),
      rightPanel.indexOf('setSessionSubTab("outline")') + 400
    );
    expect(subTabsSection).not.toContain("<Tooltip");
    expect(subTabsSection).not.toContain("title=");

    const labSubTabsSection = rightPanel.slice(
      rightPanel.indexOf('setLabSubTab("sandbox")'),
      rightPanel.indexOf('setLabSubTab("browser")') + 400
    );
    expect(labSubTabsSection).not.toContain("<Tooltip");
    expect(labSubTabsSection).not.toContain("title=");

    const steeringSection = rightPanel.slice(
      rightPanel.indexOf("Steering Prompt"),
      rightPanel.indexOf("AI Provider")
    );
    expect(steeringSection).toContain('aria-label="About Steering Prompt"');
    const chipsSection = steeringSection.slice(steeringSection.indexOf("STEERING_PROMPT_PRESETS.map"));
    expect(chipsSection).not.toContain("<Tooltip");

    const composer = readComponent("src/components/ChatComposer.tsx");
    const styleIdx = composer.indexOf('aria-label="Response style options"');
    const styleSlice = composer.slice(Math.max(0, styleIdx - 180), styleIdx + 450);
    expect(styleSlice).not.toContain("<Tooltip");
    expect(styleSlice).not.toContain("TooltipTrigger");

    expect(composer).toContain('aria-label="Context token budget details"');
    expect(composer).toContain("No workspace context available yet");
    expect(composer).toContain("Add notes in Knowledge Hub");

    const header = readComponent("src/components/WorkspaceHeader.tsx");
    const titleStart = header.indexOf("onClick={startEditingTitle}");
    const titleSlice = header.slice(Math.max(0, titleStart - 160), titleStart + 300);
    expect(titleSlice).not.toContain("<Tooltip");
    expect(titleSlice).not.toContain("TooltipTrigger");
    expect(header).toContain('aria-label="Session Metrics"');
  });

  it("syncs Sonner Toaster theme with document dark class in WorkspaceOverlays", () => {
    const overlays = readComponent("src/components/WorkspaceOverlays.tsx");
    expect(overlays).toContain("MutationObserver");
    expect(overlays).toContain('document.documentElement.classList.contains("dark")');
    expect(overlays).toContain('<Toaster position="bottom-right" theme={isDarkTheme ? "dark" : "light"} />');
  });

  it("restricts session row draggable to MoreHorizontal handle and exposes New Folder in empty sidebar state", () => {
    const sidebar = readComponent("src/components/WorkspaceSidebar.tsx");
    const sessionRowStart = sidebar.indexOf("key={session.id}");
    const sessionRowHeader = sidebar.slice(sessionRowStart, sessionRowStart + 300);
    expect(sessionRowHeader).not.toContain("draggable=");

    const sessionOptionsIdx = sidebar.indexOf('aria-label="Session options"');
    const sessionOptionsSlice = sidebar.slice(Math.max(0, sessionOptionsIdx - 120), sessionOptionsIdx + 120);
    expect(sessionOptionsSlice).toContain("draggable={!isBulkSelectMode}");

    const emptyIdx = sidebar.indexOf("Your workspace is empty");
    const emptyBranch = sidebar.slice(Math.max(0, emptyIdx - 1200), emptyIdx + 120);
    expect(emptyBranch).toContain('aria-label="New Folder"');
  });
});
