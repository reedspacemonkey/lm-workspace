/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type RightSidebarTab = "session" | "doc" | "lab";
export type LabSubTab = "sandbox" | "browser";

export interface DrawerLayoutState {
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  hasOpenedRightPanel: boolean;
  rightSidebarTab: RightSidebarTab;
  labSubTab: LabSubTab;
  isBenchmarking: boolean;
}

export interface OpenRightPanelOptions {
  tab?: RightSidebarTab;
  labSubTab?: LabSubTab;
}

export function resolveSetLeftSidebarOpen(
  state: DrawerLayoutState,
  open: boolean,
  exclusiveSidebars: boolean
): DrawerLayoutState {
  return {
    ...state,
    leftSidebarOpen: open,
    rightSidebarOpen: open && exclusiveSidebars ? false : state.rightSidebarOpen,
  };
}

export function resolveSetRightSidebarOpen(
  state: DrawerLayoutState,
  open: boolean,
  exclusiveSidebars: boolean
): DrawerLayoutState {
  return {
    ...state,
    rightSidebarOpen: open,
    hasOpenedRightPanel: state.hasOpenedRightPanel || open,
    leftSidebarOpen: open && exclusiveSidebars ? false : state.leftSidebarOpen,
  };
}

export function resolveToggleLeftDrawer(
  state: DrawerLayoutState,
  exclusiveSidebars: boolean
): DrawerLayoutState {
  return resolveSetLeftSidebarOpen(state, !state.leftSidebarOpen, exclusiveSidebars);
}

export function resolveOpenLeftDrawer(
  state: DrawerLayoutState,
  exclusiveSidebars: boolean
): DrawerLayoutState {
  return resolveSetLeftSidebarOpen(state, true, exclusiveSidebars);
}

export function resolveToggleRightDrawer(
  state: DrawerLayoutState,
  exclusiveSidebars: boolean
): DrawerLayoutState {
  return resolveSetRightSidebarOpen(state, !state.rightSidebarOpen, exclusiveSidebars);
}

export function resolveOpenRightPanel(
  state: DrawerLayoutState,
  exclusiveSidebars: boolean,
  options?: OpenRightPanelOptions
): DrawerLayoutState {
  const nextTab = options?.tab ?? state.rightSidebarTab;
  const nextLabSubTab = options?.labSubTab ?? state.labSubTab;
  const shouldExitBenchmark = nextTab === "doc" || nextTab === "lab";
  return {
    ...state,
    rightSidebarOpen: true,
    hasOpenedRightPanel: true,
    leftSidebarOpen: exclusiveSidebars ? false : state.leftSidebarOpen,
    rightSidebarTab: nextTab,
    labSubTab: nextLabSubTab,
    isBenchmarking: shouldExitBenchmark ? false : state.isBenchmarking,
  };
}

export function resolveEnterBenchmarkMode(
  state: DrawerLayoutState,
  exclusiveSidebars: boolean
): DrawerLayoutState {
  return {
    ...state,
    isBenchmarking: true,
    rightSidebarOpen: true,
    hasOpenedRightPanel: true,
    rightSidebarTab: "session",
    leftSidebarOpen: exclusiveSidebars ? false : state.leftSidebarOpen,
  };
}

export function resolveExitBenchmarkMode(
  state: DrawerLayoutState
): DrawerLayoutState {
  return {
    ...state,
    isBenchmarking: false,
  };
}

export function resolveExclusiveSidebarsPreferenceChange(
  state: DrawerLayoutState,
  prevExclusive: boolean,
  nextExclusive: boolean
): DrawerLayoutState {
  if (!prevExclusive && nextExclusive && state.leftSidebarOpen && state.rightSidebarOpen) {
    return {
      ...state,
      rightSidebarOpen: false,
    };
  }
  return state;
}

export interface RightPanelUnlockInput {
  extractedArtifactCount: number;
  draftContent: string;
  explicitArtifactsUnlocked: boolean;
  isAgenticMode: boolean;
  sessionIsAgentic?: boolean;
  messages: ReadonlyArray<{
    toolCalls?: unknown[];
    toolResponses?: unknown[];
  }>;
  hasWorkspaceFiles: boolean;
  hasActiveServerUrl: boolean;
  explicitLabUnlocked: boolean;
}

export interface RightPanelTabVisibility {
  showArtifacts: boolean;
  showLab: boolean;
  visibleTabCount: 1 | 2 | 3;
}

export function computeRightPanelTabVisibility(
  input: RightPanelUnlockInput
): RightPanelTabVisibility {
  const showArtifacts =
    Boolean(input.explicitArtifactsUnlocked) ||
    input.extractedArtifactCount > 0 ||
    (input.draftContent || "").trim().length > 0;

  const hasToolActivity = input.messages.some(
    (m) =>
      (Array.isArray(m.toolCalls) && m.toolCalls.length > 0) ||
      (Array.isArray(m.toolResponses) && m.toolResponses.length > 0)
  );

  const showLab =
    Boolean(input.explicitLabUnlocked) ||
    Boolean(input.isAgenticMode) ||
    Boolean(input.sessionIsAgentic) ||
    hasToolActivity ||
    Boolean(input.hasWorkspaceFiles) ||
    Boolean(input.hasActiveServerUrl);

  const visibleTabCount = (1 + (showArtifacts ? 1 : 0) + (showLab ? 1 : 0)) as
    | 1
    | 2
    | 3;

  return {
    showArtifacts,
    showLab,
    visibleTabCount,
  };
}

export function resolveVisibleRightTab(
  currentTab: RightSidebarTab,
  visibility: Pick<RightPanelTabVisibility, "showArtifacts" | "showLab">
): RightSidebarTab {
  if (currentTab === "doc" && !visibility.showArtifacts) {
    return "session";
  }
  if (currentTab === "lab" && !visibility.showLab) {
    return "session";
  }
  return currentTab;
}
