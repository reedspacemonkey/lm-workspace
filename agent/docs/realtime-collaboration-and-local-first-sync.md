# Real-Time Collaborative Presence & Local-First Multi-Device Sync

## Executive Summary
This document establishes the architecture for elevating **LM Workspace** from a single-device, multi-tab workstation into a **multi-device, real-time collaborative workspace** without sacrificing its core local-first and offline-first guarantees.

By harmonizing **Level 1 (IndexedDB `uaw-db` v5)**, **Level 2 (In-Browser `BroadcastChannel`)**, and **Level 3 (Multiplexed WebSocket Relay Mesh)**, LM Workspace achieves sub-5ms local UI response times while propagating updates to remote devices (laptops, tablets, collaborator workstations) with zero vendor lock-in.

---

## 1. Industry Benchmark Analysis

| Platform | Primary Storage Model | Sync Mechanism | Presence & Telemetry | Conflict Resolution |
|---|---|---|---|---|
| **Figma** | In-Memory C++ WASM Canvas | Centralized WebSocket Server | Real-time Cursors, Selection Outlines | Custom Operational Transform (OT) tree |
| **Linear** | Local IndexedDB SQLite WASM | Mini-batch REST sync + WebSockets | Active viewing badges | Last-Write-Wins (LWW) with client transaction IDs |
| **Excalidraw** | Browser RAM + IndexedDB | WebRTC P2P + WebSocket Fallback | Remote cursors, broadcasted scene JSON | Scene element version vector comparison |
| **Cursor / Replit** | Local file tree / remote container | Remote LSP + Language Server Bridge | Co-presence avatars, terminal multiplexing | Server-authoritative workspace file synchronization |
| **LM Workspace** | **Local-First IndexedDB v5** | **Dual BroadcastChannel + Ephemeral WS Mesh** | **Ambient Peer Avatars, Live Typing, Project Room State** | **Monotonic LWW + Yjs CRDT Draft Merging** |

---

## 2. Three-Tier Synchronization Hierarchy

```
+-----------------------------------------------------------------------------------+
| Tier 1: Local-First Sovereign Persistence (IndexedDB v5 + RAM)                    |
| - Instant 0ms read/write latency                                                  |
| - 100% functional offline                                                         |
| - navigator.storage.persist() eviction immunity                                    |
+-----------------------------------------+-----------------------------------------+
                                          |
                      +-------------------+-------------------+
                      |                                       |
                      v                                       v
+---------------------------------------+   +---------------------------------------+
| Tier 2: Same-Device Cross-Tab Bus     |   | Tier 3: Multi-Device WebSocket Relay  |
| - BroadcastChannel('uaw-sync')        |   | - Multiplexed ws://host/api/sync       |
| - Zero network traffic                |   | - Ephemeral room pub/sub              |
| - Instantaneous UI tab mirroring      |   | - Remote peer rosters & typing alerts |
+---------------------------------------+   +---------------------------------------+
```

### Why Pure Cloud-Authoritative Databases Fail for AI Workspaces
Traditional web apps route all state mutations (`saveSession`, `addMessage`, `updateDraft`) to a remote database (e.g. Firebase, Postgres, Supabase). In an AI-assisted development workspace:
1. **Streaming Token Latency**: Writing incoming chunks to a remote database at 50 tokens/sec causes massive database connection pool starvation and network bloat.
2. **Offline Fragility**: Losing Wi-Fi prevents users from querying past notes, reading cached prompt templates, or executing Python WASM code.
3. **Data Privacy**: Storing developer source code and sensitive API outputs on a shared remote server introduces substantial compliance and security risks.

**The Solution**: State is **always** committed locally to IndexedDB first. The WebSocket server acts as a **stateless, ephemeral pub/sub event relay**, broadcasting message fingerprints and synchronization signals without permanently retaining customer private keys or conversations.

---

## 3. Protocol Specification (`/api/sync`)

### 3.1 Connection Handshake
Clients connect to the WebSocket endpoint specifying their workspace project or room boundary:
```
ws://{HOST}/api/sync?room={PROJECT_ID_OR_GLOBAL}&peerId={CLIENT_UUID}&peerName={DISPLAY_NAME}
```

### 3.2 Frame Schemas

#### 1. Peer Roster Frame (`ROOM_PRESENCE`)
Dispatched by the server upon any peer connection or disconnection:
```json
{
  "type": "ROOM_PRESENCE",
  "roomId": "project-quantum-rag-2026",
  "peers": [
    {
      "id": "c9a17402-27ef-4171-8bc6-90e6fa9a7101",
      "name": "Alex (MacBook Pro)",
      "color": "#8b5cf6",
      "joinedAt": 1793741600000,
      "lastSeen": 1793741605000
    },
    {
      "id": "f82b0914-1102-45e0-9177-381772635402",
      "name": "Alex (iPad Pro)",
      "color": "#3b82f6",
      "joinedAt": 1793741602000,
      "lastSeen": 1793741605000
    }
  ]
}
```

#### 2. Synchronization Signal Frame (`SYNC_SIGNAL`)
Dispatched by a peer when modifying sessions, projects, or knowledge items:
```json
{
  "type": "SYNC_SIGNAL",
  "roomId": "project-quantum-rag-2026",
  "senderId": "c9a17402-27ef-4171-8bc6-90e6fa9a7101",
  "store": "sessions",
  "id": "session-4412-98ab",
  "timestamp": 1793741612000
}
```

#### 3. Ephemeral Typing / Live Activity Frame (`PEER_ACTIVITY`)
Dispatched with a 500ms debounce when a peer is actively generating code or composing a prompt:
```json
{
  "type": "PEER_ACTIVITY",
  "roomId": "project-quantum-rag-2026",
  "peerId": "c9a17402-27ef-4171-8bc6-90e6fa9a7101",
  "activity": "typing" | "generating" | "idle",
  "details": "Composing prompt in 'Quantum RAG Exploration'..."
}
```

#### 4. Yjs CRDT Draft Sync Frames (`YJS_SYNC_STEP1`, `YJS_SYNC_STEP2`, `YJS_UPDATE`)
Dispatched by `src/lib/yjsDraft.ts` over `/api/sync?room=uaw-yjs-{docId}` alongside local `IndexeddbPersistence` (`y-indexeddb`) and same-device `BroadcastChannel('uaw-sync')`:
```json
{
  "type": "YJS_SYNC_STEP1",
  "docId": "uaw-yjs-default",
  "stateVectorB64": "<base64 Uint8Array>"
}
```
```json
{
  "type": "YJS_SYNC_STEP2" | "YJS_UPDATE",
  "docId": "uaw-yjs-default",
  "updateB64": "<base64 Uint8Array>"
}
```
Incoming edits in `DocBuilder` apply minimal prefix/suffix text diffs via `applyTextDiffToYText` so concurrent cursor and paragraph mutations across tabs and devices converge deterministically without overwriting remote work.

---

## 4. Conflict Resolution & Consistency Guarantees
1. **Last-Write-Wins (LWW) with Millisecond Monotonic Timestamps**:
   Every database object (`ChatSession`, `Project`, `KnowledgeItem`) stores an `updatedAt: number`. When a sync signal arrives, if the incoming timestamp is strictly greater than the local record, the local client updates its record.
2. **Active Stream Lock Protection**:
   If a client tab is currently in `isGenerating: true` state (receiving streaming LLM tokens), incoming remote updates to the active session ID are deferred until generation finishes. This prevents remote updates from causing mid-stream UI flicker or message index collisions.
3. **Heartbeat, Payload Sanitization & Zombie Pruning (`server.ts` & `src/lib/serverSecurity.ts`)**:
   The WebSocket server enforces a `1 MB` `maxPayload`, bounds room/peer counts (`256` rooms, `64` peers/room), validates connection query parameters (`sanitizeSyncConnectionParams`) and allowed message types/fields (`sanitizeSyncRelayFrame` overwriting `senderId`/`roomId` authoritatively), evicts superseded sockets when an existing `peerId` reconnects (`close(4000, "Replaced by newer peer connection")`) while guarding `close` map cleanup on matching active sockets (`currentRoom.get(peerId)?.ws === clientWs`), and pings peers every 30 seconds (`ws.ping()`), terminating unresponsive sockets within 60 seconds and pruning empty rooms.
4. **CRDT Draft Convergence (`yjs`)**:
   Document drafts bound in `DocBuilder` merge concurrent character edits via Yjs state vectors and incremental binary updates stored offline in `y-indexeddb`.

---

## 5. Architectural Roadmap & Verification Status
- [x] **Milestone 1**: IndexedDB `uaw-db` v5 Schema with Projects, Vector Chunks, `vector_meta` & Eviction Protection (`src/lib/db.ts`).
- [x] **Milestone 2**: Isolated Projects Container & UI Switcher (`src/App.tsx`, `src/components/ProjectDialog.tsx`, `src/components/WorkspaceSidebar.tsx`).
- [x] **Milestone 3**: Hardened Multiplexed WebSocket Server for `/api/live` and `/api/sync` with 30s ping/pong heartbeat & frame sanitization (`server.ts`, `src/lib/serverSecurity.ts`).
- [x] **Milestone 4**: Client Collaborative Presence Hook & Ambient Presence Indicator (`src/lib/collabSync.ts`).
- [x] **Milestone 5**: Yjs CRDT (`y-indexeddb` + `BroadcastChannel` + `/api/sync` WebSocket relay) via `src/lib/yjsDraft.ts` for character-level concurrent draft editing in `DocBuilder.tsx`.
