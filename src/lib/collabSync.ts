/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, useCallback } from "react";

export interface CollabPeer {
  id: string;
  name: string;
  color: string;
  joinedAt: number;
}

export interface SyncSignal {
  type: "SYNC_SIGNAL";
  roomId: string;
  senderId: string;
  store: "sessions" | "projects" | "folders" | "knowledge" | "profiles";
  id?: string;
  timestamp: number;
}

export interface PeerActivity {
  type: "PEER_ACTIVITY";
  roomId: string;
  peerId: string;
  activity: "typing" | "generating" | "idle";
  details?: string;
}

const PEER_COLORS = [
  "#8b5cf6", // Purple
  "#3b82f6", // Blue
  "#10b981", // Emerald
  "#f59e0b", // Amber
  "#f43f5e", // Rose
  "#06b6d4", // Cyan
  "#6366f1", // Indigo
];

export const getOrCreatePeerIdentity = (): { id: string; name: string; color: string } => {
  if (typeof window === "undefined") {
    return { id: "server", name: "Guest", color: "#8b5cf6" };
  }
  try {
    let id = sessionStorage.getItem("uaw-collab-peer-id");
    if (!id) {
      id = "peer-" + Math.random().toString(36).substring(2, 9);
      sessionStorage.setItem("uaw-collab-peer-id", id);
    }
    let name = localStorage.getItem("uaw-collab-peer-name");
    if (!name) {
      const adjectives = ["Curious", "Swift", "Ingenious", "Quantum", "Hyper", "Astral", "Keen"];
      const nouns = ["Architect", "Developer", "Researcher", "Engineer", "Analyst", "Coder"];
      name = `${adjectives[Math.floor(Math.random() * adjectives.length)]} ${nouns[Math.floor(Math.random() * nouns.length)]}`;
      localStorage.setItem("uaw-collab-peer-name", name);
    }
    let color = localStorage.getItem("uaw-collab-peer-color");
    if (!color) {
      color = PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)];
      localStorage.setItem("uaw-collab-peer-color", color);
    }
    return { id, name, color };
  } catch {
    return { id: "anon-" + Date.now(), name: "Local Peer", color: "#8b5cf6" };
  }
};

export const setPeerName = (newName: string) => {
  try {
    localStorage.setItem("uaw-collab-peer-name", newName);
  } catch {}
};

/**
 * Resilient hook for multi-device presence & synchronization
 */
export function useCollabPresence(
  roomId: string = "global",
  onRemoteSync?: (signal: SyncSignal) => void
) {
  const [isConnected, setIsConnected] = useState(false);
  const [peers, setPeers] = useState<CollabPeer[]>([]);
  const [activeActivity, setActiveActivity] = useState<PeerActivity | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<any>(null);
  const reconnectAttemptsRef = useRef(0);
  const hasOpenedRef = useRef(false);
  const onRemoteSyncRef = useRef(onRemoteSync);
  onRemoteSyncRef.current = onRemoteSync;

  const isMountedRef = useRef(true);
  const myIdentity = useRef(getOrCreatePeerIdentity()).current;

  const connect = useCallback(() => {
    if (typeof window === "undefined" || !isMountedRef.current) return;

    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }

    if (socketRef.current) {
      try {
        socketRef.current.close();
      } catch {}
      socketRef.current = null;
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = window.location.host;
    const cleanRoom = encodeURIComponent(roomId || "global");
    const cleanPeerId = encodeURIComponent(myIdentity.id);
    const cleanName = encodeURIComponent(myIdentity.name);
    const cleanColor = encodeURIComponent(myIdentity.color);

    const wsUrl = `${protocol}//${host}/api/sync?room=${cleanRoom}&peerId=${cleanPeerId}&peerName=${cleanName}&color=${cleanColor}`;

    try {
      const ws = new WebSocket(wsUrl);
      socketRef.current = ws;

      ws.onopen = () => {
        if (!isMountedRef.current) {
          try {
            ws.close();
          } catch {}
          return;
        }
        hasOpenedRef.current = true;
        setIsConnected(true);
        reconnectAttemptsRef.current = 0;
      };

      ws.onmessage = (event) => {
        if (!isMountedRef.current) return;
        try {
          if (typeof event.data !== "string" || event.data.length > 1024 * 1024) return;
          const msg = JSON.parse(event.data);
          if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
          if (msg.type === "ROOM_PRESENCE" && Array.isArray(msg.peers)) {
            // Filter out self and malformed entries from remote peers list
            setPeers(
              msg.peers
                .filter(
                  (p: any): p is CollabPeer =>
                    Boolean(p) &&
                    typeof p === "object" &&
                    !Array.isArray(p) &&
                    typeof p.id === "string" &&
                    p.id.length > 0 &&
                    p.id !== myIdentity.id
                )
                .map((p: CollabPeer) => ({
                  id: p.id,
                  name: typeof p.name === "string" && p.name ? p.name : "Collaborator",
                  color: typeof p.color === "string" && p.color ? p.color : "#8b5cf6",
                  joinedAt: typeof p.joinedAt === "number" ? p.joinedAt : Date.now(),
                }))
            );
          } else if (msg.type === "SYNC_SIGNAL") {
            const validStores = new Set(["sessions", "projects", "folders", "knowledge", "profiles"]);
            const senderId = msg.senderId ?? msg.peerId;
            if (
              typeof senderId === "string" &&
              senderId !== myIdentity.id &&
              validStores.has(msg.store) &&
              onRemoteSyncRef.current
            ) {
              onRemoteSyncRef.current(msg);
            }
          } else if (msg.type === "PEER_ACTIVITY") {
            const actorId = msg.peerId ?? msg.senderId;
            const validActivities = new Set(["typing", "generating", "idle"]);
            if (
              typeof actorId === "string" &&
              actorId.length > 0 &&
              actorId !== myIdentity.id &&
              validActivities.has(msg.activity)
            ) {
              if (msg.activity === "idle") {
                setActiveActivity(null);
              } else {
                setActiveActivity({
                  type: "PEER_ACTIVITY",
                  roomId: typeof msg.roomId === "string" ? msg.roomId : roomId,
                  peerId: actorId,
                  activity: msg.activity,
                  details: typeof msg.details === "string" ? msg.details.slice(0, 160) : undefined,
                });
              }
            }
          }
        } catch (e) {
          console.warn("[CollabSync] Parse error", e);
        }
      };

      ws.onclose = (event?: CloseEvent) => {
        if (socketRef.current === ws) {
          socketRef.current = null;
        }
        if (!isMountedRef.current) return;
        setIsConnected(false);
        setPeers([]);
        // Close code 4000 indicates this socket was explicitly superseded/evicted by a newer connection
        if (event?.code === 4000) {
          return;
        }
        reconnectAttemptsRef.current += 1;
        if (!hasOpenedRef.current && reconnectAttemptsRef.current >= 3) {
          return;
        }
        // Exponential backoff reconnect
        const backoff = Math.min(1000 * Math.pow(1.5, reconnectAttemptsRef.current), 12000);
        reconnectTimeoutRef.current = setTimeout(connect, backoff);
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {}
      };
    } catch (err) {
      console.warn("[CollabSync] Connect failed", err);
    }
  }, [roomId, myIdentity]);

  useEffect(() => {
    isMountedRef.current = true;
    connect();
    return () => {
      isMountedRef.current = false;
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      if (socketRef.current) {
        try {
          socketRef.current.close();
        } catch {}
        socketRef.current = null;
      }
    };
  }, [connect]);

  const broadcastSyncSignal = useCallback(
    (store: "sessions" | "projects" | "folders" | "knowledge" | "profiles", id?: string) => {
      if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
        socketRef.current.send(
          JSON.stringify({
            type: "SYNC_SIGNAL",
            store,
            id,
            timestamp: Date.now(),
          })
        );
      }
    },
    []
  );

  const broadcastActivity = useCallback(
    (activity: "typing" | "generating" | "idle", details?: string) => {
      if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
        socketRef.current.send(
          JSON.stringify({
            type: "PEER_ACTIVITY",
            activity,
            details,
          })
        );
      }
    },
    []
  );

  return {
    isConnected,
    peers,
    myIdentity,
    activeActivity,
    broadcastSyncSignal,
    broadcastActivity,
  };
}
