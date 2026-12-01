# UAW Database Schemas & State Sync Architecture

This guide details the under-the-hood data models, IndexedDB schemas, and multi-tab synchronization flow powering the Universal AI Workspace (UAW).

## Core IndexedDB Data Store (`src/lib/db.ts`)
UAW maintains absolute offline-first durability by utilizing IndexedDB as the source of truth, loaded via the lightweight `idb` library wrapper.

### Database Manifest
* **Database Name**: `uaw-db`
* **Version**: `5`
* **Stores**:
  1. `sessions` — Active conversation sessions (`by-updated`, `by-folder` indexes; embeds `messages[]` & `params`)
  2. `folders` — Folder groupings for categorizing conversations
  3. `knowledge` — Stored items and Knowledge Hub entries (`by-date` index)
  4. `profiles` — Model parameters and system instruction custom presets
  5. `projects` — Isolated project containers (`id`, `name`, `color`, `systemPrompt`)
  6. `vector_chunks` — Precomputed 128D `Float32Array` RAG passage chunks (`by-source`, `by-source-type` indexes)
  7. `vector_meta` — Vector index metadata (`id`, `engine`, `dimension`, `webgpuAvailable`, `chunkCount`, `updatedAt`)

## Core TypeScript Interfaces
All custom data mutations must comply strictly with the schemas defined in `/src/lib/db.ts`:

### 1. Folder Object
```typescript
interface Folder {
  id: string;          // UUID v4
  name: string;        // Human title
  parentId?: string;   // Maps nested directories (supporting infinite depth)
  createdAt: number;   // Epoch timestamp in milliseconds
  order?: number;      // Custom sort order
}
```

### 2. Project Object
```typescript
interface Project {
  id: string;
  name: string;
  description?: string;
  color?: string;
  systemPrompt?: string;
  createdAt: number;
  updatedAt: number;
}
```

### 3. Session Object
```typescript
interface ChatSession {
  id: string;               // UUID v4
  title: string;            // Auto-generated name or manual rename
  messages: Message[];      // Embedded turn history
  params: GenerationParams; // Active model & sampling parameters
  updatedAt: number;        // High resolution update tracker
  tags?: string[];
  projectId?: string;       // Isolated project scope
  folderId?: string;        // UUID of parent folder container
  isArchived?: boolean;
  isPinned?: boolean;
  isBenchmarkRun?: boolean;
  isAgentic?: boolean;
  draftContent?: string;
  isTemporary?: boolean;
  forkOrigin?: {            // Enables visual tree branching
    parentId: string;
    parentTitle: string;
    turnIndex: number;
  };
}
```

### 4. Message Struct
```typescript
interface Message {
  id?: string;
  role: "user" | "model";
  content: string;
  files?: { mimeType: string; data: string; name: string }[];
  timestamp: number;
  timing?: MessageTiming;  // ttft, total, tokens, promptTokens, thinkingMs, spans[]
  toolCalls?: any[];
  toolResponses?: any[];
  isBtw?: boolean;
  modelMetadata?: {
    model: string;
    temperature: number;
  };
}
```

### 5. Knowledge Item, Stored Vector Chunk & Vector Meta
```typescript
interface KnowledgeItem {
  id: string;              // Unique locator
  subject: string;         // Tag bound to the textarea (invoked via `@subject`)
  description: string;     // Short summary for indexing
  content: string;         // Deep body injected during prompt generation
  tags: string[];          // Categorization strings
  createdAt: number;
}

interface StoredVectorChunk {
  id: string;
  sourceId: string;
  sourceTitle: string;
  sourceType: "knowledge" | "session" | "doc";
  text: string;
  vector: Float32Array | number[];
  timestamp: number;
  tags?: string[];
  embeddingModel?: "neural" | "hash128";
  dimension?: number;
}

interface VectorMetaRecord {
  id: string;
  engine: "neural" | "hash128";
  dimension: number;
  webgpuAvailable: boolean;
  chunkCount: number;
  updatedAt: number;
}
```

## Dynamic Cross-Tab State Sync Flow
To guarantee a unified experience when users open the workspace in multiple active tabs, state propagates through a singleton `BroadcastChannel('uaw-sync')` helper (`getSyncChannel()` in `src/lib/db.ts`):

```
[ Active Tab A (Mutation) ]
        │
        ├──► 1. Writes changes to IndexedDB Store (`uaw-db` v5)
        │
        └──► 2. Publishes payload via singleton `getSyncChannel()?.postMessage({ type: "SYNC", store, id, timestamp })`
                          │
                          ▼
             [ Browser BroadcastChannel: "uaw-sync" ]
                          │
                          ▼
         [ Passive Tab B (Listener) ]
                  │
                  ├──► 1. Hears message event
                  ├──► 2. Refetches fresh database snapshots
                  └──► 3. React triggers setState() rendering update
```

### Safety Rules when editing State
1. **Never mutate state directly**: Always invoke the associated db action inside `/src/lib/db.ts` to update the local store *before* setting React state. Otherwise, passive tabs might load stale values or overwrite changes.
2. **Debounce inputs**: For configurations involving rapid text inputs (like custom system instruction boxes or parameter sliders), always use debouncing before committing to IndexedDB to avoid transaction contention on high-speed consecutive operations.
