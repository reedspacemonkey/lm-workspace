/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as Y from "yjs";
import { IndexeddbPersistence } from "y-indexeddb";
import { getOrCreatePeerIdentity } from "./collabSync";

const REMOTE_ORIGIN = "yjs-remote";
const BROADCAST_ORIGIN = "yjs-broadcast";
const IDB_ORIGIN = "yjs-idb";

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Applies a plain-text replacement onto a Y.Text using minimal common-prefix/suffix
 * diffing so concurrent peer cursors and character edits merge without clobbering.
 */
export function applyTextDiffToYText(
  doc: Y.Doc,
  yText: Y.Text,
  nextValue: string,
  origin: string = "local-input"
): boolean {
  const current = yText.toString();
  if (current === nextValue) return false;

  let start = 0;
  const minLen = Math.min(current.length, nextValue.length);
  while (start < minLen && current.charCodeAt(start) === nextValue.charCodeAt(start)) {
    start++;
  }

  let currentEnd = current.length;
  let nextEnd = nextValue.length;
  while (
    currentEnd > start &&
    nextEnd > start &&
    current.charCodeAt(currentEnd - 1) === nextValue.charCodeAt(nextEnd - 1)
  ) {
    currentEnd--;
    nextEnd--;
  }

  const deleteCount = currentEnd - start;
  const insertText = nextValue.slice(start, nextEnd);

  doc.transact(() => {
    if (deleteCount > 0) {
      yText.delete(start, deleteCount);
    }
    if (insertText.length > 0) {
      yText.insert(start, insertText);
    }
  }, origin);

  return true;
}

export function encodeYjsState(doc: Y.Doc): Uint8Array {
  return Y.encodeStateAsUpdate(doc);
}

export function applyRemoteYjsUpdate(
  doc: Y.Doc,
  update: Uint8Array,
  origin: string = REMOTE_ORIGIN
): void {
  Y.applyUpdate(doc, update, origin);
}

export interface YjsDraftBinding {
  doc: Y.Doc;
  yText: Y.Text;
  setLocalText: (nextText: string) => void;
  getText: () => string;
  destroy: () => void;
}

/**
 * Creates a CRDT collaborative session bound to IndexedDB (`y-indexeddb`),
 * same-origin BroadcastChannel tabs, and the WebSocket `/api/sync` room relay.
 */
export function createYjsDraftBinding(
  docId: string,
  initialText: string,
  onTextChange: (updatedText: string, source: "local" | "remote" | "hydrated") => void
): YjsDraftBinding {
  const doc = new Y.Doc();
  const yText = doc.getText("draft");
  const cleanId = `uaw-yjs-${docId || "default"}`;
  const identity = getOrCreatePeerIdentity();

  let destroyed = false;
  let idbProvider: IndexeddbPersistence | null = null;
  let channel: BroadcastChannel | null = null;
  let ws: WebSocket | null = null;

  const emitChange = (source: "local" | "remote" | "hydrated") => {
    if (destroyed) return;
    onTextChange(yText.toString(), source);
  };

  if (typeof indexedDB !== "undefined") {
    idbProvider = new IndexeddbPersistence(cleanId, doc);
    idbProvider.on("synced", () => {
      if (destroyed) return;
      if (yText.length === 0 && initialText.trim().length > 0) {
        applyTextDiffToYText(doc, yText, initialText, IDB_ORIGIN);
      } else if (yText.length > 0) {
        emitChange("hydrated");
      }
    });
  } else if (initialText) {
    applyTextDiffToYText(doc, yText, initialText, IDB_ORIGIN);
  }

  if (typeof BroadcastChannel !== "undefined") {
    try {
      channel = new BroadcastChannel("uaw-sync");
      channel.onmessage = (evt) => {
        if (destroyed) return;
        const msg = evt.data;
        if (
          msg &&
          typeof msg === "object" &&
          !Array.isArray(msg) &&
          msg.type === "YJS_UPDATE" &&
          msg.docId === cleanId &&
          typeof msg.updateB64 === "string" &&
          msg.updateB64.length <= 1024 * 1024
        ) {
          try {
            applyRemoteYjsUpdate(doc, base64ToUint8(msg.updateB64), BROADCAST_ORIGIN);
          } catch {}
        }
      };
    } catch {
      channel = null;
    }
  }

  if (typeof window !== "undefined" && typeof WebSocket !== "undefined") {
    try {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/api/sync?room=${encodeURIComponent(
        cleanId
      )}&peerId=${encodeURIComponent(identity.id)}&peerName=${encodeURIComponent(
        identity.name
      )}&color=${encodeURIComponent(identity.color)}`;
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        if (destroyed || !ws || ws.readyState !== WebSocket.OPEN) return;
        const sv = uint8ToBase64(Y.encodeStateVector(doc));
        ws.send(JSON.stringify({ type: "YJS_SYNC_STEP1", docId: cleanId, stateVectorB64: sv }));
      };

      ws.onmessage = (event) => {
        if (destroyed) return;
        if (typeof event.data !== "string" || event.data.length > 2 * 1024 * 1024) return;
        try {
          const msg = JSON.parse(event.data);
          if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
          if (msg.docId !== cleanId) return;
          if (
            msg.type === "YJS_SYNC_STEP1" &&
            typeof msg.stateVectorB64 === "string" &&
            msg.stateVectorB64.length <= 128 * 1024 &&
            ws?.readyState === WebSocket.OPEN
          ) {
            const remoteSv = base64ToUint8(msg.stateVectorB64);
            const diff = Y.encodeStateAsUpdate(doc, remoteSv);
            if (diff.byteLength > 2) {
              ws.send(JSON.stringify({ type: "YJS_SYNC_STEP2", docId: cleanId, updateB64: uint8ToBase64(diff) }));
            }
          } else if (
            (msg.type === "YJS_UPDATE" || msg.type === "YJS_SYNC_STEP2") &&
            typeof msg.updateB64 === "string" &&
            msg.updateB64.length <= 1024 * 1024
          ) {
            applyRemoteYjsUpdate(doc, base64ToUint8(msg.updateB64), REMOTE_ORIGIN);
          }
        } catch {}
      };
      ws.onerror = () => {
        try {
          ws?.close();
        } catch {}
      };
    } catch {
      ws = null;
    }
  }

  const updateHandler = (update: Uint8Array, origin: any) => {
    if (destroyed) return;
    if (origin === REMOTE_ORIGIN || origin === BROADCAST_ORIGIN) {
      emitChange("remote");
      return;
    }
    if (origin === IDB_ORIGIN) return;

    const updateB64 = uint8ToBase64(update);
    if (channel) {
      try {
        channel.postMessage({ type: "YJS_UPDATE", docId: cleanId, updateB64 });
      } catch {}
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: "YJS_UPDATE", docId: cleanId, updateB64 }));
      } catch {}
    }
  };

  doc.on("update", updateHandler);

  return {
    doc,
    yText,
    setLocalText: (nextText: string) => {
      if (destroyed) return;
      applyTextDiffToYText(doc, yText, nextText, "local-editor");
    },
    getText: () => yText.toString(),
    destroy: () => {
      destroyed = true;
      doc.off("update", updateHandler);
      if (channel) {
        channel.onmessage = null;
        try {
          channel.close();
        } catch {}
        channel = null;
      }
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close();
        } catch {}
        ws = null;
      }
      if (idbProvider) {
        try {
          idbProvider.destroy();
        } catch {}
        idbProvider = null;
      }
      doc.destroy();
    },
  };
}
