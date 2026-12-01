# Universal AI Workspace (UAW)

The **Universal AI Workspace (UAW)** is an expert-grade, model-agnostic playground and collaborative artificial intelligence worksuite. Powered by React 18 (`^18.3.1`), Vite 6, Tailwind CSS v4, and an Express 4 (`server.ts`) backend integrating Google's `@google/genai` SDK, UAW unifies multi-model streaming, a Benchmarking Lab, 128D Vector RAG (`uaw-db` v5), collaborative Document/Canvas workstations with Yjs CRDTs & In-Browser Git, Pyodide WASM & WebContainers sandboxes, and an HITL-gated MCP gateway.

---

## Table of Contents

1. [Getting Started](#getting-started)
2. [Core Workspace Workflows](#core-workspace-workflows)
3. [Integration & Technology Stack](#integration--technology-stack)
4. [Repository Navigation Tree](#repository-navigation-tree)
5. [Security and Sandbox Environments](#security-and-sandbox-environments)
6. [Contributing & System Rules](#contributing--system-rules)

---

## Getting Started

UAW is local-first on the client (`IndexedDB` `uaw-db` v5 + `BroadcastChannel`) with an Express proxy (`server.ts`) keeping your `GEMINI_API_KEY` and upstream model calls strictly on the server.

### 1. Prerequisite Installations
Ensure you have [Node.js](https://nodejs.org/) (version 22 or above) installed in your terminal environment.

### 2. Standard Workspace Setup
Install project dependencies:
```bash
npm install
```

### 3. Environment Allocation
Prepare an environment file to hold your Google Gemini API key (see `.env.example` for optional flags such as `ALLOW_LOCALHOST_MCP` or `ENABLE_HMR`):
```bash
cp .env.example .env
```
Inside `.env`, specify your key:
```env
# Google Developer Keys
GEMINI_API_KEY=your_secured_gemini_api_key_here
```

### 4. Running the Dev Instance
Start the Express + Vite server (`tsx server.ts`) on port 3000:
```bash
npm run dev
```
Navigate to `http://localhost:3000` to interact with the workspace. Run production builds via `npm run build` and start production serving via `npm start`.

---

## Core Workspace Workflows

The workspace is divided into a tri-pane layout designed for high-density AI engineering:

* **Interactive Slash Commands:** Type `/` commands directly in the composer (`ChatComposer.tsx`):
  * `/help` — Displays quick guide shortcuts and available commands.
  * `/clear` (`/new`, `/reset`) — Starts a fresh, blank chat session without overwriting saved history.
  * `/temporary` (hidden `/temp` alias) — Starts a transient unsaved temporary chat.
  * `/compact` (`/condense`, `/distill`) — Compacts intermediate conversation turns into a `<compacted_context>` memory checkpoint.
  * `/browse <url_or_query>` — Opens the Web Reader & Search console (`WebBrowserPanel.tsx`).
  * `/benchmark` — Opens the side-by-side latency/TPS Benchmarking Lab (`BenchmarkLabView.tsx`).
  * `/summarize` (`/draft`) — Generates a structured Markdown synthesis in the active Document Draft.
  * `/diff`, `/trace`, `/loop`, `/git`, `/project`, `/tree`, `/knowledge`, `/map`, `/math` — Fast-paths directly into diff review, OpenInference trace waterfalls, self-healing execution, In-Browser Git VCS, isolated projects, conversation branching, Knowledge Hub, 2D semantic mapping, and the inline MathLive/SymPy equation composer.
* **Semantic Relational Maps:** Interactive 2D force-directed D3 visualizer (`SemanticMap.tsx`) connecting isolated Projects, Folders, Chat Sessions, and Knowledge Hub notes.
* **Document & Canvas Workstations:** Split editor (`DocBuilder.tsx`) supporting Markdown, LaTeX (KaTeX + standalone `.zip` export), HTML/JSX/SVG/Mermaid live sandboxes (`ArtifactRenderer.tsx`), Yjs CRDT synchronization (`yjsDraft.ts`), revision diffing, and In-Browser Git (`gitEngine.ts`).
* **API Add-ons & MCP Tools:** Connect external HTTP API add-ons and Model Context Protocol (MCP) servers via SSE, WebSocket, or host `stdio` JSON-RPC 2.0 subprocess transports (`/api/mcp/connect`, `/api/mcp/tools`, `/api/mcp/call`, `/api/mcp/disconnect`). State-changing and external calls are guarded by the interactive HITL approval modal (`McpPermissionDialog.tsx`) and server-side network/command validation (`src/lib/serverSecurity.ts`).

---

## Integration & Technology Stack

* **Backend Gateway (`server.ts`):** Express 4 + `@google/genai` SDK streaming SSE (`/api/chat/stream`), single-shot `/api/generate`, WebSocket `/api/live`, ephemeral WebSocket `/api/sync` CRDT presence relay (with 30s ping/pong heartbeat), precompressed `.br`/`.gz` production asset serving, and the hardened MCP proxy gateway.
* **Rich Text & Math:** Block-memoized `FastMarkdownView.tsx` for streaming turns, lazy TipTap editor (`MarkdownBlockEditor.tsx`) for rich document editing, and lazy MathLive + Pyodide SymPy inline evaluation (`EquationEditor.tsx`).
* **Local-First Persistence & Vector RAG:** Asynchronous `IndexedDB` (`uaw-db` v5 via `idb` in `src/lib/db.ts`) with singleton `BroadcastChannel('uaw-sync')`, `y-indexeddb` CRDT persistence, eviction immunity checks (`navigator.storage.persist()` in `storageManager.ts`), and 128D neural/hash WebGPU + CPU SIMD vector search (`vectorRAG.ts`).
* **Interactive Mapping & Charts:** D3 force-directed graph (`SemanticMap.tsx`) and inline SVG TTFT/TPS comparison bars (`BenchmarkLabView.tsx`).

---

## Repository Navigation Tree

```text
lm-workspace/
├── agent/                          # Agent governance, ledgers, skills, and architecture docs
│   ├── README.md                   # Governance entry map
│   ├── USER_DECISION_PROTOCOL.md   # Formatting contract for user decision prompts
│   ├── tasks.md                    # Binary task backlog ([ ] / [x])
│   ├── completed_tasks.md          # Immutable completion receipts
│   ├── docs/                       # Architecture, MCP, RAG, sync, roadmap & perf docs
│   ├── handoffs/                   # Session crystallization & handoff dossiers
│   └── skills/                     # Executable agent workflow definitions (*.skill.md)
├── src/                            # Frontend & shared application source
│   ├── constants/                  # Model catalog, presets, normalized settings & greetings
│   ├── hooks/                      # Extracted domain hooks (CRUD, shell, persistence, stream, slash)
│   ├── components/                 # Workspace shells, workstations, dialogs & visualizers
│   │   ├── ui/                     # Accessible shadcn/ui & Base UI primitives
│   │   ├── DocBuilder.tsx          # Collaborative Canvas/Artifact/Document workstation
│   │   ├── SemanticMap.tsx         # D3 force-directed workspace topology map
│   │   ├── WebBrowserPanel.tsx     # Safe URL reader & DuckDuckGo search panel
│   │   └── WebContainerPanel.tsx   # Interactive xterm + wasmsh POSIX & WebContainer shell
│   ├── lib/                        # Framework-agnostic utilities, DB, security, RAG & sandboxes
│   │   ├── db.ts                   # IndexedDB (uaw-db v5) schema & BroadcastChannel sync
│   │   ├── serverSecurity.ts       # URL/IP SSRF filter, stdio allowlist, & sync frame sanitizer
│   │   ├── vectorRAG.ts            # WebGPU/CPU 128D neural & hash vector indexing
│   │   ├── yjsDraft.ts             # Yjs CRDT persistence & /api/sync WS sync client
│   │   ├── toolExecutor.ts         # Agent tool dispatch, self-healing & MCP execution
│   │   ├── pythonRunner.ts         # Pyodide WASM Web Worker w/ heap/run guardrails
│   │   └── wasmShell.ts            # Virtual POSIX shell engine (wasmsh)
│   ├── services/                   # Client backend adapters
│   │   └── geminiService.ts        # Abortable SSE/REST gateway client for /api/chat/stream
│   ├── App.tsx                     # Top-level workspace layout & hook orchestrator
│   ├── index.css                   # Tailwind CSS v4 styles & theme tokens
│   └── main.tsx                    # Client DOM entry bootstrap
├── scripts/                        # Diagnostic and model inspection helpers
│   ├── debug/                      # Model listing utilities
│   └── test/                       # SDK connectivity & thinking tests
├── tests/                          # Automated verification fabric
│   ├── README.md                   # Tiered testing contract
│   ├── visual_inspect.mjs          # Tier 0 static HTML/pattern validator
│   ├── unit/                       # Offline Vitest unit & regression suites
│   └── e2e/                        # Playwright Tier 3 smoke suite (smoke.spec.mjs)
├── server.ts                       # Express 4 + @google/genai + MCP + WS backend (port 3000)
├── components.json                 # shadcn/ui component configuration
├── index.html                      # Application HTML entry point
├── metadata.json                   # AI Studio applet manifest
├── package.json                    # Dependencies, Vitest, lint, build & start scripts
├── playwright.config.mjs           # Playwright Tier 3 browser test configuration
├── vite.config.ts                  # Vite bundler, manual chunks & Workbox PWA config
└── README.md                       # Repository guide (this file)
```

---

## Security and Sandbox Environments

1. **Server-Side Key & Input Protection:** `GEMINI_API_KEY` never leaves `server.ts`. Backend MCP routes enforce SSRF protections (`validateMcpHttpUrl` blocking cloud metadata and private/loopback ranges by default, `redirect: "manual"`), strict `stdio` command/flag/env/cwd allowlists (`sanitizeStdioMcpSpec`), scoped request payload limits, and WebSocket `maxPayload` + heartbeat + payload validation (`sanitizeSyncRelayFrame`).
2. **Client-Side Execution Isolation:** Untrusted Python compiles inside an off-thread Pyodide WebAssembly Web Worker (`pythonRunner.ts`) with a 25-run / 512 MB heap auto-recycle and 60s timeout watchdog. Node/POSIX sandboxes run in `wasmShell.ts` / WebContainers without host OS shell access.
3. **HTML/Math/Iframe Safety:** Executable `html`/`svg` artifact previews run inside opaque-origin `sandbox="allow-scripts"` iframes (`codeBlockActions.ts`, `ArtifactRenderer.tsx`); Pyodide and Mermaid embeds escape injected tags, drag ghosts and KaTeX error fallbacks avoid raw HTML interpolation, and document printing uses a hidden same-window iframe (`printFrame.ts`) with zero `window.open()` / `alert()` / `window.prompt()` calls.
4. **URL Scheme & Proxy Guardrails:** `toolExecutor.ts`, `mcpClient.ts`, and `WebBrowserPanel.tsx` validate outbound HTTP(S)/WS(S) targets before navigation, scraping, or DuckDuckGo proxy extraction.

---

## Contributing & System Rules

Review `/AGENTS.md` and `/agent/tasks.md` before modifying schemas, security boundaries, or core architecture. Verify every change against all automated checks in `/tests/README.md`.

