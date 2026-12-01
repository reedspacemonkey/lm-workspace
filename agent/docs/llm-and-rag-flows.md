# LLM Orchestration & RAG Context Pipelines

This guide details the LLM integrations, dynamic prompt assembly logic, structured web extraction flows, and context ingestion pathways inside the Universal AI Workspace (UAW).

## Gemini API Gateway Integration (`src/services/geminiService.ts` & `server.ts`)
UAW communicates through its Express backend proxy (`server.ts`) using Google's official `@google/genai` TypeScript SDK so API keys stay strictly server-side. Client streams support cooperative `AbortSignal` cancellation propagated down to `res.on("close")` and upstream SDK `abortSignal`.

### Supported Models Catalog
1. **Gemini 4 Hydrogen (`gemini-flash-latest` -> `gemini-4-hydrogen`)**: Primary default workspace model. Optimized for speed, reliability, multi-modal comprehension, and dynamic thinking reasoning.
2. **Gemini 4 Argon (`gemini-pro-latest` -> `gemini-4-argon`)**: Flagship intelligence tier. 2M token context window, deep reasoning, and complex architectural code generation.
3. **Gemini 3.1 Flash Lite (`gemini-flash-lite-latest` -> `gemini-3.1-flash-lite`)**: High-throughput, ultra-low latency tier with minimal/low/medium/high thinking support and automatic quota fallback escalation.
4. **Gemini 4 Carbon (`gemini-4-carbon`)** & **Open Gemma (`gemma-4-31b-it`, `gemma-4-26b-a4b-it`, `gemma-3n`, `gemma-2-*`)**.
5. **Configured Live Backends Only (`PROVIDERS` in `src/constants/models.ts`)**:
   - **Google Gemini (`google`)**: Server-proxied via `server.ts` using `@google/genai`.
   - **Llama.cpp (Local) (`llamacpp`, `llamacpp-local`)**: Direct local OpenAI-compatible `/v1/chat/completions` streaming endpoint.
   - Unconfigured external provider stubs (OpenAI, Anthropic, DeepSeek, Hugging Face) have been removed from the model catalog and client service; legacy/unconfigured model IDs fail explicitly rather than emitting simulated text.

### Thinking Model Architecture
Thinking is handled intrinsically as a core model configuration rather than an artificial add-on capability:
- Configured via `params.thinking` (`"none"` | `"fast"` | `"low"` | `"medium"` | `"high"`), constrained per model via `getSupportedThinkingLevels` / `normalizeThinkingForModel` (`src/constants/models.ts`).
- Automatically mapped by `resolveThinkingLevelName` (`src/lib/serverSecurity.ts`) into `@google/genai` `thinkingConfig: { thinkingLevel }`.
- UI dynamically restricts options to model-supported levels when switching endpoints.

## Dynamic Context Accumulation & Prompt Assembly
Before making a call to `/api/generate` or beginning a streaming `/api/chat/stream` turn, UAW parses the active thread state to construct a structured context packet.

```
       [ Read Active History Messages ]
                     │
                     ▼
      [ Filter out Divergent Fork Lines ]
                     │
                     ▼
    [ Detect "@" Subject Mention Syntax ] ──► Extract matched Knowledge Item content
                     │
                     ▼
   [ Compile Active System Preset & 9 Toggles ]
                     │
                     ▼
 [ Inject Context: System + Mentions + File Attachments + Core History ]
                     │
                     ▼
           [ Proxy via server.ts ]
```

### Prompt Construction Formula (`src/lib/promptContext.ts`)
1. **Token Budget Pruner (`pruneHistoryToTokenBudget`)**: Filters out older ephemeral `isBtw` turns (preserving only an active trailing `isBtw` turn if present) and compacts conversations exceeding `300,000` characters (`DEFAULT_MAX_CONTEXT_CHARS`) by preserving Turn 0, keeping the newest intermediate turns within budget, and inserting a synthetic context notice.
2. **9-Element Granular System Instruction Gating (`SettingsSystemPromptSection.tsx`)**: Independently toggles Base Instruction, Steering Prompt (`Response style`), Workspace Docs, Agentic Directive, Knowledge Mentions, Draft Context, Project Context, Session Mentions, and Semantic RAG before injecting them into `assemblePromptContext` and `calculateDetailedContextBudget`.
3. **Structured XML Mention & Vector RAG Injection (`assemblePromptContext`)**: Resolves explicit `@subject` Knowledge Hub mentions, `@draft` / `@document`, `@project`, and `@session:"Title"` references alongside deduplicated 128D `Float32Array` `vectorIndex.search(...)` semantic matches (`uaw-db` v5 with WebGPU WGSL batch scoring / neural & hash128 engines, `topK: 3`, `minScore: 0.38`) inside isolated XML delimiter boundaries:
   ```xml
   <retrieved_knowledge_base>
     <knowledge_artifact subject="react-hooks-ref">...</knowledge_artifact>
   </retrieved_knowledge_base>
   <semantically_retrieved_rag_context>
     <vector_match source="Design Spec" similarity="84%">...</vector_match>
   </semantically_retrieved_rag_context>
   ```
4. **File Attachments Integration**: Attached images are compiled into base64 visual objects; text blobs (CSV, MD, PY) are encoded UTF-8 safely (`src/lib/workspaceArchive.ts`), editable via `PlainTextAttachmentDialog.tsx`, and streamed via `streamChat`.

## Thinking & Reasoning Parsing Mechanism
For reasoning-capable models, UAW captures intermediate thought logs dynamically:
* When streaming content returns, logic sequences enclosed within `<think>` tags or structured thought deltas are separated in real time.
* Routing keeps thinking logs in the collapsible reasoning tray inside `MessageBubble` while the assistant's final response renders through block-memoized `FastMarkdownView` (with on-demand KaTeX math and deferred `rehype-highlight` syntax highlighting loaded strictly for closed code fences).

## Web Scraping, Search, & CORS Proxy Architecture (`WebBrowserPanel.tsx` & `toolExecutor.ts`)
To enrich the local Knowledge Hub, the Unified Web Reader employs a schema-validated retrieval engine:
1. **URL & SSRF Safety Validation**: `WebBrowserPanel.tsx` enforces `isSafeHttpUrl` across bookmarks, navigation, scraping, and DuckDuckGo `uddg` redirects; `toolExecutor.ts` (`read_url_content`) enforces `validateMcpHttpUrl(..., { allowLocalhost: false })` plus a 15-second abort timeout before fetching.
2. **Address Input Matching**: Detects valid HTTP(S) URLs; otherwise targets the DuckDuckGo HTML Index: `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`.
3. **CORS Bypassing Proxy Fallback**: First attempts direct fetch; falls back to AllOrigins proxy (`https://api.allorigins.win/get?url=...`).
4. **HTML Sanitization & Text Extraction**: Uses `DOMParser` to parse markup safely, stripping `<script>`, `<style>`, `<nav>`, `<header>`, `<footer>`.
5. **Knowledge Import Integration**: "Scrape to Chat Context" registers a clean markdown reference as `@scrape-slug`.
