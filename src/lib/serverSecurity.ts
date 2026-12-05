/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface McpUrlValidationResult {
  valid: boolean;
  url?: URL;
  reason?: string;
}

export interface ValidateMcpHttpUrlOptions {
  allowLocalhost?: boolean;
  allowedHosts?: string[];
}

export interface StdioMcpSpecInput {
  command: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
}

export interface SanitizedStdioMcpSpec {
  command: string;
  args: string[];
  cwd?: string;
  env: Record<string, string>;
}

export interface SyncConnectionParams {
  roomId: string;
  peerId: string;
  peerName: string;
  color: string;
}

const ALLOWED_SYNC_TYPES = new Set([
  "SYNC_SIGNAL",
  "PEER_ACTIVITY",
  "YJS_UPDATE",
  "YJS_SYNC_STEP1",
  "YJS_SYNC_STEP2",
]);

const ALLOWED_SYNC_STORES = new Set([
  "sessions",
  "projects",
  "folders",
  "knowledge",
  "profiles",
]);

const DEFAULT_STDIO_ALLOWED_COMMANDS = new Set([
  "npx",
  "uvx",
  "node",
  "python",
  "python3",
  "deno",
  "bun",
  "docker",
]);

const FORBIDDEN_RAW_SHELLS = new Set([
  "sh",
  "bash",
  "zsh",
  "fish",
  "csh",
  "tcsh",
  "ksh",
  "dash",
  "cmd",
  "cmd.exe",
  "powershell",
  "powershell.exe",
  "pwsh",
]);

const SAFE_BASE_ENV_KEYS = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "LANG",
  "LC_ALL",
  "TERM",
  "TMPDIR",
  "TMP",
  "TEMP",
  "SYSTEMROOT",
  "PATHEXT",
  "APPDATA",
  "LOCALAPPDATA",
  "XDG_CACHE_HOME",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
];

const BLOCKED_ENV_KEY_PATTERNS = [
  /^GEMINI_API_KEY$/i,
  /^NODE_OPTIONS$/i,
  /^NODE_EXTRA_CA_CERTS$/i,
  /^LD_/i,
  /^DYLD_/i,
  /^BASH_ENV$/i,
  /^ENV$/i,
  /^IFS$/i,
  /^PYTHONINSPECT$/i,
  /^PYTHONPATH$/i,
  /^PYTHONSTARTUP$/i,
  /^PERL5OPT$/i,
  /^RUBYOPT$/i,
];

export function resolveGeminiModelAlias(rawModel?: string): string {
  const model = typeof rawModel === "string" && rawModel.trim() ? rawModel.trim() : "gemini-4-hydrogen";
  if (model === "gemini-flash" || model === "gemini-flash-latest") {
    return "gemini-4-hydrogen";
  }
  if (model === "gemini-pro" || model === "gemini-pro-latest") {
    return "gemini-4-argon";
  }
  if (model === "gemini-flash-lite" || model === "gemini-flash-lite-latest") {
    return "gemini-3.1-flash-lite";
  }
  return model;
}

export function resolveThinkingLevelName(
  thinking?: string,
  activeModel = "gemini-4-hydrogen"
): "HIGH" | "MEDIUM" | "LOW" | "MINIMAL" | undefined {
  const isThinkingSupported = activeModel.includes("gemini") && !activeModel.includes("1.5");
  if (!isThinkingSupported || !thinking || thinking === "none") {
    return undefined;
  }
  if (thinking === "high") return "HIGH";
  if (thinking === "medium") return "MEDIUM";
  if (thinking === "low") return "LOW";
  if (thinking === "fast") {
    return activeModel.includes("flash-lite") ? "MINIMAL" : "LOW";
  }
  return undefined;
}

export function resolveThinkingMaxOutputTokens(
  maxOutputTokens?: number,
  thinkingLevelName?: "HIGH" | "MEDIUM" | "LOW" | "MINIMAL"
): number | undefined {
  if (
    typeof maxOutputTokens !== "number" ||
    !Number.isFinite(maxOutputTokens) ||
    maxOutputTokens <= 0
  ) {
    return undefined;
  }
  if (!thinkingLevelName) {
    return maxOutputTokens;
  }
  const minHeadroom = thinkingLevelName === "HIGH" ? 2048 : 1024;
  return Math.max(maxOutputTokens, minHeadroom);
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isSafeWebSocketUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "ws:" || parsed.protocol === "wss:";
  } catch {
    return false;
  }
}

function normalizeHostname(hostname: string): string {
  let clean = hostname.trim().toLowerCase();
  if (clean.startsWith("[") && clean.endsWith("]")) {
    clean = clean.slice(1, -1);
  }
  clean = clean.replace(/\.+$/, "");
  if (clean.startsWith("::ffff:")) {
    const mapped = clean.slice(7);
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(mapped)) {
      return mapped;
    }
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
  }
  return clean;
}

function parseIpv4Octets(host: string): number[] | null {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
  const parts = host.split(".").map((n) => Number(n));
  if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return parts;
}

function classifyRestrictedHost(
  hostname: string,
  allowLocalhost: boolean
): string | null {
  const host = normalizeHostname(hostname);
  if (!host) return "Empty hostname";

  if (
    host === "metadata" ||
    host === "metadata.google.internal" ||
    host === "metadata.goog" ||
    host.endsWith(".internal") ||
    host === "169.254.169.254" ||
    host === "100.100.100.200" ||
    host === "fd00:ec2::254"
  ) {
    return `Access to cloud metadata or internal hostname "${host}" is blocked`;
  }

  if (host === "0.0.0.0" || host === "::" || host === "::0") {
    return `Access to unspecified address "${host}" is blocked`;
  }

  const isLoopbackName =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "::1" ||
    host === "0:0:0:0:0:0:0:1";

  const ipv4 = parseIpv4Octets(host);
  if (ipv4) {
    const [a, b] = ipv4;
    if (a === 0) {
      return `Access to unspecified IPv4 range "${host}" is blocked`;
    }
    if (a === 169 && b === 254) {
      return `Access to link-local metadata IPv4 range "${host}" is blocked`;
    }
    if (a === 127) {
      if (!allowLocalhost) {
        return `Loopback MCP target "${host}" is blocked unless ALLOW_LOCALHOST_MCP=true`;
      }
      return null;
    }
    if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) {
      return `Access to private network IPv4 address "${host}" is blocked`;
    }
    if (a === 100 && b >= 64 && b <= 127) {
      return `Access to carrier-grade NAT IPv4 address "${host}" is blocked`;
    }
    return null;
  }

  if (isLoopbackName) {
    if (!allowLocalhost) {
      return `Loopback MCP target "${host}" is blocked unless ALLOW_LOCALHOST_MCP=true`;
    }
    return null;
  }

  // IPv6 link-local (fe80::/10) or unique-local (fc00::/7)
  if (host.includes(":")) {
    const firstHextet = parseInt(host.split(":")[0] || "0", 16);
    if (!Number.isNaN(firstHextet)) {
      if ((firstHextet & 0xffc0) === 0xfe80) {
        return `Access to IPv6 link-local address "${host}" is blocked`;
      }
      if ((firstHextet & 0xfe00) === 0xfc00) {
        return `Access to IPv6 unique-local address "${host}" is blocked`;
      }
    }
  }

  return null;
}

export function validateMcpHttpUrl(
  rawUrl: string,
  options: ValidateMcpHttpUrlOptions = {}
): McpUrlValidationResult {
  if (!rawUrl || typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { valid: false, reason: "Missing required MCP URL" };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: "Invalid MCP URL format" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      valid: false,
      reason: `Unsupported MCP protocol "${parsed.protocol}"; only http: and https: are allowed`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: "Embedded URL credentials are not allowed in MCP endpoints",
    };
  }

  const host = normalizeHostname(parsed.hostname);
  const allowedHosts = (options.allowedHosts || [])
    .map((h) => normalizeHostname(h))
    .filter(Boolean);
  if (allowedHosts.includes(host)) {
    return { valid: true, url: parsed };
  }

  const restrictedReason = classifyRestrictedHost(host, options.allowLocalhost === true);
  if (restrictedReason) {
    return { valid: false, reason: restrictedReason };
  }

  return { valid: true, url: parsed };
}

export function sanitizeStdioMcpSpec(
  input: StdioMcpSpecInput,
  baseEnv: Record<string, string | undefined> = {},
  extraAllowedCommands: string[] = []
): SanitizedStdioMcpSpec {
  const command = String(input.command || "").trim();
  if (!command) {
    throw new Error("Missing stdio MCP command");
  }
  if (/[\0\r\n\t\s;|&$`><]/.test(command)) {
    throw new Error("Invalid characters in stdio MCP command executable");
  }
  if (command.includes("..")) {
    throw new Error("Path traversal segments are not allowed in stdio MCP command");
  }

  const baseName = command.split(/[\\/]/).pop()?.toLowerCase() || "";
  if (FORBIDDEN_RAW_SHELLS.has(baseName)) {
    throw new Error(`Direct interactive shell "${baseName}" is not permitted for stdio MCP`);
  }

  const allowedSet = new Set(DEFAULT_STDIO_ALLOWED_COMMANDS);
  for (const item of extraAllowedCommands) {
    const clean = item.trim().toLowerCase();
    if (clean) allowedSet.add(clean);
  }
  if (!allowedSet.has(baseName)) {
    throw new Error(
      `Executable "${baseName}" is not in the stdio MCP launcher allowlist (${Array.from(allowedSet).join(", ")})`
    );
  }

  const rawArgs = Array.isArray(input.args) ? input.args.map((a) => String(a)) : [];
  if (rawArgs.length > 64) {
    throw new Error("Too many stdio MCP arguments");
  }
  for (const arg of rawArgs) {
    if (/[\0\r\n]/.test(arg) || arg.length > 2048) {
      throw new Error("Invalid control characters or oversized argument in stdio MCP args");
    }
  }

  const firstArg = (rawArgs[0] || "").trim().toLowerCase();
  if (
    (baseName === "node" || baseName === "deno" || baseName === "bun") &&
    (firstArg === "-e" || firstArg === "--eval" || firstArg === "-p" || firstArg === "--print")
  ) {
    throw new Error(`Inline code evaluation flag "${firstArg}" is disallowed for stdio MCP`);
  }
  if ((baseName === "python" || baseName === "python3") && firstArg === "-c") {
    throw new Error('Inline code evaluation flag "-c" is disallowed for python stdio MCP');
  }

  const sanitizedEnv: Record<string, string> = {};
  for (const key of SAFE_BASE_ENV_KEYS) {
    const val = baseEnv[key];
    if (typeof val === "string") {
      sanitizedEnv[key] = val;
    }
  }

  if (input.env && typeof input.env === "object") {
    for (const [rawKey, rawVal] of Object.entries(input.env)) {
      const key = String(rawKey).trim();
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)) continue;
      if (BLOCKED_ENV_KEY_PATTERNS.some((pattern) => pattern.test(key))) {
        throw new Error(`Environment variable "${key}" is restricted in stdio MCP configuration`);
      }
      if (rawVal !== undefined && rawVal !== null) {
        const valStr = String(rawVal);
        if (valStr.length <= 4096 && !valStr.includes("\0")) {
          sanitizedEnv[key] = valStr;
        }
      }
    }
  }

  return {
    command,
    args: rawArgs,
    cwd: input.cwd?.trim() || undefined,
    env: sanitizedEnv,
  };
}

export function sanitizeSyncConnectionParams(searchParams: URLSearchParams): SyncConnectionParams {
  const rawRoom = (searchParams.get("room") || "global").trim();
  const roomId = rawRoom.replace(/[^a-zA-Z0-9._:-]/g, "_").slice(0, 80) || "global";

  const rawPeerId = (searchParams.get("peerId") || `peer-${Date.now()}`).trim();
  const peerId = rawPeerId.replace(/[^a-zA-Z0-9._:-]/g, "_").slice(0, 64) || `peer-${Date.now()}`;

  const rawPeerName = (searchParams.get("peerName") || "Collaborator").trim();
  const peerName = rawPeerName.replace(/[\r\n\t\0]/g, " ").slice(0, 48) || "Collaborator";

  const rawColor = (searchParams.get("color") || "#8b5cf6").trim();
  const color = /^#[0-9a-fA-F]{3,8}$/.test(rawColor) ? rawColor : "#8b5cf6";

  return { roomId, peerId, peerName, color };
}

export function sanitizeSyncRelayFrame(
  rawMsg: unknown,
  peerId: string,
  roomId: string
): Record<string, any> | null {
  if (!rawMsg || typeof rawMsg !== "object" || Array.isArray(rawMsg)) {
    return null;
  }
  const msg = rawMsg as Record<string, any>;
  if (typeof msg.type !== "string" || !ALLOWED_SYNC_TYPES.has(msg.type)) {
    return null;
  }

  const safeFrame: Record<string, any> = {
    type: msg.type,
    senderId: peerId,
    peerId,
    roomId,
    timestamp: typeof msg.timestamp === "number" && Number.isFinite(msg.timestamp) ? msg.timestamp : Date.now(),
  };

  if (typeof msg.store === "string" && ALLOWED_SYNC_STORES.has(msg.store)) {
    safeFrame.store = msg.store;
  }
  if (typeof msg.id === "string" && msg.id.length <= 128) {
    safeFrame.id = msg.id;
  }
  if (typeof msg.activity === "string") {
    safeFrame.activity = msg.activity.slice(0, 32);
  }
  if (typeof msg.details === "string") {
    safeFrame.details = msg.details.slice(0, 160);
  }
  if (typeof msg.action === "string") {
    safeFrame.action = msg.action.slice(0, 64);
  }
  if (typeof msg.sessionId === "string") {
    safeFrame.sessionId = msg.sessionId.slice(0, 128);
  }
  if (typeof msg.docId === "string") {
    safeFrame.docId = msg.docId.slice(0, 128);
  }
  if (typeof msg.update === "string") {
    if (msg.update.length > 512 * 1024) return null;
    safeFrame.update = msg.update;
  } else if (Array.isArray(msg.update) && msg.update.length <= 512 * 1024) {
    safeFrame.update = msg.update;
  }
  if (typeof msg.updateB64 === "string") {
    if (msg.updateB64.length > 512 * 1024) return null;
    safeFrame.updateB64 = msg.updateB64;
  }
  if (typeof msg.stateVector === "string") {
    if (msg.stateVector.length > 64 * 1024) return null;
    safeFrame.stateVector = msg.stateVector;
  } else if (Array.isArray(msg.stateVector) && msg.stateVector.length <= 64 * 1024) {
    safeFrame.stateVector = msg.stateVector;
  }
  if (typeof msg.stateVectorB64 === "string") {
    if (msg.stateVectorB64.length > 64 * 1024) return null;
    safeFrame.stateVectorB64 = msg.stateVectorB64;
  }
  if (
    msg.payload !== undefined &&
    typeof msg.payload === "object" &&
    msg.payload !== null &&
    !Array.isArray(msg.payload)
  ) {
    try {
      if (JSON.stringify(msg.payload).length <= 32 * 1024) {
        safeFrame.payload = msg.payload;
      }
    } catch {
      // ignore unserializable payload
    }
  }

  return safeFrame;
}

export function normalizeMcpCacheKey(
  rawUrl?: string,
  type?: string,
  command?: string
): string {
  const cleanUrl = typeof rawUrl === "string" ? rawUrl.trim() : "";
  if (cleanUrl) {
    if (cleanUrl.startsWith("stdio://")) {
      return cleanUrl;
    }
    try {
      return new URL(cleanUrl).toString();
    } catch {
      return cleanUrl;
    }
  }
  if (type === "stdio" || (typeof command === "string" && command.trim())) {
    const cmd = typeof command === "string" ? command.trim() : "";
    return cmd ? `stdio://${cmd}` : "";
  }
  return "";
}

export function sanitizeGenerationConfig(rawConfig: unknown): Record<string, any> | undefined {
  if (!rawConfig || typeof rawConfig !== "object" || Array.isArray(rawConfig)) {
    return undefined;
  }
  const src = rawConfig as Record<string, unknown>;
  const safe: Record<string, any> = {};

  const clampedRanges: Record<string, { min: number; max: number; integer?: boolean }> = {
    temperature: { min: 0, max: 2 },
    topP: { min: 0, max: 1 },
    topK: { min: 1, max: 1000, integer: true },
    maxOutputTokens: { min: 1, max: 1_048_576, integer: true },
    frequencyPenalty: { min: -2, max: 2 },
    presencePenalty: { min: -2, max: 2 },
    seed: { min: -2_147_483_648, max: 2_147_483_647, integer: true },
  };
  for (const [key, bounds] of Object.entries(clampedRanges)) {
    const val = src[key];
    if (typeof val === "number" && Number.isFinite(val)) {
      const clamped = Math.min(bounds.max, Math.max(bounds.min, val));
      safe[key] = bounds.integer ? Math.trunc(clamped) : clamped;
    }
  }

  if (typeof src.systemInstruction === "string") {
    safe.systemInstruction = src.systemInstruction;
  }
  if (typeof src.responseMimeType === "string" && src.responseMimeType.length <= 128) {
    safe.responseMimeType = src.responseMimeType;
  }
  if (Array.isArray(src.stopSequences)) {
    const cleanStops = src.stopSequences
      .filter((s): s is string => typeof s === "string" && s.length > 0)
      .slice(0, 16);
    if (cleanStops.length > 0) safe.stopSequences = cleanStops;
  }
  if (Array.isArray(src.safetySettings)) {
    safe.safetySettings = src.safetySettings.slice(0, 16);
  }
  if (src.thinkingConfig && typeof src.thinkingConfig === "object" && !Array.isArray(src.thinkingConfig)) {
    const thinkingLevel = (src.thinkingConfig as Record<string, unknown>).thinkingLevel;
    if (typeof thinkingLevel === "string") {
      safe.thinkingConfig = { thinkingLevel };
    }
  }

  return Object.keys(safe).length > 0 ? safe : undefined;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  maxBuckets?: number;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  retryAfterSec: number;
}

export function createFixedWindowRateLimiter(options: RateLimiterOptions) {
  const windowMs = Math.max(1000, options.windowMs);
  const maxRequests = Math.max(1, options.maxRequests);
  const maxBuckets = Math.max(16, options.maxBuckets ?? 2048);
  const buckets = new Map<string, { count: number; resetAt: number }>();

  const check = (key: string, now = Date.now()): RateLimitCheckResult => {
    const bucketKey = (key || "anonymous").slice(0, 128);
    const existing = buckets.get(bucketKey);

    if (!existing || now >= existing.resetAt) {
      if (buckets.size >= maxBuckets) {
        for (const [k, v] of buckets.entries()) {
          if (now >= v.resetAt) buckets.delete(k);
        }
        while (buckets.size >= maxBuckets) {
          const oldestKey = buckets.keys().next().value;
          if (!oldestKey) break;
          buckets.delete(oldestKey);
        }
      }
      const fresh = { count: 1, resetAt: now + windowMs };
      buckets.set(bucketKey, fresh);
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - 1),
        resetAt: fresh.resetAt,
        retryAfterSec: 0,
      };
    }

    if (existing.count >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: existing.resetAt,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - existing.count),
      resetAt: existing.resetAt,
      retryAfterSec: 0,
    };
  };

  const reset = () => {
    buckets.clear();
  };

  return { check, reset, size: () => buckets.size };
}

export function resolveRateLimitClientKey(
  reqIp?: string,
  forwardedFor?: string | string[],
  remoteAddr?: string
): string {
  const rawForwarded = Array.isArray(forwardedFor)
    ? forwardedFor[0]
    : typeof forwardedFor === "string"
      ? forwardedFor.split(",")[0]
      : "";
  const candidate = [rawForwarded, reqIp, remoteAddr]
    .map((v) => (typeof v === "string" ? v.replace(/[\0\r\n\s]/g, "").trim() : ""))
    .find((v) => v.length > 0);
  if (!candidate) return "anonymous";
  const normalized = candidate.startsWith("::ffff:") ? candidate.slice(7) : candidate;
  return (normalized || "anonymous").slice(0, 128);
}

function fnv1aHashHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function formatGeminiMcpFunctionName(serverId?: string, toolName?: string): string {
  const cleanServerId =
    String(serverId || "srv")
      .replace(/[^a-zA-Z0-9_]/g, "_")
      .slice(0, 32) || "srv";
  const rawTool = String(toolName || "tool");
  const cleanTool = rawTool.replace(/[^a-zA-Z0-9_.:-]/g, "_") || "tool";
  const prefix = `mcp_${cleanServerId}_`;
  const combined = `${prefix}${cleanTool}`;
  if (combined.length <= 64) {
    return combined;
  }
  const suffix = `_${fnv1aHashHex(`${cleanServerId}:${rawTool}`).slice(0, 6)}`;
  const availableForTool = Math.max(1, 64 - prefix.length - suffix.length);
  if (prefix.length + suffix.length < 64) {
    return `${prefix}${cleanTool.slice(0, availableForTool)}${suffix}`;
  }
  return `mcp_${fnv1aHashHex(cleanServerId).slice(0, 6)}_${cleanTool}`.slice(0, 64);
}

export interface NormalizedChatContent {
  role: "user" | "model";
  parts: any[];
}

export function normalizeChatContents(messages: unknown): NormalizedChatContent[] {
  if (!Array.isArray(messages)) {
    return [];
  }
  const normalized: NormalizedChatContent[] = [];

  for (const raw of messages) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      continue;
    }
    const m = raw as Record<string, unknown>;
    const role: "user" | "model" = m.role === "model" ? "model" : "user";
    const parts: any[] = [];

    if (Array.isArray(m.files)) {
      for (const file of m.files) {
        if (
          file &&
          typeof file === "object" &&
          typeof (file as any).mimeType === "string" &&
          (file as any).mimeType.trim() &&
          typeof (file as any).data === "string" &&
          (file as any).data.length > 0
        ) {
          parts.push({
            inlineData: {
              mimeType: (file as any).mimeType.trim(),
              data: (file as any).data,
            },
          });
        }
      }
    }

    if (typeof m.content === "string" && m.content.length > 0) {
      parts.push({ text: m.content });
    }

    if (Array.isArray(m.toolCalls)) {
      for (const call of m.toolCalls) {
        if (call && typeof call === "object") {
          parts.push({ functionCall: call });
        }
      }
    }

    if (Array.isArray(m.toolResponses)) {
      for (const resItem of m.toolResponses) {
        if (resItem && typeof resItem === "object") {
          parts.push({ functionResponse: resItem });
        }
      }
    }

    if (parts.length > 0) {
      normalized.push({ role, parts });
    }
  }

  return normalized;
}

export function sanitizeGeminiFunctionName(
  rawName?: string,
  fallback = "custom_tool"
): string {
  const trimmed = typeof rawName === "string" ? rawName.trim() : "";
  let cleaned = trimmed.replace(/[^a-zA-Z0-9_.:-]/g, "_");
  if (!cleaned) {
    cleaned = fallback;
  }
  if (!/^[a-zA-Z_]/.test(cleaned)) {
    cleaned = `fn_${cleaned}`;
  }
  if (cleaned.length <= 64) {
    return cleaned;
  }
  const suffix = `_${fnv1aHashHex(trimmed || cleaned).slice(0, 6)}`;
  return `${cleaned.slice(0, Math.max(1, 64 - suffix.length))}${suffix}`;
}

function extractHostnameFromHeaderValue(rawHost: string): string | null {
  const clean = rawHost.trim();
  if (!clean) return null;
  try {
    const parsed = new URL(`http://${clean}`);
    return normalizeHostname(parsed.hostname);
  } catch {
    return null;
  }
}

export function isAllowedWsOrigin(
  originHeader?: string | string[],
  hostHeader?: string,
  forwardedHostHeader?: string | string[]
): boolean {
  const rawOrigin = Array.isArray(originHeader)
    ? originHeader[0]
    : typeof originHeader === "string"
      ? originHeader
      : "";
  const trimmedOrigin = rawOrigin.trim();
  // Allow programmatic non-browser WebSocket clients that omit Origin
  if (!trimmedOrigin) {
    return true;
  }

  let originHost: string;
  try {
    const parsedOrigin = new URL(trimmedOrigin);
    if (!parsedOrigin.hostname) return false;
    originHost = normalizeHostname(parsedOrigin.hostname);
  } catch {
    return false;
  }

  const candidateHostStrings: string[] = [];
  if (typeof forwardedHostHeader === "string") {
    candidateHostStrings.push(...forwardedHostHeader.split(","));
  } else if (Array.isArray(forwardedHostHeader)) {
    for (const item of forwardedHostHeader) {
      if (typeof item === "string") candidateHostStrings.push(...item.split(","));
    }
  }
  if (typeof hostHeader === "string" && hostHeader.trim()) {
    candidateHostStrings.push(hostHeader);
  }

  const allowedHostnames = new Set<string>();
  for (const candidate of candidateHostStrings) {
    const extracted = extractHostnameFromHeaderValue(candidate);
    if (extracted) allowedHostnames.add(extracted);
  }

  if (allowedHostnames.has(originHost)) {
    return true;
  }

  const loopbackHosts = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0"]);
  if (
    loopbackHosts.has(originHost) &&
    Array.from(allowedHostnames).some((h) => loopbackHosts.has(h))
  ) {
    return true;
  }

  return false;
}

const ALLOWED_MARKDOWN_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

export function sanitizeMarkdownHref(rawHref?: string): string | undefined {
  if (typeof rawHref !== "string") return undefined;
  const cleaned = rawHref.replace(/[\x00-\x1F\x7F]/g, "").trim();
  if (!cleaned) return undefined;

  if (cleaned.startsWith("//")) return undefined;
  if (cleaned.startsWith("#") || cleaned.startsWith("/")) {
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned, "https://localhost.invalid");
    if (!ALLOWED_MARKDOWN_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return undefined;
    }
    return cleaned;
  } catch {
    return undefined;
  }
}

const ALLOWED_MARKDOWN_IMAGE_PROTOCOLS = new Set(["http:", "https:"]);
const SAFE_BASE64_IMAGE_DATA_URL_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;

export function sanitizeMarkdownImageSrc(rawSrc?: string): string | undefined {
  if (typeof rawSrc !== "string") return undefined;
  const cleaned = rawSrc.replace(/[\x00-\x1F\x7F]/g, "").trim();
  if (!cleaned) return undefined;

  // Reject protocol-relative or backslash-tricked relative paths
  if (cleaned.startsWith("//") || cleaned.startsWith("/\\")) {
    return undefined;
  }

  // Safe relative paths starting with a single '/'
  if (cleaned.startsWith("/") && !cleaned.startsWith("//")) {
    return cleaned;
  }

  // Safe base64 image data URIs
  if (SAFE_BASE64_IMAGE_DATA_URL_RE.test(cleaned)) {
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    if (ALLOWED_MARKDOWN_IMAGE_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return parsed.toString();
    }
  } catch {
    // Malformed URL or non-standard protocol
  }

  return undefined;
}

export function normalizeSafeVirtualPath(rawPath: unknown): string | null {
  if (typeof rawPath !== "string") return null;
  const trimmed = rawPath.trim().replace(/\\/g, "/");
  if (!trimmed || trimmed.includes("\0")) return null;
  if (trimmed === "." || trimmed === "./") return ".";

  const hasLeadingSlash = trimmed.startsWith("/");
  const segments = trimmed.split("/");
  const cleanSegments: string[] = [];

  for (const seg of segments) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      return null;
    }
    cleanSegments.push(seg);
  }

  if (cleanSegments.length === 0) return null;
  const joined = cleanSegments.join("/");
  return hasLeadingSlash ? `/${joined}` : joined;
}

export function sanitizeCustomFunctionDeclarations(
  rawTools: unknown,
  maxCount = 64
): Array<{ name: string; description?: string; parameters?: Record<string, any> }> {
  if (!Array.isArray(rawTools)) return [];
  const sanitized: Array<{ name: string; description?: string; parameters?: Record<string, any> }> = [];
  const limit = Math.max(1, Math.min(128, maxCount));

  for (const item of rawTools) {
    if (sanitized.length >= limit) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const decl = item as Record<string, unknown>;
    if (typeof decl.name !== "string" || !decl.name.trim()) continue;

    const cleanDecl: { name: string; description?: string; parameters?: Record<string, any> } = {
      name: sanitizeGeminiFunctionName(decl.name),
    };
    if (typeof decl.description === "string" && decl.description.trim()) {
      cleanDecl.description = decl.description.trim().slice(0, 2048);
    }
    if (
      decl.parameters &&
      typeof decl.parameters === "object" &&
      !Array.isArray(decl.parameters)
    ) {
      cleanDecl.parameters = decl.parameters as Record<string, any>;
    }
    sanitized.push(cleanDecl);
  }

  return sanitized;
}

const HOP_BY_HOP_HEADERS = new Set([
  "host",
  "connection",
  "keep-alive",
  "proxy-connection",
  "proxy-authenticate",
  "proxy-authorization",
  "transfer-encoding",
  "te",
  "trailer",
  "upgrade",
  "content-length",
  "content-type",
]);

export function sanitizeMcpHeaders(rawHeaders?: unknown): Record<string, string> {
  if (!rawHeaders || typeof rawHeaders !== "object" || Array.isArray(rawHeaders)) {
    return {};
  }
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawHeaders as Record<string, unknown>)) {
    const key = String(k).trim();
    if (
      !key ||
      /[\r\n\0]/.test(key) ||
      !/^[a-zA-Z0-9-]+$/.test(key) ||
      HOP_BY_HOP_HEADERS.has(key.toLowerCase())
    ) {
      continue;
    }
    if (v !== undefined && v !== null) {
      const val = String(v).replace(/[\r\n\0]/g, "");
      if (val.length <= 4096) clean[key] = val;
    }
  }
  return clean;
}

export function parseAcceptEncoding(headerValue?: string | string[]): Set<string> {
  const raw = Array.isArray(headerValue)
    ? headerValue.join(",")
    : typeof headerValue === "string"
      ? headerValue
      : "";
  const accepted = new Set<string>();
  if (!raw.trim()) return accepted;

  for (const part of raw.toLowerCase().split(",")) {
    const segments = part.split(";").map((s) => s.trim()).filter(Boolean);
    if (segments.length === 0) continue;
    const coding = segments[0];
    if (!coding) continue;

    let qValue = 1;
    for (let i = 1; i < segments.length; i++) {
      const qMatch = segments[i].match(/^q\s*=\s*([0-9.]+)$/);
      if (qMatch) {
        const parsed = Number(qMatch[1]);
        if (Number.isFinite(parsed)) {
          qValue = parsed;
        }
      }
    }
    if (qValue > 0) {
      accepted.add(coding);
    }
  }
  return accepted;
}

/**
 * Lightweight static check rejecting nested quantifier constructs (e.g. `(a+)+`, `(a*)*`, `([a-z]+){2,}`)
 * that can trigger catastrophic backtracking (ReDoS) on adversarial inputs.
 */
export function hasUnsafeRegexQuantifiers(pattern: string): boolean {
  if (!pattern || typeof pattern !== "string") return false;
  let inCharClass = false;
  const groupHasInnerQuantifier: boolean[] = [];

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (inCharClass) {
      if (ch === "]") inCharClass = false;
      continue;
    }
    if (ch === "[") {
      inCharClass = true;
      continue;
    }
    if (ch === "(") {
      groupHasInnerQuantifier.push(false);
      continue;
    }
    if (ch === ")") {
      const innerHadQuantifier = groupHasInnerQuantifier.pop() ?? false;
      let nextIdx = i + 1;
      const next = pattern[nextIdx];
      let hasOuterQuantifier = next === "+" || next === "*";
      if (!hasOuterQuantifier && next === "?") {
        // `(a+)?` alone is linear unless followed by `+`/`*`
        hasOuterQuantifier = false;
      } else if (!hasOuterQuantifier && next === "{") {
        const braceSlice = pattern.slice(nextIdx, nextIdx + 24);
        const braceMatch = braceSlice.match(/^\{\d+(?:,\d*)?\}/);
        if (braceMatch) {
          hasOuterQuantifier = true;
          nextIdx += braceMatch[0].length - 1;
        }
      }
      if (innerHadQuantifier && hasOuterQuantifier) {
        return true;
      }
      if ((innerHadQuantifier || hasOuterQuantifier) && groupHasInnerQuantifier.length > 0) {
        groupHasInnerQuantifier[groupHasInnerQuantifier.length - 1] = true;
      }
      continue;
    }
    if (ch === "+" || ch === "*") {
      if (groupHasInnerQuantifier.length > 0) {
        groupHasInnerQuantifier[groupHasInnerQuantifier.length - 1] = true;
      }
      // Reject stacked unbounded quantifiers like `a++` or `a+*` (unless lazy `*?` / `+?`)
      const prev = i > 0 ? pattern[i - 1] : "";
      if (prev === "+" || prev === "*") {
        return true;
      }
    } else if (ch === "{") {
      const braceMatch = pattern.slice(i, i + 24).match(/^\{\d+,\d*\}/);
      if (braceMatch && groupHasInnerQuantifier.length > 0) {
        groupHasInnerQuantifier[groupHasInnerQuantifier.length - 1] = true;
      }
    }
  }

  return false;
}

export interface CustomApiAddonConfig {
  url: string;
  method?: string;
  apiKeyHeaderName?: string;
  apiKeyValue?: string;
  apiKeyLocation?: "header" | "query" | "none" | string;
}

export function prepareCustomApiRequest(
  addon: CustomApiAddonConfig,
  args?: Record<string, unknown> | null
): { url: string; method: string; headers: Record<string, string>; body?: string } {
  const method = String(addon.method || "GET").toUpperCase();
  const baseUrl = String(addon.url || "").trim();
  let fetchUrl = baseUrl;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (addon.apiKeyLocation === "header" && addon.apiKeyHeaderName && addon.apiKeyValue) {
    const safeHeaderName = String(addon.apiKeyHeaderName).replace(/[\r\n\0]/g, "").trim();
    const safeHeaderVal = String(addon.apiKeyValue).replace(/[\r\n\0]/g, "");
    if (safeHeaderName && /^[a-zA-Z0-9-]+$/.test(safeHeaderName)) {
      headers[safeHeaderName] = safeHeaderVal;
    }
  } else if (addon.apiKeyLocation === "query" && addon.apiKeyHeaderName && addon.apiKeyValue) {
    const safeParamName = String(addon.apiKeyHeaderName).replace(/[\r\n\0]/g, "").trim();
    const safeParamVal = String(addon.apiKeyValue).replace(/[\r\n\0]/g, "");
    if (safeParamName) {
      try {
        const urlObj = new URL(fetchUrl);
        urlObj.searchParams.set(safeParamName, safeParamVal);
        fetchUrl = urlObj.toString();
      } catch {
        fetchUrl =
          fetchUrl +
          (fetchUrl.includes("?") ? "&" : "?") +
          `${encodeURIComponent(safeParamName)}=${encodeURIComponent(safeParamVal)}`;
      }
    }
  }

  let body: string | undefined;
  if (method === "GET") {
    if (args && typeof args === "object" && !Array.isArray(args)) {
      try {
        const urlObj = new URL(fetchUrl);
        Object.entries(args).forEach(([k, v]) => {
          urlObj.searchParams.set(k, String(v));
        });
        fetchUrl = urlObj.toString();
      } catch {
        const queryStr = Object.entries(args)
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
          .join("&");
        if (queryStr) {
          fetchUrl = fetchUrl + (fetchUrl.includes("?") ? "&" : "?") + queryStr;
        }
      }
    }
  } else {
    body = JSON.stringify(args || {});
  }

  if (!isSafeHttpUrl(fetchUrl)) {
    throw new Error("Custom API URL must use http:// or https://");
  }

  return { url: fetchUrl, method, headers, body };
}

export function stripSecretsFromCustomAddons<T extends Record<string, any>>(addons: unknown): T[] {
  if (!Array.isArray(addons)) return [];
  const clean: T[] = [];
  for (const item of addons) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const copy: Record<string, any> = {};
    for (const [k, v] of Object.entries(item)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      if (k === "apiKeyValue") continue;
      copy[k] = v;
    }
    clean.push(copy as T);
  }
  return clean;
}

export function formatSecretHint(secretValue: string): string {
  const trimmed = typeof secretValue === "string" ? secretValue.trim() : "";
  if (trimmed.length >= 8) {
    return `••••${trimmed.slice(-4)}`;
  }
  return "••••";
}

export function redactSecretValues(text: string, secrets: string[]): string {
  if (!text || typeof text !== "string") return "";
  const candidates = new Set<string>();
  for (const raw of secrets) {
    if (typeof raw !== "string" || !raw) continue;
    if (raw.length >= 3) candidates.add(raw);
    const trimmed = raw.trim();
    if (trimmed.length >= 3) {
      candidates.add(trimmed);
      try {
        const encoded = encodeURIComponent(trimmed);
        if (encoded && encoded !== trimmed) candidates.add(encoded);
      } catch {}
    }
  }
  if (candidates.size === 0) return text;
  const sorted = Array.from(candidates).sort((a, b) => b.length - a.length);
  let output = text;
  for (const secret of sorted) {
    output = output.split(secret).join("[REDACTED]");
  }
  return output;
}

const OPENAPI_ALLOWED_TYPES = new Set([
  "STRING",
  "NUMBER",
  "INTEGER",
  "BOOLEAN",
  "ARRAY",
  "OBJECT",
  "NULL",
]);

const OPENAPI_ALLOWED_KEYS = new Set([
  "type",
  "properties",
  "required",
  "items",
  "enum",
  "description",
  "nullable",
  "format",
]);

export interface OpenApiSchemaValidationResult {
  valid: boolean;
  schema?: Record<string, any>;
  error?: string;
}

export function sanitizeOpenApiResponseSchema(rawInput: unknown): OpenApiSchemaValidationResult {
  let parsed: unknown = rawInput;
  if (typeof rawInput === "string") {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { valid: false, error: "Schema JSON is empty." };
    }
    if (trimmed.length > 256 * 1024) {
      return { valid: false, error: "Schema JSON exceeds 256 KB limit." };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch (err: any) {
      return {
        valid: false,
        error: `Invalid JSON syntax: ${err?.message || "unable to parse schema"}`,
      };
    }
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { valid: false, error: "Root schema must be a JSON object." };
  }

  let nodeCount = 0;
  const MAX_DEPTH = 16;
  const MAX_NODES = 256;

  const sanitizeNode = (node: unknown, pathLabel: string, depth: number): Record<string, any> => {
    if (depth > MAX_DEPTH) {
      throw new Error(`${pathLabel}: exceeds maximum nesting depth (${MAX_DEPTH}).`);
    }
    if (!node || typeof node !== "object" || Array.isArray(node)) {
      throw new Error(`${pathLabel}: schema node must be a JSON object.`);
    }
    nodeCount += 1;
    if (nodeCount > MAX_NODES) {
      throw new Error(`Schema exceeds maximum allowed nodes (${MAX_NODES}).`);
    }

    const src = node as Record<string, unknown>;
    for (const key of Object.keys(src)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") {
        throw new Error(`${pathLabel}: forbidden property name "${key}".`);
      }
      if (!OPENAPI_ALLOWED_KEYS.has(key)) {
        throw new Error(
          `${pathLabel}: unsupported keyword "${key}". Allowed OpenAPI 3.0.3 subset: type, properties, required, items, enum, description, nullable, format.`
        );
      }
    }

    if (typeof src.type !== "string" || !src.type.trim()) {
      throw new Error(`${pathLabel}: missing required "type" string.`);
    }
    const upperType = src.type.trim().toUpperCase();
    if (!OPENAPI_ALLOWED_TYPES.has(upperType)) {
      throw new Error(
        `${pathLabel}: invalid type "${src.type}". Expected one of string, number, integer, boolean, array, object, null.`
      );
    }

    const clean: Record<string, any> = { type: upperType };

    if (src.description !== undefined) {
      if (typeof src.description !== "string") {
        throw new Error(`${pathLabel}.description: must be a string.`);
      }
      const desc = src.description.trim();
      if (desc) clean.description = desc.slice(0, 2048);
    }

    if (src.nullable !== undefined) {
      if (typeof src.nullable !== "boolean") {
        throw new Error(`${pathLabel}.nullable: must be a boolean.`);
      }
      clean.nullable = src.nullable;
    }

    if (src.format !== undefined) {
      if (typeof src.format !== "string" || !src.format.trim()) {
        throw new Error(`${pathLabel}.format: must be a non-empty string.`);
      }
      clean.format = src.format.trim().slice(0, 64);
    }

    if (src.enum !== undefined) {
      if (!Array.isArray(src.enum) || src.enum.length === 0 || src.enum.length > 200) {
        throw new Error(`${pathLabel}.enum: must be a non-empty array (max 200 entries).`);
      }
      const cleanEnum: Array<string | number | boolean | null> = [];
      for (const entry of src.enum) {
        if (
          typeof entry === "string" ||
          (typeof entry === "number" && Number.isFinite(entry)) ||
          typeof entry === "boolean" ||
          entry === null
        ) {
          cleanEnum.push(entry);
        } else {
          throw new Error(`${pathLabel}.enum: values must be string, number, boolean, or null.`);
        }
      }
      clean.enum = cleanEnum;
    }

    if (upperType === "OBJECT") {
      if (!src.properties || typeof src.properties !== "object" || Array.isArray(src.properties)) {
        throw new Error(`${pathLabel}: OBJECT schema must define a non-empty "properties" map.`);
      }
      const propEntries = Object.entries(src.properties as Record<string, unknown>).filter(
        ([k]) => k !== "__proto__" && k !== "constructor" && k !== "prototype"
      );
      if (propEntries.length === 0) {
        throw new Error(`${pathLabel}.properties: OBJECT schema cannot have empty properties.`);
      }
      const cleanProps: Record<string, any> = {};
      for (const [propName, propVal] of propEntries) {
        cleanProps[propName] = sanitizeNode(propVal, `${pathLabel}.properties.${propName}`, depth + 1);
      }
      clean.properties = cleanProps;

      if (src.required !== undefined) {
        if (!Array.isArray(src.required)) {
          throw new Error(`${pathLabel}.required: must be an array of property names.`);
        }
        const cleanRequired: string[] = [];
        for (const reqKey of src.required) {
          if (typeof reqKey !== "string" || !reqKey.trim()) {
            throw new Error(`${pathLabel}.required: entries must be non-empty strings.`);
          }
          if (!Object.prototype.hasOwnProperty.call(cleanProps, reqKey)) {
            throw new Error(
              `${pathLabel}.required: "${reqKey}" is not listed in "${pathLabel}.properties".`
            );
          }
          if (!cleanRequired.includes(reqKey)) {
            cleanRequired.push(reqKey);
          }
        }
        clean.required = cleanRequired;
      }
    } else if (src.properties !== undefined) {
      throw new Error(`${pathLabel}: "properties" is only valid when type is "object".`);
    } else if (src.required !== undefined) {
      throw new Error(`${pathLabel}: "required" is only valid when type is "object".`);
    }

    if (upperType === "ARRAY") {
      if (!src.items || typeof src.items !== "object" || Array.isArray(src.items)) {
        throw new Error(`${pathLabel}: ARRAY schema must define an "items" schema object.`);
      }
      clean.items = sanitizeNode(src.items, `${pathLabel}.items`, depth + 1);
    } else if (src.items !== undefined) {
      throw new Error(`${pathLabel}: "items" is only valid when type is "array".`);
    }

    return clean;
  };

  try {
    const schema = sanitizeNode(parsed, "schema", 0);
    return { valid: true, schema };
  } catch (err: any) {
    return { valid: false, error: err?.message || "Invalid OpenAPI 3.0.3 schema" };
  }
}

export interface ToolConflictResolution {
  tools?: any[];
  notice?: string;
}

export function resolveToolConflictPlan(opts: {
  structuredOutputActive: boolean;
  googleSearchRequested: boolean;
  functionDeclarations: any[];
}): ToolConflictResolution {
  const { structuredOutputActive, googleSearchRequested, functionDeclarations } = opts;
  const hasFunctions = Array.isArray(functionDeclarations) && functionDeclarations.length > 0;

  if (structuredOutputActive) {
    const paused: string[] = [];
    if (googleSearchRequested) paused.push("Google Search");
    if (hasFunctions) paused.push(`${functionDeclarations.length} function declaration(s)`);
    return {
      tools: undefined,
      notice:
        paused.length > 0
          ? `Structured Output (responseSchema) active: paused ${paused.join(" and ")} to guarantee valid JSON output.`
          : undefined,
    };
  }

  if (googleSearchRequested && hasFunctions) {
    return {
      tools: [{ googleSearch: {} }],
      notice: `Google Search grounding cannot be combined with function declarations in a single Gemini call; paused ${functionDeclarations.length} function tool(s) so Google Search can run.`,
    };
  }

  if (googleSearchRequested) {
    return { tools: [{ googleSearch: {} }] };
  }

  if (hasFunctions) {
    return { tools: [{ functionDeclarations }] };
  }

  return { tools: undefined };
}

export interface RedirectValidationResult {
  valid: boolean;
  nextUrl?: string;
  reason?: string;
}

export function resolveValidatedRedirectTarget(
  locationHeader: string,
  currentUrl: string
): RedirectValidationResult {
  const cleanLocation =
    typeof locationHeader === "string"
      ? locationHeader.replace(/[\r\n\0]/g, "").trim()
      : "";
  if (!cleanLocation) {
    return { valid: false, reason: "Redirect response missing Location header" };
  }

  let resolvedUrl: string;
  try {
    resolvedUrl = new URL(cleanLocation, currentUrl).toString();
  } catch {
    return { valid: false, reason: "Redirect Location header is not a valid URL" };
  }

  const check = validateMcpHttpUrl(resolvedUrl, { allowLocalhost: false });
  if (!check.valid || !check.url) {
    return {
      valid: false,
      reason: check.reason || "Redirect target blocked by URL security policy",
    };
  }

  return { valid: true, nextUrl: check.url.toString() };
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  hellip: "...",
  copy: "(c)",
};

export function decodeHtmlEntities(input: string): string {
  if (!input || typeof input !== "string") return "";
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&([a-zA-Z]+);/g, (full, name) => {
      const mapped = NAMED_HTML_ENTITIES[name.toLowerCase()];
      return mapped !== undefined ? mapped : full;
    });
}

export interface ExtractedWebLink {
  label: string;
  url: string;
}

export interface ExtractedWebDocument {
  title: string;
  markdown: string;
  text: string;
  links: ExtractedWebLink[];
}

function stripTagsInline(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, " "))
    .replace(/[ \t]+/g, " ")
    .trim();
}

export function extractWebDocumentFromHtml(
  rawBody: string,
  baseUrl: string,
  contentType = "text/html"
): ExtractedWebDocument {
  const input = typeof rawBody === "string" ? rawBody : "";
  const ct = String(contentType || "").toLowerCase();

  if (ct.includes("application/json")) {
    let pretty = input;
    try {
      pretty = JSON.stringify(JSON.parse(input), null, 2);
    } catch {
      pretty = input;
    }
    const capped = pretty.slice(0, 120_000);
    return {
      title: baseUrl,
      markdown: "```json\n" + capped + "\n```",
      text: capped,
      links: [],
    };
  }

  const looksLikeHtml =
    ct.includes("html") ||
    ct.includes("xhtml") ||
    /<(?:!doctype|html|head|body|article|main|p|h[1-6]|div)\b/i.test(input.slice(0, 4096));

  if (!looksLikeHtml) {
    const cleanText = input.replace(/\r\n/g, "\n").trim().slice(0, 120_000);
    return {
      title: baseUrl,
      markdown: cleanText,
      text: cleanText,
      links: [],
    };
  }

  const titleMatch = input.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTagsInline(titleMatch[1]) || baseUrl : baseUrl;

  const cleanedHtml = input
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|iframe|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");

  const links: ExtractedWebLink[] = [];
  const seenUrls = new Set<string>();
  const linkRegex = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = linkRegex.exec(cleanedHtml)) !== null && links.length < 60) {
    const rawHref = (linkMatch[1] ?? linkMatch[2] ?? linkMatch[3] ?? "").trim();
    const label = stripTagsInline(linkMatch[4] || "");
    if (!rawHref || rawHref.startsWith("#")) continue;
    try {
      const resolved = new URL(decodeHtmlEntities(rawHref), baseUrl).toString();
      if (!isSafeHttpUrl(resolved) || seenUrls.has(resolved)) continue;
      seenUrls.add(resolved);
      links.push({
        label: label || resolved,
        url: resolved,
      });
    } catch {
      // ignore invalid relative/malformed href
    }
  }

  let mdSource = cleanedHtml
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, lvl, inner) => {
      const heading = stripTagsInline(inner);
      return heading ? `\n\n${"#".repeat(Number(lvl))} ${heading}\n\n` : "\n\n";
    })
    .replace(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi, (_m, h1, h2, h3, inner) => {
      const label = stripTagsInline(inner);
      const rawHref = (h1 ?? h2 ?? h3 ?? "").trim();
      if (!label) return "";
      try {
        const resolved = new URL(decodeHtmlEntities(rawHref), baseUrl).toString();
        if (isSafeHttpUrl(resolved)) {
          return `[${label}](${resolved})`;
        }
      } catch {
        // fallback to plain label
      }
      return label;
    })
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner) => {
      const item = stripTagsInline(inner);
      return item ? `\n- ${item}` : "";
    })
    .replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner) => {
      const quote = stripTagsInline(inner);
      return quote ? `\n\n> ${quote}\n\n` : "\n\n";
    })
    .replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_m, inner) => {
      const code = decodeHtmlEntities(inner.replace(/<[^>]+>/g, "")).trim();
      return code ? `\n\n\`\`\`\n${code}\n\`\`\`\n\n` : "";
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|section|article|main|header|footer|aside|tr|table|ul|ol)>/gi, "\n\n")
    .replace(/<(?:p|div|section|article|main|tr)\b[^>]*>/gi, "\n");

  const markdown = decodeHtmlEntities(mdSource.replace(/<[^>]+>/g, " "))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 120_000);

  const plainSource = cleanedHtml
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|section|article|h[1-6]|li|tr)>/gi, "\n");
  const text = decodeHtmlEntities(plainSource.replace(/<[^>]+>/g, " "))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 120_000);

  return {
    title,
    markdown: markdown || text,
    text: text || markdown,
    links,
  };
}

export interface DuckDuckGoSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export function parseDuckDuckGoHtmlResults(
  html: string,
  maxResults = 12
): DuckDuckGoSearchResult[] {
  if (!html || typeof html !== "string") return [];
  const limit = Math.max(1, Math.min(25, maxResults));
  const results: DuckDuckGoSearchResult[] = [];
  const seen = new Set<string>();

  const anchorRegex =
    /<a\b[^>]*class=["'][^"']*result__a[^"']*["'][^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;

  while ((match = anchorRegex.exec(html)) !== null && results.length < limit) {
    let rawHref = decodeHtmlEntities((match[1] ?? match[2] ?? "").trim());
    if (rawHref.startsWith("//")) {
      rawHref = `https:${rawHref}`;
    } else if (rawHref.startsWith("/")) {
      rawHref = `https://duckduckgo.com${rawHref}`;
    }

    if (rawHref.includes("uddg=")) {
      try {
        const parsedDdg = new URL(rawHref);
        const unwrapped = parsedDdg.searchParams.get("uddg");
        if (unwrapped) {
          rawHref = unwrapped;
        }
      } catch {
        const parts = rawHref.split("uddg=");
        if (parts[1]) {
          try {
            rawHref = decodeURIComponent(parts[1].split("&")[0]);
          } catch {
            // keep rawHref
          }
        }
      }
    }

    if (!isSafeHttpUrl(rawHref) || seen.has(rawHref)) continue;
    seen.add(rawHref);

    const title = stripTagsInline(match[3] || "") || rawHref;
    const tailWindow = html.slice(match.index, Math.min(html.length, match.index + 2400));
    const snippetMatch = tailWindow.match(
      /class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div|span)>/i
    );
    const snippet = snippetMatch
      ? stripTagsInline(snippetMatch[1]) || "No summary available."
      : "No summary available.";

    results.push({ title, url: rawHref, snippet });
  }

  return results;
}



