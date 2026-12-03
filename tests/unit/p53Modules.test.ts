/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeRightPanelTabVisibility,
  resolveEnterBenchmarkMode,
  resolveExclusiveSidebarsPreferenceChange,
  resolveExitBenchmarkMode,
  resolveOpenLeftDrawer,
  resolveOpenRightPanel,
  resolveSetLeftSidebarOpen,
  resolveSetRightSidebarOpen,
  resolveToggleLeftDrawer,
  resolveToggleRightDrawer,
  resolveVisibleRightTab,
  type DrawerLayoutState,
} from "../../src/lib/rightDrawerState";
import { VirtualShellEngine } from "../../src/lib/wasmShell";
import { BASE_SLASH_COMMANDS } from "../../src/constants/presets";
import { filterSlashCommands } from "../../src/lib/slashCommands";

const ROOT = process.cwd();

describe("P53 Progressive Disclosure & Exclusive Sidebars Coordination", () => {
  const baseExclusiveState: DrawerLayoutState = {
    leftSidebarOpen: true,
    rightSidebarOpen: false,
    hasOpenedRightPanel: false,
    rightSidebarTab: "session",
    labSubTab: "sandbox",
    isBenchmarking: false,
  };

  it("coordinates exclusiveSidebars atomically when opening right drawer, left drawer, /browse, /git, or Benchmarking Lab", () => {
    // Expanding right panel closes left drawer and marks hasOpenedRightPanel
    const afterToggleRight = resolveToggleRightDrawer(baseExclusiveState, true);
    expect(afterToggleRight.rightSidebarOpen).toBe(true);
    expect(afterToggleRight.hasOpenedRightPanel).toBe(true);
    expect(afterToggleRight.leftSidebarOpen).toBe(false);

    // Entering Benchmarking Lab from sidebar or command palette ALWAYS opens right panel and closes left drawer
    const afterBench = resolveEnterBenchmarkMode(baseExclusiveState, true);
    expect(afterBench.isBenchmarking).toBe(true);
    expect(afterBench.rightSidebarOpen).toBe(true);
    expect(afterBench.hasOpenedRightPanel).toBe(true);
    expect(afterBench.rightSidebarTab).toBe("session");
    expect(afterBench.leftSidebarOpen).toBe(false);

    // Exiting Benchmarking preserves panel layout cleanly
    const afterExitBench = resolveExitBenchmarkMode(afterBench);
    expect(afterExitBench.isBenchmarking).toBe(false);
    expect(afterExitBench.rightSidebarOpen).toBe(true);

    // Opening /browse or /git via openRightPanel closes left drawer and opens requested tab/subtab
    const afterBrowse = resolveOpenRightPanel(baseExclusiveState, true, {
      tab: "lab",
      labSubTab: "browser",
    });
    expect(afterBrowse.rightSidebarOpen).toBe(true);
    expect(afterBrowse.leftSidebarOpen).toBe(false);
    expect(afterBrowse.rightSidebarTab).toBe("lab");
    expect(afterBrowse.labSubTab).toBe("browser");
    expect(afterBrowse.isBenchmarking).toBe(false);

    const afterGit = resolveOpenRightPanel(afterBench, true, { tab: "doc" });
    expect(afterGit.rightSidebarOpen).toBe(true);
    expect(afterGit.leftSidebarOpen).toBe(false);
    expect(afterGit.rightSidebarTab).toBe("doc");
    expect(afterGit.isBenchmarking).toBe(false);

    // Re-opening left drawer closes right drawer when exclusiveSidebars is true
    const afterOpenLeft = resolveOpenLeftDrawer(afterGit, true);
    expect(afterOpenLeft.leftSidebarOpen).toBe(true);
    expect(afterOpenLeft.rightSidebarOpen).toBe(false);

    const afterToggleLeft = resolveToggleLeftDrawer(afterGit, true);
    expect(afterToggleLeft.leftSidebarOpen).toBe(true);
    expect(afterToggleLeft.rightSidebarOpen).toBe(false);
  });

  it("allows simultaneous drawers when exclusiveSidebars is false and resolves overlap only on preference false->true flip", () => {
    const dualOpen = resolveOpenRightPanel(baseExclusiveState, false, { tab: "doc" });
    expect(dualOpen.leftSidebarOpen).toBe(true);
    expect(dualOpen.rightSidebarOpen).toBe(true);

    const viaSetters = resolveSetLeftSidebarOpen(
      resolveSetRightSidebarOpen(baseExclusiveState, true, false),
      true,
      false
    );
    expect(viaSetters.leftSidebarOpen).toBe(true);
    expect(viaSetters.rightSidebarOpen).toBe(true);

    // No change when preference remains true->true
    expect(resolveExclusiveSidebarsPreferenceChange(dualOpen, true, true)).toEqual(dualOpen);
    // Collapses right drawer once when preference switches false->true
    const flipped = resolveExclusiveSidebarsPreferenceChange(dualOpen, false, true);
    expect(flipped.leftSidebarOpen).toBe(true);
    expect(flipped.rightSidebarOpen).toBe(false);
  });

  it("enforces progressive disclosure for Artifacts and Lab tabs and resets cleanly on blank New Chat", () => {
    // Turn 0 New Chat / plain-text session: Session only
    const turn0 = computeRightPanelTabVisibility({
      extractedArtifactCount: 0,
      draftContent: "   ",
      explicitArtifactsUnlocked: false,
      isAgenticMode: false,
      sessionIsAgentic: false,
      messages: [{ toolCalls: [] }],
      hasWorkspaceFiles: false,
      hasActiveServerUrl: false,
      explicitLabUnlocked: false,
    });
    expect(turn0).toEqual({ showArtifacts: false, showLab: false, visibleTabCount: 1 });
    expect(resolveVisibleRightTab("doc", turn0)).toBe("session");
    expect(resolveVisibleRightTab("lab", turn0)).toBe("session");

    // Artifacts unlock triggers
    expect(
      computeRightPanelTabVisibility({
        extractedArtifactCount: 1,
        draftContent: "",
        explicitArtifactsUnlocked: false,
        isAgenticMode: false,
        messages: [],
        hasWorkspaceFiles: false,
        hasActiveServerUrl: false,
        explicitLabUnlocked: false,
      })
    ).toEqual({ showArtifacts: true, showLab: false, visibleTabCount: 2 });

    expect(
      computeRightPanelTabVisibility({
        extractedArtifactCount: 0,
        draftContent: "# Working Draft",
        explicitArtifactsUnlocked: false,
        isAgenticMode: false,
        messages: [],
        hasWorkspaceFiles: false,
        hasActiveServerUrl: false,
        explicitLabUnlocked: false,
      }).showArtifacts
    ).toBe(true);

    expect(
      computeRightPanelTabVisibility({
        extractedArtifactCount: 0,
        draftContent: "",
        explicitArtifactsUnlocked: true,
        isAgenticMode: false,
        messages: [],
        hasWorkspaceFiles: false,
        hasActiveServerUrl: false,
        explicitLabUnlocked: false,
      }).showArtifacts
    ).toBe(true);

    // Lab unlock triggers
    const labInputs = [
      { isAgenticMode: true },
      { sessionIsAgentic: true },
      { messages: [{ toolCalls: [{ name: "run_terminal", args: {} }] }] },
      { messages: [{ toolResponses: [{ name: "read_file", response: {} }] }] },
      { hasWorkspaceFiles: true },
      { hasActiveServerUrl: true },
      { explicitLabUnlocked: true },
    ];
    for (const patch of labInputs) {
      const vis = computeRightPanelTabVisibility({
        extractedArtifactCount: 0,
        draftContent: "",
        explicitArtifactsUnlocked: false,
        isAgenticMode: false,
        sessionIsAgentic: false,
        messages: [],
        hasWorkspaceFiles: false,
        hasActiveServerUrl: false,
        explicitLabUnlocked: false,
        ...patch,
      });
      expect(vis.showLab).toBe(true);
      expect(vis.showArtifacts).toBe(false);
      expect(vis.visibleTabCount).toBe(2);
      expect(resolveVisibleRightTab("lab", vis)).toBe("lab");
    }

    // Both unlocked -> 3 tabs
    const allUnlocked = computeRightPanelTabVisibility({
      extractedArtifactCount: 2,
      draftContent: "",
      explicitArtifactsUnlocked: false,
      isAgenticMode: true,
      messages: [],
      hasWorkspaceFiles: false,
      hasActiveServerUrl: false,
      explicitLabUnlocked: false,
    });
    expect(allUnlocked).toEqual({ showArtifacts: true, showLab: true, visibleTabCount: 3 });
  });

  it("distinguishes default virtual workspace starter files from custom created files and exposes /artifacts & /lab", () => {
    const shell = new VirtualShellEngine(false);
    expect(shell.hasCustomFiles()).toBe(false);

    shell.writeFile("/workspace/app.ts", "export const ok = true;");
    expect(shell.hasCustomFiles()).toBe(true);

    shell.removePath("/workspace/app.ts");
    expect(shell.hasCustomFiles()).toBe(false);

    // Slash commands lookup includes /artifacts, /lab and aliases
    const artifactsMatches = filterSlashCommands(BASE_SLASH_COMMANDS, "/canvas", false);
    expect(artifactsMatches.some((c) => c.command === "/artifacts")).toBe(true);

    const labMatches = filterSlashCommands(BASE_SLASH_COMMANDS, "/wasmsh", false);
    expect(labMatches.some((c) => c.command === "/lab")).toBe(true);
  });

  it("preserves AGENTS.md UI invariants and removes unidirectional exclusiveSidebars kill-switch", () => {
    const shellSrc = fs.readFileSync(
      path.join(ROOT, "src/hooks/useWorkspaceShell.ts"),
      "utf-8"
    );
    expect(shellSrc).not.toContain(
      "if (appSettings.exclusiveSidebars && leftSidebarOpen && rightSidebarOpen)"
    );
    expect(shellSrc).toContain("resolveExclusiveSidebarsPreferenceChange");

    const rightPanelSrc = fs.readFileSync(
      path.join(ROOT, "src/components/RightControlPanel.tsx"),
      "utf-8"
    );
    expect(rightPanelSrc).toContain('aria-label="Workstations menu"');
    expect(rightPanelSrc).toContain("Open Artifacts");
    expect(rightPanelSrc).toContain("Open Lab");
    expect(rightPanelSrc).not.toContain("PanelResizeHandle");
  });
});
