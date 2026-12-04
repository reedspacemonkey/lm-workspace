import { openDB, IDBPDatabase } from 'idb';

const DB_NAME = 'uaw-db';
const DB_VERSION = 6;

let syncChannel: BroadcastChannel | null = null;
export const getSyncChannel = (): BroadcastChannel | null => {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!syncChannel) {
    try {
      syncChannel = new BroadcastChannel('uaw-sync');
    } catch {
      return null;
    }
  }
  return syncChannel;
};

const broadcastUpdate = (store: string, id?: string) => {
  try {
    getSyncChannel()?.postMessage({ type: 'SYNC', store, id, timestamp: Date.now() });
  } catch (e) {
    console.error("Failed to broadcast sync event", e);
  }
};

export interface ExecutionSpan {
  id: string;
  name: string;
  category: 'context' | 'prefill' | 'stream' | 'tool' | 'reflection';
  startTimeOffsetMs: number;
  durationMs: number;
  status?: 'success' | 'warning' | 'error' | 'info';
  details?: Record<string, any> | string;
}

export interface MessageTiming {
  ttft: number;
  total: number;
  tokens?: number;
  promptTokens?: number;
  thinkingMs?: number;
  spans?: ExecutionSpan[];
}

export interface Message {
  id?: string;
  role: 'user' | 'model';
  content: string;
  files?: { mimeType: string; data: string; name: string }[];
  timestamp: number;
  timing?: MessageTiming;
  notes?: { id: string; text: string; createdAt: number }[];
  toolCalls?: any[];
  toolResponses?: any[];
  isBtw?: boolean;
  modelMetadata?: {
    model: string;
    temperature: number;
  };
}

export interface GenerationParams {
  model: string;
  temperature: number;
  topP: number;
  topK: number;
  maxOutputTokens: number;
  stopSequences: string[];
  systemInstruction: string;
  thinking?: string;
  googleSearch?: boolean;
  frequencyPenalty?: number;
  presencePenalty?: number;
  seed?: number;
  steeringPrompt?: string;
  crossChatContext?: boolean;
  enablePython?: boolean;
  enableWorkspace?: boolean;
  enableUrlReader?: boolean;
  enableGraphing?: boolean;
  enableHtmlWidget?: boolean;
  enableWorkspaceDocs?: boolean;
  structuredOutputEnabled?: boolean;
  responseSchemaJson?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  params: GenerationParams;
  updatedAt: number;
  tags?: string[];
  projectId?: string;
  folderId?: string;
  isArchived?: boolean;
  isPinned?: boolean;
  forkOrigin?: {
    parentId: string;
    parentTitle: string;
    turnIndex: number;
  };
  isBenchmarkRun?: boolean;
  isAgentic?: boolean;
  benchmarkCompetitors?: {id:string, params: GenerationParams}[];
  benchmarkResults?: Record<string, { content: string, timing?: { ttft: number, total: number, tokens?: number } }>;
  draftContent?: string;
  isTemporary?: boolean;
}

export interface Folder {
  id: string;
  name: string;
  parentId?: string; // For nested folders
  createdAt: number;
  order?: number; // For sorting
}

export interface Profile {
  id: string;
  name: string;
  params: GenerationParams;
}

export interface KnowledgeItem {
  id: string;
  subject: string;
  description: string;
  content: string;
  tags: string[];
  createdAt: number;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  color?: string;
  systemPrompt?: string;
  createdAt: number;
  updatedAt: number;
}

export interface StoredVectorChunk {
  id: string;
  sourceId: string;
  sourceTitle: string;
  sourceType: 'knowledge' | 'session' | 'doc';
  text: string;
  vector: Float32Array | number[];
  timestamp: number;
  tags?: string[];
  embeddingModel?: 'neural' | 'hash128';
  dimension?: number;
}

export interface VectorMetaRecord {
  id: string;
  engine: 'neural' | 'hash128';
  dimension: number;
  webgpuAvailable: boolean;
  chunkCount: number;
  updatedAt: number;
}

export interface WorkspaceVfsNodeRecord {
  path: string;
  type: 'file' | 'dir';
  content?: string;
  updatedAt: number;
}

export interface GitRepoStateRecord {
  id: string;
  head: string;
  branches: Record<string, string>;
  commits: Record<string, any>;
  blobs: Record<string, string>;
  workingFiles: Record<string, string>;
  updatedAt: number;
}

interface UAWSchema {
  sessions: {
    key: string;
    value: ChatSession;
    indexes: { 'by-updated': number, 'by-folder': string };
  };
  profiles: {
    key: string;
    value: Profile;
  };
  knowledge: {
    key: string;
    value: KnowledgeItem;
    indexes: { 'by-date': number };
  };
  folders: {
    key: string;
    value: Folder;
  };
  projects: {
    key: string;
    value: Project;
  };
  vector_chunks: {
    key: string;
    value: StoredVectorChunk;
    indexes: { 'by-source': string, 'by-source-type': string };
  };
  vector_meta: {
    key: string;
    value: VectorMetaRecord;
  };
  workspace_vfs: {
    key: string;
    value: WorkspaceVfsNodeRecord;
  };
  git_repos: {
    key: string;
    value: GitRepoStateRecord;
  };
}

let dbPromise: Promise<IDBPDatabase<UAWSchema>> | null = null;
let activeDb: IDBPDatabase<UAWSchema> | null = null;

export const getDB = () => {
  if (!dbPromise) {
    dbPromise = openDB<UAWSchema>(DB_NAME, DB_VERSION, {
      upgrade(db, _oldVersion, _newVersion, transaction) {
        if (!db.objectStoreNames.contains('sessions')) {
          const sessionStore = db.createObjectStore('sessions', { keyPath: 'id' });
          sessionStore.createIndex('by-updated', 'updatedAt');
          sessionStore.createIndex('by-folder', 'folderId');
        } else {
          const sessionStore = transaction.objectStore('sessions');
          if (!sessionStore.indexNames.contains('by-folder')) {
            sessionStore.createIndex('by-folder', 'folderId');
          }
        }
        
        if (!db.objectStoreNames.contains('profiles')) {
          db.createObjectStore('profiles', { keyPath: 'id' });
        }
        
        if (!db.objectStoreNames.contains('knowledge')) {
          const knowledgeStore = db.createObjectStore('knowledge', { keyPath: 'id' });
          knowledgeStore.createIndex('by-date', 'createdAt');
        }
        
        if (!db.objectStoreNames.contains('folders')) {
          db.createObjectStore('folders', { keyPath: 'id' });
        }

        if (!db.objectStoreNames.contains('projects')) {
          db.createObjectStore('projects', { keyPath: 'id' });
        }

        if (!db.objectStoreNames.contains('vector_chunks')) {
          const vectorStore = db.createObjectStore('vector_chunks', { keyPath: 'id' });
          vectorStore.createIndex('by-source', 'sourceId');
          vectorStore.createIndex('by-source-type', 'sourceType');
        }

        if (!db.objectStoreNames.contains('vector_meta')) {
          db.createObjectStore('vector_meta', { keyPath: 'id' });
        }

        if (!db.objectStoreNames.contains('workspace_vfs')) {
          db.createObjectStore('workspace_vfs', { keyPath: 'path' });
        }

        if (!db.objectStoreNames.contains('git_repos')) {
          db.createObjectStore('git_repos', { keyPath: 'id' });
        }
      },
      blocking(_currentVersion, _blockedVersion, event) {
        try {
          activeDb?.close();
        } catch {
          // Ignore close errors if connection is already closing
        }
        try {
          const targetDb = event?.target as IDBDatabase | null | undefined;
          targetDb?.close?.();
        } catch {
          // Ignore close errors if connection is already closing
        }
        activeDb = null;
        dbPromise = null;
      },
      terminated() {
        activeDb = null;
        dbPromise = null;
      },
    }).then((db) => {
      activeDb = db;
      return db;
    });
  }
  return dbPromise;
};

const executeDB = async <T>(operation: (db: IDBPDatabase<UAWSchema>) => Promise<T>): Promise<T> => {
  try {
    const db = await getDB();
    return await operation(db);
  } catch (err: any) {
    console.error("IndexedDB operation failed, attempting to reconnect", err);
    activeDb = null;
    dbPromise = null; // force reconnection
    try {
      const db = await getDB();
      return await operation(db);
    } catch (retryErr) {
      console.error("IndexedDB reconnection operation failed permanently", retryErr);
      throw retryErr;
    }
  }
};

export const saveSession = async (session: ChatSession) => {
  await executeDB(async (db) => {
    await db.put('sessions', session);
  });
  broadcastUpdate('sessions', session.id);
};

export const getSessions = async () => {
  return executeDB(async (db) => {
    return db.getAllFromIndex('sessions', 'by-updated');
  });
};

const deleteVectorChunksBySourceInTx = async (
  db: IDBPDatabase<UAWSchema>,
  sourceId: string,
  sourceType?: 'knowledge' | 'session' | 'doc'
) => {
  const tx = db.transaction('vector_chunks', 'readwrite');
  const index = tx.store.index('by-source');
  let cursor = await index.openCursor(sourceId);
  while (cursor) {
    if (!sourceType || cursor.value.sourceType === sourceType) {
      await cursor.delete();
    }
    cursor = await cursor.continue();
  }
  await tx.done;
};

export const deleteVectorChunksBySource = async (
  sourceId: string,
  sourceType?: 'knowledge' | 'session' | 'doc'
) => {
  await executeDB(async (db) => {
    await deleteVectorChunksBySourceInTx(db, sourceId, sourceType);
  });
};

export const upsertVectorChunksForSource = async (
  sourceType: 'knowledge' | 'session' | 'doc',
  sourceId: string,
  chunks: StoredVectorChunk[]
) => {
  await executeDB(async (db) => {
    const tx = db.transaction('vector_chunks', 'readwrite');
    const index = tx.store.index('by-source');
    let cursor = await index.openCursor(sourceId);
    while (cursor) {
      if (cursor.value.sourceType === sourceType) {
        await cursor.delete();
      }
      cursor = await cursor.continue();
    }
    for (const chunk of chunks) {
      await tx.store.put(chunk);
    }
    await tx.done;
  });
};

export const deleteSession = async (id: string) => {
  await executeDB(async (db) => {
    await db.delete('sessions', id);
    await deleteVectorChunksBySourceInTx(db, id);
  });
  broadcastUpdate('sessions', id);
};

export const saveProfile = async (profile: Profile) => {
  await executeDB(async (db) => {
    await db.put('profiles', profile);
  });
  broadcastUpdate('profiles', profile.id);
};

export const getProfiles = async () => {
  return executeDB(async (db) => {
    return db.getAll('profiles');
  });
};

export const deleteProfile = async (id: string) => {
  await executeDB(async (db) => {
    await db.delete('profiles', id);
  });
  broadcastUpdate('profiles', id);
};

export const saveKnowledge = async (item: KnowledgeItem) => {
  await executeDB(async (db) => {
    await db.put('knowledge', item);
  });
  broadcastUpdate('knowledge', item.id);
};

export const getKnowledge = async () => {
  return executeDB(async (db) => {
    return db.getAllFromIndex('knowledge', 'by-date');
  });
};

export const deleteKnowledge = async (id: string) => {
  await executeDB(async (db) => {
    await db.delete('knowledge', id);
    await deleteVectorChunksBySourceInTx(db, id);
  });
  broadcastUpdate('knowledge', id);
};

export const saveFolder = async (folder: Folder) => {
  await executeDB(async (db) => {
    await db.put('folders', folder);
  });
  broadcastUpdate('folders', folder.id);
};

export const getFolders = async () => {
  return executeDB(async (db) => {
    return db.getAll('folders');
  });
};

export const deleteFolder = async (id: string) => {
  let updatedAnySession = false;
  await executeDB(async (db) => {
    const tx = db.transaction(['folders', 'sessions'], 'readwrite');
    await tx.objectStore('folders').delete(id);
    const folderIndex = tx.objectStore('sessions').index('by-folder');
    let cursor = await folderIndex.openCursor(id);
    while (cursor) {
      const nextSession: ChatSession = { ...cursor.value };
      delete nextSession.folderId;
      await cursor.update(nextSession);
      updatedAnySession = true;
      cursor = await cursor.continue();
    }
    await tx.done;
  });
  broadcastUpdate('folders', id);
  if (updatedAnySession) {
    broadcastUpdate('sessions');
  }
};

export const saveProject = async (project: Project) => {
  await executeDB(async (db) => {
    await db.put('projects', project);
  });
  broadcastUpdate('projects', project.id);
};

export const getProjects = async () => {
  return executeDB(async (db) => {
    return db.getAll('projects');
  });
};

export const deleteProject = async (id: string) => {
  await executeDB(async (db) => {
    await db.delete('projects', id);
  });
  broadcastUpdate('projects', id);
};

export const saveVectorChunks = async (
  sourceType: 'knowledge' | 'session' | 'doc',
  chunks: StoredVectorChunk[]
) => {
  await executeDB(async (db) => {
    const tx = db.transaction('vector_chunks', 'readwrite');
    const index = tx.store.index('by-source-type');
    let cursor = await index.openKeyCursor(sourceType);
    while (cursor) {
      await tx.store.delete(cursor.primaryKey);
      cursor = await cursor.continue();
    }
    for (const chunk of chunks) {
      await tx.store.put(chunk);
    }
    await tx.done;
  });
};

export const getVectorChunks = async (): Promise<StoredVectorChunk[]> => {
  return executeDB(async (db) => {
    return db.getAll('vector_chunks');
  });
};

export const clearVectorChunks = async () => {
  await executeDB(async (db) => {
    await db.clear('vector_chunks');
  });
};

export const saveVectorMeta = async (meta: VectorMetaRecord) => {
  await executeDB(async (db) => {
    await db.put('vector_meta', meta);
  });
};

export const getVectorMeta = async (id = 'active'): Promise<VectorMetaRecord | undefined> => {
  return executeDB(async (db) => {
    return db.get('vector_meta', id);
  });
};

export const getWorkspaceVfsNodes = async (): Promise<WorkspaceVfsNodeRecord[]> => {
  return executeDB(async (db) => {
    return db.getAll('workspace_vfs');
  });
};

export const saveWorkspaceVfsNodes = async (nodes: WorkspaceVfsNodeRecord[]) => {
  await executeDB(async (db) => {
    const tx = db.transaction('workspace_vfs', 'readwrite');
    await tx.store.clear();
    for (const node of nodes) {
      await tx.store.put(node);
    }
    await tx.done;
  });
};

export const getGitRepo = async (id: string): Promise<GitRepoStateRecord | undefined> => {
  return executeDB(async (db) => {
    return db.get('git_repos', id);
  });
};

export const getAllGitRepos = async (): Promise<GitRepoStateRecord[]> => {
  return executeDB(async (db) => {
    return db.getAll('git_repos');
  });
};

export const saveGitRepo = async (repo: GitRepoStateRecord) => {
  await executeDB(async (db) => {
    await db.put('git_repos', repo);
  });
};

export const deleteGitRepo = async (id: string) => {
  await executeDB(async (db) => {
    await db.delete('git_repos', id);
  });
};

/**
 * Request persistent browser storage (exempts IndexedDB from automatic eviction under disk pressure)
 */
export const ensurePersistentStorage = async (): Promise<boolean> => {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return false;
  }
  try {
    if (navigator.storage.persisted) {
      const alreadyPersisted = await navigator.storage.persisted();
      if (alreadyPersisted) return true;
    }
    if (navigator.storage.persist) {
      return await navigator.storage.persist();
    }
  } catch (err) {
    console.warn("Could not request persistent storage", err);
  }
  return false;
};

/**
 * Inspect storage usage and remaining quota
 */
export const inspectStorageHealth = async (): Promise<{
  usageMb: number;
  quotaMb: number;
  percentUsed: number;
  isPersistent: boolean;
}> => {
  let isPersistent = false;
  let usage = 0;
  let quota = 0;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (navigator.storage.persisted) {
        isPersistent = await navigator.storage.persisted();
      }
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        usage = est.usage || 0;
        quota = est.quota || 0;
      }
    } catch {
      // ignore
    }
  }

  return {
    usageMb: Math.round(usage / (1024 * 1024)),
    quotaMb: Math.round(quota / (1024 * 1024)),
    percentUsed: quota > 0 ? Math.round((usage / quota) * 100) : 0,
    isPersistent,
  };
};
