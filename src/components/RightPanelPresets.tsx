import React, { memo, useMemo } from "react";
import { Info, Sliders, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { getModelById, getModelDisplayName, MODELS } from "@/constants/models";
import type { GenerationParams } from "@/services/geminiService";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const SAMPLING_PRESETS = [
  {
    name: "Default Balanced",
    desc: "Everyday balance.",
    params: {
      temperature: 1.0,
      topP: 0.95,
      topK: 64,
      minP: 0.05,
      tfsZ: 1.0,
      typicalP: 1.0,
      mirostatMode: 0,
      repeatPenalty: 1.1,
    },
  },
  {
    name: "Deterministic",
    desc: "Precise & exact.",
    params: {
      temperature: 0.1,
      topP: 0.9,
      topK: 40,
      minP: 0.0,
      tfsZ: 1.0,
      typicalP: 1.0,
      mirostatMode: 0,
      repeatPenalty: 1.0,
    },
  },
  {
    name: "Creative Writer",
    desc: "Rich expression.",
    params: {
      temperature: 0.85,
      topP: 0.95,
      topK: 64,
      minP: 0.02,
      tfsZ: 1.0,
      typicalP: 1.0,
      mirostatMode: 0,
      repeatPenalty: 1.15,
    },
  },
  {
    name: "Adaptive (Mirostat)",
    desc: "Mirostat entropy.",
    params: {
      temperature: 0.8,
      topP: 0.95,
      topK: 64,
      minP: 0.05,
      tfsZ: 1.0,
      typicalP: 1.0,
      mirostatMode: 2,
      mirostatTau: 5.0,
      mirostatEta: 0.1,
      repeatPenalty: 1.1,
    },
  },
];

export interface RightPanelPresetsProps {
  isComparisonMode: boolean;
  setIsComparisonMode: React.Dispatch<React.SetStateAction<boolean>>;
  compareModelId: string;
  setCompareModelId: React.Dispatch<React.SetStateAction<string>>;
  params: GenerationParams;
  setParams: React.Dispatch<React.SetStateAction<GenerationParams>>;
  handleParamChange: (key: keyof GenerationParams, value: any) => void;
}

export const RightPanelPresets: React.FC<RightPanelPresetsProps> = memo(
  ({
    isComparisonMode,
    setIsComparisonMode,
    compareModelId,
    setCompareModelId,
    params,
    setParams,
    handleParamChange,
  }) => {
    const activeProvider = useMemo(
      () => getModelById(params.model)?.provider || "google",
      [params.model]
    );
    const isLlamaCppProvider = activeProvider === "llamacpp";
    const visiblePresets = useMemo(
      () =>
        isLlamaCppProvider
          ? SAMPLING_PRESETS
          : SAMPLING_PRESETS.filter((p) => p.params.mirostatMode === 0),
      [isLlamaCppProvider]
    );
    const mirostatLabel =
      params.mirostatMode === 1
        ? "1: Mirostat v1"
        : params.mirostatMode === 2
          ? "2: Mirostat v2"
          : "0: Disabled";

    return (
      <div className="space-y-6 pb-6 flex-1 overflow-y-auto px-4 scrollbar-custom font-sans">
        {/* SECTION 1: Dual Model Arena */}
        <div className="bg-muted/20 border border-border/30 p-4 rounded-xl space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-500" />
              <Label className="text-xs font-semibold text-foreground">
                Dual Model Arena
              </Label>
            </div>
            <Switch
              aria-label="Toggle Dual Model Arena"
              checked={isComparisonMode}
              onCheckedChange={(checked) => {
                setIsComparisonMode(checked);
                toast.info(
                  checked
                    ? "Dual Model Arena enabled!"
                    : "Dual Model Arena disabled."
                );
              }}
            />
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Concurrently stream two models side-by-side to compare, audit, and
            benchmark reply differences in real time.
          </p>

          {isComparisonMode && (
            <div className="space-y-2 pt-3 border-t border-border/20">
              <Label className="text-[11px] font-medium text-muted-foreground">
                Compare Against Model
              </Label>
              <Select
                value={compareModelId}
                onValueChange={setCompareModelId}
              >
                <SelectTrigger className="w-full bg-background border border-border/40 text-xs">
                  <SelectValue placeholder="Select Compare Model">
                    {getModelDisplayName(compareModelId)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent side="bottom" alignItemWithTrigger={false}>
                  {MODELS.map((m) => (
                    <SelectItem key={m.id} value={m.id} className="text-xs">
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* SECTION 2: Sampling Presets */}
        <div className="space-y-3 bg-muted/20 p-4 rounded-xl border border-border/30">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-2">
              <Sliders className="w-4 h-4 text-primary" />
              Sampling Presets
            </Label>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Quick temperature and nucleus sampling presets.
          </p>

          <div className="grid grid-cols-2 gap-2 pt-1">
            {visiblePresets.map((preset) => {
              const isActive =
                params.temperature === preset.params.temperature &&
                params.topP === preset.params.topP &&
                (preset.params.mirostatMode === 0 ||
                  params.mirostatMode === preset.params.mirostatMode);

              return (
                <button
                  key={preset.name}
                  type="button"
                  className={cn(
                    "flex flex-col text-left p-2.5 rounded-lg border text-xs transition-colors hover:bg-muted/50 cursor-pointer",
                    isActive
                      ? "bg-primary/5 border-primary text-foreground font-semibold"
                      : "bg-background border-border/30 text-muted-foreground hover:text-foreground"
                  )}
                  onClick={() => {
                    setParams((prev) => ({
                      ...prev,
                      ...preset.params,
                    }));
                    toast.success(`Preset "${preset.name}" applied!`);
                  }}
                >
                  <span className="font-semibold text-foreground text-[11px] truncate mb-0.5">
                    {preset.name}
                  </span>
                  <span className="text-[11px] text-muted-foreground leading-tight line-clamp-1">
                    {preset.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* SECTION 3: Llama.cpp Advanced Sampling (only when local Llama.cpp provider is selected) */}
        {isLlamaCppProvider && (
          <div className="space-y-5 bg-muted/20 p-4 rounded-xl border border-border/30">
            <div className="flex items-center gap-2 pb-2 border-b border-border/20">
              <Sliders className="w-4 h-4 text-violet-500" />
              <Label className="text-xs font-semibold text-foreground">
                Llama.cpp Advanced Sampling
              </Label>
            </div>

          {/* Min P */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-2">
                Min P
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label="About Min P"
                        className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    }
                  />
                  <TooltipContent className="max-w-xs">
                    Filters out tokens with probability below minP * probability
                    of the most likely token.
                  </TooltipContent>
                </Tooltip>
              </Label>
              <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                {params.minP ?? 0.05}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <Slider
                aria-label="Min P"
                value={[params.minP ?? 0.05]}
                min={0.0}
                max={1.0}
                step={0.01}
                onValueChange={(v) => handleParamChange("minP", v[0])}
                className="flex-1"
              />
              <Input
                type="number"
                value={params.minP ?? ""}
                onChange={(e) =>
                  handleParamChange("minP", parseFloat(e.target.value) || 0)
                }
                className="w-16 h-8 text-xs font-mono tabular-nums px-2 bg-background/60 border-border/30 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                step={0.01}
                min={0.0}
                max={1.0}
              />
            </div>
          </div>

          {/* TFS Z */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-2">
                Tail Free Sampling (TFS Z)
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label="About Tail Free Sampling (TFS Z)"
                        className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    }
                  />
                  <TooltipContent className="max-w-xs">
                    Z parameter for Tail Free Sampling. Filters low-probability
                    tails. 1.0 is disabled.
                  </TooltipContent>
                </Tooltip>
              </Label>
              <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                {params.tfsZ ?? 1.0}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <Slider
                aria-label="Tail Free Sampling (TFS Z)"
                value={[params.tfsZ ?? 1.0]}
                min={0.1}
                max={1.0}
                step={0.01}
                onValueChange={(v) => handleParamChange("tfsZ", v[0])}
                className="flex-1"
              />
              <Input
                type="number"
                value={params.tfsZ ?? ""}
                onChange={(e) =>
                  handleParamChange("tfsZ", parseFloat(e.target.value) || 1.0)
                }
                className="w-16 h-8 text-xs font-mono tabular-nums px-2 bg-background/60 border-border/30 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                step={0.01}
                min={0.1}
                max={1.0}
              />
            </div>
          </div>

          {/* Typical P */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-2">
                Typical P
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label="About Typical P"
                        className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    }
                  />
                  <TooltipContent className="max-w-xs">
                    Typical P sampling balances next token probability with
                    information value. 1.0 is disabled.
                  </TooltipContent>
                </Tooltip>
              </Label>
              <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                {params.typicalP ?? 1.0}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <Slider
                aria-label="Typical P"
                value={[params.typicalP ?? 1.0]}
                min={0.1}
                max={1.0}
                step={0.01}
                onValueChange={(v) => handleParamChange("typicalP", v[0])}
                className="flex-1"
              />
              <Input
                type="number"
                value={params.typicalP ?? ""}
                onChange={(e) =>
                  handleParamChange(
                    "typicalP",
                    parseFloat(e.target.value) || 1.0
                  )
                }
                className="w-16 h-8 text-xs font-mono tabular-nums px-2 bg-background/60 border-border/30 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                step={0.01}
                min={0.1}
                max={1.0}
              />
            </div>
          </div>

          {/* Repeat Penalty */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-2">
                Repeat Penalty
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label="About Repeat Penalty"
                        className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    }
                  />
                  <TooltipContent className="max-w-xs">
                    Controls repetition frequency. Higher values prevent the
                    model from repeating words.
                  </TooltipContent>
                </Tooltip>
              </Label>
              <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                {params.repeatPenalty ?? 1.1}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <Slider
                aria-label="Repeat Penalty"
                value={[params.repeatPenalty ?? 1.1]}
                min={0.5}
                max={2.0}
                step={0.05}
                onValueChange={(v) => handleParamChange("repeatPenalty", v[0])}
                className="flex-1"
              />
              <Input
                type="number"
                value={params.repeatPenalty ?? ""}
                onChange={(e) =>
                  handleParamChange(
                    "repeatPenalty",
                    parseFloat(e.target.value) || 1.1
                  )
                }
                className="w-16 h-8 text-xs font-mono tabular-nums px-2 bg-background/60 border-border/30 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                step={0.05}
                min={0.5}
                max={2.0}
              />
            </div>
          </div>

          {/* Mirostat Mode */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-2">
                Mirostat Mode
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label="About Mirostat Mode"
                        className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    }
                  />
                  <TooltipContent className="max-w-xs">
                    Mirostat active feedback learning. 0 = disabled, 1 = v1, 2
                    = v2 (standard).
                  </TooltipContent>
                </Tooltip>
              </Label>
            </div>
            <Select
              value={String(params.mirostatMode ?? 0)}
              onValueChange={(val) =>
                handleParamChange("mirostatMode", parseInt(val) || 0)
              }
            >
              <SelectTrigger className="w-full bg-background border border-border/30 text-xs h-8 rounded-lg">
                <SelectValue placeholder="Mirostat Mode">
                  {mirostatLabel}
                </SelectValue>
              </SelectTrigger>
              <SelectContent side="bottom" alignItemWithTrigger={false}>
                <SelectItem value="0" className="text-xs">
                  0: Disabled
                </SelectItem>
                <SelectItem value="1" className="text-xs">
                  1: Mirostat v1
                </SelectItem>
                <SelectItem value="2" className="text-xs">
                  2: Mirostat v2
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {params.mirostatMode && params.mirostatMode > 0 ? (
            <div className="space-y-4 pt-2 border-t border-border/20">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-2">
                    Mirostat Tau
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            aria-label="About Mirostat Tau"
                            className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                          >
                            <Info className="w-3.5 h-3.5" />
                          </button>
                        }
                      />
                      <TooltipContent className="max-w-xs">
                        Target perplexity (entropy) for Mirostat algorithm
                        adjustments.
                      </TooltipContent>
                    </Tooltip>
                  </Label>
                  <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                    {params.mirostatTau ?? 5.0}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <Slider
                    aria-label="Mirostat Tau"
                    value={[params.mirostatTau ?? 5.0]}
                    min={0.1}
                    max={10.0}
                    step={0.1}
                    onValueChange={(v) =>
                      handleParamChange("mirostatTau", v[0])
                    }
                    className="flex-1"
                  />
                  <Input
                    type="number"
                    value={params.mirostatTau ?? ""}
                    onChange={(e) =>
                      handleParamChange(
                        "mirostatTau",
                        parseFloat(e.target.value) || 5.0
                      )
                    }
                    className="w-16 h-8 text-xs font-mono tabular-nums px-2 bg-background/60 border-border/30 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                    step={0.1}
                    min={0.1}
                    max={10.0}
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-2">
                    Mirostat Eta
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            aria-label="About Mirostat Eta"
                            className="inline-flex cursor-help border-0 p-0 bg-transparent opacity-50 hover:opacity-100 transition-opacity"
                          >
                            <Info className="w-3.5 h-3.5" />
                          </button>
                        }
                      />
                      <TooltipContent className="max-w-xs">
                        Mirostat learning rate or adjustment step size.
                      </TooltipContent>
                    </Tooltip>
                  </Label>
                  <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                    {params.mirostatEta ?? 0.1}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <Slider
                    aria-label="Mirostat Eta"
                    value={[params.mirostatEta ?? 0.1]}
                    min={0.01}
                    max={1.0}
                    step={0.01}
                    onValueChange={(v) =>
                      handleParamChange("mirostatEta", v[0])
                    }
                    className="flex-1"
                  />
                  <Input
                    type="number"
                    value={params.mirostatEta ?? ""}
                    onChange={(e) =>
                      handleParamChange(
                        "mirostatEta",
                        parseFloat(e.target.value) || 0.1
                      )
                    }
                    className="w-16 h-8 text-xs font-mono tabular-nums px-2 bg-background/60 border-border/30 focus-visible:ring-0 focus-visible:border-primary/50 rounded-lg"
                    step={0.01}
                    min={0.01}
                    max={1.0}
                  />
                </div>
              </div>
            </div>
          ) : null}
          </div>
        )}
      </div>
    );
  }
);
RightPanelPresets.displayName = "RightPanelPresets";
