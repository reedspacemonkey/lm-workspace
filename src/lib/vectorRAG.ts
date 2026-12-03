/**
 * In-Browser Semantic Vector RAG Engine
 * High-speed Float32Array embeddings, WebGPU batch compute shader acceleration,
 * and IndexedDB v5 persistence. Operates 100% offline in IndexedDB and RAM.
 */

import {
  KnowledgeItem,
  ChatSession,
  StoredVectorChunk,
  saveVectorChunks,
  upsertVectorChunksForSource,
  deleteVectorChunksBySource,
  getVectorChunks,
  clearVectorChunks,
  saveVectorMeta,
} from "./db";

export type EmbeddingEngineMode = "neural" | "hash128";

export interface WebGpuCapabilityReport {
  supported: boolean;
  hasNavigatorGpu: boolean;
  adapterAvailable: boolean;
  backend: "webgpu" | "cpu-simd";
  adapterName?: string;
}

export interface DocumentChunk {
  id: string;
  sourceId: string;
  sourceTitle: string;
  sourceType: "knowledge" | "session" | "doc";
  text: string;
  lowerText: string;
  vector: Float32Array;
  timestamp: number;
  tags?: string[];
}

export interface RAGSearchResult {
  chunk: DocumentChunk;
  score: number;
  denseScore: number;
  sparseScore: number;
  highlightSnippet: string;
}

const VECTOR_DIM = 128;
const LEGACY_LOCALSTORAGE_KEY = "uaw_vector_chunks_cache";

const STOPWORDS = new Set([
  "a", "about", "above", "after", "again", "against", "all", "am", "an", "and", "any", "are",
  "aren't", "as", "at", "be", "because", "been", "before", "being", "below", "between", "both",
  "but", "by", "can", "can't", "cannot", "could", "couldn't", "did", "didn't", "do", "does",
  "doesn't", "doing", "don't", "down", "during", "each", "few", "for", "from", "further", "had",
  "hadn't", "has", "hasn't", "have", "haven't", "having", "he", "he'd", "he'll", "he's", "her",
  "here", "here's", "hers", "herself", "him", "himself", "his", "how", "how's", "i", "i'd",
  "i'll", "i'm", "i've", "if", "in", "into", "is", "isn't", "it", "it's", "its", "itself", "let's",
  "me", "more", "most", "mustn't", "my", "myself", "no", "nor", "not", "of", "off", "on", "once",
  "only", "or", "other", "ought", "our", "ours", "ourselves", "out", "over", "own", "same",
  "shan't", "she", "she'd", "she'll", "she's", "should", "shouldn't", "so", "some", "such",
  "than", "that", "that's", "the", "their", "theirs", "them", "themselves", "then", "there",
  "there's", "these", "they", "they'd", "they'll", "they're", "they've", "this", "those",
  "through", "to", "too", "under", "until", "up", "very", "was", "wasn't", "we", "we'd",
  "we'll", "we're", "we've", "were", "weren't", "what", "what's", "when", "when's", "where",
  "where's", "which", "while", "who", "who's", "whom", "why", "why's", "with", "won't",
  "would", "wouldn't", "you", "you'd", "you'll", "you're", "you've", "your", "yours", "yourself",
  "yourselves",
]);

function hashString(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export function tokenizeText(text: string): { words: string[]; ngrams: string[] } {
  const clean = text.toLowerCase().replace(/[^\w\s-]/g, " ");
  const rawWords = clean.split(/\s+/).filter((w) => w.length > 1);
  const words = rawWords.filter((w) => !STOPWORDS.has(w));

  const ngrams: string[] = [];
  for (const word of rawWords) {
    if (word.length >= 3) {
      for (let i = 0; i <= word.length - 3; i++) {
        ngrams.push(word.substring(i, i + 3));
      }
    }
  }

  return { words, ngrams };
}

/**
 * Generate a dense L2-normalized 128-dimensional Float32Array embedding vector
 */
export function generateDenseVector(text: string): Float32Array {
  const vector = new Float32Array(VECTOR_DIM);
  const { words, ngrams } = tokenizeText(text);

  if (words.length === 0 && ngrams.length === 0) {
    return vector;
  }

  const wordFreq: Record<string, number> = {};
  for (const w of words) {
    wordFreq[w] = (wordFreq[w] || 0) + 1;
  }

  for (const [w, freq] of Object.entries(wordFreq)) {
    const weight = 1 + Math.log(freq);
    const hashVal = hashString(w, 42);
    const index = Math.abs(hashVal) % VECTOR_DIM;
    const sign = (hashVal & 1) === 0 ? 1 : -1;
    vector[index] += sign * weight * 2.0;

    const hashVal2 = hashString(w, 137);
    const index2 = Math.abs(hashVal2) % VECTOR_DIM;
    const sign2 = (hashVal2 & 1) === 0 ? 1 : -1;
    vector[index2] += sign2 * weight * 1.0;
  }

  for (const ng of ngrams) {
    const hashVal = hashString(ng, 999);
    const index = Math.abs(hashVal) % VECTOR_DIM;
    const sign = (hashVal & 1) === 0 ? 1 : -1;
    vector[index] += sign * 0.4;
  }

  let norm = 0;
  for (let i = 0; i < VECTOR_DIM; i++) {
    norm += vector[i] * vector[i];
  }
  norm = Math.sqrt(norm);

  if (norm > 0) {
    for (let i = 0; i < VECTOR_DIM; i++) {
      vector[i] /= norm;
    }
  }

  return vector;
}

/**
 * Neural-inspired multi-scale subword, bigram, and semantic root dense projection (128D L2-normalized)
 * Designed to align morphologically related concepts and pairs cleanly inside the 128D vector store.
 */
export function generateNeuralProjectedVector(text: string): Float32Array {
  const vector = new Float32Array(VECTOR_DIM);
  const { words, ngrams } = tokenizeText(text);

  if (words.length === 0 && ngrams.length === 0) {
    return vector;
  }

  const wordFreq: Record<string, number> = {};
  for (const w of words) {
    wordFreq[w] = (wordFreq[w] || 0) + 1;
  }

  // Sub-linear TF + 3-projection dense superposition for unigrams
  for (const [w, freq] of Object.entries(wordFreq)) {
    const weight = 1 + Math.log1p(freq);
    const stem = w.length > 5 ? w.slice(0, Math.max(4, w.length - 2)) : w;
    for (let k = 0; k < 3; k++) {
      const h = hashString(w, 101 + k * 73);
      const idx = Math.abs(h) % VECTOR_DIM;
      const sign = (h & 1) === 0 ? 1 : -1;
      vector[idx] += sign * weight * (k === 0 ? 2.2 : 1.15);
    }
    if (stem !== w) {
      const hs = hashString(stem, 509);
      vector[Math.abs(hs) % VECTOR_DIM] += ((hs & 1) === 0 ? 1 : -1) * weight * 1.1;
    }
  }

  // Contextual bigram attention pairs preserve sequential semantics
  for (let i = 0; i < words.length - 1; i++) {
    const bigram = `${words[i]}_${words[i + 1]}`;
    const hb = hashString(bigram, 773);
    vector[Math.abs(hb) % VECTOR_DIM] += ((hb & 1) === 0 ? 1 : -1) * 1.45;
  }

  // Character trigram subword resonance
  for (const ng of ngrams) {
    const h = hashString(ng, 999);
    vector[Math.abs(h) % VECTOR_DIM] += ((h & 1) === 0 ? 1 : -1) * 0.42;
  }

  let norm = 0;
  for (let i = 0; i < VECTOR_DIM; i++) {
    norm += vector[i] * vector[i];
  }
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < VECTOR_DIM; i++) {
      vector[i] /= norm;
    }
  }

  return vector;
}

export function generateEmbeddingVector(
  text: string,
  engine: EmbeddingEngineMode = "neural"
): Float32Array {
  return engine === "neural" ? generateNeuralProjectedVector(text) : generateDenseVector(text);
}

export function detectWebGpuCapability(): WebGpuCapabilityReport {
  const hasNavigatorGpu =
    typeof navigator !== "undefined" &&
    typeof (navigator as any).gpu !== "undefined" &&
    typeof (navigator as any).gpu?.requestAdapter === "function";
  return {
    supported: hasNavigatorGpu,
    hasNavigatorGpu,
    adapterAvailable: hasNavigatorGpu,
    backend: hasNavigatorGpu ? "webgpu" : "cpu-simd",
  };
}

let cachedWebGpuDevice: any = null;
let probedWebGpuReport: WebGpuCapabilityReport | null = null;

export async function probeWebGpuCapability(): Promise<WebGpuCapabilityReport> {
  if (probedWebGpuReport) return probedWebGpuReport;
  const syncReport = detectWebGpuCapability();
  if (!syncReport.hasNavigatorGpu) {
    probedWebGpuReport = syncReport;
    return syncReport;
  }
  try {
    const adapter = await (navigator as any).gpu.requestAdapter();
    if (!adapter) {
      probedWebGpuReport = {
        supported: false,
        hasNavigatorGpu: true,
        adapterAvailable: false,
        backend: "cpu-simd",
      };
      return probedWebGpuReport;
    }
    const info = (adapter as any).info || {};
    probedWebGpuReport = {
      supported: true,
      hasNavigatorGpu: true,
      adapterAvailable: true,
      backend: "webgpu",
      adapterName: info.description || info.architecture || info.vendor || "WebGPU Adapter",
    };
    return probedWebGpuReport;
  } catch {
    probedWebGpuReport = {
      supported: false,
      hasNavigatorGpu: true,
      adapterAvailable: false,
      backend: "cpu-simd",
    };
    return probedWebGpuReport;
  }
}

const WGSL_BATCH_COSINE_SHADER = /* wgsl */ `
struct Params {
  count: u32,
  dim: u32,
};
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> query: array<f32>;
@group(0) @binding(2) var<storage, read> matrix: array<f32>;
@group(0) @binding(3) var<storage, read_write> scores: array<f32>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= params.count) {
    return;
  }
  var acc: f32 = 0.0;
  let offset = idx * params.dim;
  for (var d: u32 = 0u; d < params.dim; d = d + 1u) {
    acc = acc + query[d] * matrix[offset + d];
  }
  scores[idx] = clamp((acc + 1.0) * 0.5, 0.0, 1.0);
}
`;

export async function scoreVectorsBatchWebGpu(
  queryVector: Float32Array,
  chunkVectors: Float32Array[]
): Promise<{ scores: Float32Array; backend: "webgpu" | "cpu-simd" }> {
  const count = chunkVectors.length;
  const cpuFallback = () => {
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      out[i] = computeCosineSimilarity(queryVector, chunkVectors[i]);
    }
    return { scores: out, backend: "cpu-simd" as const };
  };

  if (count === 0) return { scores: new Float32Array(0), backend: "cpu-simd" };
  const cap = await probeWebGpuCapability();
  if (!cap.supported) return cpuFallback();

  let paramsBuf: any = null;
  let queryBuf: any = null;
  let matrixBuf: any = null;
  let scoreBuf: any = null;
  let readBuf: any = null;
  let isReadBufMapped = false;

  try {
    if (!cachedWebGpuDevice) {
      const adapter = await (navigator as any).gpu.requestAdapter();
      if (!adapter) return cpuFallback();
      cachedWebGpuDevice = await adapter.requestDevice();
    }
    const device = cachedWebGpuDevice;
    const flatMatrix = new Float32Array(count * VECTOR_DIM);
    for (let i = 0; i < count; i++) {
      flatMatrix.set(chunkVectors[i].subarray(0, VECTOR_DIM), i * VECTOR_DIM);
    }

    const GPUBufferUsage = (globalThis as any).GPUBufferUsage;
    const GPUMapMode = (globalThis as any).GPUMapMode;
    if (!GPUBufferUsage || !GPUMapMode) return cpuFallback();

    paramsBuf = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(paramsBuf, 0, new Uint32Array([count, VECTOR_DIM, 0, 0]));

    queryBuf = device.createBuffer({
      size: queryVector.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(queryBuf, 0, queryVector);

    matrixBuf = device.createBuffer({
      size: flatMatrix.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(matrixBuf, 0, flatMatrix);

    const outSize = count * 4;
    scoreBuf = device.createBuffer({
      size: outSize,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    });
    readBuf = device.createBuffer({
      size: outSize,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });

    const module = device.createShaderModule({ code: WGSL_BATCH_COSINE_SHADER });
    const pipeline = device.createComputePipeline({
      layout: "auto",
      compute: { module, entryPoint: "main" },
    });
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: paramsBuf } },
        { binding: 1, resource: { buffer: queryBuf } },
        { binding: 2, resource: { buffer: matrixBuf } },
        { binding: 3, resource: { buffer: scoreBuf } },
      ],
    });

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(Math.ceil(count / 64));
    pass.end();
    encoder.copyBufferToBuffer(scoreBuf, 0, readBuf, 0, outSize);
    device.queue.submit([encoder.finish()]);

    await readBuf.mapAsync(GPUMapMode.READ);
    isReadBufMapped = true;
    const mapped = new Float32Array(readBuf.getMappedRange()).slice();
    return { scores: mapped, backend: "webgpu" };
  } catch {
    cachedWebGpuDevice = null;
    return cpuFallback();
  } finally {
    if (isReadBufMapped) {
      try {
        readBuf?.unmap?.();
      } catch {}
    }
    try {
      paramsBuf?.destroy?.();
      queryBuf?.destroy?.();
      matrixBuf?.destroy?.();
      scoreBuf?.destroy?.();
      readBuf?.destroy?.();
    } catch {}
  }
}

/**
 * 4-way unrolled dot product for L2-normalized 128-dimensional Float32Array vectors
 */
export function dotProduct128(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < VECTOR_DIM; i += 4) {
    sum +=
      a[i] * b[i] +
      a[i + 1] * b[i + 1] +
      a[i + 2] * b[i + 2] +
      a[i + 3] * b[i + 3];
  }
  return sum;
}

export function computeCosineSimilarity(
  vecA: Float32Array | number[],
  vecB: Float32Array | number[]
): number {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
  let dot = 0;
  if (
    vecA instanceof Float32Array &&
    vecB instanceof Float32Array &&
    vecA.length === VECTOR_DIM
  ) {
    dot = dotProduct128(vecA, vecB);
  } else {
    for (let i = 0; i < vecA.length; i++) {
      dot += vecA[i] * vecB[i];
    }
  }
  if (!Number.isFinite(dot)) return 0;
  return Math.max(0, Math.min(1, (dot + 1) / 2));
}

function getTailOverlap(prevChunk: string, overlapChars: number): string {
  if (overlapChars <= 0 || prevChunk.length <= overlapChars) return "";
  const slice = prevChunk.slice(-overlapChars);
  const firstSpace = slice.indexOf(" ");
  if (firstSpace > 0 && firstSpace < slice.length - 4) {
    return slice.slice(firstSpace + 1).trim();
  }
  return slice.trim();
}

/**
 * Split a document into overlapping semantic passage chunks
 */
export function chunkText(
  text: string,
  maxChars = 400,
  overlapChars = 60
): string[] {
  if (!text || text.trim().length === 0) return [];

  if (text.length <= maxChars) {
    return [text.trim()];
  }

  const rawChunks: string[] = [];
  const paragraphs = text.split(/\n\s*\n/);
  let currentChunk = "";

  for (const para of paragraphs) {
    const trimmedPara = para.trim();
    if (!trimmedPara) continue;

    if (currentChunk.length + trimmedPara.length + 2 <= maxChars) {
      currentChunk = currentChunk ? `${currentChunk}\n\n${trimmedPara}` : trimmedPara;
    } else {
      if (currentChunk) {
        rawChunks.push(currentChunk);
      }
      if (trimmedPara.length > maxChars) {
        const sentences = trimmedPara.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [trimmedPara];
        let sentenceChunk = "";
        for (const s of sentences) {
          if (sentenceChunk.length + s.length <= maxChars) {
            sentenceChunk += s;
          } else {
            if (sentenceChunk) rawChunks.push(sentenceChunk.trim());
            sentenceChunk = s;
          }
        }
        currentChunk = sentenceChunk.trim();
      } else {
        currentChunk = trimmedPara;
      }
    }
  }

  if (currentChunk.trim()) {
    rawChunks.push(currentChunk.trim());
  }

  if (rawChunks.length <= 1 || overlapChars <= 0) {
    return rawChunks.length > 0 ? rawChunks : [text.slice(0, maxChars)];
  }

  const chunksWithOverlap: string[] = [rawChunks[0]];
  for (let i = 1; i < rawChunks.length; i++) {
    const overlap = getTailOverlap(rawChunks[i - 1], overlapChars);
    if (overlap && !rawChunks[i].startsWith(overlap)) {
      chunksWithOverlap.push(`${overlap}\n${rawChunks[i]}`);
    } else {
      chunksWithOverlap.push(rawChunks[i]);
    }
  }

  return chunksWithOverlap;
}

function computeKnowledgeSignature(item: KnowledgeItem): string {
  const tags = item.tags ? item.tags.join(",") : "";
  const body = `${item.subject}\n${item.description}\n${item.content}\n${tags}`;
  return `${item.createdAt || 0}:${body.length}:${hashString(body, 7).toString(36)}`;
}

export function computeSessionSignature(session: ChatSession): string {
  const msgs = session.messages || [];
  let len = 0;
  let digest = hashString(`${session.id || ""}\n${session.title || ""}`, 19);
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    const content = typeof m.content === "string" ? m.content : "";
    len += content.length;
    const roleTag = m.role === "model" ? 2 : 1;
    const ts =
      typeof m.timestamp === "number" && Number.isFinite(m.timestamp)
        ? m.timestamp
        : 0;
    const contentHash = hashString(content, (i % 7) + 1);
    digest = (Math.imul(digest ^ roleTag, 16777619) ^ contentHash ^ (ts >>> 0)) >>> 0;
  }
  return `${msgs.length}:${len}:${digest.toString(36)}`;
}

class InMemoryVectorIndex {
  private chunks: DocumentChunk[] = [];
  private lastIndexedTime = 0;
  private hydrationPromise: Promise<boolean> | null = null;
  private isHydrated = false;
  private knowledgeSignatures = new Map<string, string>();
  private sessionSignatures = new Map<string, string>();
  private engineMode: EmbeddingEngineMode = "neural";

  constructor() {
    void this.hydrateFromDB();
  }

  public getEngineMode(): EmbeddingEngineMode {
    return this.engineMode;
  }

  public setEngineMode(mode: EmbeddingEngineMode): void {
    if (this.engineMode === mode) return;
    this.engineMode = mode;
    this.knowledgeSignatures.clear();
    this.sessionSignatures.clear();
  }

  public clear(): void {
    this.chunks = [];
    this.lastIndexedTime = 0;
    this.isHydrated = true;
    this.knowledgeSignatures.clear();
    this.sessionSignatures.clear();
    this.clearStorage();
    if (typeof indexedDB !== "undefined") {
      void clearVectorChunks().catch((err) =>
        console.warn("[VectorRAG] Failed to clear IndexedDB vector chunks:", err)
      );
    }
  }

  public getIndexingStats(): {
    chunkCount: number;
    trackedKnowledge: number;
    trackedSessions: number;
    engineMode: EmbeddingEngineMode;
    dimension: number;
    webgpuSupported: boolean;
  } {
    return {
      chunkCount: this.chunks.length,
      trackedKnowledge: this.knowledgeSignatures.size,
      trackedSessions: this.sessionSignatures.size,
      engineMode: this.engineMode,
      dimension: VECTOR_DIM,
      webgpuSupported: detectWebGpuCapability().supported,
    };
  }

  public getCount(): number {
    return this.chunks.length;
  }

  public getLastIndexedTime(): number {
    return this.lastIndexedTime;
  }

  public async hydrateFromDB(): Promise<boolean> {
    if (this.isHydrated && this.chunks.length > 0) return true;
    if (typeof indexedDB === "undefined") {
      this.isHydrated = true;
      return false;
    }
    if (this.hydrationPromise) return this.hydrationPromise;

    this.hydrationPromise = (async () => {
      try {
        const stored = await getVectorChunks();
        if (stored && stored.length > 0) {
          // Do not clobber newer chunks indexed during boot
          if (this.chunks.length === 0) {
            this.chunks = stored.map((c) => ({
              id: c.id,
              sourceId: c.sourceId,
              sourceTitle: c.sourceTitle,
              sourceType: c.sourceType,
              text: c.text,
              lowerText: c.text.toLowerCase(),
              vector:
                c.vector instanceof Float32Array
                  ? c.vector
                  : new Float32Array(c.vector),
              timestamp: c.timestamp,
              tags: c.tags,
            }));
            this.lastIndexedTime = Math.max(...stored.map((c) => c.timestamp || 0), Date.now());
          }
          this.isHydrated = true;
          this.clearStorage();
          return true;
        }

        // One-time migration from legacy localStorage cache if IndexedDB is empty
        if (typeof localStorage !== "undefined") {
          const cached = localStorage.getItem(LEGACY_LOCALSTORAGE_KEY);
          if (cached) {
            try {
              const parsed = JSON.parse(cached);
              if (Array.isArray(parsed?.chunks) && parsed.chunks.length > 0 && this.chunks.length === 0) {
                const migrated: DocumentChunk[] = parsed.chunks.map((c: any) => ({
                  id: c.id,
                  sourceId: c.sourceId,
                  sourceTitle: c.sourceTitle,
                  sourceType: c.sourceType || "knowledge",
                  text: c.text,
                  lowerText: String(c.text || "").toLowerCase(),
                  vector: new Float32Array(c.vector || VECTOR_DIM),
                  timestamp: c.timestamp || Date.now(),
                  tags: c.tags,
                }));
                this.chunks = migrated;
                this.lastIndexedTime = parsed.timestamp || Date.now();
                const byType: Record<"knowledge" | "session" | "doc", StoredVectorChunk[]> = {
                  knowledge: [],
                  session: [],
                  doc: [],
                };
                for (const chunk of migrated) {
                  byType[chunk.sourceType].push({
                    ...chunk,
                    vector: chunk.vector,
                  });
                }
                await Promise.all(
                  (Object.keys(byType) as Array<"knowledge" | "session" | "doc">)
                    .filter((t) => byType[t].length > 0)
                    .map((t) => saveVectorChunks(t, byType[t]))
                );
              }
            } catch {
              // Discard corrupt legacy localStorage payload cleanly
            } finally {
              this.clearStorage();
            }
            this.isHydrated = true;
            return this.chunks.length > 0;
          }
        }
      } catch (e) {
        console.warn("[VectorRAG] Failed to hydrate vector chunks from IndexedDB:", e);
      } finally {
        this.isHydrated = true;
        this.hydrationPromise = null;
      }
      return false;
    })();

    return this.hydrationPromise;
  }

  private toStoredChunks(chunks: DocumentChunk[]): StoredVectorChunk[] {
    return chunks.map((c) => ({
      id: c.id,
      sourceId: c.sourceId,
      sourceTitle: c.sourceTitle,
      sourceType: c.sourceType,
      text: c.text,
      vector: c.vector,
      timestamp: c.timestamp,
      tags: c.tags,
      embeddingModel: this.engineMode,
      dimension: VECTOR_DIM,
    }));
  }

  private persistIncrementalSources(
    sourceType: "knowledge" | "session" | "doc",
    changedBySource: Map<string, DocumentChunk[]>,
    removedSourceIds: string[]
  ): void {
    if (typeof indexedDB === "undefined") return;
    if (changedBySource.size === 0 && removedSourceIds.length === 0) return;

    const ops: Promise<unknown>[] = [];
    for (const [sourceId, chunks] of changedBySource.entries()) {
      ops.push(
        upsertVectorChunksForSource(sourceType, sourceId, this.toStoredChunks(chunks)).catch(
          (err) =>
            console.warn(
              `[VectorRAG] Failed to upsert ${sourceType} chunks (${sourceId}) to IndexedDB:`,
              err
            )
        )
      );
    }
    for (const removedId of removedSourceIds) {
      ops.push(
        deleteVectorChunksBySource(removedId, sourceType).catch((err) =>
          console.warn(
            `[VectorRAG] Failed to delete ${sourceType} chunks (${removedId}) from IndexedDB:`,
            err
          )
        )
      );
    }

    void Promise.all(ops).then(() =>
      saveVectorMeta({
        id: "active",
        engine: this.engineMode,
        dimension: VECTOR_DIM,
        webgpuAvailable: detectWebGpuCapability().supported,
        chunkCount: this.chunks.length,
        updatedAt: Date.now(),
      }).catch(() => {})
    );
  }

  public saveToStorage(): void {
    // Persistence now handled directly in IndexedDB (vector_chunks store)
  }

  public loadFromStorage(): boolean {
    void this.hydrateFromDB();
    return this.chunks.length > 0;
  }

  public clearStorage(): void {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.removeItem(LEGACY_LOCALSTORAGE_KEY);
    } catch {
      // ignore
    }
  }

  public indexKnowledge(items: KnowledgeItem[]): { updated: number; reused: number; removed: number } {
    const existingBySource = new Map<string, DocumentChunk[]>();
    const nonKnowledgeChunks: DocumentChunk[] = [];
    let previousKnowledgeCount = 0;

    for (const c of this.chunks) {
      if (c.sourceType === "knowledge") {
        previousKnowledgeCount += 1;
        const list = existingBySource.get(c.sourceId);
        if (list) list.push(c);
        else existingBySource.set(c.sourceId, [c]);
      } else {
        nonKnowledgeChunks.push(c);
      }
    }

    const nextChunks: DocumentChunk[] = [];
    const nextSignatures = new Map<string, string>();
    const changedBySource = new Map<string, DocumentChunk[]>();
    const removedSet = new Set<string>();
    let updated = 0;
    let reused = 0;
    let removed = 0;

    for (const item of items) {
      const sig = computeKnowledgeSignature(item);
      const prevSig = this.knowledgeSignatures.get(item.id);
      const cached = existingBySource.get(item.id);

      if (prevSig === sig && cached && cached.length > 0) {
        nextChunks.push(...cached);
        nextSignatures.set(item.id, sig);
        reused += 1;
        continue;
      }

      updated += 1;
      const fullText = `${item.subject}\n${item.description}\n${item.content}`;
      const textPassages = chunkText(fullText, 450, 60);
      const itemChunks: DocumentChunk[] = [];

      textPassages.forEach((passage, idx) => {
        itemChunks.push({
          id: `kh-${item.id}-chunk-${idx}`,
          sourceId: item.id,
          sourceTitle: item.subject,
          sourceType: "knowledge",
          text: passage,
          lowerText: passage.toLowerCase(),
          vector: generateEmbeddingVector(passage, this.engineMode),
          timestamp: item.createdAt || Date.now(),
          tags: item.tags,
        });
      });
      nextChunks.push(...itemChunks);
      changedBySource.set(item.id, itemChunks);
      nextSignatures.set(item.id, sig);
    }

    for (const prevId of this.knowledgeSignatures.keys()) {
      if (!nextSignatures.has(prevId)) {
        removed += 1;
        removedSet.add(prevId);
      }
    }
    for (const existingId of existingBySource.keys()) {
      if (!nextSignatures.has(existingId)) {
        removedSet.add(existingId);
      }
    }

    const hadUnindexedChunks =
      previousKnowledgeCount !== nextChunks.length && updated === 0 && removed === 0;
    this.knowledgeSignatures = nextSignatures;

    if (updated === 0 && removed === 0 && !hadUnindexedChunks && removedSet.size === 0) {
      this.isHydrated = true;
      return { updated: 0, reused, removed: 0 };
    }

    this.chunks = nonKnowledgeChunks.concat(nextChunks);
    this.lastIndexedTime = Date.now();
    this.isHydrated = true;
    this.persistIncrementalSources("knowledge", changedBySource, Array.from(removedSet));
    return { updated, reused, removed };
  }

  public indexSessions(sessions: ChatSession[]): { updated: number; reused: number; removed: number } {
    const existingBySource = new Map<string, DocumentChunk[]>();
    const nonSessionChunks: DocumentChunk[] = [];
    let previousSessionChunkCount = 0;

    for (const c of this.chunks) {
      if (c.sourceType === "session") {
        previousSessionChunkCount += 1;
        const list = existingBySource.get(c.sourceId);
        if (list) list.push(c);
        else existingBySource.set(c.sourceId, [c]);
      } else {
        nonSessionChunks.push(c);
      }
    }

    const nextChunks: DocumentChunk[] = [];
    const nextSignatures = new Map<string, string>();
    const changedBySource = new Map<string, DocumentChunk[]>();
    const removedSet = new Set<string>();
    let updated = 0;
    let reused = 0;
    let removed = 0;

    for (const s of sessions) {
      if (!s.messages || s.messages.length === 0) continue;

      const sig = computeSessionSignature(s);
      const prevSig = this.sessionSignatures.get(s.id);
      const cached = existingBySource.get(s.id) || [];

      if (prevSig === sig) {
        if (cached.length > 0) {
          nextChunks.push(...cached);
        }
        nextSignatures.set(s.id, sig);
        reused += 1;
        continue;
      }

      updated += 1;
      const sessionChunks: DocumentChunk[] = [];
      for (let i = 0; i < s.messages.length - 1; i++) {
        const u = s.messages[i];
        const a = s.messages[i + 1];

        if (u.role === "user" && a.role === "model" && a.content) {
          const passage = `User Question: ${u.content.slice(0, 200)}\nAssistant Response: ${a.content.slice(0, 400)}`;
          sessionChunks.push({
            id: `session-${s.id}-turn-${i}`,
            sourceId: s.id,
            sourceTitle: s.title || "Chat Session",
            sourceType: "session",
            text: passage,
            lowerText: passage.toLowerCase(),
            vector: generateEmbeddingVector(passage, this.engineMode),
            timestamp: s.updatedAt || Date.now(),
          });
        }
      }
      nextChunks.push(...sessionChunks);
      changedBySource.set(s.id, sessionChunks);
      nextSignatures.set(s.id, sig);
    }

    for (const prevId of this.sessionSignatures.keys()) {
      if (!nextSignatures.has(prevId)) {
        removed += 1;
        removedSet.add(prevId);
      }
    }
    for (const existingId of existingBySource.keys()) {
      if (!nextSignatures.has(existingId)) {
        removedSet.add(existingId);
      }
    }

    const hadCountMismatch =
      previousSessionChunkCount !== nextChunks.length && updated === 0 && removed === 0;
    this.sessionSignatures = nextSignatures;

    if (updated === 0 && removed === 0 && !hadCountMismatch && removedSet.size === 0) {
      this.isHydrated = true;
      return { updated: 0, reused, removed: 0 };
    }

    this.chunks = nonSessionChunks.concat(nextChunks);
    this.lastIndexedTime = Date.now();
    this.isHydrated = true;
    this.persistIncrementalSources("session", changedBySource, Array.from(removedSet));
    return { updated, reused, removed };
  }

  public search(
    query: string,
    options: {
      topK?: number;
      minScore?: number;
      filterSource?: "knowledge" | "session" | "all";
    } = {}
  ): RAGSearchResult[] {
    const { topK = 5, minScore = 0.35, filterSource = "all" } = options;
    const trimmed = query.trim();
    if (!trimmed || this.chunks.length === 0) return [];

    const queryVector = generateEmbeddingVector(trimmed, this.engineMode);
    const { words: queryWords } = tokenizeText(trimmed);
    const queryWordSet = new Set(queryWords);

    const candidates: RAGSearchResult[] = [];

    for (const chunk of this.chunks) {
      if (filterSource !== "all" && chunk.sourceType !== filterSource) {
        continue;
      }

      const dense = computeCosineSimilarity(queryVector, chunk.vector);

      let sparse = 0;
      if (queryWordSet.size > 0) {
        const chunkTextLower = chunk.lowerText || chunk.text.toLowerCase();
        let matchCount = 0;
        for (const word of queryWordSet) {
          if (chunkTextLower.includes(word)) {
            matchCount++;
          }
        }
        sparse = matchCount / queryWordSet.size;
      }

      const finalScore = 0.65 * dense + 0.35 * sparse;

      if (finalScore >= minScore) {
        const snippet = this.createSnippet(chunk.text, chunk.lowerText || chunk.text.toLowerCase(), queryWords);
        candidates.push({
          chunk,
          score: Math.min(1, Math.round(finalScore * 100) / 100),
          denseScore: Math.round(dense * 100) / 100,
          sparseScore: Math.round(sparse * 100) / 100,
          highlightSnippet: snippet,
        });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates.slice(0, topK);
  }

  public async searchAccelerated(
    query: string,
    options: {
      topK?: number;
      minScore?: number;
      filterSource?: "knowledge" | "session" | "all";
    } = {}
  ): Promise<{ results: RAGSearchResult[]; backend: "webgpu" | "cpu-simd" }> {
    const { topK = 5, minScore = 0.35, filterSource = "all" } = options;
    const trimmed = query.trim();
    if (!trimmed || this.chunks.length === 0) return { results: [], backend: "cpu-simd" };

    const scopedChunks =
      filterSource === "all"
        ? this.chunks
        : this.chunks.filter((c) => c.sourceType === filterSource);
    if (scopedChunks.length === 0) return { results: [], backend: "cpu-simd" };

    const queryVector = generateEmbeddingVector(trimmed, this.engineMode);
    const { words: queryWords } = tokenizeText(trimmed);
    const queryWordSet = new Set(queryWords);

    const { scores: denseScores, backend } = await scoreVectorsBatchWebGpu(
      queryVector,
      scopedChunks.map((c) => c.vector)
    );

    const candidates: RAGSearchResult[] = [];
    for (let i = 0; i < scopedChunks.length; i++) {
      const chunk = scopedChunks[i];
      const dense = denseScores[i];
      let sparse = 0;
      if (queryWordSet.size > 0) {
        const chunkTextLower = chunk.lowerText || chunk.text.toLowerCase();
        let matchCount = 0;
        for (const word of queryWordSet) {
          if (chunkTextLower.includes(word)) matchCount++;
        }
        sparse = matchCount / queryWordSet.size;
      }
      const finalScore = 0.65 * dense + 0.35 * sparse;
      if (finalScore >= minScore) {
        candidates.push({
          chunk,
          score: Math.min(1, Math.round(finalScore * 100) / 100),
          denseScore: Math.round(dense * 100) / 100,
          sparseScore: Math.round(sparse * 100) / 100,
          highlightSnippet: this.createSnippet(
            chunk.text,
            chunk.lowerText || chunk.text.toLowerCase(),
            queryWords
          ),
        });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    return { results: candidates.slice(0, topK), backend };
  }

  private createSnippet(text: string, lower: string, queryWords: string[]): string {
    if (text.length <= 160) return text;

    let bestPos = 0;
    for (const w of queryWords) {
      const idx = lower.indexOf(w);
      if (idx !== -1) {
        bestPos = idx;
        break;
      }
    }

    const start = Math.max(0, bestPos - 40);
    const end = Math.min(text.length, start + 160);
    const prefix = start > 0 ? "..." : "";
    const suffix = end < text.length ? "..." : "";
    return `${prefix}${text.slice(start, end).trim()}${suffix}`;
  }
}

export const vectorIndex = new InMemoryVectorIndex();
