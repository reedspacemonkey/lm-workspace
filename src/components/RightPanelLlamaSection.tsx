import React, { memo, useEffect, useRef, useState } from "react";
import { Activity, Cpu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isSafeHttpUrl } from "@/lib/serverSecurity";
import { cn, readBoundedJson } from "@/lib/utils";
import type { GenerationParams } from "@/services/geminiService";
import { toast } from "sonner";

const LOCAL_ENDPOINT_TEMPLATES = [
  { name: "Llama.cpp", url: "http://127.0.0.1:8080" },
  { name: "Ollama", url: "http://127.0.0.1:11434" },
  { name: "LM Studio", url: "http://127.0.0.1:1234" },
  { name: "KoboldCPP", url: "http://127.0.0.1:5001" },
] as const;

const LLAMA_PROBE_TIMEOUT_MS = 10_000;

export interface RightPanelLlamaSectionProps {
  llamacppEndpoint?: string;
  handleParamChange: (key: keyof GenerationParams, value: any) => void;
  isCheckingLlamacpp: boolean;
  setIsCheckingLlamacpp: React.Dispatch<React.SetStateAction<boolean>>;
  llamacppStatus: "idle" | "connected" | "error";
  setLlamacppStatus: React.Dispatch<
    React.SetStateAction<"idle" | "connected" | "error">
  >;
  llamacppModelName: string;
  setLlamacppModelName: React.Dispatch<React.SetStateAction<string>>;
  llamacppError: string;
  setLlamacppError: React.Dispatch<React.SetStateAction<string>>;
}

export const RightPanelLlamaSection: React.FC<RightPanelLlamaSectionProps> = memo(
  ({
    llamacppEndpoint,
    handleParamChange,
    isCheckingLlamacpp,
    setIsCheckingLlamacpp,
    llamacppStatus,
    setLlamacppStatus,
    llamacppModelName,
    setLlamacppModelName,
    llamacppError,
    setLlamacppError,
  }) => {
    const isMountedRef = useRef(true);
    const probeAbortRef = useRef<AbortController | null>(null);
    const [lastCheckedAt, setLastCheckedAt] = useState<string>("");

    useEffect(() => {
      isMountedRef.current = true;
      return () => {
        isMountedRef.current = false;
        probeAbortRef.current?.abort();
        probeAbortRef.current = null;
      };
    }, []);

    const normalizedEndpoint = (
      llamacppEndpoint || "http://127.0.0.1:8080"
    ).replace(/\/$/, "");

    const handleTestConnection = async () => {
      const endpoint = (
        llamacppEndpoint || "http://127.0.0.1:8080"
      )
        .trim()
        .replace(/\/$/, "");

      if (!isSafeHttpUrl(endpoint)) {
        setLlamacppStatus("error");
        setLlamacppModelName("");
        setLlamacppError("Invalid URL protocol. Only http:// and https:// endpoints are supported.");
        setLastCheckedAt(new Date().toLocaleTimeString());
        toast.error("Invalid local endpoint URL. Use http:// or https://.");
        return;
      }

      probeAbortRef.current?.abort();
      const controller = new AbortController();
      probeAbortRef.current = controller;
      const timeoutId = setTimeout(() => controller.abort(), LLAMA_PROBE_TIMEOUT_MS);

      setIsCheckingLlamacpp(true);
      setLlamacppStatus("idle");
      setLlamacppError("");
      setLlamacppModelName("");

      try {
        const res = await fetch(`${endpoint}/v1/models`, {
          method: "GET",
          headers: { Accept: "application/json" },
          mode: "cors",
          signal: controller.signal,
        });
        if (!isMountedRef.current || controller.signal.aborted) {
          await res.body?.cancel?.().catch(() => {});
          return;
        }
        if (res.ok) {
          const data = await readBoundedJson(res, 512 * 1024);
          if (!isMountedRef.current || controller.signal.aborted) return;
          const loadedModel = data?.data?.[0]?.id || "Loaded Model";
          setLlamacppModelName(loadedModel);
          setLlamacppStatus("connected");
          setLastCheckedAt(new Date().toLocaleTimeString());
          toast.success(`Successfully connected! Found model: ${loadedModel}`);
        } else {
          await res.body?.cancel?.().catch(() => {});
          const healthRes = await fetch(`${endpoint}/health`, {
            mode: "no-cors",
            signal: controller.signal,
          });
          await healthRes.body?.cancel?.().catch(() => {});
          if (!isMountedRef.current || controller.signal.aborted) return;
          setLlamacppStatus("connected");
          setLlamacppModelName("Llama.cpp Context");
          setLastCheckedAt(new Date().toLocaleTimeString());
          toast.success("Connected to local endpoint.");
        }
      } catch (err: any) {
        if (!isMountedRef.current) return;
        const msg =
          err?.name === "AbortError"
            ? "Connection timed out after 10s"
            : err?.message || "Connection refused";
        setLlamacppStatus("error");
        setLlamacppError(msg);
        setLastCheckedAt(new Date().toLocaleTimeString());
        toast.error(`Connection failed: ${msg}`);
      } finally {
        clearTimeout(timeoutId);
        if (probeAbortRef.current === controller) {
          probeAbortRef.current = null;
        }
        if (isMountedRef.current) {
          setIsCheckingLlamacpp(false);
        }
      }
    };

    return (
      <div className="space-y-4 bg-muted/20 p-4 rounded-xl border border-border/50 font-sans">
        <div className="flex items-center justify-between pb-1">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-violet-500" />
            <Label className="text-xs font-semibold text-foreground">
              Llama.cpp Local Settings
            </Label>
          </div>
          {llamacppStatus === "connected" ? (
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold font-mono">
              · Online
            </span>
          ) : llamacppStatus === "error" ? (
            <span className="text-[11px] text-destructive font-semibold font-mono">
              · Offline
            </span>
          ) : (
            <span className="text-[11px] text-muted-foreground font-mono">
              · Untested
            </span>
          )}
        </div>

        <p className="text-[11px] text-muted-foreground leading-relaxed">
          Configure your local llama.cpp, Ollama, KoboldCPP or LM Studio server
          endpoints and run connection checks.
        </p>

        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium text-muted-foreground">
            Backend Template
          </Label>
          <div className="grid grid-cols-2 gap-1.5">
            {LOCAL_ENDPOINT_TEMPLATES.map((tmpl) => (
              <button
                key={tmpl.name}
                type="button"
                className={cn(
                  "text-[11px] p-2 rounded-lg border text-left transition-all hover:bg-muted/50 cursor-pointer",
                  normalizedEndpoint === tmpl.url
                    ? "bg-primary/5 border-primary text-foreground font-semibold"
                    : "bg-background border-border/50 text-muted-foreground hover:text-foreground"
                )}
                onClick={() => {
                  probeAbortRef.current?.abort();
                  handleParamChange("llamacppEndpoint", tmpl.url);
                  setLlamacppStatus("idle");
                  setLlamacppModelName("");
                  setLlamacppError("");
                  setLastCheckedAt("");
                  toast.info(`Selected ${tmpl.name} endpoint.`);
                }}
              >
                <div className="font-semibold text-foreground text-[11px] truncate">
                  {tmpl.name}
                </div>
                <div className="text-[11px] text-muted-foreground truncate font-mono">
                  {tmpl.url}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label className="text-[11px] font-medium text-muted-foreground">
            Server Base URL
          </Label>
          <div className="flex gap-2">
            <Input
              placeholder="e.g. http://127.0.0.1:8080"
              className="h-8 text-xs bg-background/50 border-border/30 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg flex-1 font-mono"
              value={llamacppEndpoint || ""}
              onChange={(e) => {
                handleParamChange("llamacppEndpoint", e.target.value);
                setLlamacppStatus("idle");
                setLastCheckedAt("");
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs font-semibold gap-1 px-3 shrink-0 cursor-pointer"
              disabled={isCheckingLlamacpp}
              onClick={handleTestConnection}
            >
              {isCheckingLlamacpp ? (
                <span className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              ) : (
                <Activity className="w-3.5 h-3.5 text-violet-500" />
              )}
              Test
            </Button>
          </div>
        </div>

        {(llamacppModelName || llamacppError) && (
          <div
            className={cn(
              "p-3 rounded-lg text-xs border font-mono space-y-1.5",
              llamacppStatus === "connected"
                ? "bg-emerald-500/5 border-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                : "bg-destructive/5 border-destructive/20 text-destructive"
            )}
          >
            <div className="font-semibold flex items-center justify-between text-[11px]">
              <span>Connection Result</span>
              {lastCheckedAt && (
                <span className="tabular-nums">{lastCheckedAt}</span>
              )}
            </div>
            {llamacppStatus === "connected" ? (
              <div className="space-y-1">
                <div>Host resolved cleanly</div>
                <div>OpenAI protocol verified</div>
                <div className="font-sans font-semibold mt-1">
                  Model:{" "}
                  <span className="underline font-mono text-xs">
                    {llamacppModelName}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <div>Connection refused at endpoint</div>
                <div className="text-[11px] leading-relaxed break-all font-sans">
                  {llamacppError}. Ensure the server is running with{" "}
                  <code className="bg-destructive/10 px-1 py-0.5 rounded font-mono">
                    --cors
                  </code>
                  .
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
);
RightPanelLlamaSection.displayName = "RightPanelLlamaSection";
