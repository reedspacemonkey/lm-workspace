import React, { memo, useMemo } from "react";
import {
  Calendar,
  Clock,
  Sliders,
  Sparkles,
  Type,
  Wand2,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  formatDateString,
  generateTitleWithFormat,
  type CasingOption,
  type ChatTitlingMode,
  type DateFormatOption,
  type DatePlacementOrder,
  type DateSeparatorOption,
} from "@/lib/chatTitle";

interface SettingsTitlingSectionProps {
  appSettings: any;
  setAppSettings: (s: any) => void;
  testTitlingPrompt: string;
  setTestTitlingPrompt: (v: string) => void;
}

const DEFAULT_LLM_TITLE_TEMPLATE =
  'Summarize the intent of the following text in a concise title of 2 to 4 words. The text is:\n"{{prompt}}"';

const STRATEGY_OPTIONS = [
  {
    id: "script",
    title: "Algorithmic Script (NLP)",
    badge: "Zero Quota · 0ms",
    desc: "Pure client-side rule-based NLP extraction filtering preambles into topic keywords.",
    icon: Zap,
  },
  {
    id: "llm",
    title: "AI Model (LLM Payload)",
    badge: "Gemini Model",
    desc: "Sends prompt text to Gemini to summarize the intent into a 2-4 word topic.",
    icon: Sparkles,
  },
  {
    id: "hybrid",
    title: "Hybrid (Instant + AI)",
    badge: "Instant + Smart",
    desc: "Sets an instant script title immediately, then refines it via Gemini LLM.",
    icon: Wand2,
  },
  {
    id: "date_script",
    title: "Date + Script Title",
    badge: "Date + Script",
    desc: "Prefixes the creation date followed by the algorithmic script title.",
    icon: Clock,
  },
  {
    id: "date_prompt",
    title: "Date + Prompt Start",
    badge: "Date + Prompt",
    desc: "Prefixes the creation date followed by the opening prompt words.",
    icon: Calendar,
  },
  {
    id: "date_llm",
    title: "Date + AI Title (LLM)",
    badge: "Date + Gemini",
    desc: "Prefixes the creation date followed by the Gemini LLM topic title.",
    icon: Sparkles,
  },
  {
    id: "prompt_start",
    title: "First Words Only",
    badge: "Verbatim Snippet",
    desc: "Leading snippet of the prompt text without stopword transformations.",
    icon: Type,
  },
] as const;

const SAMPLE_PROMPTS = [
  "Write a cover letter for a software engineer role",
  "How does quantum entanglement work in physics?",
  "Help me debug a memory leak in my Python flask backend",
  "Create a 5-day travel itinerary for Tokyo Japan",
] as const;

export const SettingsTitlingSection: React.FC<SettingsTitlingSectionProps> = memo(
  ({
    appSettings,
    setAppSettings,
    testTitlingPrompt,
    setTestTitlingPrompt,
  }) => {
    const currentMode: ChatTitlingMode =
      appSettings.chatTitlingMode || "script";
    const currentDateFormat: DateFormatOption =
      appSettings.chatTitlingDateFormat || "YYYY-MM-DD";
    const currentSeparator: DateSeparatorOption =
      appSettings.chatTitlingDateSeparator || " · ";
    const currentMaxWords: number = appSettings.chatTitlingMaxWords || 6;
    const currentMaxChars: number = appSettings.chatTitlingMaxChars || 60;
    const currentIncludeTime: boolean =
      appSettings.chatTitlingIncludeTime || false;
    const currentCasing: CasingOption = appSettings.chatTitlingCasing || "title";
    const currentDateOrder: DatePlacementOrder =
      appSettings.chatTitlingDateOrder || "date_first";
    const currentLlmTemplate: string =
      appSettings.chatTitlingLlmPromptTemplate || DEFAULT_LLM_TITLE_TEMPLATE;

    const simulations = useMemo(() => {
      const simScriptTitle = generateTitleWithFormat(
        testTitlingPrompt,
        "script",
        {
          maxWords: currentMaxWords,
          maxChars: currentMaxChars,
          casing: currentCasing,
        }
      );
      const simDatePrompt = generateTitleWithFormat(
        testTitlingPrompt,
        "date_prompt",
        {
          dateFormat: currentDateFormat,
          separator: currentSeparator,
          maxWords: currentMaxWords,
          includeTime: currentIncludeTime,
          casing: currentCasing,
          dateOrder: currentDateOrder,
        }
      );
      const simDateScript = generateTitleWithFormat(
        testTitlingPrompt,
        "date_script",
        {
          dateFormat: currentDateFormat,
          separator: currentSeparator,
          maxWords: currentMaxWords,
          maxChars: currentMaxChars,
          includeTime: currentIncludeTime,
          casing: currentCasing,
          dateOrder: currentDateOrder,
        }
      );
      const simPromptStart = generateTitleWithFormat(
        testTitlingPrompt,
        "prompt_start",
        {
          maxWords: currentMaxWords,
          casing: currentCasing,
        }
      );
      const simDateLlm = generateTitleWithFormat(
        testTitlingPrompt,
        "date_llm",
        {
          dateFormat: currentDateFormat,
          separator: currentSeparator,
          maxWords: currentMaxWords,
          maxChars: currentMaxChars,
          includeTime: currentIncludeTime,
          casing: currentCasing,
          dateOrder: currentDateOrder,
          llmTitle: simScriptTitle,
        }
      );
      return {
        simScriptTitle,
        simDatePrompt,
        simDateScript,
        simPromptStart,
        simDateLlm,
      };
    }, [
      testTitlingPrompt,
      currentMaxWords,
      currentMaxChars,
      currentCasing,
      currentDateFormat,
      currentSeparator,
      currentIncludeTime,
      currentDateOrder,
    ]);

    const datePreviewSample = useMemo(() => {
      const nowStr = formatDateString(
        Date.now(),
        currentDateFormat,
        currentIncludeTime
      );
      return currentDateOrder === "date_first"
        ? `${nowStr}${currentSeparator}Topic`
        : `Topic${currentSeparator}${nowStr}`;
    }, [currentDateFormat, currentIncludeTime, currentDateOrder, currentSeparator]);

    const dateFormatExamples = useMemo(() => {
      const ts = Date.now();
      return {
        ymd: formatDateString(ts, "YYYY-MM-DD"),
        mdyLong: formatDateString(ts, "MMM_D_YYYY"),
        mdy: formatDateString(ts, "MM/DD/YYYY"),
        dmy: formatDateString(ts, "DD/MM/YYYY"),
        ymdDots: formatDateString(ts, "YYYY.MM.DD"),
        short: formatDateString(ts, "YYMMDD"),
      };
    }, []);

    return (
      <div
        id="settings-sec-titling"
        className="space-y-6 pt-1 scroll-mt-14 transition-all duration-300"
      >
        <h4 className="text-[13px] font-semibold tracking-tight text-foreground flex items-center gap-2">
          <span className="w-6 h-6 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center">
            <Type className="w-3.5 h-3.5 text-primary" />
          </span>
          <span>Chat Titling &amp; Auto-Naming</span>
        </h4>

        <div className="bg-muted/15 border border-border/50 rounded-xl p-4 space-y-5">
          <div className="space-y-1">
            <Label className="text-[14px] font-bold text-foreground">
              Titling Method Strategy
            </Label>
            <p className="text-xs text-muted-foreground">
              Configure how chat sessions are automatically named from initial
              user prompts.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {STRATEGY_OPTIONS.map((opt) => {
              const isSelected = currentMode === opt.id;
              const IconComponent = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setAppSettings({
                      ...appSettings,
                      chatTitlingMode: opt.id as ChatTitlingMode,
                    })
                  }
                  className={cn(
                    "p-3 rounded-xl border text-left transition-all flex flex-col gap-1.5 cursor-pointer relative",
                    isSelected
                      ? "bg-primary/[0.05] border-primary/60 ring-1 ring-primary/20 shadow-xs"
                      : "bg-background/40 hover:bg-muted/30 border-border/40 hover:border-border/60"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold text-xs text-foreground min-w-0">
                      <IconComponent
                        className={cn(
                          "w-3.5 h-3.5 shrink-0",
                          isSelected ? "text-primary" : "text-muted-foreground"
                        )}
                      />
                      <span className="truncate">{opt.title}</span>
                    </div>
                    <span
                      className={cn(
                        "text-[11px] font-mono shrink-0 whitespace-nowrap",
                        isSelected
                          ? "text-primary font-semibold"
                          : "text-muted-foreground"
                      )}
                    >
                      {opt.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-normal mt-0.5">
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>

          {(currentMode === "date_prompt" ||
            currentMode === "date_script" ||
            currentMode === "date_llm") && (
            <div className="bg-background/60 border border-border/30 rounded-xl p-3.5 space-y-3 animate-in fade-in duration-150">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-primary" /> Date &amp;
                  Timestamp Configuration
                </span>
                <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                  Preview: {datePreviewSample}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                <div className="space-y-1">
                  <Label className="text-[11px] font-medium text-muted-foreground">
                    Date Format
                  </Label>
                  <Select
                    value={currentDateFormat}
                    onValueChange={(val: DateFormatOption) =>
                      setAppSettings({
                        ...appSettings,
                        chatTitlingDateFormat: val,
                      })
                    }
                  >
                    <SelectTrigger className="w-full h-8 text-xs font-mono">
                      <SelectValue>
                        {currentDateFormat === "MMM_D_YYYY"
                          ? "MMM D, YYYY"
                          : currentDateFormat}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="YYYY-MM-DD">
                        YYYY-MM-DD ({dateFormatExamples.ymd})
                      </SelectItem>
                      <SelectItem value="MMM_D_YYYY">
                        MMM D, YYYY ({dateFormatExamples.mdyLong})
                      </SelectItem>
                      <SelectItem value="MM/DD/YYYY">
                        MM/DD/YYYY ({dateFormatExamples.mdy})
                      </SelectItem>
                      <SelectItem value="DD/MM/YYYY">
                        DD/MM/YYYY ({dateFormatExamples.dmy})
                      </SelectItem>
                      <SelectItem value="YYYY.MM.DD">
                        YYYY.MM.DD ({dateFormatExamples.ymdDots})
                      </SelectItem>
                      <SelectItem value="YYMMDD">
                        YYMMDD ({dateFormatExamples.short})
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-medium text-muted-foreground">
                    Connector Separator
                  </Label>
                  <Select
                    value={currentSeparator}
                    onValueChange={(val: DateSeparatorOption) =>
                      setAppSettings({
                        ...appSettings,
                        chatTitlingDateSeparator: val,
                      })
                    }
                  >
                    <SelectTrigger className="w-full h-8 text-xs font-mono">
                      <SelectValue>
                        {currentSeparator === " · "
                          ? '" · " (Middle Dot)'
                          : currentSeparator === ": "
                            ? '": " (Colon Space)'
                            : currentSeparator === " - "
                              ? '" - " (Hyphen Space)'
                              : currentSeparator === " | "
                                ? '" | " (Vertical Pipe)'
                                : currentSeparator === " / "
                                  ? '" / " (Forward Slash)'
                                  : '" _ " (Underscore)'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value=" · ">
                        &quot; · &quot; (Middle Dot)
                      </SelectItem>
                      <SelectItem value=": ">
                        &quot;: &quot; (Colon Space)
                      </SelectItem>
                      <SelectItem value=" - ">
                        &quot; - &quot; (Hyphen Space)
                      </SelectItem>
                      <SelectItem value=" | ">
                        &quot; | &quot; (Vertical Pipe)
                      </SelectItem>
                      <SelectItem value=" / ">
                        &quot; / &quot; (Forward Slash)
                      </SelectItem>
                      <SelectItem value=" _ ">
                        &quot; _ &quot; (Underscore)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-medium text-muted-foreground">
                    Placement Order
                  </Label>
                  <Select
                    value={currentDateOrder}
                    onValueChange={(val: DatePlacementOrder) =>
                      setAppSettings({
                        ...appSettings,
                        chatTitlingDateOrder: val,
                      })
                    }
                  >
                    <SelectTrigger className="w-full h-8 text-xs font-mono">
                      <SelectValue>
                        {currentDateOrder === "date_first"
                          ? "[Date] · [Topic]"
                          : "[Topic] · [Date]"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="date_first">
                        [Date] · [Topic]
                      </SelectItem>
                      <SelectItem value="topic_first">
                        [Topic] · [Date]
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 flex flex-col justify-end">
                  <div className="flex items-center justify-between gap-2 p-1">
                    <Label
                      className="text-[11px] font-medium text-muted-foreground cursor-pointer"
                      htmlFor="toggle-title-time"
                    >
                      Include Time (HH:mm)
                    </Label>
                    <Switch
                      id="toggle-title-time"
                      aria-label="Include Time (HH:mm) in generated chat titles"
                      checked={currentIncludeTime}
                      onCheckedChange={(checked) =>
                        setAppSettings({
                          ...appSettings,
                          chatTitlingIncludeTime: checked,
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Word Length, Character Length, and Casing Controls */}
          <div className="bg-background/60 border border-border/30 rounded-xl p-3.5 space-y-3 animate-in fade-in duration-150">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-primary" /> Script &amp;
                Text Formatting Constraints
              </span>
              <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                {currentMaxWords} words · {currentMaxChars} chars ·{" "}
                {currentCasing}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              <div className="space-y-1">
                <Label className="text-[11px] font-medium text-muted-foreground">
                  Text Casing
                </Label>
                <Select
                  value={currentCasing}
                  onValueChange={(val: CasingOption) =>
                    setAppSettings({
                      ...appSettings,
                      chatTitlingCasing: val,
                    })
                  }
                >
                  <SelectTrigger className="w-full h-8 text-xs">
                    <SelectValue>
                      {currentCasing === "title"
                        ? "Title Case"
                        : currentCasing === "sentence"
                          ? "Sentence case"
                          : currentCasing === "lower"
                            ? "lowercase"
                            : currentCasing === "upper"
                              ? "UPPERCASE"
                              : "As-Is / Original"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="title">
                      Title Case (e.g. Software Engineer)
                    </SelectItem>
                    <SelectItem value="sentence">
                      Sentence case (e.g. Software engineer)
                    </SelectItem>
                    <SelectItem value="lower">
                      lowercase (e.g. software engineer)
                    </SelectItem>
                    <SelectItem value="upper">
                      UPPERCASE (e.g. SOFTWARE ENGINEER)
                    </SelectItem>
                    <SelectItem value="as_is">As-Is / Original</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Max Words</span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    {currentMaxWords} words
                  </span>
                </div>
                <Slider
                  aria-label="Max Words for generated chat titles"
                  value={[currentMaxWords]}
                  min={3}
                  max={12}
                  step={1}
                  onValueChange={(val: any) => {
                    const num = Array.isArray(val)
                      ? val[0]
                      : typeof val === "number"
                      ? val
                      : currentMaxWords;
                    setAppSettings({
                      ...appSettings,
                      chatTitlingMaxWords: num,
                    });
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">
                    Max Character Cap
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    {currentMaxChars} chars
                  </span>
                </div>
                <Slider
                  aria-label="Max Character Cap for generated chat titles"
                  value={[currentMaxChars]}
                  min={20}
                  max={90}
                  step={5}
                  onValueChange={(val: any) => {
                    const num = Array.isArray(val)
                      ? val[0]
                      : typeof val === "number"
                      ? val
                      : currentMaxChars;
                    setAppSettings({
                      ...appSettings,
                      chatTitlingMaxChars: num,
                    });
                  }}
                />
              </div>
            </div>
          </div>

          {(currentMode === "llm" ||
            currentMode === "hybrid" ||
            currentMode === "date_llm") && (
            <div className="bg-background/60 border border-border/30 rounded-xl p-3.5 space-y-3 animate-in fade-in duration-150">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-primary" /> LLM Payload
                  Prompt Template (Gemini API)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setAppSettings({
                      ...appSettings,
                      chatTitlingLlmPromptTemplate: DEFAULT_LLM_TITLE_TEMPLATE,
                    })
                  }
                  className="text-[11px] text-primary hover:underline cursor-pointer"
                >
                  Reset to Default
                </button>
              </div>

              <div className="space-y-1.5">
                <textarea
                  value={currentLlmTemplate}
                  onChange={(e) =>
                    setAppSettings({
                      ...appSettings,
                      chatTitlingLlmPromptTemplate: e.target.value,
                    })
                  }
                  rows={2}
                  className="w-full text-xs font-mono bg-background border border-border/50 rounded-lg p-2.5 text-foreground focus-visible:outline-none focus-visible:ring-0 focus-visible:border-primary/50 transition-colors resize-none"
                  placeholder="Enter prompt payload instructions for the model..."
                />
                <p className="text-[11px] text-muted-foreground leading-normal">
                  The{" "}
                  <code className="text-primary font-mono text-[11px] px-1 py-0.5 rounded bg-muted/60">
                    &#123;&#123;prompt&#125;&#125;
                  </code>{" "}
                  tag will be replaced with the first user prompt sent to
                  Gemini to generate the title.
                </p>
              </div>
            </div>
          )}

          <Separator className="opacity-45 my-1" />

          {/* Live Titling Tester */}
          <div className="space-y-3 bg-muted/20 border border-border/30 rounded-xl p-4">
            <div className="space-y-0.5">
              <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Wand2 className="w-3.5 h-3.5 text-primary" /> Live Titling
                Comparison Tester
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Type any prompt below to test and compare each titling option.
              </p>
            </div>

            <div className="space-y-2">
              <input
                type="text"
                value={testTitlingPrompt}
                onChange={(e) => setTestTitlingPrompt(e.target.value)}
                placeholder="Enter a sample prompt to simulate titling..."
                className="w-full text-xs bg-background border border-border/50 rounded-lg px-3 py-2 text-foreground focus-visible:outline-none focus-visible:ring-0 focus-visible:border-primary/50 transition-colors"
              />

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-muted-foreground/60 mr-1">
                  Sample prompts:
                </span>
                {SAMPLE_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setTestTitlingPrompt(sample)}
                    className="px-2 py-0.5 rounded-md bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/30 transition-colors cursor-pointer truncate max-w-[200px]"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2">
              {[
                {
                  mode: "script" as ChatTitlingMode,
                  label: "Algorithmic Script (NLP)",
                  icon: Zap,
                  iconClass: "text-amber-500",
                  preview: simulations.simScriptTitle,
                },
                {
                  mode: "date_script" as ChatTitlingMode,
                  label: "Date + Script Title",
                  icon: Clock,
                  iconClass: "text-blue-500",
                  preview: simulations.simDateScript,
                },
                {
                  mode: "date_prompt" as ChatTitlingMode,
                  label: "Date + Prompt Start",
                  icon: Calendar,
                  iconClass: "text-purple-500",
                  preview: simulations.simDatePrompt,
                },
                {
                  mode: "date_llm" as ChatTitlingMode,
                  label: "Date + AI Title (LLM)",
                  icon: Sparkles,
                  iconClass: "text-primary",
                  preview: simulations.simDateLlm,
                },
                {
                  mode: "prompt_start" as ChatTitlingMode,
                  label: "Prompt First Words",
                  icon: Type,
                  iconClass: "text-zinc-500",
                  preview: simulations.simPromptStart,
                },
                {
                  mode: "llm" as ChatTitlingMode,
                  label: "AI Model (LLM Payload)",
                  icon: Sparkles,
                  iconClass: "text-amber-500",
                  preview: simulations.simScriptTitle,
                },
              ].map((item) => {
                const IconComp = item.icon;
                const active =
                  item.mode === "llm"
                    ? currentMode === "llm" || currentMode === "hybrid"
                    : currentMode === item.mode;
                return (
                  <div
                    key={item.mode}
                    className={cn(
                      "p-2.5 rounded-xl border flex flex-col justify-between gap-2 transition-all",
                      active
                        ? "bg-primary/[0.05] border-primary/50 ring-1 ring-primary/20"
                        : "bg-background/40 border-border/30"
                    )}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-muted-foreground flex items-center gap-1">
                          <IconComp className={cn("w-3 h-3", item.iconClass)} />{" "}
                          {item.label}
                        </span>
                        {active && (
                          <span className="text-[11px] font-semibold text-primary font-mono">
                            Active
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-semibold text-foreground block truncate">
                        &quot;{item.preview}&quot;
                      </span>
                    </div>
                    {!active && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 text-[11px] w-full text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                        onClick={() =>
                          setAppSettings({
                            ...appSettings,
                            chatTitlingMode: item.mode,
                          })
                        }
                      >
                        Set as Default
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }
);
SettingsTitlingSection.displayName = "SettingsTitlingSection";
