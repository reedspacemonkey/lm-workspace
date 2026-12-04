/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo } from "react";
import { Brain, ChevronRight, Plus, Sliders, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import {
  DEFAULT_GENERATION_PARAMS,
  getModelDisplayName,
  getSupportedThinkingLevels,
  getThinkingLevelLabel,
  isThinkingSupportedForModel,
  MODELS,
  normalizeThinkingForModel,
} from "@/constants/models";
import type { GenerationParams } from "@/services/geminiService";
import { toast } from "sonner";

export function buildNewBenchmarkCompetitorParams(
  activeParams?: Partial<GenerationParams>,
  safetySettings?: GenerationParams["safetySettings"]
): GenerationParams {
  return {
    ...DEFAULT_GENERATION_PARAMS,
    stopSequences: [...(DEFAULT_GENERATION_PARAMS.stopSequences || [])],
    safetySettings: safetySettings ?? DEFAULT_GENERATION_PARAMS.safetySettings,
    googleSearch: activeParams?.googleSearch ?? DEFAULT_GENERATION_PARAMS.googleSearch,
    crossChatContext: activeParams?.crossChatContext,
    enablePython: activeParams?.enablePython,
    enableWorkspace: activeParams?.enableWorkspace,
    enableUrlReader: activeParams?.enableUrlReader,
    enableGraphing: activeParams?.enableGraphing ?? DEFAULT_GENERATION_PARAMS.enableGraphing,
    enableHtmlWidget: activeParams?.enableHtmlWidget,
    enableWorkspaceDocs: activeParams?.enableWorkspaceDocs ?? DEFAULT_GENERATION_PARAMS.enableWorkspaceDocs,
    toolsJson: activeParams?.toolsJson ?? DEFAULT_GENERATION_PARAMS.toolsJson,
    systemInstruction: activeParams?.systemInstruction ?? DEFAULT_GENERATION_PARAMS.systemInstruction,
    customApiAddons: activeParams?.customApiAddons ? [...activeParams.customApiAddons] : undefined,
    mcpServers: activeParams?.mcpServers ? [...activeParams.mcpServers] : undefined,
  };
}

export interface RightPanelBenchmarkingProps {
  benchmarkCompetitors: { id: string; params: GenerationParams }[];
  setBenchmarkCompetitors: React.Dispatch<
    React.SetStateAction<{ id: string; params: GenerationParams }[]>
  >;
  allThinkingLevel: string;
  setAllThinkingLevel: React.Dispatch<React.SetStateAction<string>>;
  allTemperature: number;
  setAllTemperature: React.Dispatch<React.SetStateAction<number>>;
  allMaxTokens: number;
  setAllMaxTokens: React.Dispatch<React.SetStateAction<number>>;
  allTopP: number;
  setAllTopP: React.Dispatch<React.SetStateAction<number>>;
  safetySettings: GenerationParams["safetySettings"];
  activeParams?: GenerationParams;
  setIsBenchmarking: React.Dispatch<React.SetStateAction<boolean>>;
}

export const RightPanelBenchmarking: React.FC<RightPanelBenchmarkingProps> = memo(
  ({
    benchmarkCompetitors,
    setBenchmarkCompetitors,
    allThinkingLevel,
    setAllThinkingLevel,
    allTemperature,
    setAllTemperature,
    allMaxTokens,
    setAllMaxTokens,
    allTopP,
    setAllTopP,
    safetySettings,
    activeParams,
    setIsBenchmarking,
  }) => {
    return (
      <div className="space-y-6 pb-6">
        {/* Global / Batch Config for All Competitors */}
        <div className="bg-muted/20 border border-border/50 rounded-xl p-3.5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-border/40">
            <div className="flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-primary" />
              <span className="text-xs font-semibold text-foreground">
                Configure All Models
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-6 text-[11px] px-2 font-medium"
              onClick={() => {
                setBenchmarkCompetitors((prev) =>
                  prev.map((c) => ({
                    ...c,
                    params: {
                      ...c.params,
                      temperature: allTemperature,
                      topP: allTopP,
                      maxOutputTokens: allMaxTokens,
                      thinking: allThinkingLevel,
                      safetySettings,
                    },
                  }))
                );
                toast.success("Applied configuration to all competitors");
              }}
            >
              Apply to All
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground flex items-center gap-1">
                <Brain className="w-3 h-3" /> Thinking
              </Label>
              <Select
                value={allThinkingLevel}
                onValueChange={(val) => {
                  setAllThinkingLevel(val);
                  setBenchmarkCompetitors((prev) =>
                    prev.map((c) => ({
                      ...c,
                      params: { ...c.params, thinking: val },
                    }))
                  );
                }}
              >
                <SelectTrigger className="h-7 text-[11px] bg-background border-border/50">
                  <SelectValue>{getThinkingLevelLabel(allThinkingLevel)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none" className="text-[11px]">
                    Off
                  </SelectItem>
                  <SelectItem value="fast" className="text-[11px]">
                    Minimal
                  </SelectItem>
                  <SelectItem value="low" className="text-[11px]">
                    Low
                  </SelectItem>
                  <SelectItem value="medium" className="text-[11px]">
                    Medium
                  </SelectItem>
                  <SelectItem value="high" className="text-[11px]">
                    High
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">
                Max Tokens
              </Label>
              <Select
                value={String(allMaxTokens)}
                onValueChange={(val) => {
                  const num = parseInt(val, 10);
                  setAllMaxTokens(num);
                  setBenchmarkCompetitors((prev) =>
                    prev.map((c) => ({
                      ...c,
                      params: { ...c.params, maxOutputTokens: num },
                    }))
                  );
                }}
              >
                <SelectTrigger className="h-7 text-[11px] font-mono tabular-nums bg-background border-border/50">
                  <SelectValue>{allMaxTokens.toLocaleString()}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2048" className="text-[11px] font-mono tabular-nums">
                    2,048
                  </SelectItem>
                  <SelectItem value="4096" className="text-[11px] font-mono tabular-nums">
                    4,096
                  </SelectItem>
                  <SelectItem value="8192" className="text-[11px] font-mono tabular-nums">
                    8,192
                  </SelectItem>
                  <SelectItem value="16384" className="text-[11px] font-mono tabular-nums">
                    16,384
                  </SelectItem>
                  <SelectItem value="32768" className="text-[11px] font-mono tabular-nums">
                    32,768
                  </SelectItem>
                  <SelectItem value="65536" className="text-[11px] font-mono tabular-nums">
                    65,536
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1 pt-0.5">
            <div className="flex justify-between items-center text-[11px] text-muted-foreground">
              <span>Temperature</span>
              <span className="font-mono tabular-nums text-foreground font-medium">
                {allTemperature.toFixed(2)}
              </span>
            </div>
            <Slider
              aria-label="Global Temperature for all competitors"
              min={0}
              max={2}
              step={0.05}
              value={[allTemperature]}
              onValueChange={(v) => {
                const val =
                  typeof v === "number"
                    ? v
                    : Array.isArray(v)
                      ? v[0]
                      : 1;
                setAllTemperature(val);
                setBenchmarkCompetitors((prev) =>
                  prev.map((c) => ({
                    ...c,
                    params: { ...c.params, temperature: val },
                  }))
                );
              }}
              className="py-1"
            />
          </div>

          <div className="space-y-1 pt-0.5">
            <div className="flex justify-between items-center text-[11px] text-muted-foreground">
              <span>Top-P</span>
              <span className="font-mono tabular-nums text-foreground font-medium">
                {allTopP.toFixed(2)}
              </span>
            </div>
            <Slider
              aria-label="Global Top-P for all competitors"
              min={0}
              max={1}
              step={0.05}
              value={[allTopP]}
              onValueChange={(v) => {
                const val =
                  typeof v === "number"
                    ? v
                    : Array.isArray(v)
                      ? v[0]
                      : 0.95;
                setAllTopP(val);
                setBenchmarkCompetitors((prev) =>
                  prev.map((c) => ({
                    ...c,
                    params: { ...c.params, topP: val },
                  }))
                );
              }}
              className="py-1"
            />
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold text-muted-foreground tabular-nums">
              Competitors ({benchmarkCompetitors.length})
            </Label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 text-[11px] px-2 hover:bg-primary/10 hover:text-primary"
              onClick={() => {
                setBenchmarkCompetitors((prev) => [
                  ...prev,
                  {
                    id: crypto.randomUUID(),
                    params: buildNewBenchmarkCompetitorParams(activeParams, safetySettings),
                  },
                ]);
              }}
            >
              <Plus className="w-3 h-3 mr-1" /> Add
            </Button>
          </div>

          <div className="space-y-3">
            {benchmarkCompetitors.map((comp, index) => (
              <div
                key={comp.id}
                className="bg-background border border-border/60 rounded-xl p-3 space-y-3 group"
              >
                <div className="flex items-center justify-between pb-1.5 border-b border-border/40">
                  <span className="text-xs font-semibold text-foreground tabular-nums">
                    Competitor {index + 1}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove Competitor ${index + 1}`}
                    className="h-6 w-6 rounded-md inline-flex items-center justify-center text-muted-foreground opacity-60 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive transition-colors cursor-pointer"
                    onClick={() =>
                      setBenchmarkCompetitors((prev) =>
                        prev.filter((c) => c.id !== comp.id)
                      )
                    }
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">
                    Model
                  </Label>
                  <Select
                    value={comp.params.model}
                    onValueChange={(val) =>
                      setBenchmarkCompetitors((prev) =>
                        prev.map((c) =>
                          c.id === comp.id
                            ? {
                                ...c,
                                params: {
                                  ...c.params,
                                  model: val,
                                  thinking: normalizeThinkingForModel(
                                    val,
                                    c.params.thinking
                                  ),
                                },
                              }
                            : c
                        )
                      )
                    }
                  >
                    <SelectTrigger className="h-7 text-[11px] bg-muted/30 border-border/40">
                      <SelectValue>{getModelDisplayName(comp.params.model)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {MODELS.map((m) => (
                        <SelectItem
                          key={m.id}
                          value={m.id}
                          className="text-[11px]"
                        >
                          {m.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {isThinkingSupportedForModel(comp.params.model) && (
                  <div className="space-y-1.5 pt-2 border-t border-border/40">
                    <Label className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <Brain className="w-3 h-3" /> Thinking Level
                    </Label>
                    <Select
                      value={comp.params.thinking || "none"}
                      onValueChange={(val) =>
                        setBenchmarkCompetitors((prev) =>
                          prev.map((c) =>
                            c.id === comp.id
                              ? {
                                  ...c,
                                  params: {
                                    ...c.params,
                                    thinking: val,
                                  },
                                }
                              : c
                          )
                        )
                      }
                    >
                      <SelectTrigger className="h-7 text-[11px] bg-muted/30 border-border/40">
                        <SelectValue>
                          {getThinkingLevelLabel(comp.params.thinking)}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {getSupportedThinkingLevels(comp.params.model).map((opt) => (
                          <SelectItem
                            key={opt.level}
                            value={opt.level}
                            className="text-[11px]"
                          >
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <details className="mt-2 group/details">
                  <summary className="text-[11px] font-medium text-muted-foreground cursor-pointer hover:text-primary transition-colors py-1 flex items-center gap-1 outline-none">
                    <ChevronRight className="w-3 h-3 group-open/details:rotate-90 transition-transform" />{" "}
                    Advanced Config
                  </summary>

                  <div className="pt-3 space-y-4 px-1 pb-1">
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-[11px] text-muted-foreground">
                        <span>Temperature</span>
                        <span className="font-mono tabular-nums text-foreground">
                          {comp.params.temperature}
                        </span>
                      </div>
                      <Slider
                        aria-label={`Competitor ${index + 1} Temperature`}
                        className="pt-1"
                        value={[comp.params.temperature]}
                        max={2}
                        step={0.01}
                        onValueChange={(v) =>
                          setBenchmarkCompetitors((prev) =>
                            prev.map((c) =>
                              c.id === comp.id
                                ? {
                                    ...c,
                                    params: {
                                      ...c.params,
                                      temperature: v[0],
                                    },
                                  }
                                : c
                            )
                          )
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-[11px] text-muted-foreground">
                        <span>Top P</span>
                        <span className="font-mono tabular-nums text-foreground">
                          {comp.params.topP}
                        </span>
                      </div>
                      <Slider
                        aria-label={`Competitor ${index + 1} Top P`}
                        className="pt-1"
                        value={[comp.params.topP]}
                        max={1}
                        step={0.01}
                        onValueChange={(v) =>
                          setBenchmarkCompetitors((prev) =>
                            prev.map((c) =>
                              c.id === comp.id
                                ? {
                                    ...c,
                                    params: { ...c.params, topP: v[0] },
                                  }
                                : c
                            )
                          )
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-[11px] text-muted-foreground">
                        <span>Top K</span>
                        <span className="font-mono tabular-nums text-foreground">
                          {comp.params.topK}
                        </span>
                      </div>
                      <Slider
                        aria-label={`Competitor ${index + 1} Top K`}
                        className="pt-1"
                        value={[comp.params.topK]}
                        min={1}
                        max={500}
                        step={1}
                        onValueChange={(v) =>
                          setBenchmarkCompetitors((prev) =>
                            prev.map((c) =>
                              c.id === comp.id
                                ? {
                                    ...c,
                                    params: { ...c.params, topK: v[0] },
                                  }
                                : c
                            )
                          )
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-[11px] text-muted-foreground">
                        <span>Max Tokens</span>
                        <span className="font-mono tabular-nums text-foreground">
                          {comp.params.maxOutputTokens}
                        </span>
                      </div>
                      <Slider
                        aria-label={`Competitor ${index + 1} Max Output Tokens`}
                        className="pt-1"
                        value={[comp.params.maxOutputTokens]}
                        min={1}
                        max={128000}
                        step={1}
                        onValueChange={(v) =>
                          setBenchmarkCompetitors((prev) =>
                            prev.map((c) =>
                              c.id === comp.id
                                ? {
                                    ...c,
                                    params: {
                                      ...c.params,
                                      maxOutputTokens: v[0],
                                    },
                                  }
                                : c
                            )
                          )
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-[11px] text-muted-foreground">
                        <span>Freq / Pres Penalty</span>
                        <span className="font-mono tabular-nums text-foreground">
                          {comp.params.frequencyPenalty} /{" "}
                          {comp.params.presencePenalty}
                        </span>
                      </div>
                    </div>
                  </div>
                </details>
              </div>
            ))}
            {benchmarkCompetitors.length === 0 && (
              <div className="text-center p-4 border border-dashed border-border/60 rounded-xl text-xs text-muted-foreground">
                No competitors added. Add one above.
              </div>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full mt-6"
            onClick={() => setIsBenchmarking(false)}
          >
            Exit Benchmarking Lab
          </Button>
        </div>
      </div>
    );
  }
);
RightPanelBenchmarking.displayName = "RightPanelBenchmarking";
