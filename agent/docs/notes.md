# Model Workbench & Workspace Notes

## Context & Purpose
This application is an AI Model Workbench (formerly "Gemma Studio") designed to interact with Google's Gemini and Gemma models via the `@google/genai` SDK. It has evolved into a "Universal AI Workspace" (UAW) integrating benchmarking, artifact execution, semantic knowledge mapping, and complex branching chat workflows.

## Setup & Environment
- **Framework**: React 18 (`^18.3.1`) + Vite 6 + Express 4 (`server.ts`)
- **Styling**: Tailwind CSS v4 + shadcn/ui + Base UI components
- **Icons**: `lucide-react` + bespoke SVG icons (`CustomIcons.tsx`)
- **Markdown**: Block-memoized `FastMarkdownView` (`react-markdown` + lazy KaTeX) for read-only/streaming views and lazy TipTap block editor (`MarkdownBlockEditor`) on edit
- **Layout**: Static 1px split borders + lightweight programmatic/CSS pane sizing (`PanelResizeHandle` permanently disabled)
- **API**: Server-side `@google/genai` SDK proxy in `server.ts` (`/api/chat/stream`, `/api/generate`, `/api/live`) using `GEMINI_API_KEY` from environment, with SSE abort propagation (`res.on("close")`), SSRF/stdio security helpers (`src/lib/serverSecurity.ts`), precompressed `.br`/`.gz` serving, and `/api/sync` WebSocket heartbeat
- **Database**: `idb` (IndexedDB `uaw-db` v5 including `vector_chunks` + `vector_meta`) with singleton `BroadcastChannel('uaw-sync')` for multi-tab sync

## Key Features & Capabilities
- **Chat Interface & Branching**: Multi-turn conversation support with branching on prompt edits and interactive `BranchingTreeView` timeline explorer.
- **Artifact Execution Engine**: JavaScript/React/HTML/SVG/Mermaid code blocks executed inside isolated sandbox iframes utilizing `ArtifactRenderer` and `codeBlockActions`.
- **Sandboxed Runtimes**: Pyodide WASM Python Web Worker (`pythonRunner.ts` w/ 25-run / 512 MB recycle guardrails) and in-browser POSIX `wasmsh` (`wasmShell.ts`) + WebContainers terminal + file explorer (`WebContainerPanel.tsx`).
- **Document & Canvas Workstation**: `DocBuilder` split workstation backed by pure `src/lib/docWorkstation.ts` + lazy `DocVersionHistoryModal.tsx` for chat-extracted Canvas artifacts, bidirectional code diffing, Markdown, LaTeX (KaTeX), HTML/JSX Tailwind sandbox, Slides, checkpoints, Yjs CRDT drafts (`yjsDraft.ts`), and In-Browser Git VCS (`gitEngine.ts`).
- **Knowledge Hub & Vector RAG**: Independent knowledge chunks dynamically bound via `@subject` mention syntax and 128D `Float32Array` IndexedDB v5 vector search (`vectorRAG.ts`) with WebGPU WGSL batch scoring, neural/hash projection engines, and incremental content-signature caching.
- **MCP Hybrid Gateway & HITL Security**: Persistent `/api/mcp/connect`, `/api/mcp/tools`, `/api/mcp/call`, and `/api/mcp/disconnect` endpoints supporting SSE, WebSocket, and host `stdio` JSON-RPC 2.0 subprocess transports guarded by `McpPermissionDialog.tsx` and `src/lib/serverSecurity.ts`.
- **Benchmarking Lab**: Side-by-side model and parameter comparison with TTFT, generation speed (TPS), Beam synthesis, and RFC-4180 CSV export.
- **Semantic Map Visualizer**: D3 2D force-directed canvas visualizing Projects, Folders, Chat Sessions, and Knowledge Nodes.
- **Command Palette (`Cmd+K`)**: Lazy `CommandPaletteDialog` for context swapping, projects, presets, and slash commands.
- **History & Storage Immunity**: Automatic saving to IndexedDB with `navigator.storage.persist()` quota protection and JSON/project bundle backup tooling.
- **File Uploads & Plain-Text Paste Editor**: Multi-file prompt attachments with 5MB validation and interactive `PlainTextAttachmentDialog.tsx` Find & Replace / inline-insert modal.

## Active Enhancements (Remaining)
- **Tier 3 Browser E2E Execution**: `playwright.config.mjs` and `tests/e2e/smoke.spec.mjs` (plus `"preview"` script in `package.json`) are configured; live execution awaits installing `@playwright/test` and Chromium browser binaries outside this sandbox.
- **Cross-Repo Convergence (`ai-resources` Bridge)**: Integrate `ai-resources` papers, evals, benchmarks, license taxonomy, and resource map data once the partner repository's `output.md` handoff dossier (prompted via `/prompt.md`) is returned.
