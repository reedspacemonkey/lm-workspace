import React, { memo } from "react";
import { Layers, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { AppSettings } from "@/constants/settings";
import { toast } from "sonner";

export interface SettingsSystemPromptSectionProps {
  appSettings: AppSettings;
  setAppSettings: (s: AppSettings) => void;
}

interface SystemToggleItem {
  key:
    | "sysIncludeBaseInstruction"
    | "sysIncludeSteeringPrompt"
    | "sysIncludeWorkspaceDocs"
    | "sysIncludeAgenticDirective"
    | "sysIncludeArtifactDirective"
    | "sysIncludeKnowledgeMentions"
    | "sysIncludeDraftContext"
    | "sysIncludeProjectContext"
    | "sysIncludeSessionMentions"
    | "sysIncludeSemanticRag";
  title: string;
  badge: string;
  description: string;
  group: "core" | "dynamic";
}

export const SYSTEM_INSTRUCTION_ELEMENTS: SystemToggleItem[] = [
  {
    key: "sysIncludeBaseInstruction",
    title: "Base System Instructions",
    badge: "Right Panel",
    description:
      "Core persona, format rules, and custom instructions authored in the right-hand control panel.",
    group: "core",
  },
  {
    key: "sysIncludeSteeringPrompt",
    title: "Style & Steering Directive",
    badge: "[STEERING INSTRUCTION]",
    description:
      "Append stylistic or proof-level steering cues selected from composer Style presets or steering chips.",
    group: "core",
  },
  {
    key: "sysIncludeWorkspaceDocs",
    title: "Workspace Tools Guidance",
    badge: "[WORKSPACE SYSTEM GUIDANCE]",
    description:
      "Brief environment orientation informing the model about the integrated LaTeX, WebContainer, Pyodide, and map tools (when enabled in Integrations).",
    group: "core",
  },
  {
    key: "sysIncludeAgenticDirective",
    title: "Autonomous Agentic Sandbox Directive",
    badge: "Agent Mode",
    description:
      "Instructs the model to iterate directly via Pyodide Python and WebContainer tools whenever Agentic Mode is active.",
    group: "core",
  },
  {
    key: "sysIncludeArtifactDirective",
    title: "Artifact Creation Format Directive",
    badge: "<artifact>",
    description:
      "Concisely instructs the model how to wrap standalone apps, UIs, diagrams, scripts, and documents in <artifact> tags without bloating casual chats.",
    group: "core",
  },
  {
    key: "sysIncludeKnowledgeMentions",
    title: "Knowledge Hub @subject Mentions",
    badge: "<retrieved_knowledge_base>",
    description:
      "Inject matched Knowledge Hub artifacts when referenced explicitly by @subject or topic name in your prompt.",
    group: "dynamic",
  },
  {
    key: "sysIncludeDraftContext",
    title: "Active Document Draft (@draft)",
    badge: "<active_workspace_draft>",
    description:
      "Attach the live Document Workstation draft text whenever your prompt references @draft or @document.",
    group: "dynamic",
  },
  {
    key: "sysIncludeProjectContext",
    title: "Project Container & Directives (@project)",
    badge: "<active_project_container>",
    description:
      "Include the active project description and project-level system directives when @project is referenced.",
    group: "dynamic",
  },
  {
    key: "sysIncludeSessionMentions",
    title: 'Referenced Past Sessions (@session:"...")',
    badge: "<referenced_session>",
    description:
      'Inject recent turn excerpts from earlier conversations when tagged via @session:"Title".',
    group: "dynamic",
  },
  {
    key: "sysIncludeSemanticRag",
    title: "Semantic Vector RAG Auto-Retrieval",
    badge: "<semantically_retrieved_rag_context>",
    description:
      "Automatically include top local 128D semantic vector matches from your indexed Knowledge Hub chunks.",
    group: "dynamic",
  },
];

export const SettingsSystemPromptSection: React.FC<SettingsSystemPromptSectionProps> = memo(
  ({ appSettings, setAppSettings }) => {
    const enabledCount = SYSTEM_INSTRUCTION_ELEMENTS.filter(
      (item) => appSettings[item.key] !== false
    ).length;

    const handleEnableAll = () => {
      const next = { ...appSettings };
      for (const item of SYSTEM_INSTRUCTION_ELEMENTS) {
        next[item.key] = true;
      }
      setAppSettings(next);
      toast.success(`All ${SYSTEM_INSTRUCTION_ELEMENTS.length} system instruction elements enabled.`);
    };

    const handleBaseOnly = () => {
      const next = { ...appSettings };
      for (const item of SYSTEM_INSTRUCTION_ELEMENTS) {
        next[item.key] = item.key === "sysIncludeBaseInstruction";
      }
      setAppSettings(next);
      toast.info("Switched to Base System Instruction only.");
    };

    const coreItems = SYSTEM_INSTRUCTION_ELEMENTS.filter((i) => i.group === "core");
    const dynamicItems = SYSTEM_INSTRUCTION_ELEMENTS.filter((i) => i.group === "dynamic");

    return (
      <div
        id="settings-sec-system"
        className="space-y-4 pt-1 scroll-mt-14 transition-all duration-300"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h4 className="text-[13px] font-semibold tracking-tight text-foreground flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center">
                <Layers className="w-3.5 h-3.5 text-primary" />
              </span>
              <span>System Instruction Elements</span>
            </h4>
            <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-muted/40 border border-border/50 text-muted-foreground">
              {`${enabledCount} / ${SYSTEM_INSTRUCTION_ELEMENTS.length} active`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-[11px] cursor-pointer"
              onClick={handleBaseOnly}
            >
              Base Only
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-[11px] gap-1 cursor-pointer"
              onClick={handleEnableAll}
            >
              <RotateCcw className="w-3 h-3" />
              Enable All
            </Button>
          </div>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed">
          Choose exactly which directives and dynamic context blocks are assembled into the outgoing model{" "}
          <code className="text-[11px] font-mono px-1 py-0.5 rounded bg-muted border border-border/40">
            systemInstruction
          </code>
          . Disabling elements also updates the composer Context In token budget in real time.
        </p>

        <div className="bg-muted/15 border border-border/50 rounded-xl p-4 space-y-4">
          <div className="text-xs font-semibold text-foreground/90">
            Core Directives
          </div>
          <div className="space-y-4 divide-y divide-border/30">
            {coreItems.map((item, idx) => (
              <div
                key={item.key}
                className={idx === 0 ? "flex items-center justify-between" : "flex items-center justify-between pt-4"}
              >
                <div className="space-y-1 pr-4 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Label className="text-sm font-semibold">{item.title}</Label>
                    <code className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-muted/60 text-muted-foreground border border-border/40">
                      {item.badge}
                    </code>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {item.description}
                  </p>
                </div>
                <Switch
                  aria-label={`Toggle ${item.title}`}
                  checked={appSettings[item.key] !== false}
                  onCheckedChange={(checked) =>
                    setAppSettings({
                      ...appSettings,
                      [item.key]: checked,
                    })
                  }
                />
              </div>
            ))}
          </div>
        </div>

        <div className="bg-muted/15 border border-border/50 rounded-xl p-4 space-y-4">
          <div className="text-xs font-semibold text-foreground/90">
            Dynamic Context & Memory Injection
          </div>
          <div className="space-y-4 divide-y divide-border/30">
            {dynamicItems.map((item, idx) => (
              <div
                key={item.key}
                className={idx === 0 ? "flex items-center justify-between" : "flex items-center justify-between pt-4"}
              >
                <div className="space-y-1 pr-4 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Label className="text-sm font-semibold">{item.title}</Label>
                    <code className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-muted/60 text-muted-foreground border border-border/25">
                      {item.badge}
                    </code>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {item.description}
                  </p>
                </div>
                <Switch
                  aria-label={`Toggle ${item.title}`}
                  checked={appSettings[item.key] !== false}
                  onCheckedChange={(checked) =>
                    setAppSettings({
                      ...appSettings,
                      [item.key]: checked,
                    })
                  }
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }
);
SettingsSystemPromptSection.displayName = "SettingsSystemPromptSection";
