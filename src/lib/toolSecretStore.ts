/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "node:fs";
import path from "node:path";
import {
  formatSecretHint,
  redactSecretValues,
  sanitizeMcpHeaders,
  validateMcpHttpUrl,
} from "./serverSecurity";

export interface StoredToolSecret {
  toolId: string;
  headerName: string;
  queryParamName?: string;
  secretValue: string;
  hint: string;
  updatedAt: number;
}

export interface ToolSecretStatus {
  configured: boolean;
  toolId: string;
  headerName: string;
  queryParamName?: string;
  hint: string;
  updatedAt: number;
}

export interface SetToolSecretInput {
  toolId: unknown;
  headerName?: unknown;
  queryParamName?: unknown;
  secretValue: unknown;
}

const VALID_TOOL_ID_RE = /^[a-zA-Z0-9._-]{1,128}$/;
const VALID_HEADER_NAME_RE = /^[a-zA-Z0-9-]{1,128}$/;
const FORBIDDEN_SECRET_HEADERS = new Set([
  "host",
  "connection",
  "keep-alive",
  "transfer-encoding",
  "content-length",
  "upgrade",
]);
const MAX_TOOL_EXEC_RESPONSE_BYTES = 1024 * 1024;
const ALLOWED_TOOL_HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

export class ToolSecretStore {
  private readonly secrets = new Map<string, StoredToolSecret>();
  private readonly filePath: string | null;

  constructor(filePath?: string | null) {
    this.filePath =
      filePath === null
        ? null
        : filePath || path.resolve(process.cwd(), ".uaw-tool-secrets.json");
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!this.filePath) return;
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, "utf8");
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
      for (const [key, val] of Object.entries(parsed as Record<string, any>)) {
        if (!VALID_TOOL_ID_RE.test(key)) continue;
        if (!val || typeof val !== "object" || Array.isArray(val)) continue;
        const secretValue = typeof val.secretValue === "string" ? val.secretValue : "";
        if (!secretValue) continue;
        const headerName = typeof val.headerName === "string" ? val.headerName.trim() : "";
        const queryParamName =
          typeof val.queryParamName === "string" ? val.queryParamName.trim() : undefined;
        if (!headerName && !queryParamName) continue;
        this.secrets.set(key, {
          toolId: key,
          headerName,
          ...(queryParamName ? { queryParamName } : {}),
          secretValue,
          hint: typeof val.hint === "string" && val.hint ? val.hint : formatSecretHint(secretValue),
          updatedAt:
            typeof val.updatedAt === "number" && Number.isFinite(val.updatedAt)
              ? val.updatedAt
              : Date.now(),
        });
      }
    } catch (err: any) {
      console.warn("[ToolSecretStore] Failed loading secrets file (continuing in-memory):", err?.message || err);
    }
  }

  private persistToDisk(): void {
    if (!this.filePath) return;
    try {
      const serialized: Record<string, StoredToolSecret> = {};
      for (const [k, v] of this.secrets.entries()) {
        serialized[k] = v;
      }
      fs.writeFileSync(this.filePath, JSON.stringify(serialized, null, 2), {
        encoding: "utf8",
        mode: 0o600,
      });
      try {
        fs.chmodSync(this.filePath, 0o600);
      } catch {}
    } catch (err: any) {
      console.warn("[ToolSecretStore] Disk write unavailable, retaining secrets in memory:", err?.message || err);
    }
  }

  public setSecret(input: SetToolSecretInput): ToolSecretStatus {
    const toolId = typeof input.toolId === "string" ? input.toolId.trim() : "";
    if (!VALID_TOOL_ID_RE.test(toolId)) {
      throw new Error("Invalid toolId: must be 1-128 alphanumeric, '.', '_', or '-' characters.");
    }

    const rawSecret = typeof input.secretValue === "string" ? input.secretValue.replace(/[\r\n\0]/g, "") : "";
    if (!rawSecret || rawSecret.length > 16384) {
      throw new Error("Invalid secretValue: must be a non-empty string under 16 KB.");
    }

    const headerName =
      typeof input.headerName === "string"
        ? input.headerName.replace(/[\r\n\0]/g, "").trim()
        : "";
    const queryParamName =
      typeof input.queryParamName === "string"
        ? input.queryParamName.replace(/[\r\n\0]/g, "").trim()
        : "";

    if (!headerName && !queryParamName) {
      throw new Error("Specify either headerName or queryParamName for secret injection.");
    }
    if (headerName) {
      if (!VALID_HEADER_NAME_RE.test(headerName) || FORBIDDEN_SECRET_HEADERS.has(headerName.toLowerCase())) {
        throw new Error(`Invalid or disallowed headerName "${headerName}".`);
      }
    }
    if (queryParamName && queryParamName.length > 128) {
      throw new Error("queryParamName exceeds 128 characters.");
    }

    const hint = formatSecretHint(rawSecret);
    const updatedAt = Date.now();
    const record: StoredToolSecret = {
      toolId,
      headerName,
      ...(queryParamName ? { queryParamName } : {}),
      secretValue: rawSecret,
      hint,
      updatedAt,
    };
    this.secrets.set(toolId, record);
    this.persistToDisk();

    return {
      configured: true,
      toolId,
      headerName,
      ...(queryParamName ? { queryParamName } : {}),
      hint,
      updatedAt,
    };
  }

  public getStatusMap(): Record<string, ToolSecretStatus> {
    const status: Record<string, ToolSecretStatus> = {};
    for (const [toolId, entry] of this.secrets.entries()) {
      status[toolId] = {
        configured: true,
        toolId,
        headerName: entry.headerName,
        ...(entry.queryParamName ? { queryParamName: entry.queryParamName } : {}),
        hint: entry.hint,
        updatedAt: entry.updatedAt,
      };
    }
    return status;
  }

  public deleteSecret(toolId: string): boolean {
    const cleanId = typeof toolId === "string" ? toolId.trim() : "";
    if (!cleanId) return false;
    const existed = this.secrets.delete(cleanId);
    if (existed) {
      this.persistToDisk();
    }
    return existed;
  }

  public getSecretForExecution(toolId: string): StoredToolSecret | undefined {
    const cleanId = typeof toolId === "string" ? toolId.trim() : "";
    if (!cleanId) return undefined;
    return this.secrets.get(cleanId);
  }
}

export interface ExecuteServerToolRequestInput {
  toolId?: unknown;
  url?: unknown;
  method?: unknown;
  headers?: unknown;
  queryParamMap?: unknown;
  bodyTemplate?: unknown;
  args?: unknown;
}

export interface ExecuteServerToolResponse {
  ok: boolean;
  status: number;
  statusText?: string;
  resultText: string;
  error?: string;
}

function interpolateBodyTemplate(template: string, args: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(args, key)) return "";
    const val = args[key];
    if (val === undefined || val === null) return "";
    return typeof val === "string" ? val : JSON.stringify(val);
  });
}

async function readBoundedStreamText(response: Response, maxBytes = MAX_TOOL_EXEC_RESPONSE_BYTES): Promise<string> {
  const contentLenHeader = Number(response.headers?.get?.("content-length") || "0");
  if (Number.isFinite(contentLenHeader) && contentLenHeader > maxBytes) {
    await response.body?.cancel?.().catch(() => {});
    throw new Error(`Tool response exceeds ${maxBytes} byte limit`);
  }
  const reader = response.body?.getReader?.();
  if (!reader) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      return text.slice(0, maxBytes) + "\n...[truncated at 1 MB]";
    }
    return text;
  }
  const decoder = new TextDecoder("utf-8");
  let totalBytes = 0;
  let result = "";
  let truncated = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        result += decoder.decode();
        break;
      }
      const chunkLen = value?.byteLength || 0;
      if (totalBytes + chunkLen > maxBytes) {
        const remaining = maxBytes - totalBytes;
        if (remaining > 0 && value) {
          result += decoder.decode(value.subarray(0, remaining), { stream: true });
        }
        result += decoder.decode();
        truncated = true;
        break;
      }
      totalBytes += chunkLen;
      result += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return truncated ? `${result}\n...[truncated at 1 MB]` : result;
}

export async function executeServerToolRequest(
  input: ExecuteServerToolRequestInput,
  opts: {
    secretStore: ToolSecretStore;
    fetchFn?: typeof fetch;
    allowLocalhost?: boolean;
    allowedHosts?: string[];
  }
): Promise<{ statusCode: number; payload: ExecuteServerToolResponse }> {
  const rawUrl = typeof input.url === "string" ? input.url.trim() : "";
  if (!rawUrl) {
    return {
      statusCode: 400,
      payload: { ok: false, status: 400, resultText: "", error: "Missing required tool endpoint URL." },
    };
  }

  const urlCheck = validateMcpHttpUrl(rawUrl, {
    allowLocalhost: opts.allowLocalhost,
    allowedHosts: opts.allowedHosts,
  });
  if (!urlCheck.valid || !urlCheck.url) {
    return {
      statusCode: 400,
      payload: {
        ok: false,
        status: 400,
        resultText: "",
        error: urlCheck.reason || "Blocked tool endpoint URL.",
      },
    };
  }

  const method =
    typeof input.method === "string" && input.method.trim()
      ? input.method.trim().toUpperCase()
      : "GET";
  if (!ALLOWED_TOOL_HTTP_METHODS.has(method)) {
    return {
      statusCode: 400,
      payload: {
        ok: false,
        status: 400,
        resultText: "",
        error: `Unsupported HTTP method "${method}".`,
      },
    };
  }

  const safeArgs =
    input.args && typeof input.args === "object" && !Array.isArray(input.args)
      ? (input.args as Record<string, unknown>)
      : {};

  const toolId = typeof input.toolId === "string" ? input.toolId.trim() : "";
  const storedSecret = toolId ? opts.secretStore.getSecretForExecution(toolId) : undefined;
  const secretsToRedact = storedSecret ? [storedSecret.secretValue] : [];

  const targetUrl = new URL(urlCheck.url.toString());
  const sanitizedHeaders = sanitizeMcpHeaders(input.headers);
  const outboundHeaders: Record<string, string> = {
    ...sanitizedHeaders,
  };

  // Apply explicit query parameter mapping when configured
  const mappedArgKeys = new Set<string>();
  if (
    input.queryParamMap &&
    typeof input.queryParamMap === "object" &&
    !Array.isArray(input.queryParamMap)
  ) {
    for (const [paramName, rawSource] of Object.entries(
      input.queryParamMap as Record<string, unknown>
    )) {
      const cleanParam = String(paramName).replace(/[\r\n\0]/g, "").trim();
      if (!cleanParam) continue;
      if (typeof rawSource === "string" && Object.prototype.hasOwnProperty.call(safeArgs, rawSource)) {
        mappedArgKeys.add(rawSource);
        const val = safeArgs[rawSource];
        if (val !== undefined && val !== null) {
          targetUrl.searchParams.set(cleanParam, String(val));
        }
      } else if (rawSource !== undefined && rawSource !== null) {
        targetUrl.searchParams.set(cleanParam, String(rawSource));
      }
    }
  }

  let body: string | undefined;
  if (method === "GET" || method === "DELETE") {
    for (const [k, v] of Object.entries(safeArgs)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      if (mappedArgKeys.has(k)) continue;
      if (v !== undefined && v !== null) {
        targetUrl.searchParams.set(k, String(v));
      }
    }
  } else {
    outboundHeaders["Content-Type"] = "application/json";
    if (typeof input.bodyTemplate === "string" && input.bodyTemplate.trim()) {
      body = interpolateBodyTemplate(input.bodyTemplate, safeArgs);
    } else {
      body = JSON.stringify(safeArgs);
    }
  }

  // Inject stored secret strictly server-side immediately before dispatch
  if (storedSecret) {
    if (storedSecret.queryParamName) {
      targetUrl.searchParams.set(storedSecret.queryParamName, storedSecret.secretValue);
    } else if (storedSecret.headerName) {
      outboundHeaders[storedSecret.headerName] = storedSecret.secretValue;
    }
  }

  const doFetch = opts.fetchFn ?? fetch;
  const controller = new AbortController();
  const timeoutTimer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await doFetch(targetUrl.toString(), {
      method,
      headers: outboundHeaders,
      ...(body !== undefined ? { body } : {}),
      redirect: "manual",
      signal: controller.signal,
    });

    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel?.().catch(() => {});
      return {
        statusCode: 502,
        payload: {
          ok: false,
          status: response.status,
          resultText: "",
          error: "Blocked HTTP redirect from external tool endpoint.",
        },
      };
    }

    const rawText = await readBoundedStreamText(response, MAX_TOOL_EXEC_RESPONSE_BYTES);
    const redactedText = redactSecretValues(rawText, secretsToRedact);

    if (!response.ok) {
      const redactedErr = redactSecretValues(
        `API HTTP Error: ${response.status} ${response.statusText || ""}`.trim(),
        secretsToRedact
      );
      return {
        statusCode: 200,
        payload: {
          ok: false,
          status: response.status,
          statusText: response.statusText,
          resultText: redactedText,
          error: redactedErr,
        },
      };
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        status: response.status,
        statusText: response.statusText,
        resultText: redactedText,
      },
    };
  } catch (err: any) {
    const isTimeout = err?.name === "AbortError";
    const rawMsg = isTimeout ? "Tool request timed out after 15s" : err?.message || "Tool request failed";
    return {
      statusCode: 200,
      payload: {
        ok: false,
        status: isTimeout ? 504 : 502,
        resultText: "",
        error: redactSecretValues(rawMsg, secretsToRedact),
      },
    };
  } finally {
    clearTimeout(timeoutTimer);
  }
}
