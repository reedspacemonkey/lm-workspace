import React, { useState, useMemo, useEffect, useRef } from "react";
import { 
  Cpu, Globe, ChevronRight, ChevronDown, Chrome, Code2, BookOpen, 
  LineChart, Trash2, Terminal, RefreshCw, Zap, AlertTriangle, Wand2, 
  FolderSync, Server, Plus, ZapOff 
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { 
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue 
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { cn, readBoundedResponseText } from "@/lib/utils";
import { connectMcpServer, callMcpWebSocket, callMcpSSE, callMcpStdio, normalizeMcpStdioConfig } from "@/lib/mcpClient";
import {
  isSafeHttpUrl,
  isSafeWebSocketUrl,
  sanitizeOpenApiResponseSchema,
} from "@/lib/serverSecurity";
import { executeSandboxedJavaScript } from "@/lib/wasmShell";
import { GoogleGIcon } from "./CustomIcons";

function parseJsonObjectInput(raw: string, label: string): Record<string, any> {
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${label} must be a valid JSON object`);
  }
  return parsed;
}

interface SettingsIntegrationsSectionProps {
  params: any;
  handleParamChange: (key: string, value: any) => void;
  isAgenticMode: boolean;
  toggleAgenticMode: (v: boolean) => void;
  appSettings: any;
  setAppSettings: (settings: any) => void;
}

export function SettingsIntegrationsSection({
  params,
  handleParamChange,
  isAgenticMode,
  toggleAgenticMode,
  appSettings,
  setAppSettings,
}: SettingsIntegrationsSectionProps) {
  const [customApiCollapsed, setCustomApiCollapsed] = useState(false);
  const [mcpCollapsed, setMcpCollapsed] = useState(false);
  const [systemWidgetsCollapsed, setSystemWidgetsCollapsed] = useState(false);

  const [newApi, setNewApi] = useState({
    mode: "http" as "http" | "js",
    name: "",
    description: "",
    url: "",
    method: "GET" as "GET" | "POST",
    queryParamMapJson: "",
    bodyTemplate: "",
    handlerCode: 'const q = String(args?.query || "").trim();\nreturn { result: q.toUpperCase(), length: q.length };',
    apiKeyHeaderName: "",
    apiKeyValue: "",
    apiKeyLocation: "none" as "header" | "query" | "none",
    schemaJson: JSON.stringify({
      type: "OBJECT",
      properties: {
        query: { type: "STRING", description: "Search query or parameters" }
      },
      required: ["query"]
    }, null, 2),
  });

  const [secretStatusMap, setSecretStatusMap] = useState<
    Record<string, { configured: boolean; headerName?: string; queryParamName?: string; hint?: string }>
  >({});

  const [newMcp, setNewMcp] = useState({
    name: "",
    type: "sse" as "sse" | "websocket" | "stdio",
    url: "",
    command: "",
    argsText: "",
    cwd: "",
  });

  const [discoveringId, setDiscoveringId] = useState<string | null>(null);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);

  // API testing playground states
  const [selectedTestApiId, setSelectedTestApiId] = useState<string>("");
  const [testApiArgs, setTestApiArgs] = useState<string>('{\n  "query": "hello"\n}');
  const [testApiLoading, setTestApiLoading] = useState(false);
  const [testApiResult, setTestApiResult] = useState<any>(null);
  const [testApiError, setTestApiError] = useState<string | null>(null);

  // MCP tool testing states
  const [selectedTestMcpServerId, setSelectedTestMcpServerId] = useState<string>("");
  const [selectedTestMcpToolName, setSelectedTestMcpToolName] = useState<string>("");
  const [testMcpArgs, setTestMcpArgs] = useState<string>("{\n\n}");
  const [testMcpLoading, setTestMcpLoading] = useState(false);
  const [testMcpResult, setTestMcpResult] = useState<any>(null);
  const [testMcpError, setTestMcpError] = useState<string | null>(null);
  const isMountedRef = useRef(true);
  const testApiAbortRef = useRef<AbortController | null>(null);
  const testMcpRunIdRef = useRef(0);

  const refreshSecretStatuses = async () => {
    try {
      const res = await fetch("/api/tools/secrets/status", {
        ...(typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
          ? { signal: AbortSignal.timeout(5000) }
          : {}),
      });
      if (!res.ok) {
        await res.body?.cancel?.().catch(() => {});
        return;
      }
      const raw = await readBoundedResponseText(res, 128_000).catch(() => "");
      const parsed = raw ? JSON.parse(raw) : null;
      if (!isMountedRef.current || !parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
      if (parsed.secrets && typeof parsed.secrets === "object" && !Array.isArray(parsed.secrets)) {
        setSecretStatusMap(parsed.secrets);
      }
    } catch {
      // Ignore offline/test environment fetch errors
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    void refreshSecretStatuses();
    return () => {
      isMountedRef.current = false;
      testMcpRunIdRef.current += 1;
      testApiAbortRef.current?.abort();
      testApiAbortRef.current = null;
    };
  }, []);

  const handleAddApi = async () => {
    if (!newApi.name.trim()) return;
    if (newApi.schemaJson.trim()) {
      const check = sanitizeOpenApiResponseSchema(newApi.schemaJson);
      if (!check.valid) {
        toast.error(check.error || "Parameters schema must be a valid OpenAPI 3.0.3 JSON object");
        return;
      }
    }

    if (newApi.mode === "js") {
      if (!newApi.handlerCode.trim()) {
        toast.error("Sandboxed JavaScript handler code cannot be empty.");
        return;
      }
      const id = "api_" + Date.now();
      const newAddon = {
        id,
        name: newApi.name.replace(/[^a-zA-Z0-9_]/g, "_"),
        description: newApi.description,
        url: "",
        method: "POST" as const,
        apiKeyLocation: "none" as const,
        handlerCode: newApi.handlerCode,
        schemaJson: newApi.schemaJson,
        isEnabled: true,
      };
      setAppSettings({
        ...appSettings,
        customApiAddons: [...(appSettings.customApiAddons || []), newAddon],
      });
      setNewApi({
        mode: "http",
        name: "",
        description: "",
        url: "",
        method: "GET",
        queryParamMapJson: "",
        bodyTemplate: "",
        handlerCode: 'const q = String(args?.query || "").trim();\nreturn { result: q.toUpperCase(), length: q.length };',
        apiKeyHeaderName: "",
        apiKeyValue: "",
        apiKeyLocation: "none",
        schemaJson: JSON.stringify({
          type: "OBJECT",
          properties: {
            query: { type: "STRING", description: "Search query or parameters" }
          },
          required: ["query"]
        }, null, 2),
      });
      toast.success("Saved sandboxed JavaScript executable function!");
      return;
    }

    if (!newApi.url.trim()) return;
    if (!isSafeHttpUrl(newApi.url.trim())) {
      toast.error("Endpoint URL must start with http:// or https://");
      return;
    }

    let queryParamMap: Record<string, string> | undefined;
    if (newApi.queryParamMapJson.trim()) {
      try {
        const parsedMap = parseJsonObjectInput(newApi.queryParamMapJson, "Query parameter map");
        queryParamMap = Object.fromEntries(
          Object.entries(parsedMap).map(([k, v]) => [k, String(v)])
        );
      } catch (err: any) {
        toast.error(err?.message || "Query parameter map must be a valid JSON object");
        return;
      }
    }

    const id = "api_" + Date.now();
    let secretConfigured = false;
    let secretHint: string | undefined;

    if (newApi.apiKeyLocation !== "none" && newApi.apiKeyValue.trim()) {
      const keyName = newApi.apiKeyHeaderName.trim();
      if (newApi.apiKeyLocation === "query" && !keyName) {
        toast.error("Specify the query parameter name for the Hidden API Key.");
        return;
      }
      try {
        const secretRes = await fetch("/api/tools/secrets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          ...(typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
            ? { signal: AbortSignal.timeout(5000) }
            : {}),
          body: JSON.stringify({
            toolId: id,
            headerName: newApi.apiKeyLocation === "header" ? keyName || "Authorization" : "",
            queryParamName: newApi.apiKeyLocation === "query" ? keyName : undefined,
            secretValue: newApi.apiKeyValue,
          }),
        });
        if (!secretRes.ok) {
          const errRaw = await readBoundedResponseText(secretRes, 16_000).catch(() => "");
          let errMsg = "Failed to store hidden API key securely on server.";
          try {
            const parsedErr = errRaw ? JSON.parse(errRaw) : null;
            if (parsedErr?.error) errMsg = parsedErr.error;
          } catch {}
          toast.error(errMsg);
          return;
        }
        const secretDataRaw = await readBoundedResponseText(secretRes, 16_000).catch(() => "");
        const secretData = secretDataRaw ? JSON.parse(secretDataRaw) : null;
        secretConfigured = Boolean(secretData?.configured ?? true);
        secretHint = typeof secretData?.hint === "string" ? secretData.hint : "••••";
        if (isMountedRef.current) {
          setSecretStatusMap((prev) => ({
            ...prev,
            [id]: {
              configured: true,
              headerName: newApi.apiKeyLocation === "header" ? keyName || "Authorization" : "",
              queryParamName: newApi.apiKeyLocation === "query" ? keyName : undefined,
              hint: secretHint,
            },
          }));
        }
      } catch (err: any) {
        toast.error(err?.message || "Failed to store hidden API key on server.");
        return;
      }
    }

    const newAddon = {
      id,
      name: newApi.name.replace(/[^a-zA-Z0-9_]/g, "_"),
      description: newApi.description,
      url: newApi.url.trim(),
      method: newApi.method,
      apiKeyHeaderName: newApi.apiKeyLocation !== "none" ? newApi.apiKeyHeaderName.trim() : "",
      apiKeyLocation: newApi.apiKeyLocation,
      ...(queryParamMap ? { queryParamMap } : {}),
      ...(newApi.bodyTemplate.trim() ? { bodyTemplate: newApi.bodyTemplate } : {}),
      ...(secretConfigured ? { secretConfigured: true, secretHint } : {}),
      schemaJson: newApi.schemaJson,
      isEnabled: true,
    };
    setAppSettings({
      ...appSettings,
      customApiAddons: [...(appSettings.customApiAddons || []), newAddon],
    });
    setNewApi({
      mode: "http",
      name: "",
      description: "",
      url: "",
      method: "GET",
      queryParamMapJson: "",
      bodyTemplate: "",
      handlerCode: 'const q = String(args?.query || "").trim();\nreturn { result: q.toUpperCase(), length: q.length };',
      apiKeyHeaderName: "",
      apiKeyValue: "",
      apiKeyLocation: "none",
      schemaJson: JSON.stringify({
        type: "OBJECT",
        properties: {
          query: { type: "STRING", description: "Search query or parameters" }
        },
        required: ["query"]
      }, null, 2),
    });
    toast.success(
      secretConfigured
        ? "Saved executable HTTP function (API key stored encrypted/0600 server-side)!"
        : "Saved executable HTTP function!"
    );
  };

  const handleRemoveApiSecret = async (id: string) => {
    try {
      await fetch(`/api/tools/secrets/${encodeURIComponent(id)}`, {
        method: "DELETE",
        ...(typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
          ? { signal: AbortSignal.timeout(5000) }
          : {}),
      }).then((r) => r.body?.cancel?.().catch(() => {}));
    } catch {}
    setSecretStatusMap((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setAppSettings({
      ...appSettings,
      customApiAddons: (appSettings.customApiAddons || []).map((a: any) =>
        a.id === id ? { ...a, secretConfigured: undefined, secretHint: undefined } : a
      ),
    });
    toast.success("Removed server-side API secret.");
  };

  const handleRemoveApi = (id: string) => {
    void fetch(`/api/tools/secrets/${encodeURIComponent(id)}`, {
      method: "DELETE",
      ...(typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? { signal: AbortSignal.timeout(5000) }
        : {}),
    })
      .then((r) => r.body?.cancel?.().catch(() => {}))
      .catch(() => {});
    setSecretStatusMap((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setAppSettings({
      ...appSettings,
      customApiAddons: (appSettings.customApiAddons || []).filter((a: any) => a.id !== id),
    });
    if (selectedTestApiId === id) {
      setSelectedTestApiId("");
    }
    toast.success("Removed executable function add-on.");
  };

  const handleToggleApi = (id: string, isEnabled: boolean) => {
    setAppSettings({
      ...appSettings,
      customApiAddons: (appSettings.customApiAddons || []).map((a: any) =>
        a.id === id ? { ...a, isEnabled } : a
      ),
    });
  };

  const handleAddMcp = () => {
    if (!newMcp.name) return;
    const id = "mcp_" + Date.now();
    if (newMcp.type === "stdio") {
      if (!newMcp.command.trim()) return;
      const stdio = normalizeMcpStdioConfig({
        id,
        command: newMcp.command,
        args: newMcp.argsText,
        cwd: newMcp.cwd,
      });
      const server = {
        id,
        name: newMcp.name,
        type: "stdio" as const,
        url: stdio.serverId || `stdio://${stdio.command}`,
        command: stdio.command,
        args: stdio.args,
        cwd: stdio.cwd,
        isEnabled: true,
        tools: [],
      };
      setAppSettings({
        ...appSettings,
        mcpServers: [...(appSettings.mcpServers || []), server],
      });
      setNewMcp({
        name: "",
        type: "sse",
        url: "",
        command: "",
        argsText: "",
        cwd: "",
      });
      toast.success("Registered local stdio MCP server!");
      return;
    }

    if (!newMcp.url.trim()) return;
    const trimmedUrl = newMcp.url.trim();
    if (newMcp.type === "websocket" && !isSafeWebSocketUrl(trimmedUrl)) {
      toast.error("WebSocket MCP URL must start with ws:// or wss://");
      return;
    }
    if (newMcp.type === "sse" && !isSafeHttpUrl(trimmedUrl)) {
      toast.error("SSE MCP URL must start with http:// or https://");
      return;
    }
    const server = {
      id,
      name: newMcp.name,
      type: newMcp.type,
      url: trimmedUrl,
      isEnabled: true,
      tools: [],
    };
    setAppSettings({
      ...appSettings,
      mcpServers: [...(appSettings.mcpServers || []), server],
    });
    setNewMcp({
      name: "",
      type: "sse",
      url: "",
      command: "",
      argsText: "",
      cwd: "",
    });
    toast.success("Registered MCP server successfully!");
  };

  const handleRemoveMcp = (id: string) => {
    const target = (appSettings.mcpServers || []).find((s: any) => s.id === id);
    if (target?.type === "stdio" && target?.url) {
      void fetch("/api/mcp/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        ...(typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
          ? { signal: AbortSignal.timeout(5000) }
          : {}),
        body: JSON.stringify({ url: target.url }),
      })
        .then((r) => r.body?.cancel?.().catch(() => {}))
        .catch(() => {});
    }
    setAppSettings({
      ...appSettings,
      mcpServers: (appSettings.mcpServers || []).filter((s: any) => s.id !== id),
    });
    if (selectedTestMcpServerId === id) {
      setSelectedTestMcpServerId("");
    }
    toast.success("Removed MCP server connection.");
  };

  const handleToggleMcp = (id: string, isEnabled: boolean) => {
    setAppSettings({
      ...appSettings,
      mcpServers: (appSettings.mcpServers || []).map((s: any) =>
        s.id === id ? { ...s, isEnabled } : s
      ),
    });
  };

  const handleDiscoverTools = async (id: string) => {
    const server = (appSettings.mcpServers || []).find((s: any) => s.id === id);
    if (!server) return;
    setDiscoveringId(id);
    setDiscoveryError(null);
    try {
      const res = await connectMcpServer(server, server.type);
      if (!isMountedRef.current) return;
      const tools = res.tools || [];
      setAppSettings({
        ...appSettings,
        mcpServers: (appSettings.mcpServers || []).map((s: any) =>
          s.id === id
            ? {
                ...s,
                tools,
                serverInfo: res.serverInfo,
                lastConnectedAt: res.cachedAt || Date.now(),
              }
            : s
        ),
      });
      toast.success(`Connected & loaded ${tools.length} tool(s) from "${server.name}"!`);
    } catch (err: any) {
      if (!isMountedRef.current) return;
      setDiscoveryError(`Discovery failed: ${err.message}`);
      toast.error(`Discovery failed for "${server.name}"`);
    } finally {
      if (isMountedRef.current) {
        setDiscoveringId(null);
      }
    }
  };

  const testMcpServerTools = useMemo(() => {
    const server = (appSettings.mcpServers || []).find((s: any) => s.id === selectedTestMcpServerId);
    return server?.tools || [];
  }, [appSettings.mcpServers, selectedTestMcpServerId]);

  useEffect(() => {
    if (testMcpServerTools.length > 0) {
      setSelectedTestMcpToolName(testMcpServerTools[0].name);
    } else {
      setSelectedTestMcpToolName("");
    }
  }, [testMcpServerTools]);

  useEffect(() => {
    const matchedAddon = (appSettings.customApiAddons || []).find((addon: any) => addon.id === selectedTestApiId);
    if (matchedAddon) {
      try {
        const schema = JSON.parse(matchedAddon.schemaJson);
        const skeleton: Record<string, any> = {};
        if (
          schema &&
          typeof schema === "object" &&
          !Array.isArray(schema) &&
          schema.properties &&
          typeof schema.properties === "object" &&
          !Array.isArray(schema.properties)
        ) {
          Object.entries(schema.properties).forEach(([k, v]: [string, any]) => {
            const propType = v && typeof v === "object" && !Array.isArray(v) ? v.type : undefined;
            skeleton[k] = propType === "ARRAY" ? [] : propType === "OBJECT" ? {} : propType === "NUMBER" || propType === "INTEGER" ? 0 : propType === "BOOLEAN" ? false : "test_val";
          });
        } else {
          skeleton.query = "test";
        }
        setTestApiArgs(JSON.stringify(skeleton, null, 2));
      } catch {
        setTestApiArgs('{\n  "query": "hello"\n}');
      }
    }
  }, [selectedTestApiId, appSettings.customApiAddons]);

  useEffect(() => {
    const server = (appSettings.mcpServers || []).find((s: any) => s.id === selectedTestMcpServerId);
    const tool = (server?.tools || []).find((t: any) => t.name === selectedTestMcpToolName);
    if (tool) {
      try {
        const schema = tool.inputSchema || {};
        const skeleton: Record<string, any> = {};
        if (
          schema &&
          typeof schema === "object" &&
          !Array.isArray(schema) &&
          schema.properties &&
          typeof schema.properties === "object" &&
          !Array.isArray(schema.properties)
        ) {
          Object.entries(schema.properties).forEach(([k, v]: [string, any]) => {
            const propType = v && typeof v === "object" && !Array.isArray(v) ? v.type : undefined;
            skeleton[k] = propType === "array" ? [] : propType === "object" ? {} : propType === "number" || propType === "integer" ? 0 : propType === "boolean" ? false : "test_val";
          });
        }
        setTestMcpArgs(JSON.stringify(skeleton, null, 2));
      } catch {
        setTestMcpArgs('{\n\n}');
      }
    }
  }, [selectedTestMcpToolName, selectedTestMcpServerId, appSettings.mcpServers]);

  const handleTestApi = async () => {
    const matchedAddon = (appSettings.customApiAddons || []).find((addon: any) => addon.id === selectedTestApiId);
    if (!matchedAddon) return;
    testApiAbortRef.current?.abort();
    const controller = new AbortController();
    testApiAbortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 15000);

    setTestApiLoading(true);
    setTestApiResult(null);
    setTestApiError(null);

    try {
      const parsedArgs = parseJsonObjectInput(testApiArgs, "Arguments");
      const isLocalJsHandler =
        !String(matchedAddon.url || "").trim() &&
        typeof matchedAddon.handlerCode === "string" &&
        matchedAddon.handlerCode.trim().length > 0;

      if (isLocalJsHandler) {
        const startTime = Date.now();
        const execRes = executeSandboxedJavaScript(matchedAddon.handlerCode, parsedArgs);
        const latency = Date.now() - startTime;
        if (!isMountedRef.current) return;
        if (execRes.exitCode !== 0) {
          throw new Error(execRes.stderr.trim() || "Sandboxed JavaScript handler failed");
        }
        let parsedBody: any = execRes.stdout;
        if (execRes.stdout.trim()) {
          try {
            parsedBody = JSON.parse(execRes.stdout.trim());
          } catch {
            parsedBody = execRes.stdout;
          }
        }
        setTestApiResult({
          status: 200,
          statusText: "OK (Sandboxed JS)",
          latencyMs: latency,
          headers: {},
          body: parsedBody,
        });
        toast.success("Sandboxed JavaScript handler executed successfully!");
        return;
      }

      const startTime = Date.now();
      const res = await fetch("/api/tools/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          toolId: matchedAddon.id,
          url: matchedAddon.url,
          method: matchedAddon.method || "GET",
          ...(matchedAddon.queryParamMap ? { queryParamMap: matchedAddon.queryParamMap } : {}),
          ...(matchedAddon.bodyTemplate ? { bodyTemplate: matchedAddon.bodyTemplate } : {}),
          args: parsedArgs,
        }),
      });
      const latency = Date.now() - startTime;
      const rawProxy = await readBoundedResponseText(res, 512_000, "\n...[truncated at 512 KB]");
      const proxyPayload = rawProxy ? JSON.parse(rawProxy) : null;
      const textData = typeof proxyPayload?.resultText === "string" ? proxyPayload.resultText : rawProxy;
      let parsedBody: any = textData;
      if (textData) {
        try {
          parsedBody = JSON.parse(textData);
        } catch {
          parsedBody = textData;
        }
      }

      if (!isMountedRef.current) return;
      if (!proxyPayload?.ok) {
        setTestApiError(proxyPayload?.error || `HTTP ${proxyPayload?.status || res.status}`);
        setTestApiResult({
          status: proxyPayload?.status || res.status,
          statusText: proxyPayload?.statusText || res.statusText,
          latencyMs: latency,
          headers: {},
          body: parsedBody,
        });
        toast.error("Request failed: " + (proxyPayload?.error || `HTTP ${res.status}`));
        return;
      }

      setTestApiResult({
        status: proxyPayload.status || res.status,
        statusText: proxyPayload.statusText || res.statusText,
        latencyMs: latency,
        headers: Object.fromEntries(res.headers.entries()),
        body: parsedBody,
      });
      toast.success("Request executed via server proxy!");
    } catch (err: any) {
      if (!isMountedRef.current) return;
      const msg = err?.name === "AbortError" ? "Request timed out after 15s" : err?.message || "Request failed";
      setTestApiError(msg);
      toast.error("Request failed: " + msg);
    } finally {
      window.clearTimeout(timeoutId);
      if (testApiAbortRef.current === controller) {
        testApiAbortRef.current = null;
      }
      if (isMountedRef.current) {
        setTestApiLoading(false);
      }
    }
  };

  const handleTestMcp = async () => {
    const matchedServer = (appSettings.mcpServers || []).find((s: any) => s.id === selectedTestMcpServerId);
    if (!matchedServer || !selectedTestMcpToolName) return;
    const runId = ++testMcpRunIdRef.current;
    setTestMcpLoading(true);
    setTestMcpResult(null);
    setTestMcpError(null);

    let timeoutTimer: number | null = null;
    try {
      const parsedArgs = parseJsonObjectInput(testMcpArgs, "Arguments");
      const startTime = Date.now();
      const invocationPromise =
        matchedServer.type === "stdio"
          ? callMcpStdio(
              {
                serverId: matchedServer.url || matchedServer.id,
                command: matchedServer.command || "",
                args: Array.isArray(matchedServer.args) ? matchedServer.args : [],
                cwd: matchedServer.cwd,
                env: matchedServer.env,
              },
              selectedTestMcpToolName,
              parsedArgs
            )
          : matchedServer.type === "websocket"
            ? callMcpWebSocket(matchedServer.url, selectedTestMcpToolName, parsedArgs)
            : callMcpSSE(matchedServer.url, selectedTestMcpToolName, parsedArgs);

      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutTimer = window.setTimeout(() => {
          reject(new Error("MCP tool test timed out after 16s"));
        }, 16000);
      });

      const result = await Promise.race([invocationPromise, timeoutPromise]);
      if (!isMountedRef.current || testMcpRunIdRef.current !== runId) return;
      const latency = Date.now() - startTime;
      setTestMcpResult({
        latencyMs: latency,
        result
      });
      toast.success("MCP Tool invoked successfully!");
    } catch (err: any) {
      if (!isMountedRef.current || testMcpRunIdRef.current !== runId) return;
      const msg = err?.message || "Tool execution failed";
      setTestMcpError(msg);
      toast.error("MCP Tool call failed: " + msg);
    } finally {
      if (timeoutTimer !== null) {
        window.clearTimeout(timeoutTimer);
      }
      if (isMountedRef.current && testMcpRunIdRef.current === runId) {
        setTestMcpLoading(false);
      }
    }
  };

  const handleDisableAllAddons = () => {
    // 1. Disable all custom REST APIs and MCP servers
    const disabledApis = (appSettings.customApiAddons || []).map((a: any) => ({ ...a, isEnabled: false }));
    const disabledMcps = (appSettings.mcpServers || []).map((s: any) => ({ ...s, isEnabled: false }));
    setAppSettings({
      ...appSettings,
      customApiAddons: disabledApis,
      mcpServers: disabledMcps,
    });
    // 2. Disable all system widgets
    handleParamChange("googleSearch", false);
    toggleAgenticMode(false);
    handleParamChange("enablePython", false);
    handleParamChange("enableWorkspace", false);
    handleParamChange("enableUrlReader", false);
    handleParamChange("enableHtmlWidget", false);
    handleParamChange("enableWorkspaceDocs", false);
    handleParamChange("enableGraphing", false);
    toast.success("Disabled all custom APIs, MCP servers, and system widgets. Plain LLM mode active.");
  };

  const isAnyAddonEnabled = 
    (appSettings.customApiAddons || []).some((a: any) => a.isEnabled) ||
    (appSettings.mcpServers || []).some((s: any) => s.isEnabled) ||
    params.googleSearch ||
    isAgenticMode ||
    params.enablePython === true ||
    params.enableWorkspace === true ||
    params.enableUrlReader === true ||
    params.enableHtmlWidget === true ||
    params.enableWorkspaceDocs === true ||
    params.enableGraphing !== false;

  const activeWidgetCount = [
    params.googleSearch,
    isAgenticMode,
    params.enablePython === true,
    params.enableWorkspace === true,
    params.enableUrlReader === true,
    params.enableHtmlWidget === true,
    params.enableWorkspaceDocs === true,
    params.enableGraphing !== false,
  ].filter(Boolean).length;

  return (
    <div className="space-y-5 pt-1 pb-8 transition-all duration-300">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-muted/20 p-4 rounded-xl border border-border/50">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 mt-0.5">
            <Cpu className="w-4 h-4 text-primary" />
          </div>
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold tracking-tight text-foreground">
              API Add-ons &amp; MCP Tools
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Extend Gemini capabilities by connecting external REST APIs, Model Context Protocol (MCP) servers, or built-in system widgets.
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {isAnyAddonEnabled ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={handleDisableAllAddons}
              className="text-xs h-8 px-3 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-500/25 rounded-lg flex items-center gap-1.5 font-semibold cursor-pointer"
            >
              <ZapOff className="w-3.5 h-3.5" /> Disable All Add-ons
            </Button>
          ) : (
            <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-muted/40 border border-border/40 text-[11px] font-medium text-muted-foreground">
              Plain LLM mode active
            </span>
          )}
        </div>
      </div>

      {/* --- SECTION 1: SYSTEM WIDGETS --- */}
      <div className="bg-muted/15 rounded-xl border border-border/50 overflow-hidden shadow-2xs">
        <button
          type="button"
          onClick={() => setSystemWidgetsCollapsed(!systemWidgetsCollapsed)}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left font-semibold text-sm select-none hover:bg-muted/25 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg bg-violet-500/10 border border-violet-500/20 flex items-center justify-center shrink-0">
              <Cpu className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400" />
            </span>
            <span className="text-[13px] font-semibold text-foreground">Built-in System Widgets</span>
            <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-background/70 border border-border/50 text-muted-foreground font-medium">
              {activeWidgetCount} / 8 active
            </span>
          </span>
          {systemWidgetsCollapsed ? <ChevronRight className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </button>

        {!systemWidgetsCollapsed && (
          <div className="border-t border-border/50 bg-background/40 divide-y divide-border/40">
            {/* Google Search */}
            <div className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-muted/20 transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white dark:bg-zinc-900 border border-border/60 flex items-center justify-center shrink-0 shadow-2xs">
                  <GoogleGIcon className="w-4 h-4" />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[13px] font-semibold text-foreground leading-snug">
                    Google Search Grounding
                  </div>
                  <div className="text-xs text-muted-foreground leading-relaxed">
                    Retrieve up-to-date query context from Google Search index.
                  </div>
                </div>
              </div>
              <Switch
                aria-label="Toggle Google Search Grounding"
                checked={!!params.googleSearch}
                onCheckedChange={(v) => handleParamChange("googleSearch", v)}
              />
            </div>

            {/* Agentic Interpreter */}
            <div className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-muted/20 transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-violet-500/10 border border-violet-500/20 flex items-center justify-center shrink-0">
                  <Wand2 className="w-4 h-4 text-violet-500 dark:text-violet-400" />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[13px] font-semibold text-foreground leading-snug">
                    Agentic Code Interpreter
                  </div>
                  <div className="text-xs text-muted-foreground leading-relaxed">
                    Enable multi-step recursive self-correcting generation loops.
                  </div>
                </div>
              </div>
              <Switch
                aria-label="Toggle Agentic Code Interpreter"
                checked={!!isAgenticMode}
                onCheckedChange={(v) => toggleAgenticMode(v)}
              />
            </div>

            {/* Python Sandbox */}
            <div className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-muted/20 transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
                  <Terminal className="w-4 h-4 text-blue-500 dark:text-blue-400" />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[13px] font-semibold text-foreground leading-snug">
                    Python Sandbox
                  </div>
                  <div className="text-xs text-muted-foreground leading-relaxed">
                    Run untrusted client-side Python scripts in browser using Pyodide CDN engine.
                  </div>
                </div>
              </div>
              <Switch
                aria-label="Toggle Python Sandbox"
                checked={params.enablePython === true}
                onCheckedChange={(v) => handleParamChange("enablePython", v)}
              />
            </div>

            {/* WebContainers workspace */}
            <div className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-muted/20 transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                  <FolderSync className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[13px] font-semibold text-foreground leading-snug">
                    Sandbox Workspace
                  </div>
                  <div className="text-xs text-muted-foreground leading-relaxed">
                    Browser shell &amp; files (wasmsh / WebContainers).
                  </div>
                </div>
              </div>
              <Switch
                aria-label="Toggle Sandbox Workspace"
                checked={params.enableWorkspace === true}
                onCheckedChange={(v) => handleParamChange("enableWorkspace", v)}
              />
            </div>

            {/* Web Reader */}
            <div className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-muted/20 transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                  <Chrome className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[13px] font-semibold text-foreground leading-snug">
                    Web Reader &amp; Scraper
                  </div>
                  <div className="text-xs text-muted-foreground leading-relaxed">
                    Manually crawl URL text or query DuckDuckGo bypassing CORS-proxy restrictions.
                  </div>
                </div>
              </div>
              <Switch
                aria-label="Toggle Web Reader & Scraper"
                checked={params.enableUrlReader === true}
                onCheckedChange={(v) => handleParamChange("enableUrlReader", v)}
              />
            </div>

            {/* HTML/JS/TS/TSX Widget */}
            <div className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-muted/20 transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
                  <Code2 className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[13px] font-semibold text-foreground leading-snug">
                    HTML/JS/TS/TSX Sandbox Widget
                  </div>
                  <div className="text-xs text-muted-foreground leading-relaxed">
                    Instruct Gemini to generate standalone web artifacts executable with a single-click.
                  </div>
                </div>
              </div>
              <Switch
                aria-label="Toggle HTML/JS/TS/TSX Sandbox Widget"
                checked={!!params.enableHtmlWidget}
                onCheckedChange={(v) => {
                  handleParamChange("enableHtmlWidget", v);
                }}
              />
            </div>

            {/* LM Workspace Docs Add-on */}
            <div className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-muted/20 transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[13px] font-semibold text-foreground leading-snug">
                    LM Workspace Docs &amp; Reference
                  </div>
                  <div className="text-xs text-muted-foreground leading-relaxed">
                    Grants models access to UAW system documentation and widget formatting guidelines.
                  </div>
                </div>
              </div>
              <Switch
                aria-label="Toggle LM Workspace Docs & Reference"
                checked={!!params.enableWorkspaceDocs}
                onCheckedChange={(v) => handleParamChange("enableWorkspaceDocs", v)}
              />
            </div>

            {/* Interactive Graphing Canvas */}
            <div className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-muted/20 transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0">
                  <LineChart className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[13px] font-semibold text-foreground leading-snug">
                    Interactive Graphing Canvas (Mafs &amp; GeoGebra)
                  </div>
                  <div className="text-xs text-muted-foreground leading-relaxed">
                    Exposes the toggleable graph_math_expression tool so models can render interactive 2D plots and GeoGebra applets.
                  </div>
                </div>
              </div>
              <Switch
                aria-label="Toggle Interactive Graphing Canvas"
                checked={params.enableGraphing !== false}
                onCheckedChange={(v) => handleParamChange("enableGraphing", v)}
              />
            </div>
          </div>
        )}
      </div>

      {/* --- SECTION 2: EXECUTABLE FUNCTIONS (CUSTOM HTTP APIS & SANDBOXED JS) --- */}
      <div className="bg-muted/15 rounded-xl border border-border/50 overflow-hidden shadow-2xs">
        <button
          type="button"
          onClick={() => setCustomApiCollapsed(!customApiCollapsed)}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left font-semibold text-sm select-none hover:bg-muted/25 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
              <Globe className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
            </span>
            <span className="text-[13px] font-semibold text-foreground">Executable Functions (HTTP &amp; Sandboxed JS)</span>
            <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-background/70 border border-border/50 text-muted-foreground font-medium">
              {(appSettings.customApiAddons || []).length} saved
            </span>
          </span>
          {customApiCollapsed ? <ChevronRight className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </button>

        {!customApiCollapsed && (
          <div className="p-4 border-t border-border/50 bg-background/40 space-y-4">
            {/* Saved Executable Functions List */}
            {(appSettings.customApiAddons || []).length > 0 && (
              <div className="space-y-2 mb-4">
                {(appSettings.customApiAddons || []).map((addon: any) => {
                  const isLocalJs = !String(addon.url || "").trim() && Boolean(addon.handlerCode);
                  const liveStatus = secretStatusMap[addon.id];
                  const hasSecret = Boolean(liveStatus?.configured || addon.secretConfigured);
                  const secretHint = liveStatus?.hint || addon.secretHint || "••••";
                  return (
                    <div key={addon.id} className="flex items-center justify-between p-2.5 rounded-lg border border-border/40 bg-background text-[13px] gap-2">
                      <div className="space-y-0.5 min-w-0 flex-1 pr-2">
                        <div className="flex items-center gap-1.5 font-medium text-foreground flex-wrap">
                          <span className={cn(
                            "text-[11px] font-mono uppercase font-semibold",
                            isLocalJs ? "text-violet-600 dark:text-violet-400" : "text-blue-600 dark:text-blue-400"
                          )}>
                            {isLocalJs ? "JS" : addon.method}
                          </span>
                          <span>{addon.name}</span>
                          {hasSecret && (
                            <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300">
                              Secret configured ({secretHint})
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground truncate">
                          {isLocalJs ? "Sandboxed local JavaScript handler" : addon.url}
                        </div>
                        {addon.description && (
                          <div className="text-[11px] text-muted-foreground/80 italic line-clamp-1">{addon.description}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {hasSecret && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => void handleRemoveApiSecret(addon.id)}
                            className="h-7 px-2 text-[11px] text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            Remove Secret
                          </Button>
                        )}
                        <Switch
                          aria-label={`Enable API add-on ${addon.name}`}
                          checked={!!addon.isEnabled}
                          onCheckedChange={(c) => handleToggleApi(addon.id, c)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete API add-on ${addon.name}`}
                          onClick={() => handleRemoveApi(addon.id)}
                          className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* API Testing Playground Console */}
            {(appSettings.customApiAddons || []).length > 0 && (
              <div className="p-3 bg-muted/30 rounded-xl border border-border/50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5 tracking-tight">
                    <Terminal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> Function Diagnostic Console
                  </span>
                  <span className="text-[11px] text-muted-foreground">Verify proxied HTTP &amp; JS handlers</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Select Function</Label>
                    <Select
                      value={selectedTestApiId}
                      onValueChange={(val) => setSelectedTestApiId(val)}
                    >
                      <SelectTrigger className="w-full bg-background/60 border-border/50 hover:border-border text-xs h-7 rounded-lg focus-visible:ring-0 focus-visible:border-primary/50">
                        <SelectValue placeholder="Select function to test">
                          {(() => {
                            const matched = (appSettings.customApiAddons || []).find(
                              (a: any) => a.id === selectedTestApiId
                            );
                            return matched
                              ? `${matched.name} (${!matched.url && matched.handlerCode ? "JS" : matched.method})`
                              : "Select function to test";
                          })()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent className="max-h-[220px]" side="bottom">
                        {(appSettings.customApiAddons || []).map((addon: any) => (
                          <SelectItem key={addon.id} value={addon.id} className="text-xs">
                            {addon.name} ({!addon.url && addon.handlerCode ? "JS" : addon.method})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground font-semibold">Arguments (JSON)</Label>
                    <Input
                      value={testApiArgs}
                      onChange={(e) => setTestApiArgs(e.target.value)}
                      className="h-7 text-xs font-mono focus-visible:ring-0 focus-visible:border-primary/50"
                      placeholder='{"query": "test"}'
                    />
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={handleTestApi}
                  disabled={testApiLoading || !selectedTestApiId}
                  className="w-full h-7 text-xs bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 border border-blue-500/25 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {testApiLoading ? (
                    <>
                      <RefreshCw className="w-3 h-3 animate-spin" /> Running test execution...
                    </>
                  ) : (
                    <>
                      <Zap className="w-3 h-3 text-blue-600 dark:text-blue-400" /> Run Function Test
                    </>
                  )}
                </Button>

                {testApiError && (
                  <div className="p-2 rounded bg-destructive/10 border border-destructive/20 text-[11px] text-destructive flex items-start gap-1.5 font-mono">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>Error: {testApiError}</span>
                  </div>
                )}

                {testApiResult && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-muted-foreground font-mono tabular-nums">
                      <span className="flex items-center gap-1">
                        Status: <strong className={testApiResult.status >= 200 && testApiResult.status < 300 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}>{testApiResult.status} {testApiResult.statusText}</strong>
                      </span>
                      <span>Latency: <strong>{testApiResult.latencyMs}ms</strong></span>
                    </div>
                    <div className="max-h-32 overflow-y-auto rounded-md bg-muted/40 dark:bg-zinc-950 border border-border/60 dark:border-zinc-800 p-2 font-mono text-[11px] leading-relaxed text-foreground dark:text-zinc-200 scrollbar-custom">
                      {typeof testApiResult.body === "object" ? (
                        <pre className="whitespace-pre-wrap">{JSON.stringify(testApiResult.body, null, 2)}</pre>
                      ) : (
                        <div className="whitespace-pre-wrap">{String(testApiResult.body)}</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Add New Executable Function Form */}
            <div className="space-y-3 border-t border-border/40 pt-4">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-foreground tracking-tight">
                  Add Executable Function
                </div>
                <div className="grid grid-cols-2 bg-muted/60 p-0.5 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setNewApi({ ...newApi, mode: "http" })}
                    className={cn(
                      "px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-all",
                      newApi.mode === "http"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    HTTP Endpoint
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewApi({ ...newApi, mode: "js" })}
                    className={cn(
                      "px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-all",
                      newApi.mode === "js"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Sandboxed JS
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Function Name (A-Z, 0-9, _)</Label>
                  <Input
                    value={newApi.name}
                    onChange={(e) => setNewApi({ ...newApi, name: e.target.value.replace(/[^a-zA-Z0-9_]/g, '') })}
                    placeholder="e.g. get_weather_data"
                    className="h-8 text-xs bg-background/70 border-border/60 focus-visible:ring-0 focus-visible:border-primary/60"
                  />
                </div>
                {newApi.mode === "http" ? (
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">HTTP Method</Label>
                    <Select
                      value={newApi.method}
                      onValueChange={(val) => setNewApi({ ...newApi, method: val as "GET" | "POST" })}
                    >
                      <SelectTrigger className="w-full bg-background/70 border-border/60 hover:border-border text-xs h-8 rounded-lg focus-visible:ring-0 focus-visible:border-primary/50">
                        <SelectValue placeholder="HTTP Method">
                          {newApi.method || "HTTP Method"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent className="max-h-[220px] w-[--anchor-width] min-w-[100px]" side="bottom">
                        <SelectItem value="GET" className="text-xs">GET</SelectItem>
                        <SelectItem value="POST" className="text-xs">POST</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Execution Runtime</Label>
                    <div className="h-8 px-2.5 rounded-lg border border-border/50 bg-muted/30 text-[11px] text-muted-foreground flex items-center">
                      Strict local JS sandbox (no network/DOM)
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Description (For the LLM planner)</Label>
                <Input
                  value={newApi.description}
                  onChange={(e) => setNewApi({ ...newApi, description: e.target.value })}
                  placeholder="Fetches live forecast data or computes structured results."
                  className="h-8 text-xs bg-background/70 border-border/60 focus-visible:ring-0 focus-visible:border-primary/60"
                />
              </div>

              {newApi.mode === "http" ? (
                <>
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Endpoint URL</Label>
                    <Input
                      value={newApi.url}
                      onChange={(e) => setNewApi({ ...newApi, url: e.target.value })}
                      placeholder="https://api.example.com/weather"
                      className="h-8 text-xs bg-background/70 border-border/60 focus-visible:ring-0 focus-visible:border-primary/60"
                    />
                  </div>

                  {/* Query Param Mapping & Body Template */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Query Param Map (optional JSON)</Label>
                      <Input
                        value={newApi.queryParamMapJson}
                        onChange={(e) => setNewApi({ ...newApi, queryParamMapJson: e.target.value })}
                        placeholder='{"q": "query"}'
                        className="h-8 text-xs font-mono bg-background/70 border-border/60 focus-visible:ring-0 focus-visible:border-primary/60"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">POST Body Template (optional)</Label>
                      <Input
                        value={newApi.bodyTemplate}
                        onChange={(e) => setNewApi({ ...newApi, bodyTemplate: e.target.value })}
                        placeholder='{"search": "{{query}}"}'
                        className="h-8 text-xs font-mono bg-background/70 border-border/60 focus-visible:ring-0 focus-visible:border-primary/60"
                      />
                    </div>
                  </div>

                  {/* API Auth Options (Stored Server-Side Only) */}
                  <div className="bg-muted/20 p-3 rounded-lg border border-border/50 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <Label className="text-[11px] font-medium text-foreground">Server-Side Hidden API Key</Label>
                        <p className="text-[11px] text-muted-foreground">
                          Write-only secret stored on server (.uaw-tool-secrets.json), never saved in browser storage or prompts.
                        </p>
                      </div>
                      <Select
                        value={newApi.apiKeyLocation}
                        onValueChange={(val) => setNewApi({ ...newApi, apiKeyLocation: val as "header" | "query" | "none" })}
                      >
                        <SelectTrigger className="w-[180px] bg-background/70 border-border/60 hover:border-border text-xs h-7 rounded-lg focus-visible:ring-0 focus-visible:border-primary/50 shrink-0">
                          <SelectValue placeholder="API Authorization">
                            {newApi.apiKeyLocation === "header"
                              ? "Send in Header"
                              : newApi.apiKeyLocation === "query"
                                ? "Send in Query Param"
                                : "No Key (Open Access)"}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent className="max-h-[220px] w-auto min-w-[180px]" side="bottom" alignItemWithTrigger={false}>
                          <SelectItem value="none" className="text-xs">No Key (Open Access)</SelectItem>
                          <SelectItem value="header" className="text-xs">Send in Header</SelectItem>
                          <SelectItem value="query" className="text-xs">Send in Query Param</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {newApi.apiKeyLocation !== "none" && (
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/40">
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Header / Query Parameter Name</Label>
                          <Input
                            value={newApi.apiKeyHeaderName}
                            onChange={(e) => setNewApi({ ...newApi, apiKeyHeaderName: e.target.value })}
                            placeholder={newApi.apiKeyLocation === "header" ? "Authorization" : "api_key"}
                            className="h-7 text-xs bg-background/70 border-border/60 focus-visible:ring-0 focus-visible:border-primary/60"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Hidden API Key (Write-only)</Label>
                          <Input
                            type="password"
                            autoComplete="new-password"
                            value={newApi.apiKeyValue}
                            onChange={(e) => setNewApi({ ...newApi, apiKeyValue: e.target.value })}
                            placeholder="Bearer ... or secret token"
                            className="h-7 text-xs bg-background/70 border-border/60 focus-visible:ring-0 focus-visible:border-primary/60"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Sandboxed JavaScript Handler (receives &quot;args&quot;)</Label>
                  <Textarea
                    value={newApi.handlerCode}
                    onChange={(e) => setNewApi({ ...newApi, handlerCode: e.target.value })}
                    placeholder="return { sum: Number(args.a || 0) + Number(args.b || 0) };"
                    className="font-mono text-[11px] h-24 bg-background/70 border-border/60 focus-visible:ring-0 focus-visible:border-primary/60"
                  />
                </div>
              )}

              {/* JSON Tool Schema */}
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground flex justify-between">
                  <span>Function Parameters Schema (OpenAPI 3.0.3 JSON Schema)</span>
                </Label>
                <Textarea
                  value={newApi.schemaJson}
                  onChange={(e) => setNewApi({ ...newApi, schemaJson: e.target.value })}
                  placeholder="JSON Schema representing accepted arguments"
                  className="font-mono text-[11px] h-24 bg-background/70 border-border/60 focus-visible:ring-0 focus-visible:border-primary/60"
                />
              </div>

              <Button
                type="button"
                onClick={() => void handleAddApi()}
                disabled={
                  !newApi.name ||
                  (newApi.mode === "http" ? !newApi.url.trim() : !newApi.handlerCode.trim())
                }
                className="w-full h-8 text-xs bg-primary/10 hover:bg-primary/20 text-foreground border border-primary/25 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-primary" /> Save &amp; Enable Executable Function
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* --- SECTION 3: MODEL CONTEXT PROTOCOL (MCP) SERVERS --- */}
      <div className="bg-muted/15 rounded-xl border border-border/50 overflow-hidden shadow-2xs">
        <button
          type="button"
          onClick={() => setMcpCollapsed(!mcpCollapsed)}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left font-semibold text-sm select-none hover:bg-muted/25 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <Server className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
            </span>
            <span className="text-[13px] font-semibold text-foreground">Model Context Protocol (MCP) Servers</span>
            <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-background/70 border border-border/50 text-muted-foreground font-medium">
              {(appSettings.mcpServers || []).length} connected
            </span>
          </span>
          {mcpCollapsed ? <ChevronRight className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </button>

        {!mcpCollapsed && (
          <div className="p-4 border-t border-border/50 bg-background/40 space-y-4">
            {/* Saved MCP Servers List */}
            {(appSettings.mcpServers || []).length > 0 && (
              <div className="space-y-2 mb-4">
                {(appSettings.mcpServers || []).map((server: any) => (
                  <div key={server.id} className="p-3 rounded-lg border border-border/40 bg-background text-[13px] space-y-2">
                    <div className="flex items-start justify-between">
                      <div className="space-y-0.5 truncate pr-3">
                        <div className="flex items-center gap-1.5 font-medium text-foreground">
                          <span className="text-emerald-600 dark:text-emerald-400 text-[11px] font-mono uppercase font-semibold">
                            {server.type}
                          </span>
                          <span>{server.name}</span>
                        </div>
                        <div className="text-xs text-muted-foreground truncate">{server.url}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Switch
                          aria-label={`Enable MCP server ${server.name}`}
                          checked={!!server.isEnabled}
                          onCheckedChange={(c) => handleToggleMcp(server.id, c)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove MCP server ${server.name}`}
                          onClick={() => handleRemoveMcp(server.id)}
                          className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>

                    {/* Tools Discovery & List */}
                    <div className="pt-2 border-t border-border/40 flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-muted-foreground">
                          {server.tools && server.tools.length > 0
                            ? `${server.tools.length} Tools Loaded`
                            : "No Tools Loaded"}
                        </span>
                        <Button
                          type="button"
                          onClick={() => handleDiscoverTools(server.id)}
                          disabled={discoveringId === server.id}
                          className="h-6 px-2 text-[11px] flex items-center gap-1 bg-muted/80 hover:bg-muted text-foreground border border-border/40"
                        >
                          <RefreshCw className={cn("w-3 h-3 text-primary", discoveringId === server.id && "animate-spin")} />
                          {discoveringId === server.id ? "Discovering..." : "Discover / Refresh Tools"}
                        </Button>
                      </div>

                      {discoveryError && discoveringId === server.id && (
                        <div className="text-[11px] text-destructive/90 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-destructive" />
                          <span>{discoveryError}</span>
                        </div>
                      )}

                      {server.tools && server.tools.length > 0 && (
                        <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-1.5 bg-muted/10 rounded-md border border-border/40">
                          {server.tools.map((mcpTool: any) => (
                            <div
                              key={mcpTool.name}
                              className="bg-muted/40 border border-border/40 text-[11px] rounded px-1.5 py-0.5 text-muted-foreground flex items-center gap-1 truncate max-w-[150px]"
                              title={`${mcpTool.name}: ${mcpTool.description || "No description"}`}
                            >
                              <Cpu className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span className="truncate font-mono">{mcpTool.name}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* MCP Tool Testing Playground Console */}
            {(appSettings.mcpServers || []).some((s: any) => s.tools && s.tools.length > 0) && (
              <div className="p-3 bg-muted/30 rounded-xl border border-border/50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5 tracking-tight">
                    <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> MCP Diagnostic Console
                  </span>
                  <span className="text-[11px] text-muted-foreground">Test JSON-RPC calls</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Select MCP Server</Label>
                    <Select
                      value={selectedTestMcpServerId}
                      onValueChange={(val) => setSelectedTestMcpServerId(val)}
                    >
                      <SelectTrigger className="w-full bg-background/60 border-border/50 hover:border-border text-xs h-7 rounded-lg focus-visible:ring-0 focus-visible:border-primary/50">
                        <SelectValue placeholder="Select server">
                          {(() => {
                            const matched = (appSettings.mcpServers || []).find(
                              (s: any) => s.id === selectedTestMcpServerId
                            );
                            return matched
                              ? `${matched.name} (${matched.type})`
                              : "Select server";
                          })()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent className="max-h-[220px]" side="bottom">
                        {(appSettings.mcpServers || []).filter((s: any) => s.tools && s.tools.length > 0).map((server: any) => (
                          <SelectItem key={server.id} value={server.id} className="text-xs">
                            {server.name} ({server.type})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Select Tool</Label>
                    <Select
                      value={selectedTestMcpToolName}
                      onValueChange={(val) => setSelectedTestMcpToolName(val)}
                      disabled={!selectedTestMcpServerId || testMcpServerTools.length === 0}
                    >
                      <SelectTrigger className="w-full bg-background/60 border-border/50 hover:border-border text-xs h-7 rounded-lg focus-visible:ring-0 focus-visible:border-primary/50">
                        <SelectValue placeholder="Select tool">
                          {selectedTestMcpToolName || "Select tool"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent className="max-h-[220px]" side="bottom">
                        {testMcpServerTools.map((tool: any) => (
                          <SelectItem key={tool.name} value={tool.name} className="text-xs font-mono">
                            {tool.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground font-semibold">Arguments (JSON)</Label>
                  <Textarea
                    value={testMcpArgs}
                    onChange={(e) => setTestMcpArgs(e.target.value)}
                    className="font-mono text-[11px] h-16 bg-muted/40 border-border/60 focus-visible:ring-0 focus-visible:border-primary/50"
                    placeholder='{\n  "arg_name": "value"\n}'
                  />
                </div>

                <Button
                  type="button"
                  onClick={handleTestMcp}
                  disabled={testMcpLoading || !selectedTestMcpServerId || !selectedTestMcpToolName}
                  className="w-full h-7 text-xs bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {testMcpLoading ? (
                    <>
                      <RefreshCw className="w-3 h-3 animate-spin" /> Calling MCP Tool...
                    </>
                  ) : (
                    <>
                      <Zap className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> Invoke MCP Tool Call
                    </>
                  )}
                </Button>

                {testMcpError && (
                  <div className="p-2 rounded bg-destructive/10 border border-destructive/20 text-[11px] text-destructive flex items-start gap-1.5 font-mono">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>Error: {testMcpError}</span>
                  </div>
                )}

                {testMcpResult && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-muted-foreground font-mono tabular-nums">
                      <span className="text-emerald-600 dark:text-emerald-400">Response Received</span>
                      <span>Duration: <strong>{testMcpResult.latencyMs}ms</strong></span>
                    </div>
                    <div className="max-h-32 overflow-y-auto rounded-md bg-muted/40 dark:bg-zinc-950 border border-border/60 dark:border-zinc-800 p-2 font-mono text-[11px] leading-relaxed text-foreground dark:text-zinc-200 scrollbar-custom">
                      <pre className="whitespace-pre-wrap">{JSON.stringify(testMcpResult.result, null, 2)}</pre>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Add New MCP Server Form */}
            <div className="space-y-3 border-t border-border/40 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-foreground tracking-tight">
                  Register MCP Server
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setNewMcp({
                        name: "GeoGebra Graphing MCP",
                        type: "stdio",
                        url: "",
                        command: "npx",
                        argsText: "-y @geogebra/mcp-server",
                        cwd: "",
                      });
                      toast.info("Prefilled GeoGebra MCP stdio template. Review package arguments and click Register.");
                    }}
                    className="h-6 px-2 rounded-md border border-border/50 bg-background/70 hover:bg-muted text-[11px] font-medium text-foreground transition-colors cursor-pointer"
                  >
                    + GeoGebra MCP
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewMcp({
                        name: "Desmos Graphing MCP",
                        type: "stdio",
                        url: "",
                        command: "npx",
                        argsText: "-y desmos-mcp-server",
                        cwd: "",
                      });
                      toast.info("Prefilled Desmos MCP stdio template. Review package arguments and click Register.");
                    }}
                    className="h-6 px-2 rounded-md border border-border/50 bg-background/70 hover:bg-muted text-[11px] font-medium text-foreground transition-colors cursor-pointer"
                  >
                    + Desmos MCP
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Server Name</Label>
                  <Input
                    value={newMcp.name}
                    onChange={(e) => setNewMcp({ ...newMcp, name: e.target.value })}
                    placeholder="e.g. Memory Server"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Connection Type</Label>
                  <Select
                    value={newMcp.type}
                    onValueChange={(val) => setNewMcp({ ...newMcp, type: val as "sse" | "websocket" | "stdio" })}
                  >
                    <SelectTrigger className="w-full bg-background border-input text-xs h-8">
                      <SelectValue placeholder="Connection Type">
                        {newMcp.type === "stdio"
                          ? "Local Subprocess (stdio)"
                          : newMcp.type === "websocket"
                            ? "WebSocket"
                            : "SSE (HTTP Server-Sent Events)"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="max-h-[220px] w-[--anchor-width] min-w-[150px]" side="bottom">
                      <SelectItem value="sse" className="text-xs">SSE (HTTP Server-Sent Events)</SelectItem>
                      <SelectItem value="websocket" className="text-xs">WebSocket</SelectItem>
                      <SelectItem value="stdio" className="text-xs">Local Subprocess (stdio)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {newMcp.type === "stdio" ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Executable Command</Label>
                      <Input
                        value={newMcp.command}
                        onChange={(e) => setNewMcp({ ...newMcp, command: e.target.value })}
                        placeholder="e.g. npx"
                        className="h-8 text-xs font-mono focus-visible:ring-0 focus-visible:border-primary/50"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Arguments</Label>
                      <Input
                        value={newMcp.argsText}
                        onChange={(e) => setNewMcp({ ...newMcp, argsText: e.target.value })}
                        placeholder="-y @modelcontextprotocol/server-memory"
                        className="h-8 text-xs font-mono focus-visible:ring-0 focus-visible:border-primary/50"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Working Directory (optional)</Label>
                    <Input
                      value={newMcp.cwd}
                      onChange={(e) => setNewMcp({ ...newMcp, cwd: e.target.value })}
                      placeholder="Defaults to workspace root"
                      className="h-8 text-xs font-mono focus-visible:ring-0 focus-visible:border-primary/50"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Endpoint / Host URL</Label>
                  <Input
                    value={newMcp.url}
                    onChange={(e) => setNewMcp({ ...newMcp, url: e.target.value })}
                    placeholder={newMcp.type === "sse" ? "http://127.0.0.1:4567/sse" : "ws://127.0.0.1:4567"}
                    className="h-8 text-xs focus-visible:ring-0 focus-visible:border-primary/50"
                  />
                </div>
              )}

              <Button
                type="button"
                onClick={handleAddMcp}
                disabled={
                  !newMcp.name ||
                  (newMcp.type === "stdio" ? !newMcp.command.trim() : !newMcp.url)
                }
                className="w-full h-8 text-xs bg-primary/10 hover:bg-primary/20 text-foreground border border-primary/20 flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5 text-primary" /> Register MCP Server
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
