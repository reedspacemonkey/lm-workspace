import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chunkText,
  computeCosineSimilarity,
  generateDenseVector,
} from '../../src/lib/vectorRAG';
import { splitMarkdownIntoBlocks } from '../../src/components/FastMarkdownView';
import {
  generateScriptTitle,
  generateTitleWithFormat,
} from '../../src/lib/chatTitle';
import { TokenBucket } from '../../src/lib/rateLimit';
import { InBrowserGit } from '../../src/lib/gitEngine';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('vectorRAG engine', () => {
  it('generates L2-normalized 128D Float32Array embeddings', () => {
    const vec = generateDenseVector('TypeScript IndexedDB local-first vector search');
    expect(vec).toBeInstanceOf(Float32Array);
    expect(vec.length).toBe(128);

    let sumSq = 0;
    for (let i = 0; i < vec.length; i++) {
      sumSq += vec[i] * vec[i];
    }
    expect(Math.sqrt(sumSq)).toBeCloseTo(1.0, 4);

    const empty = generateDenseVector('   ');
    expect(empty).toBeInstanceOf(Float32Array);
    expect(Array.from(empty).every((v) => v === 0)).toBe(true);
  });

  it('scores related passages higher than unrelated passages via cosine similarity', () => {
    const query = generateDenseVector('python pandas dataframe scientific computing');
    const related = generateDenseVector('python numpy and pandas dataframe matrix analysis');
    const unrelated = generateDenseVector('sourdough bread baking oven temperature flour');

    const same = computeCosineSimilarity(query, query);
    const simRelated = computeCosineSimilarity(query, related);
    const simUnrelated = computeCosineSimilarity(query, unrelated);

    expect(same).toBeCloseTo(1.0, 4);
    expect(simRelated).toBeGreaterThan(simUnrelated);
    expect(simRelated).toBeGreaterThanOrEqual(0);
    expect(simRelated).toBeLessThanOrEqual(1);
  });

  it('chunks multi-paragraph text cleanly with overlap preservation', () => {
    const p1 = 'First paragraph explains WebContainers booting Node inside the browser sandbox securely.';
    const p2 = 'Second paragraph covers Pyodide WebAssembly worker execution with heap memory recycling.';
    const p3 = 'Third paragraph describes IndexedDB v4 Float32Array persistent vector chunk storage.';
    const doc = `${p1}\n\n${p2}\n\n${p3}`;

    const chunks = chunkText(doc, 120, 35);
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks[0]).toContain('WebContainers');
    // Second chunk should include overlap from the tail of the first chunk
    expect(chunks[1]).toContain('Pyodide');
    expect(chunks[1].length).toBeGreaterThan(p2.length);
  });
});

describe('FastMarkdownView block splitter', () => {
  it('keeps fenced code blocks atomic even with blank lines inside', () => {
    const md = [
      'Intro paragraph explaining helper.',
      '',
      '```ts',
      'const a = 1;',
      '',
      'const b = 2;',
      '```',
      '',
      'Closing remark.',
    ].join('\n');

    const blocks = splitMarkdownIntoBlocks(md);
    expect(blocks).toHaveLength(3);
    expect(blocks[0].raw).toBe('Intro paragraph explaining helper.');
    expect(blocks[1].raw).toContain('const a = 1;\n\nconst b = 2;');
    expect(blocks[1].hasUnclosedFence).toBe(false);
    expect(blocks[2].raw).toBe('Closing remark.');
  });

  it('flags unclosed trailing code fences during live streaming', () => {
    const streamingMd = [
      'Settled prose block.',
      '',
      '```python',
      'import numpy as np',
      'arr = np.arange(10)',
    ].join('\n');

    const blocks = splitMarkdownIntoBlocks(streamingMd);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].hasUnclosedFence).toBe(false);
    expect(blocks[1].hasUnclosedFence).toBe(true);
    expect(blocks[1].raw).toContain('import numpy as np');
  });

  it('identifies display $$ math blocks and GFM tables', () => {
    const md = [
      '$$',
      '\\int_0^\\infty e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}',
      '$$',
      '',
      '| Model | TPS | TTFT |',
      '| --- | ---: | ---: |',
      '| gemini-flash-latest | 140 | 210ms |',
    ].join('\n');

    const blocks = splitMarkdownIntoBlocks(md);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].isMathBlock).toBe(true);
    expect(blocks[0].isTableBlock).toBe(false);
    expect(blocks[1].isMathBlock).toBe(false);
    expect(blocks[1].isTableBlock).toBe(true);
  });
});

describe('chatTitle rule-based generator', () => {
  it('extracts concise titles while respecting word/character caps and fallbacks', () => {
    const title = generateScriptTitle(
      'Can you please help me optimize PostgreSQL indexing for JSONB queries?',
      { maxWords: 5, maxChars: 45 }
    );
    expect(title.length).toBeLessThanOrEqual(45);
    expect(title.split(/\s+/).length).toBeLessThanOrEqual(5);
    expect(title.toLowerCase()).toContain('postgresql');

    expect(generateScriptTitle('   ...   ', { fallback: 'Untitled Chat' })).toBe('Untitled Chat');
  });

  it('formats script, date_script, prompt_start, casing, and dateOrder modes', () => {
    const fixedTs = new Date(2026, 10, 12, 9, 30).getTime();

    const upperScript = generateTitleWithFormat('Debug WebSocket reconnect loop', 'script', {
      casing: 'upper',
    });
    expect(upperScript).toBe(upperScript.toUpperCase());

    const datedFirst = generateTitleWithFormat('Debug WebSocket reconnect loop', 'date_script', {
      timestamp: fixedTs,
      dateFormat: 'YYYY-MM-DD',
      separator: ' · ',
      dateOrder: 'date_first',
      casing: 'title',
    });
    expect(datedFirst.startsWith('2026-11-12 · ')).toBe(true);

    const topicFirst = generateTitleWithFormat('Debug WebSocket reconnect loop', 'date_script', {
      timestamp: fixedTs,
      dateFormat: 'YYYY-MM-DD',
      separator: ' - ',
      dateOrder: 'topic_first',
      casing: 'lower',
    });
    expect(topicFirst.endsWith(' - 2026-11-12')).toBe(true);

    const promptStart = generateTitleWithFormat('one two three four five six seven', 'prompt_start', {
      maxWords: 4,
      casing: 'as_is',
    });
    expect(promptStart).toBe('one two three four');
  });
});

describe('TokenBucket rate limiter', () => {
  it('consumes tokens, blocks when exhausted, and refills over elapsed time', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-12T12:00:00Z'));

    const bucket = new TokenBucket(3, 1); // max 3 tokens, refills 1 token/sec
    expect(bucket.getAvailableTokens()).toBe(3);

    expect(bucket.tryConsume(2)).toBe(true);
    expect(bucket.getAvailableTokens()).toBe(1);
    expect(bucket.tryConsume(2)).toBe(false);
    expect(bucket.tryConsume(1)).toBe(true);
    expect(bucket.getAvailableTokens()).toBe(0);

    vi.advanceTimersByTime(2200);
    expect(bucket.getAvailableTokens()).toBe(2);

    vi.advanceTimersByTime(5000);
    expect(bucket.getAvailableTokens()).toBe(3);

    vi.useRealTimers();
  });
});

describe('InBrowserGit versioning engine', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  it('creates 40-char SHA-1 commits, tracks DAG history, and manages branches', async () => {
    const git = new InBrowserGit('test-repo-p8');
    await git.init({ 'README.md': '# Hello LM Workspace\n' });

    const initialLog = await git.getLog();
    expect(initialLog).toHaveLength(1);
    expect(initialLog[0].oid).toMatch(/^[0-9a-f]{40}$/);
    expect(initialLog[0].parentOids).toHaveLength(0);

    await git.createBranch('feature/mcp');
    await git.checkoutBranch('feature/mcp');
    const c2 = await git.commit(
      { 'README.md': '# Hello LM Workspace\n', 'src/mcp.ts': 'export const mcp = true;\n' },
      'Add MCP client module'
    );

    expect(c2.oid).toMatch(/^[0-9a-f]{40}$/);
    expect(c2.parentOids).toEqual([initialLog[0].oid]);

    const featureLog = await git.getLog();
    expect(featureLog).toHaveLength(2);
    expect(featureLog[0].message).toBe('Add MCP client module');

    const switchedMain = await git.checkoutBranch('main');
    expect(switchedMain.branch).toBe('main');
    expect(switchedMain.files['src/mcp.ts']).toBeUndefined();
    expect(switchedMain.files['README.md']).toBe('# Hello LM Workspace\n');

    await expect(git.deleteBranch('main')).rejects.toThrow();
    await git.deleteBranch('feature/mcp');
    const branchList = await git.listBranches();
    expect(branchList.branches).toEqual(['main']);
    expect(branchList.current).toBe('main');
  });
});
