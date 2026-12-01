# UAW Resume Context & Deep-Dive Architecture Guide

This document contains detailed developer guidelines and implementation details for the Universal AI Workspace (UAW).

## Deep Technical Architecture

### 1. Unified State & Offline-First Core
The system utilizes a 100% client-side offline-first persistence architecture. There is no traditional remote database server.
* **Storage Layer (`src/lib/db.ts`, `src/lib/yjsDraft.ts`)**: Done via asynchronous `IndexedDB` (`uaw-db` v5 backed by `idb`) holding `sessions`, `folders`, `knowledge`, `profiles`, `projects`, `vector_chunks`, and `vector_meta`, plus `y-indexeddb` CRDT persistence for collaborative `DocBuilder` drafts.
* **Cross-Tab Synchronization**: Operates via a singleton `BroadcastChannel('uaw-sync')` (`getSyncChannel()`). Mutating data pushes broadcast payloads across tabs, triggering localized IndexedDB reads and state reloads within `useWorkspacePersistence.ts`.
* **Modular Prompt, Hook & Archive Coordinators**: Context assembly/token pruning lives in `src/lib/promptContext.ts`, document/LaTeX parsers & sandbox builders live in `src/lib/docWorkstation.ts`, portable bundle & plain-text attachment helpers live in `src/lib/workspaceArchive.ts`, security/allowlist validators live in `src/lib/serverSecurity.ts`, agentic tool execution lives in `src/lib/toolExecutor.ts`, and stateful workspace coordinators live under `src/hooks/` (`useWorkspaceCrud`, `useWorkspaceShell`, `useWorkspacePersistence`, `useChatStream`, `useSlashCommands`) — covered by offline Vitest suites under `tests/unit/`.
* **AI Engine Connectivity (`src/services/geminiService.ts` & `server.ts`)**: Client requests stream over abortable HTTP SSE (`/api/chat/stream`), `/api/generate`, and WebSocket (`/api/live`) via the Express backend (`server.ts`), keeping `@google/genai` and `GEMINI_API_KEY` strictly server-side with `res.on("close")` disconnect abort propagation (`abortSignal` + `activeStream.return()`). `server.ts` serves a WebSocket-free `/@vite/client` stub whenever `ENABLE_HMR !== 'true'` (`hmr: false, ws: false`) to eliminate unhandled rejection errors behind reverse proxies, and serves precompressed `.br`/`.gz` production assets.

## UI/UX Styling & Layout Rules

### 1. Tri-Pane Resizing Mechanics (Avoid Cursor Traps)
* **Dividers**: Draggable `PanelResizeHandle` dividers from `react-resizable-panels` are **permanently disabled** due to sliding cursor traps in WebKit/Safari.
* **The Rule**: Divided slots are delineated purely by static `<div className="w-[1px] bg-border/40" />` borders. Resizing sidebar panes is handled exclusively via toggle control anchors (`.resize(20)` or `.resize(25)` method refs). Do NOT re-enable draggable resize handles.

### 2. Form Inputs & Focusing UI
* **No Harsh Rings**: Avoid applying standard `focus:ring-2` or `focus:ring-primary` blocks.
* **The Rule**: Use `focus-visible:ring-0` and delicate border opacity offsets (`focus-visible:ring-0 focus-visible:border-primary/50 transition-colors`).

### 3. Tooltip Triggers & Accessibility Primitives
* **Base UI Constraint**: Always wrap `TooltipTrigger` and `DropdownMenuTrigger` with `<button type="button">` or set `nativeButton={false}` explicitly inside custom primitives under `/src/components/ui`. This avoids fatal `FastComponent` collision faults on component mount.

### 4. Interactive Drag-And-Drop Lifecycle
* UAW relies on **native HTML5 Draggable APIs** (`draggable="true"`, `onDragStart`, `onDragOver`, `onDrop`).
* Reordering folders or moving sessions is restricted strictly to dragging the `MoreHorizontal` 3-dots handle.
* On grab, the application generates a custom styled DOM ghost node safely using `textContent` matching the active workspace style.

## Client-Side Virtual Execution Sandboxes
1. **Interactive Python Sandbox (Pyodide Kernel)**: In-browser WebAssembly Python kernel in a Web Worker with a 25-run / 512 MB auto-recycle guardrail and `gc.collect()` plus SymPy evaluation hooks.
2. **POSIX & Node.js Sandbox (`wasmShell.ts` + WebContainers)**: In-browser `wasmsh` POSIX command engine and Node runtime in isolated workers for interactive artifacts.
3. **Unified Web Reader & Search Console (`WebBrowserPanel.tsx`)**: Safe HTTP(S)-validated direct scraping or CORS proxy fallback with DuckDuckGo search integration.

## Slash Command Directory
- `/help`: System guides and shortcuts.
- `/clear`, `/new`, `/reset`: Starts a fresh blank chat session (preserving prior chats in IndexedDB history).
- `/compact`, `/condense`, `/distill`: Compacts intermediate chat turns into `<compacted_context>`.
- `/benchmark`: Toggles Benchmark dashboard.
- `/browse <url_or_query>`: Opens Web Reader and triggers instant scrape.
- `/summarize`, `/draft`: Background text-consolidation agent to draft documents.
- `/diff`: Opens `DiffReviewModal` comparing code against the active draft.
- `/trace`: Opens `AgentTraceInspector` OpenInference execution waterfall.
- `/loop`: Toggles `autonomousSelfHealMode`.
- `/git`: Opens `DocBuilder` In-Browser Git VCS tab.
- `/project [new|export|import]`: Manages isolated workspace projects.
- `/settings`: Mounts parameters modal.
- `/knowledge`: Focuses Knowledge Hub.
- `/map`: Toggles 2D relational force-directed map.
- `/tree`, `/branches`: Opens the Conversation Branching Tree dialog to inspect and switch across divergent forks.
- `/title`: Runs automated titling engine on current chat.
- `/btw <question>`: Sends an ephemeral non-polluting side question.
- `/temporary` (hidden `/temp` alias): Starts an unsaved Temporary Chat.
- `/math`: Opens interactive inline mathematical composer workspace.

## Conversation Branching & Timeline Lineage Architecture
- **Fork Tracking (`forkOrigin`)**: When users fork a chat, regenerate as branch, or edit past turns, UAW creates an independent session retaining `parentId`, `parentTitle`, and `turnIndex`.
- **Tree Visualization (`BranchingTreeView.tsx`)**: Reconstructs complete parent-child hierarchies across workspace sessions. Supports "Current Family" versus "All Timelines" views, turn number metadata, instant session switching, and bidirectional merging (`mergeSessionToParent`).
- **Color-Coded Labels & Tags**: Sessions support categorization via `TAG_PRESETS` (`work`, `research`, `draft`, `docs`, `urgent`) with visual color markers on the sidebar, toggleable submenus, and `#tag` search filter matching.
