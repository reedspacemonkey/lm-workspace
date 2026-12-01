# Cross-Repository Handoff Prompt: `ai-resources` <-> `LM Workspace` Convergence Dossier

Read your entire repository (`ai-resources`) and save a comprehensive, grounded technical handoff report to a new file at **`output.md`** in the root of your workspace. Do not truncate arrays, schemas, or verification details — `LM Workspace` will ingest `output.md` to design a clean, non-destructive integration between both systems.

---

## Context: What `LM Workspace` (Partner Repository) Currently Has

`LM Workspace` is a local-first AI engineering workbench running **Express 4 (`server.ts`) + React 18 + Vite 6 + Tailwind CSS v4** on port `3000`:

1. **LLM Gateway & Multi-Model Streaming (`server.ts`, `src/services/geminiService.ts`)**:
   - Server-side `@google/genai` SDK proxy (`/api/chat/stream` SSE, `/api/generate`, `/api/live` WebSocket bridge) with retry/backoff, clean abort on disconnect, and fallback cascade (`gemini-flash-latest` -> `gemini-3.1-flash-lite`), keeping `GEMINI_API_KEY` off the client.
   - Multi-provider model catalog (`src/constants/models.ts`: Gemini, OpenAI, Anthropic, DeepSeek, Hugging Face/Gemma, and local Llama.cpp / Ollama / LM Studio `/v1/models` endpoints) with context-window specs, capabilities, and thinking-level controls.
2. **Offline-First Storage & Semantic Vector RAG (`src/lib/db.ts`, `src/lib/vectorRAG.ts`, `src/lib/yjsDraft.ts`)**:
   - IndexedDB (`uaw-db` v4) stores: `sessions` (with `messages[]`, `params`, `forkOrigin`, `projectId`, `folderId`, `tags`), `folders`, `knowledge` (with `@subject` mentions), `profiles`, `projects`, and `vector_chunks` (128D `Float32Array` dense + BM25 hybrid retrieval).
   - Cross-tab sync via singleton `BroadcastChannel('uaw-sync')` plus per-document Yjs CRDTs (`y-indexeddb` + `/api/sync` WebSocket room presence/CRDT frames).
   - Portable `.uaw-project.json` project import/export bundles (`src/lib/workspaceArchive.ts`) and XML-delimited prompt grounding (`src/lib/promptContext.ts`).
3. **Interactive Benchmarking, Evaluation & Agentic Tooling**:
   - **Benchmarking Lab (`BenchmarkLabView.tsx`, `RightPanelBenchmarking.tsx`)**: Multi-competitor parallel prompt execution, TTFT / total latency / TPS tracking, Beam multi-model consensus synthesis, SVG comparison bars, and CSV export.
   - **Knowledge & Visualizers**: D3 2D force-directed `SemanticMap`, `TokenizerVisualizer` (BPE token breakdown + GBNF validator + KV cache visualizer), `AgentTraceInspector` (OpenInference-style span waterfall + JSON/Markdown export), `DiffReviewModal`, `OpenSourceInterfacesModal`, and `ModelHubDialog`.
   - **Sandboxes & MCP**: Pyodide WASM Python Web Worker (`pythonRunner.ts`, 25-run/512 MB recycle), WebContainer Node/jsh virtual filesystem (`webcontainer.ts`), `DocBuilder` (Markdown/LaTeX/HTML/Slides + `InBrowserGit`), and MCP HTTP/SSE gateway (`/api/mcp/connect`, `/api/mcp/tools`, `/api/mcp/call`) gated by `McpPermissionDialog`.
4. **Key Non-Negotiable Constraints on `LM Workspace`**:
   - Port `3000`, zero `window.open()`/`alert()`/`window.prompt()`, zero API keys in browser bundles, `AGENTS.md` strict binary task ledger, and pure framework-agnostic domain helpers in `src/lib/` covered by offline Vitest unit tests (`npm test`).

---

## Your Assignment in `ai-resources`

Inspect every relevant file in your workspace (only report directly observed file paths, symbols, schemas, counts, and test outputs — never fabricate URLs, arXiv IDs, star counts, or unverified numbers) and write your findings to **`output.md`** covering the 6 sections below:

### 1. Repository & Knowledge-Base Inventory
- List the exact files, directories, and line counts/sizes for:
  - LLM databases, model/paper/eval registries (`resources.csv`, `top-30.md`, `highlights.md`, JSON/SQLite/DuckDB/YAML artifacts, `deep-dives/`, compiled wiki files).
  - Interactive visualization / map files (`open-resource-map.html`, TUI `resource_tui.py`, search/filter scripts).
  - Python tooling (`code/`, `deep-dives/code/`, `verification-data/`, local agent runtime, eval harness, post-training toolkit, LLM wiki compiler).
  - Any container/supervisor shims (`package.json`, `metadata.json`, `server.js`).

### 2. Exact Data Schemas & Contracts (Zero Truncation)
- Provide the complete schemas (CSV headers, SQL/DuckDB DDL, Python dataclasses/Pydantic models, JSON structures) for:
  - Resources / models / papers / benchmarks / evals / stats records.
  - License taxonomy markers (`🟢`, `⚪`, `🟡`, `🔵`, `❔`) and exact meaning / assertion rules.
  - Eval benchmark result payloads, wiki/graph node & edge schemas, and citation/arXiv verification row conventions.
  - Include 2–3 representative sanitized sample records copied verbatim from your files so `LM Workspace` can write exact TypeScript interfaces and zod/runtime parsers.

### 3. Interactive Map, Chat, Search & Eval Mechanics
- Document how `open-resource-map.html`, `resource_tui.py`, chat/search pipelines, eval harness, and wiki compiler work today:
  - How full-text / faceted search, tag filtering, sorting, stats aggregation, and benchmark comparisons are computed.
  - Any existing DOM IDs, URL hash/query params, `postMessage` or `localStorage` keys, or HTTP endpoints (`server.js`) that must stay backwards-compatible.
  - Constraints around keeping `open-resource-map.html` standalone (zero external `<script src>`) vs. serving or projecting data into `LM Workspace`.

### 4. Non-Negotiable Invariants & Verification Gates
- List every constraint from your `AGENTS.md`, `verification-data/mdverify.py`, `deep-dives/code/agent_runner.py`, and test suite (`pytest`, etc.):
  - Exact verification commands, what they assert, and which checks require an external Python environment.
  - File/format invariants that a TypeScript/React bridge must **never** violate during or after convergence.

### 5. Concrete Convergence & Merge Architecture Proposals
Recommend concrete integration options and data flows between `ai-resources` and `LM Workspace`, specifically evaluating:
- **Build/Pipeline Bridge**: How `ai-resources` compiles or exports typed JSON/NDJSON indexes (catalog, papers, benchmarks, evals, citation graph, compiled wiki pages) consumable by `LM Workspace` without altering `open-resource-map.html` or Python modules.
- **UI & Feature Mapping**:
  - Mapping `ai-resources` search/filter/chat over papers, evals, benchmarks, and stats into `LM Workspace` surfaces (e.g., `Vector RAG` / `KnowledgeHubDialog`, `BenchmarkLabView`, `ModelHubDialog`, `SemanticMap`, slash commands like `/eval` or `/resources`, or a dedicated Explorer view).
  - Connecting `LM Workspace`'s `@google/genai` server proxy, Benchmark Matrix, and Pyodide/MCP tools with `ai-resources`'s local agent runtime, eval harness, and wiki compiler.
- **State & Sync Strategy**: How static/verified canonical data from `ai-resources` cleanly separates from mutable user workspace state (`uaw-db` IndexedDB).

### 6. Open Architectural Decisions
Formulate any ambiguous convergence choices for the user using our shared decision format:
- Number each question (`1.`, `2.`, ...), letter each option (`a)`, `b)`, `c)`), mark exactly one `(suggested)` option per question, and place standalone observations under a final `Other considerations:` section with plain `-` bullets.

---

**Save the complete report to `output.md` in your workspace root, and confirm the saved path in your final reply.**
