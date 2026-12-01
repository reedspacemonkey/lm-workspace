# High-Performance Rendering & In-Browser Vector Storage
**Technical Architecture for 60 FPS Token Streaming and Persistent Float32Array RAG**
*Status: Approved Engineering Specification | Version: 1.0.0*

---

## 1. The $O(n^2)$ Streaming Re-Parsing Bottleneck

### 1.1 Problem Statement
When rendering real-time streaming tokens from an LLM in a React application, naive state updates cause severe performance degradation:

```
Token Arrives ──► setState(prev => prev + chunk) ──► Re-parse ENTIRE Markdown AST ──► Highlight ALL Code ──► Full vDOM Diff
```

For a 2,500-word response streaming at 70 tokens/second:
- If state updates occur on every incoming SSE chunk, the markdown parser (remark/rehype) processes the entire document ~70 times per second.
- Cumulative characters parsed: $\sum_{i=1}^{N} i = O(N^2)$.
- By token 1,500, parsing takes 25–40ms per chunk, exceeding the browser's 16.6ms frame budget and causing severe UI freeze and dropped frames.

---

### 1.2 The Production Solution Architecture

To achieve continuous 60 FPS streaming, LM Workspace employs a multi-tiered rendering pipeline:

```
                     [ Incoming Raw SSE Chunks (70/sec) ]
                                      │
                                      ▼
                      [ StreamTokenBuffer (Memory) ]
                                      │
                         RequestAnimationFrame (16.6ms)
                                      ▼
                      [ Flushed State Update (Max 60/sec) ]
                                      │
                    ┌─────────────────┴─────────────────┐
                    ▼                                   ▼
          [ Settled Blocks (Frozen) ]          [ Active Tail (Mutating) ]
          • Paragraphs with closing \n\n       • In-flight sentence
          • Closed code fences (```)           • Unfinished table row
          • Cached via React.memo              • Lightweight fast text
          • Never re-parsed                    • Defer syntax highlighting
```

#### Key Rules:
1. **AnimationFrame Throttling:** Incoming SSE chunks are pushed to an in-memory string buffer. A single `requestAnimationFrame` loop drains the buffer and triggers a React state update at most once every 16.6ms.
2. **Block-Level Boundary Freezing:** Double-newlines (`\n\n`) define structural block boundaries. When a block is followed by a subsequent block, its status transitions to `isSettled: true`. Its AST and rendered DOM nodes are permanently cached via `React.memo`.
3. **Syntax Highlighting Isolation:** Syntax highlighters (Prism/Highlight.js) are heavy CPU consumers. In-flight unclosed code blocks are rendered as raw monospaced text. Full highlighting is triggered *only* once the closing backticks (`` ``` ``) arrive.

---

## 2. In-Browser Vector Database & Persistent Float32Array Engine

### 2.1 Why `Float32Array` Outperforms Standard JavaScript Arrays
In modern V8 engines:
- Standard JS arrays (`number[]`) store 64-bit IEEE 754 double-precision floats. They live in the garbage-collected JavaScript heap, require boxing/unboxing, and incur memory fragmentation.
- `Float32Array` allocates a contiguous, unboxed 32-bit block of memory in the typed array heap. Memory consumption is **reduced by 50–75%**, and linear algebraic operations (dot product, norm) execute up to **8x faster** due to SIMD auto-vectorization.

---

### 2.2 Mathematical Specifications

#### 1. L2 Unit-Sphere Normalization
Given a raw semantic projection vector $\mathbf{v} \in \mathbb{R}^d$:
$$\|\mathbf{v}\|_2 = \sqrt{\sum_{i=1}^{d} v_i^2}$$
$$\mathbf{\hat{v}} = \frac{\mathbf{v}}{\|\mathbf{v}\|_2}$$

#### 2. Cosine Similarity as a Pure Dot Product
When all stored vectors and query vectors are normalized to unit length ($\|\mathbf{\hat{a}}\| = \|\mathbf{\hat{b}}\| = 1$):
$$\text{CosineSimilarity}(\mathbf{a}, \mathbf{b}) = \frac{\mathbf{a} \cdot \mathbf{b}}{\|\mathbf{a}\| \|\mathbf{b}\|} = \mathbf{\hat{a}} \cdot \mathbf{\hat{b}} = \sum_{i=1}^{d} \hat{a}_i \hat{b}_i$$
This eliminates all runtime `Math.sqrt` and division calculations during search loops, reducing the similarity check to $d$ multiply-accumulate operations.

#### 3. Optimized Dot Product Loop (V8 Unrolled)
```typescript
export function dotProduct128(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  // Loop unrolled by 4 for modern CPU pipelining
  for (let i = 0; i < 128; i += 4) {
    sum += a[i] * b[i] +
           a[i + 1] * b[i + 1] +
           a[i + 2] * b[i + 2] +
           a[i + 3] * b[i + 3];
  }
  return sum;
}
```

---

### 2.3 IndexedDB Persistence Architecture (`uaw-db` v5)

#### The Bulk-Hydration Rule (Implemented in `src/lib/vectorRAG.ts` & `src/lib/db.ts`):
- **Anti-Pattern:** Querying vector records individually using IndexedDB cursors inside the search loop causes massive asynchronous promise overhead.
- **Implemented Pattern:** 
  1. On cold boot, perform a single `db.getAll('vector_chunks')` inside an asynchronous transaction (`uaw-db` v5 with `vector_meta` engine tracking).
  2. Populate an in-memory `Float32Array` vector list in RAM and evaluate similarity via either GPU-accelerated WGSL WebGPU batch scoring (for compatible adapters / large corpora) or 4x loop-unrolled CPU dot product (`dotProductFloat32`).
  3. Supports configurable `neural` or `hash128` 128D projection engines, with similarity searches typically executing in **< 3 milliseconds**.
  4. Incremental mutations (`saveKnowledge`, `deleteKnowledge`, chat updates) persist to IndexedDB `vector_chunks` + `vector_meta` and patch RAM concurrently.

```typescript
// Live Vector Store Schema in src/lib/db.ts (uaw-db v5)
export interface StoredVectorChunk {
  id: string;             // e.g. "kh-{itemId}-chunk-{idx}"
  sourceId: string;       // Foreign key to KnowledgeItem or ChatSession
  sourceTitle: string;
  sourceType: "knowledge" | "session" | "doc";
  text: string;
  vector: Float32Array | number[];
  timestamp: number;
  tags?: string[];
  embeddingModel?: "neural" | "hash128";
  dimension?: number;
}
```

### 2.4 Implementation Status (Updated through P25)
- [x] **Block-Memoized Markdown Renderer & Deferred Syntax Highlighting (`src/components/FastMarkdownView.tsx`)**: Splits streamed/read-only markdown at fence-aware `\n\n` boundaries so settled blocks are memoized (`React.memo`) and never re-parsed on new tokens; defers both `katex` (`math-vendor`) and `rehype-highlight` (`syntax-vendor`) cleanly via cached dynamic `import()` until settled math or closed code fences appear.
- [x] **60 FPS Streaming RAF Buffer, AbortSignal Cancellation, Isolated Timer & Precompressed Static Serving**: SSE chunk updates (`src/hooks/useChatStream.ts`, `src/lib/chatStreamRunner.ts`) are RAF-batched and propagate `AbortController.signal` to `server.ts` (`res.on("close")` -> SDK `abortSignal`); active elapsed timing is isolated in `src/components/GenerationTimer.tsx`; `.msg-settled-visibility` skips offscreen layout/paint via `content-visibility: auto`; `server.ts` negotiates `.br` / `.gz` static assets in production.
- [x] **Float32Array + IndexedDB v5 (`vector_chunks` + `vector_meta`) + WebGPU Neural Engine**: Implemented in `src/lib/vectorRAG.ts` and `src/lib/db.ts`, using debounced background updates, `computeKnowledgeSignature`/`computeSessionSignature` caches to skip redundant IndexedDB writes, WGSL WebGPU batch scoring with CPU fallback, and `typeof indexedDB !== "undefined"` guards.
