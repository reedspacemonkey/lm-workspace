# Universal AI Workspace (UAW) Roadmap & Reference Archive

## Expanded Feature Roadmap: The Universal AI Workspace Initiative

The goal is to evolve this application from an AI chat UI into a unified intelligence workspace possessing comprehensive document creation, compilation, and autonomous execution capabilities.

### Phase 2: Document & IDE Parity (Completed)
1. **Rich Text Block Editor (Notability/Notion Style)** (Completed)
   - Transitioned the core Markdown renderer to a block-based WYSIWYG editor framework (Tiptap) permitting inline styling, highlights, colors, image/youtube embeds, tables, and draggable artifact blocks.
2. **Infinite Version History & Rollback UI** (Completed)
   - Deep Git-style logging of document state over time with visual diff comparisons using `react-diff-viewer-continued` accessible from the version tree.
3. **Real-Time Collaborative Presence** (Cross-tab via BroadcastChannel completed; WebSocket multi-user planned).

### Phase 3: Autonomous Execution & Full-Stack Gateway (Completed)
1. **Auto-Refactoring Agent** (Completed)
   - Background agent that reads the user's active session and consolidates or refactors the text into a polished "Final Document" without destroying the chat interface. Supports toast notifications and automated draft generation.
2. **Local API Endpoint Routing / Filesystem Sandboxing** (Completed)
   - Allows the LLM to write code against a sandboxed filesystem utilizing WebContainers and execute commands in-browser.
3. **Full-Stack Server-Side Gemini & Live API Gateway** (Completed)
   - Node.js Express server on port 3000 handling all `@google/genai` calls via `process.env.GEMINI_API_KEY`.
   - Streaming SSE endpoint `/api/chat/stream`, one-shot generation `/api/generate`, and low-latency WebSocket Live API bridge `/api/live`.
   - Client bundle completely freed from `@google/genai` dependencies with zero client-side key leakage.

### Phase 4: Model-Enabled Document & LaTeX Workstation (Completed)
1. **Integrated Document Builder & Side-by-Side Compilation** (Completed)
   - Split-view workstation for Markdown, LaTeX, HTML/JSX, and presentation Slides with real-time KaTeX rendering.
2. **Document Version Checkpoints & Interactive Rollback** (Completed)
   - Local checkpoint snapshots with timestamps, character metrics, single-click restoration, and side-by-side diff comparisons via `react-diff-viewer-continued`.
3. **Advanced Compilation & LaTeX Project Packaging** (Completed)
   - Compile-ready standalone LaTeX project export (`.zip`) containing `main.tex`, `references.bib`, `README.md`, and `compile.sh`.
   - Publication-grade system PDF printing with `@page { size: A4 portrait; margin: 18mm 16mm; }` specifications and KaTeX font vector fidelity.

### Phase 5: High-Performance Intelligence & Multi-Modal Sandboxes (Completed)
1. **Dynamic "Promptions" Parameter Synthesis** (Completed)
   - Context-aware intent classifier (`promptDomain`) dynamically steering parameters (Code Rigor, Proof Depth, Creative Divergence, Analytical Breakdown).
   - Composer toggle with active steering dot indicator, live directive preview badge, and single-click reset.
2. **Pyodide WASM Web Worker Isolation** (Completed)
   - Decoupled client-side Python execution from main React UI thread into an asynchronous Web Worker via Blob URL.
   - 60-second watchdog timer with worker reboot, async non-blocking stdout/stderr streaming, and instantaneous termination linked to Stop button.
3. **WebContainer Multi-Tab Terminal & Sandbox Hardening** (Completed)
   - Tabbed interactive terminal sessions (jsh, Node REPL, custom scripts) preserving distinct terminal scroll buffers and state.
   - Process control bar with SIGINT (Ctrl+C), screen clear (Ctrl+L), tab restart, command runner bar with history (Up/Down), log export (clipboard/download), and interactive virtual REPL fallback.
4. **Knowledge Hub Vector RAG Indexing & Hybrid Cosine Retrieval** (Completed)
   - In-browser L2-normalized 128D dense vector embeddings, sublinear TF-IDF + BM25 keyword overlap, passage chunking.
   - Background semantic retrieval injected directly into model context (`### SEMANTICALLY RETRIEVED CONTEXT (VECTOR RAG) ###`).
   - Knowledge Hub search UI featuring Vector RAG mode with similarity percentage badges, highlight quotes, and reindex controls.

### Phase 6: UI/UX & Advanced Session Management (Completed)
1. **Settings Auto-Capture Toggle** (Completed)
   - Configurable preference in `SettingsDialog` to automatically synthesize and save high-value model code/responses into Knowledge Hub.
2. **Isolated Projects Container** (Completed)
   - Project workspace grouping (`uaw-db` v5 `projects` store) with per-project file tree, `.uaw-project.json` packages, and context boundary isolation.
3. **Real-Time Collaborative Presence & Yjs CRDT Drafts** (Completed)
   - BroadcastChannel cross-tab sync + WebSocket `/api/sync` room presence telemetry (`src/lib/collabSync.ts`) and per-document `Y.Doc` (`y-indexeddb` + `/api/sync` `YJS_SYNC_STEP1`/`YJS_SYNC_STEP2`/`YJS_UPDATE` frames in `src/lib/yjsDraft.ts`) isolated in lazy `DocBuilder`.

### Phase 7–25: Performance, Inline MathLive/SymPy, Canvas, `uaw-db` v5 WebGPU RAG, `stdio` MCP & Security Hardening (Completed)
1. **Bundle Modularization, Full Hook Decomposition & PWA Precache Diet (P7–P18)** (Completed)
   - Extracted `FastMarkdownView` (fence-aware memoized blocks, lazy KaTeX, deferred `rehype-highlight`/`syntax-vendor`), `GenerationTimer`, lazy `SettingsDialog`, `BenchmarkLabView`, `WorkspaceWelcomeSurface`, `WorkspaceSidebar`, `WorkspaceHeader`, `ChatComposer`, `WorkspaceScrollTrack`, lazy `RightControlPanel` (+ `RightPanelOutline`/`RightPanelPresets`/`RightPanelBenchmarking`/`RightPanelSafetySection`/`RightPanelLlamaSection`), `WorkspaceOverlays`, `promptContext.ts`, `workspaceArchive.ts`, `toolExecutor.ts`, `slashCommands.ts`, `chatStreamRunner.ts`, `docWorkstation.ts`, `codeBlockActions.ts`, `DocVersionHistoryModal.tsx`, `useWorkspaceCrud.ts`, `useWorkspaceShell.ts`, `useWorkspacePersistence.ts`, `useChatStream.ts`, and `useSlashCommands.ts`.
   - Reduced `src/App.tsx` from `12,014` lines down `< 1,500` lines (`-88.0%`), trimmed PWA Workbox precache (initially excluding legacy reference screenshots, which were removed from disk along with the ignore rule in P48), fixed Rollup manual chunks (`0` warnings), indexed $O(1)$ `MODEL_BY_ID`/`MODELS_BY_PROVIDER` & $O(F+S)$ sidebar trees, and normalized light/dark semantic contrast & `@media (prefers-reduced-motion: reduce)`.
2. **Inline MathLive + SymPy Composer, Chat Artifacts / Canvas & UX Ergonomics (P19–P24.4)** (Completed)
   - Replaced static KaTeX preview with unified inline MathLive `<math-field>` (`EquationEditor.tsx`) featuring zero-gap `<input size={1}>` prose segments, cursor-anchored floating toolbar, and Pyodide SymPy (`simplify`/`solve`/`factor`/`diff`/`integrate`/`eval`) evaluation.
   - Upgraded `DocBuilder.tsx` & `ArtifactRenderer.tsx` into bidirectional live-synced Chat Artifacts / Canvas (`v1`/`v2` diffing), added `PlainTextAttachmentDialog.tsx` (`Find & Replace` + inline insert), 9-element System Instruction gating (`SettingsSystemPromptSection.tsx`), 64-entry greetings (`welcomeGreetings.json`), `Context In/Out` budget clarity, `wasmsh` POSIX + Pyodide terminal overhaul (`wasmShell.ts`, `WebContainerPanel.tsx`), and removed fake visualizers while gating Llama.cpp sampling strictly to `llamacpp`.
3. **Desktop `stdio` MCP, Playwright Config, WebGPU `uaw-db` v5 RAG & P25 Security/Efficiency Hardening** (Completed)
   - Implemented host `stdio` JSON-RPC 2.0 MCP subprocess transport in `server.ts`, `/api/mcp/disconnect`, and `mcp_<id>_<tool>` prefix dispatch (`toolExecutor.ts`).
   - Added Playwright Tier 3 smoke config (`playwright.config.mjs`, `tests/e2e/smoke.spec.mjs`, `"preview"` script in `package.json`).
   - Upgraded IndexedDB to `uaw-db` v5 (`vector_meta` store in `src/lib/db.ts`) with WGSL WebGPU batch scoring + 128D neural/hash projection (`src/lib/vectorRAG.ts`).
   - Added `src/lib/serverSecurity.ts` & hardened `server.ts` + client boundaries: MCP HTTP SSRF + `redirect: "manual"` guards, `stdio` command/env/cwd/buffer confinement, `res.on("close")` + `AbortSignal` stream cancellation, `/api/sync` 30s ping/pong heartbeat & frame sanitization, `/api/live` upstream session cleanup, scoped body limits, precompressed `.br`/`.gz` serving, DOM XSS cleanup (`WorkspaceSidebar.tsx`, `MathPreview.tsx`, `codeBlockActions.ts`), and outbound URL validation (`toolExecutor.ts`, `mcpClient.ts`, `WebBrowserPanel.tsx`).

### Next-Wave Priorities (Active Backlog)
1. **`ai-resources` Knowledge Base, Eval & Map Convergence**: Bridge verified papers, benchmarks, evals, stats, and search/chat workflows from `ai-resources` into LM Workspace once the partner session returns `output.md` (prompted via `/prompt.md`).
2. **Tier 3 Browser Execution**: Run `npx playwright test` in an environment with `@playwright/test` and Chromium browser binaries installed.

## Documentation Reference Links
* **Gemini Models API Docs**: [Overview](https://ai.google.dev/gemini-api/docs/models)
  - [Gemini 3.1 Pro Preview](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-pro-preview)
  - [Gemini 3 Flash Preview](https://ai.google.dev/gemini-api/docs/models/gemini-3-flash-preview)
  - [Gemini 3.1 Flash Lite Preview](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite-preview)
  - [Gemini 2.0 Flash](https://ai.google.dev/gemini-api/docs/models/gemini-2.0-flash)
  - [Gemini 2.0 Flash Lite](https://ai.google.dev/gemini-api/docs/models/gemini-2.0-flash-lite)
* **Gemma Models Docs** (Hugging Face / Google):
  - [Gemma Core Docs](https://ai.google.dev/gemma/docs/core)
  - [Gemma Core Model Card](https://ai.google.dev/gemma/docs/core/model_card_4)
  - [Gemma 3N](https://ai.google.dev/gemma/docs/gemma-3n)
  - [Gemma 3N Model Card](https://ai.google.dev/gemma/docs/gemma-3n/model_card)
  - [Gemma Hugging Face Collection](https://huggingface.co/collections/google/gemma-4)
  - [Google Hugging Face](https://huggingface.co/google)
  - [FunctionGemma](https://ai.google.dev/gemma/docs/functiongemma)
  - [FunctionGemma Model Card](https://ai.google.dev/gemma/docs/functiongemma/model_card)
  - [EmbeddingGemma](https://ai.google.dev/gemma/docs/embeddinggemma)
  - [EmbeddingGemma Model Card](https://ai.google.dev/gemma/docs/embeddinggemma/model_card)
  - [PaliGemma](https://ai.google.dev/gemma/docs/paligemma)
  - [PaliGemma Model Card](https://ai.google.dev/gemma/docs/paligemma/model_card)
  - [ShieldGemma](https://ai.google.dev/gemma/docs/shieldgemma)
  - [ShieldGemma Model Card](https://ai.google.dev/gemma/docs/shieldgemma/model_card)
* **Other Gemini Quick Links**:
  - [Gemini Tools](https://ai.google.dev/gemini-api/docs/tools)
  - [Quickstart](https://ai.google.dev/gemini-api/docs/quickstart)
  - [Structured Output](https://ai.google.dev/gemini-api/docs/structured-output?example=recipe)
  - [Thinking](https://ai.google.dev/gemini-api/docs/thinking)
  - [Live API](https://ai.google.dev/gemini-api/docs/live-api)
  - [Document Processing](https://ai.google.dev/gemini-api/docs/document-processing)
  - [Long Context](https://ai.google.dev/gemini-api/docs/long-context)
  - [Function Calling](https://ai.google.dev/gemini-api/docs/function-calling?example=meeting)

### Open Source LLM Interface UIs & Codebases
See full directory in [agent/docs/open-source-llm-interfaces.md](open-source-llm-interfaces.md).
* [LibreChat](https://github.com/danny-avila/LibreChat) - Full-featured multi-provider AI chat UI with artifacts, plugins, and code execution.
* [Open WebUI](https://github.com/open-webui/open-webui) - Feature-rich self-hosted web UI for Ollama, OpenAI APIs, and benchmarking arena.
* [LobeChat](https://github.com/lobehub/lobe-chat) - Modern conversational workspace with agent marketplace, artifacts, and local-first DB.
* [Big-AGI](https://github.com/enricoros/big-AGI) - Advanced generative AI suite with multi-model branching "Beam" and visual canvas.
* [Chatbot UI](https://github.com/mckaywrigley/chatbot-ui) - Open-source AI chat interface for every model by McKay Wrigley.
* [Jan](https://github.com/janhq/jan) - Local-first, 100% offline desktop alternative to ChatGPT running GGUF/llama.cpp models.
* [Text Generation WebUI (oobabooga)](https://github.com/oobabooga/text-generation-webui) - Gradio interface with deep parameter controls for local LLM inference.
* [NextChat (ChatGPT-Next-Web)](https://github.com/ChatGPTNextWeb/ChatGPT-Next-Web) - Cross-platform lightweight web client for GPT, Claude, and Gemini.
* [BetterChatGPT](https://github.com/ztjhz/BetterChatGPT) - Client-side privacy-first web interface for ChatGPT.
* [AnythingLLM](https://github.com/Mintplex-Labs/anything-llm) - Full-stack RAG application and private workspace interface.
* [SillyTavern](https://github.com/SillyTavern/SillyTavern) - Power-user interface with prompt visualizers and deep sampling controls.
* [FastChat / Chatbot Arena](https://github.com/lm-sys/FastChat) - Evaluation platform and serving backend for LLM benchmarking.

### Cookbooks & Frameworks
* [GitHub Awesome Copilot](https://github.com/github/awesome-copilot)
* [Google Gemini Cookbook](https://github.com/google-gemini/cookbook)
* [OpenAI Cookbook](https://github.com/openai/openai-cookbook)
* [Anthropic Claude Cookbooks](https://github.com/anthropics/claude-cookbooks)
* [Datawhale LLM Cookbook](https://github.com/datawhalechina/llm-cookbook)
* [Meta Llama Cookbook](https://github.com/meta-llama/llama-cookbook)
* [Google Gemma Cookbook](https://github.com/google-gemma/cookbook)
* [Mistral Cookbook](https://github.com/mistralai/cookbook)
