import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DEFAULT_GENERATION_PARAMS, getModelMaxOutputTokens } from "@/constants/models";
import {
  extractLegacyApiKeySecrets,
  normalizeAppSettings,
  normalizeGenerationParams,
} from "@/constants/settings";
import {
  formatSecretHint,
  redactSecretValues,
  resolveToolConflictPlan,
  sanitizeOpenApiResponseSchema,
  stripSecretsFromCustomAddons,
} from "@/lib/serverSecurity";
import { ToolSecretStore, executeServerToolRequest } from "@/lib/toolSecretStore";
import { executeSandboxedJavaScript } from "@/lib/wasmShell";
import { executeSingleAgentToolCall } from "@/lib/toolExecutor";
import { streamChat } from "@/services/geminiService";

const tempFilesToClean: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  while (tempFilesToClean.length > 0) {
    const file = tempFilesToClean.pop()!;
    try {
      fs.unlinkSync(file);
    } catch {}
  }
});

describe("P53 Parameter Forwarding, Plain-LLM Defaults, OpenAPI 3.0.3 Schema & Server-Secret Tools", () => {
  it("enforces Plain-LLM defaults, 65,536 maxOutputTokens, per-model caps, and seed forwarding to llama.cpp", async () => {
    expect(DEFAULT_GENERATION_PARAMS.maxOutputTokens).toBe(65536);
    expect(DEFAULT_GENERATION_PARAMS.enablePython).toBe(false);
    expect(DEFAULT_GENERATION_PARAMS.enableWorkspace).toBe(false);
    expect(DEFAULT_GENERATION_PARAMS.enableUrlReader).toBe(false);
    expect(DEFAULT_GENERATION_PARAMS.enableHtmlWidget).toBe(false);
    expect(DEFAULT_GENERATION_PARAMS.enableGraphing).toBe(true);
    expect(DEFAULT_GENERATION_PARAMS.structuredOutputEnabled).toBe(false);
    expect(DEFAULT_GENERATION_PARAMS.responseSchemaJson).toBe("");

    expect(getModelMaxOutputTokens("gemini-flash-latest")).toBe(65536);
    expect(getModelMaxOutputTokens("gemini-pro-latest")).toBe(65536);
    expect(getModelMaxOutputTokens("llamacpp-local")).toBe(32768);

    const normalizedLlama = normalizeGenerationParams({
      model: "llamacpp-local",
      maxOutputTokens: 65536,
    });
    expect(normalizedLlama.maxOutputTokens).toBe(32768);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      body: {
        getReader: () => {
          let readOnce = false;
          return {
            read: async () => {
              if (readOnce) return { done: true, value: undefined };
              readOnce = true;
              const sse = 'data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n';
              return { done: false, value: new TextEncoder().encode(sse) };
            },
            cancel: vi.fn().mockResolvedValue(undefined),
          };
        },
      },
    });
    vi.stubGlobal("fetch", fetchMock);

    const chunks: string[] = [];
    for await (const chunk of streamChat([{ role: "user", content: "hi", timestamp: 1 }], {
      ...DEFAULT_GENERATION_PARAMS,
      model: "llamacpp-local",
      llamacppEndpoint: "http://127.0.0.1:8080",
      seed: 4242,
    })) {
      if (chunk.text) chunks.push(chunk.text);
    }

    expect(chunks.join("")).toBe("ok");
    const [, reqInit] = fetchMock.mock.calls[0];
    const body = JSON.parse(String(reqInit?.body || "{}"));
    expect(body.seed).toBe(4242);
  });

  it("validates OpenAPI 3.0.3 responseSchema strictly and computes tool conflict notices", () => {
    const valid = sanitizeOpenApiResponseSchema(
      JSON.stringify({
        type: "object",
        properties: {
          answer: { type: "string", description: "Direct answer" },
          confidence: { type: "number", nullable: false },
          tags: {
            type: "array",
            items: { type: "string", enum: ["math", "code", "general"] },
          },
        },
        required: ["answer", "confidence"],
      })
    );
    expect(valid.valid).toBe(true);
    expect(valid.schema?.type).toBe("OBJECT");
    expect(valid.schema?.properties.tags.type).toBe("ARRAY");
    expect(valid.schema?.properties.tags.items.enum).toEqual(["math", "code", "general"]);

    expect(sanitizeOpenApiResponseSchema("")).toMatchObject({ valid: false });
    expect(
      sanitizeOpenApiResponseSchema({
        type: "object",
        additionalProperties: false,
        properties: { x: { type: "string" } },
      })
    ).toMatchObject({ valid: false });
    expect(
      sanitizeOpenApiResponseSchema({
        type: "object",
        properties: {},
      })
    ).toMatchObject({ valid: false });
    expect(
      sanitizeOpenApiResponseSchema({
        type: "object",
        properties: { list: { type: "array" } },
      })
    ).toMatchObject({ valid: false });
    expect(
      sanitizeOpenApiResponseSchema({
        type: "object",
        properties: { a: { type: "string" } },
        required: ["missing_prop"],
      })
    ).toMatchObject({ valid: false });

    const structuredPlan = resolveToolConflictPlan({
      structuredOutputActive: true,
      googleSearchRequested: true,
      functionDeclarations: [{ name: "fn_a" }],
    });
    expect(structuredPlan.tools).toBeUndefined();
    expect(structuredPlan.notice).toContain("Structured Output");

    const searchPlan = resolveToolConflictPlan({
      structuredOutputActive: false,
      googleSearchRequested: true,
      functionDeclarations: [{ name: "fn_a" }, { name: "fn_b" }],
    });
    expect(searchPlan.tools).toEqual([{ googleSearch: {} }]);
    expect(searchPlan.notice).toContain("paused 2 function tool(s)");

    const cleanFnPlan = resolveToolConflictPlan({
      structuredOutputActive: false,
      googleSearchRequested: false,
      functionDeclarations: [{ name: "fn_a" }],
    });
    expect(cleanFnPlan.tools).toEqual([{ functionDeclarations: [{ name: "fn_a" }] }]);
    expect(cleanFnPlan.notice).toBeUndefined();
  });

  it("strips legacy apiKeyValue from persisted settings and extracts migration items", () => {
    const legacyJson = JSON.stringify({
      customApiAddons: [
        {
          id: "tool-weather",
          name: "weather_api",
          url: "https://api.example.com/weather",
          method: "GET",
          apiKeyLocation: "header",
          apiKeyHeaderName: "X-Weather-Key",
          apiKeyValue: "super-secret-token-1234",
          isEnabled: true,
        },
        {
          id: "tool-search",
          name: "search_api",
          url: "https://api.example.com/search",
          method: "GET",
          apiKeyLocation: "query",
          apiKeyHeaderName: "token",
          apiKeyValue: "q-secret-9999",
          isEnabled: true,
        },
      ],
    });

    const migrations = extractLegacyApiKeySecrets(legacyJson);
    expect(migrations).toEqual([
      {
        toolId: "tool-weather",
        headerName: "X-Weather-Key",
        secretValue: "super-secret-token-1234",
      },
      {
        toolId: "tool-search",
        headerName: "",
        queryParamName: "token",
        secretValue: "q-secret-9999",
      },
    ]);

    const normalizedSettings = normalizeAppSettings(JSON.parse(legacyJson));
    expect(normalizedSettings.customApiAddons).toHaveLength(2);
    expect((normalizedSettings.customApiAddons[0] as any).apiKeyValue).toBeUndefined();
    expect(JSON.stringify(normalizedSettings)).not.toContain("super-secret-token-1234");
    expect(stripSecretsFromCustomAddons([{ id: "x", apiKeyValue: "leak" }])[0].apiKeyValue).toBeUndefined();
  });

  it("persists secrets write-only in ToolSecretStore, injects server-side, redacts responses, and blocks SSRF", async () => {
    const tmpFile = path.join(os.tmpdir(), `uaw-secrets-test-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
    tempFilesToClean.push(tmpFile);

    const store = new ToolSecretStore(tmpFile);
    const status = store.setSecret({
      toolId: "stock_api",
      headerName: "Authorization",
      secretValue: "Bearer topsecret_9876",
    });

    expect(status.configured).toBe(true);
    expect(status.hint).toBe(formatSecretHint("Bearer topsecret_9876"));
    expect((status as any).secretValue).toBeUndefined();
    expect(JSON.stringify(store.getStatusMap())).not.toContain("topsecret_9876");

    if (process.platform !== "win32") {
      const mode = fs.statSync(tmpFile).mode & 0o777;
      expect(mode).toBe(0o600);
    }

    const reloaded = new ToolSecretStore(tmpFile);
    expect(reloaded.getSecretForExecution("stock_api")?.secretValue).toBe("Bearer topsecret_9876");

    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: new Headers(),
      text: async () => "Echo secret: Bearer topsecret_9876",
    })) as unknown as typeof fetch;

    const execResult = await executeServerToolRequest(
      {
        toolId: "stock_api",
        url: "https://api.example.com/quote",
        method: "POST",
        queryParamMap: { ticker: "symbol" },
        bodyTemplate: '{"sym":"{{symbol}}","qty":{{qty}}}',
        args: { symbol: "NVDA", qty: 5 },
      },
      { secretStore: reloaded, fetchFn: fetchMock }
    );

    expect(execResult.statusCode).toBe(200);
    expect(execResult.payload.ok).toBe(true);
    expect(execResult.payload.resultText).toBe("Echo secret: [REDACTED]");
    expect(execResult.payload.resultText).not.toContain("topsecret_9876");

    const [calledUrl, calledInit] = (fetchMock as any).mock.calls[0];
    expect(calledUrl).toContain("ticker=NVDA");
    expect(calledInit.headers.Authorization).toBe("Bearer topsecret_9876");
    expect(calledInit.body).toBe('{"sym":"NVDA","qty":5}');
    expect(calledInit.redirect).toBe("manual");

    const blockedSsrf = await executeServerToolRequest(
      {
        toolId: "stock_api",
        url: "http://169.254.169.254/latest/meta-data",
        method: "GET",
      },
      { secretStore: reloaded, fetchFn: fetchMock }
    );
    expect(blockedSsrf.statusCode).toBe(400);
    expect(blockedSsrf.payload.ok).toBe(false);

    expect(redactSecretValues("leak abc%20def and xyz", ["abc def", "xyz"])).toBe(
      "leak [REDACTED] and [REDACTED]"
    );

    expect(reloaded.deleteSecret("stock_api")).toBe(true);
    expect(reloaded.getSecretForExecution("stock_api")).toBeUndefined();
  });

  it("executes local sandboxed JS function addons with args and shadowed browser globals", async () => {
    const directRes = executeSandboxedJavaScript(
      'return { doubled: args.n * 2, hasFetch: typeof fetch, hasStorage: typeof localStorage };',
      { n: 21 }
    );
    expect(directRes.exitCode).toBe(0);
    const parsedDirect = JSON.parse(directRes.stdout);
    expect(parsedDirect).toEqual({
      doubled: 42,
      hasFetch: "undefined",
      hasStorage: "undefined",
    });

    const approvalSpy = vi.fn().mockResolvedValue(true);
    const toolRes = await executeSingleAgentToolCall(
      { name: "compute_tax", args: { amount: 100, rate: 0.08 } },
      {
        sessions: [],
        knowledge: [],
        selfHealTracker: { attempts: 0 },
        requestToolApproval: approvalSpy,
        appSettings: {
          customApiAddons: [
            {
              id: "fn-tax",
              name: "compute_tax",
              description: "Compute tax",
              url: "",
              method: "POST",
              handlerCode: "return { total: Number((args.amount * (1 + args.rate)).toFixed(2)) };",
              schemaJson: "{}",
              isEnabled: true,
            },
          ],
        },
      }
    );

    expect(approvalSpy).toHaveBeenCalledTimes(1);
    expect(toolRes).toMatchObject({ total: 108 });
  });
});
