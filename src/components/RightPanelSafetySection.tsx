import React, { memo, useMemo } from "react";
import { Shield } from "lucide-react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import type { GenerationParams } from "@/services/geminiService";

const SAFETY_CATEGORY_ITEMS = [
  { id: "HARM_CATEGORY_HARASSMENT", label: "Harassment" },
  { id: "HARM_CATEGORY_HATE_SPEECH", label: "Hate Speech" },
  { id: "HARM_CATEGORY_SEXUALLY_EXPLICIT", label: "Sexually Explicit" },
  { id: "HARM_CATEGORY_DANGEROUS_CONTENT", label: "Dangerous Content" },
] as const;

const SAFETY_THRESHOLD_LABELS: Record<string, string> = {
  BLOCK_NONE: "None",
  BLOCK_ONLY_HIGH: "Low",
  BLOCK_MEDIUM_AND_ABOVE: "Medium",
  BLOCK_LOW_AND_ABOVE: "High",
  CUSTOM: "Custom",
};

export interface RightPanelSafetySectionProps {
  safetySettings?: GenerationParams["safetySettings"];
  onSafetySettingsChange: (
    newSettings: NonNullable<GenerationParams["safetySettings"]>
  ) => void;
}

export const RightPanelSafetySection: React.FC<RightPanelSafetySectionProps> = memo(
  ({ safetySettings, onSafetySettingsChange }) => {
    const thresholdByCategory = useMemo(() => {
      const map = new Map<string, string>();
      if (safetySettings) {
        for (const s of safetySettings) {
          map.set(s.category, s.threshold);
        }
      }
      return map;
    }, [safetySettings]);

    const overallSafetyValue = useMemo(() => {
      const first =
        thresholdByCategory.get(SAFETY_CATEGORY_ITEMS[0].id) ||
        "BLOCK_MEDIUM_AND_ABOVE";
      for (let i = 1; i < SAFETY_CATEGORY_ITEMS.length; i++) {
        const val =
          thresholdByCategory.get(SAFETY_CATEGORY_ITEMS[i].id) ||
          "BLOCK_MEDIUM_AND_ABOVE";
        if (val !== first) return "CUSTOM";
      }
      return first;
    }, [thresholdByCategory]);

    return (
      <div className="space-y-3 bg-muted/20 p-3.5 rounded-xl border border-border/50">
        <div className="flex items-center justify-between pb-2 border-b border-border/40">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-primary" />
            <Label className="text-xs font-semibold text-foreground">
              Safety Moderation
            </Label>
          </div>

          <Select
            value={overallSafetyValue}
            onValueChange={(val) => {
              if (val === "CUSTOM") return;
              const newSettings = SAFETY_CATEGORY_ITEMS.map((cat) => ({
                category: cat.id,
                threshold: val,
              }));
              onSafetySettingsChange(newSettings);
            }}
          >
            <SelectTrigger className="h-6 w-24 text-[11px] bg-background border-border/30 rounded-md">
              <span className="flex-1 text-left truncate">
                {SAFETY_THRESHOLD_LABELS[overallSafetyValue] || "Custom"}
              </span>
            </SelectTrigger>
            <SelectContent side="bottom" align="end" className="w-24 text-[11px]">
              <SelectItem value="BLOCK_NONE">None</SelectItem>
              <SelectItem value="BLOCK_ONLY_HIGH">Low</SelectItem>
              <SelectItem value="BLOCK_MEDIUM_AND_ABOVE">Medium</SelectItem>
              <SelectItem value="BLOCK_LOW_AND_ABOVE">High</SelectItem>
              <SelectItem value="CUSTOM" disabled>
                Custom
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2 pt-1">
          {SAFETY_CATEGORY_ITEMS.map((cat) => {
            const val =
              thresholdByCategory.get(cat.id) || "BLOCK_MEDIUM_AND_ABOVE";
            return (
              <div key={cat.id} className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  {cat.label}
                </span>
                <Select
                  value={val}
                  onValueChange={(newVal) => {
                    const newSettings = [...(safetySettings || [])];
                    const idx = newSettings.findIndex(
                      (s) => s.category === cat.id
                    );
                    if (idx >= 0) {
                      newSettings[idx] = {
                        ...newSettings[idx],
                        threshold: newVal,
                      };
                    } else {
                      newSettings.push({
                        category: cat.id,
                        threshold: newVal,
                      });
                    }
                    onSafetySettingsChange(newSettings);
                  }}
                >
                  <SelectTrigger className="h-6 w-24 text-[11px] bg-background border-border/30 rounded-md">
                    <span className="flex-1 text-left truncate">
                      {SAFETY_THRESHOLD_LABELS[val] || "Medium"}
                    </span>
                  </SelectTrigger>
                  <SelectContent
                    side="bottom"
                    align="end"
                    className="w-24 text-[11px]"
                  >
                    <SelectItem value="BLOCK_NONE">None</SelectItem>
                    <SelectItem value="BLOCK_ONLY_HIGH">Low</SelectItem>
                    <SelectItem value="BLOCK_MEDIUM_AND_ABOVE">
                      Medium
                    </SelectItem>
                    <SelectItem value="BLOCK_LOW_AND_ABOVE">High</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
);
RightPanelSafetySection.displayName = "RightPanelSafetySection";
