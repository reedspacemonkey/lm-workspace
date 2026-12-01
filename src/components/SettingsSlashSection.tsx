import React, { memo } from "react";
import { Check, Plus, Terminal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export interface CustomSlashCommandItem {
  command: string;
  label: string;
  description: string;
  promptText: string;
}

export interface SettingsSlashSectionProps {
  showSlashDescriptionBar: boolean;
  onToggleSlashDescriptionBar: (val: boolean) => void;
  customSlashCommands: CustomSlashCommandItem[];
  newSlashCommand: string;
  setNewSlashCommand: (v: string) => void;
  newSlashLabel: string;
  setNewSlashLabel: (v: string) => void;
  newSlashDescription: string;
  setNewSlashDescription: (v: string) => void;
  newSlashPrompt: string;
  setNewSlashPrompt: (v: string) => void;
  addCustomSlashCommand: (
    cmd: string,
    label: string,
    desc: string,
    prompt: string
  ) => void;
  removeCustomSlashCommand: (cmd: string) => void;
}

export const SettingsSlashSection: React.FC<SettingsSlashSectionProps> = memo(({
  showSlashDescriptionBar,
  onToggleSlashDescriptionBar,
  customSlashCommands,
  newSlashCommand,
  setNewSlashCommand,
  newSlashLabel,
  setNewSlashLabel,
  newSlashDescription,
  setNewSlashDescription,
  newSlashPrompt,
  setNewSlashPrompt,
  addCustomSlashCommand,
  removeCustomSlashCommand,
}) => {
  return (
    <div
      id="settings-sec-slash"
      className="space-y-4 pt-1 scroll-mt-14 transition-all duration-300"
    >
      <h4 className="text-[13px] font-semibold tracking-tight text-foreground flex items-center gap-2">
        <span className="w-6 h-6 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center">
          <Terminal className="w-3.5 h-3.5 text-primary" />
        </span>
        <span>Custom Slash Commands &amp; Prompt Shortcuts</span>
      </h4>
      <div className="bg-muted/15 border border-border/50 rounded-xl p-4 space-y-4">
        <p className="text-xs text-muted-foreground leading-relaxed">
          Create custom shortcuts triggering custom prompts by typing{" "}
          <code className="bg-muted px-1.5 py-0.5 rounded text-primary font-mono font-medium border border-border/30">
            /
          </code>{" "}
          in the composer.
        </p>

        <div className="flex items-center justify-between p-3.5 bg-muted/20 border border-border/40 rounded-xl transition-all">
          <div className="space-y-0.5 max-w-[80%]">
            <span className="text-xs font-bold text-foreground">
              Command Description Bar
            </span>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Enable the detailed summary box under the slash command
              suggestions list.
            </p>
          </div>
          <Switch
            aria-label="Toggle Command Description Bar"
            checked={showSlashDescriptionBar}
            onCheckedChange={onToggleSlashDescriptionBar}
          />
        </div>

        {customSlashCommands.length === 0 ? (
          <div className="border border-dashed border-border/60 rounded-xl p-6 text-center text-xs text-muted-foreground bg-muted/5 font-sans">
            No custom slash commands registered. Create one below.
          </div>
        ) : (
          <div className="space-y-2 max-h-[220px] overflow-y-auto scrollbar-custom pr-1">
            {customSlashCommands.map((cmd) => (
              <div
                key={cmd.command}
                className="flex items-center justify-between p-2.5 bg-muted/30 border border-border/40 hover:border-primary/40 rounded-xl transition-all"
              >
                <div className="space-y-1 min-w-0 flex-1 pr-4">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold font-mono text-primary bg-primary/5 px-2 py-0.5 rounded border border-primary/10">
                      {cmd.command}
                    </span>
                    <span className="text-xs font-semibold text-foreground truncate">
                      {cmd.label}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground truncate italic font-light">
                    Prompt: &quot;{cmd.promptText}&quot;
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove custom command ${cmd.command}`}
                  className="w-7 h-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0 cursor-pointer rounded-lg"
                  onClick={() => removeCustomSlashCommand(cmd.command)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            ))}
          </div>
        )}

        <Separator className="opacity-40" />

        <div className="space-y-3 bg-muted/20 border border-border/30 rounded-xl p-4 font-sans">
          <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5 text-primary" /> Create Custom
            Slash Command Shortcut
          </span>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground">
                Trigger Shortcut (e.g. /proofread)
              </label>
              <Input
                value={newSlashCommand}
                onChange={(e) => setNewSlashCommand(e.target.value)}
                placeholder="/proofread"
                className="h-8 text-xs font-mono rounded-lg outline-none focus-visible:ring-0 focus-visible:border-primary/50"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground">
                Label / Name
              </label>
              <Input
                value={newSlashLabel}
                onChange={(e) => setNewSlashLabel(e.target.value)}
                placeholder="Polish Grammar"
                className="h-8 text-xs rounded-lg outline-none focus-visible:ring-0 focus-visible:border-primary/50"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground">
              Description Details
            </label>
            <Input
              value={newSlashDescription}
              onChange={(e) => setNewSlashDescription(e.target.value)}
              placeholder="Spelling and syntax editorial check"
              className="h-8 text-xs rounded-lg outline-none focus-visible:ring-0 focus-visible:border-primary/50"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-muted-foreground">
              Prompt text to insert automatically
            </label>
            <Textarea
              value={newSlashPrompt}
              onChange={(e) => setNewSlashPrompt(e.target.value)}
              placeholder="Please proofread the following draft:"
              className="min-h-[60px] text-xs resize-none bg-background rounded-lg p-2 border border-border/50 focus-visible:ring-0 focus-visible:border-primary/50 outline-none"
            />
          </div>
          <div className="flex justify-end pt-1">
            <Button
              type="button"
              className="h-8 px-4 text-xs font-bold flex items-center gap-1 cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90 rounded-lg"
              onClick={() => {
                if (!newSlashCommand.trim() || !newSlashPrompt.trim()) {
                  toast.error(
                    "Please provide both command trigger and prompt expansion!"
                  );
                  return;
                }
                addCustomSlashCommand(
                  newSlashCommand,
                  newSlashLabel,
                  newSlashDescription,
                  newSlashPrompt
                );
                setNewSlashCommand("");
                setNewSlashLabel("");
                setNewSlashDescription("");
                setNewSlashPrompt("");
              }}
            >
              <Check className="w-3.5 h-3.5 mr-1" /> Save Command
              Shortcut
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
});
SettingsSlashSection.displayName = "SettingsSlashSection";
