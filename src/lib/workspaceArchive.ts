/**
 * Portable Workspace Archive, Attachment & Export Utilities
 * Centralizes .uaw-project.json serialization/validation, Markdown session export,
 * UTF-8 Base64 encoding/decoding, and browser Blob downloads.
 */

import type { ChatSession, Folder, KnowledgeItem, Project } from "./db";
import type { VirtualFsNode } from "./wasmShell";
import type { GitRepoState } from "./gitEngine";
import { normalizeSafeVirtualPath } from "./serverSecurity";

export interface PortableProjectPackage {
  schema: "uaw-project-v1";
  exportedAt: number;
  project: Project;
  sessions: ChatSession[];
  knowledge: KnowledgeItem[];
}

export function createTimestampedSlug(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(
    date.getHours()
  )}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export function sanitizeFileSlug(name: string, fallback = "untitled"): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9_\-\s]/g, "")
    .trim()
    .replace(/\s+/g, "_");
  return cleaned || fallback;
}

export function getNestedFolderIds(folders: Pick<Folder, "id" | "parentId">[], rootFolderId: string): string[] {
  const visited = new Set<string>();
  const stack = [rootFolderId];
  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (visited.has(currentId)) continue;
    visited.add(currentId);
    for (const folder of folders) {
      if (folder.parentId === currentId && !visited.has(folder.id)) {
        stack.push(folder.id);
      }
    }
  }
  return Array.from(visited);
}

export function buildFolderBackupPayload(
  folders: Folder[],
  sessions: ChatSession[],
  folderId?: string,
  extras?: {
    workspaceFiles?: Record<string, VirtualFsNode>;
    gitRepos?: GitRepoState[];
  }
): {
  type: "lm-workspace-folder-backup" | "lm-workspace-full-backup";
  folder?: string;
  sessions: ChatSession[];
  workspaceFiles?: Record<string, VirtualFsNode>;
  gitRepos?: GitRepoState[];
} {
  if (!folderId) {
    return {
      type: "lm-workspace-full-backup",
      sessions,
      ...(extras?.workspaceFiles && Object.keys(extras.workspaceFiles).length > 0
        ? { workspaceFiles: extras.workspaceFiles }
        : {}),
      ...(extras?.gitRepos && extras.gitRepos.length > 0
        ? { gitRepos: extras.gitRepos }
        : {}),
    };
  }
  const folderIds = getNestedFolderIds(folders, folderId);
  const targetFolder = folders.find((f) => f.id === folderId);
  return {
    type: "lm-workspace-folder-backup",
    folder: targetFolder?.name,
    sessions: sessions.filter((s) => s.folderId && folderIds.includes(s.folderId)),
  };
}

export async function buildSessionsZipBlob(options: {
  sessions: ChatSession[];
  includeMetadata?: boolean;
  jsonBackup?: Record<string, unknown>;
  workspaceFiles?: Record<string, VirtualFsNode>;
  gitRepos?: GitRepoState[];
}): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  if (options.jsonBackup) {
    zip.file("backup.json", JSON.stringify(options.jsonBackup, null, 2));
  }
  const chatsFolder = zip.folder("chats");
  if (chatsFolder) {
    const includeMetadata = options.includeMetadata !== false;
    for (const session of options.sessions) {
      const title = sanitizeFileSlug(session.title, session.id.slice(0, 8));
      const safeIdSuffix = sanitizeFileSlug(String(session.id || "").slice(0, 4), "item");
      chatsFolder.file(
        `${title}_${safeIdSuffix}.md`,
        buildSessionMarkdownExport(session, includeMetadata)
      );
    }
  }
  if (options.workspaceFiles) {
    const vfsFolder = zip.folder("workspace_files");
    if (vfsFolder) {
      for (const [rawPath, node] of Object.entries(options.workspaceFiles)) {
        if (!node || node.type !== "file") continue;
        const safePath = normalizeSafeVirtualPath(rawPath)?.replace(/^\/+/, "");
        if (!safePath || safePath === ".") continue;
        vfsFolder.file(safePath, node.content || "");
      }
    }
  }
  if (options.gitRepos && options.gitRepos.length > 0) {
    zip.file("git_repos.json", JSON.stringify(options.gitRepos, null, 2));
  }
  return zip.generateAsync({ type: "blob" });
}

export function parseKnowledgeImportPayload(rawJson: string): KnowledgeItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("Invalid JSON in knowledge import payload.");
  }
  let candidates: unknown[];
  if (Array.isArray(parsed)) {
    candidates = parsed;
  } else if (parsed && typeof parsed === "object" && Array.isArray((parsed as { knowledge?: unknown[] }).knowledge)) {
    candidates = (parsed as { knowledge: unknown[] }).knowledge;
  } else {
    throw new Error("Invalid knowledge export format.");
  }

  const normalized: KnowledgeItem[] = [];
  for (const entry of candidates) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const item = entry as Partial<KnowledgeItem>;
    if (!item.subject || typeof item.subject !== "string" || !item.subject.trim()) continue;
    normalized.push({
      id: item.id && typeof item.id === "string" && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
      subject: item.subject.trim(),
      description:
        typeof item.description === "string" && item.description.trim()
          ? item.description
          : "No description provided.",
      content: typeof item.content === "string" ? item.content : "",
      tags: Array.isArray(item.tags) ? item.tags.filter((t): t is string => typeof t === "string") : [],
      createdAt:
        typeof item.createdAt === "number" && Number.isFinite(item.createdAt)
          ? item.createdAt
          : Date.now(),
    });
  }
  return normalized;
}

export function serializeProjectBundle(
  project: Project,
  sessions: ChatSession[],
  knowledge: KnowledgeItem[],
  exportedAt: number = Date.now()
): PortableProjectPackage {
  const projSessions = sessions.filter((s) => s.projectId === project.id);
  const lowerProjName = project.name.toLowerCase();
  const projKnowledge = knowledge.filter((k) =>
    k.tags?.some((t) => t.toLowerCase() === lowerProjName)
  );

  return {
    schema: "uaw-project-v1",
    exportedAt,
    project,
    sessions: projSessions,
    knowledge: projKnowledge,
  };
}

export function parseAndValidateProjectBundle(jsonText: string): {
  project: Project;
  sessions: ChatSession[];
  knowledge: KnowledgeItem[];
} {
  let data: any;
  try {
    data = JSON.parse(jsonText);
  } catch {
    throw new Error("Invalid JSON in project package.");
  }
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    !data.project ||
    typeof data.project !== "object" ||
    Array.isArray(data.project) ||
    typeof data.project.name !== "string" ||
    !data.project.name.trim()
  ) {
    throw new Error("Invalid project package format. Missing project metadata.");
  }

  return {
    project: data.project as Project,
    sessions: Array.isArray(data.sessions)
      ? data.sessions.filter(
          (s: any) => s && typeof s === "object" && !Array.isArray(s) && Array.isArray(s.messages)
        )
      : [],
    knowledge: Array.isArray(data.knowledge)
      ? data.knowledge.filter(
          (k: any) => k && typeof k === "object" && !Array.isArray(k) && typeof k.content === "string"
        )
      : [],
  };
}

export function buildSessionMarkdownExport(
  session: ChatSession,
  includeMetadata: boolean = true
): string {
  const modelUsed = session.params?.model || "unknown";
  const tempUsed = session.params?.temperature ?? 0.7;
  const lastUpdatedStr = new Date(session.updatedAt || Date.now()).toISOString();
  const msgs = session.messages || [];

  let mdContent = "";
  if (includeMetadata) {
    mdContent += `---\n`;
    mdContent += `app: "LM Workspace"\n`;
    mdContent += `title: ${JSON.stringify(session.title)}\n`;
    mdContent += `model: "${modelUsed}"\n`;
    mdContent += `temperature: ${tempUsed}\n`;
    mdContent += `last_updated: "${lastUpdatedStr}"\n`;
    mdContent += `message_count: ${msgs.length}\n`;
    mdContent += `---\n\n`;
  }

  mdContent +=
    `# ${session.title}\n\n` +
    msgs
      .map((m) => {
        let block = `### ${m.role === "user" ? "User" : "Assistant"}\n\n${m.content}\n\n`;
        if (m.files && m.files.length > 0) {
          const names = m.files.map((f: any) => f?.name || "unnamed").join(", ");
          block += `*Attachments: ${names}*\n\n`;
        }
        if (m.notes && m.notes.length > 0) {
          const notesText = m.notes
            .map((n: any) => n?.text || "")
            .filter(Boolean)
            .join("; ");
          if (notesText) {
            block += `*Notes: ${notesText}*\n\n`;
          }
        }
        return block;
      })
      .join("---\n\n");

  return mdContent;
}

export function buildSessionTranscriptAttachment(session: ChatSession): {
  mimeType: string;
  data: string;
  name: string;
} {
  const title = session.title || "Untitled Chat";
  let text = `# Chat Transcript: ${title}\n`;
  text += `Date: ${new Date(session.updatedAt || Date.now()).toLocaleString()}\n\n`;

  if (session.messages && session.messages.length > 0) {
    session.messages.forEach((msg) => {
      const roleName = msg.role === "user" ? "User" : "Assistant";
      text += `### [${roleName}]\n${msg.content}\n\n`;
    });
  } else {
    text += "(No messages in this conversation)\n";
  }

  const sanitizedTitle = title.replace(/[^\w\s-]/g, "").slice(0, 25).trim();
  return {
    mimeType: "text/plain",
    data: encodeUtf8ToBase64(text),
    name: `Chat - ${sanitizedTitle || "Untitled"}.txt`,
  };
}

export function buildPastedTextAttachment(rawText: string, dateLabel?: string): {
  mimeType: string;
  data: string;
  name: string;
} {
  const cleanLabel = rawText
    .slice(0, 20)
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\r\n]+/g, " ");
  const datePart = dateLabel || new Date().toLocaleDateString();
  return {
    mimeType: "text/plain",
    data: encodeUtf8ToBase64(rawText),
    name: `Paste ${datePart} - ${cleanLabel || "Snippet"}.txt`,
  };
}

export function encodeUtf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function decodeBase64ToUint8Array(base64Data: string): Uint8Array {
  const byteString = atob(base64Data);
  const ia = new Uint8Array(byteString.length);
  for (let i = 0; i < byteString.length; i++) {
    ia[i] = byteString.charCodeAt(i);
  }
  return ia;
}

const TEXT_ATTACHMENT_EXT_RE =
  /\.(txt|md|markdown|json|csv|py|ts|tsx|js|jsx|tex|ya?ml|sql|sh|css|html|xml|log|ini|toml|env)$/i;

export function isTextAttachment(file: { mimeType?: string; name?: string }): boolean {
  const mime = (file.mimeType || "").toLowerCase();
  if (mime.startsWith("text/") || mime === "application/json" || mime === "application/xml") {
    return true;
  }
  return TEXT_ATTACHMENT_EXT_RE.test(file.name || "");
}

export function decodeTextAttachment(base64Data: string): string {
  if (!base64Data) return "";
  try {
    const bytes = decodeBase64ToUint8Array(base64Data);
    return new TextDecoder().decode(bytes);
  } catch {
    return "";
  }
}

export function updateTextAttachment(
  attachment: { mimeType: string; data: string; name: string },
  nextText: string,
  nextName?: string
): { mimeType: string; data: string; name: string } {
  const cleanName = nextName !== undefined ? nextName.trim() || attachment.name : attachment.name;
  return {
    mimeType: attachment.mimeType || "text/plain",
    data: encodeUtf8ToBase64(nextText),
    name: cleanName,
  };
}

export interface TextMatchRange {
  start: number;
  end: number;
}

export function findTextMatchRanges(
  text: string,
  query: string,
  caseSensitive: boolean = false
): TextMatchRange[] {
  if (!query || !text) return [];
  const haystack = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  const ranges: TextMatchRange[] = [];
  let fromIndex = 0;
  while (fromIndex <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, fromIndex);
    if (idx === -1) break;
    ranges.push({ start: idx, end: idx + needle.length });
    fromIndex = idx + Math.max(1, needle.length);
  }
  return ranges;
}

export function replaceAllTextMatches(
  text: string,
  query: string,
  replacement: string,
  caseSensitive: boolean = false
): { text: string; count: number } {
  const ranges = findTextMatchRanges(text, query, caseSensitive);
  if (ranges.length === 0) return { text, count: 0 };
  let out = "";
  let cursor = 0;
  for (const r of ranges) {
    out += text.slice(cursor, r.start) + replacement;
    cursor = r.end;
  }
  out += text.slice(cursor);
  return { text: out, count: ranges.length };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === "undefined") return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  if (document.body) {
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } else {
    a.click();
  }
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
