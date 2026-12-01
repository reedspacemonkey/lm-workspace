import React, { memo } from "react";
import { Download } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";

export interface SettingsExportSectionProps {
  appSettings: any;
  setAppSettings: (s: any) => void;
}

export const SettingsExportSection: React.FC<SettingsExportSectionProps> = memo(({
  appSettings,
  setAppSettings,
}) => {
  return (
    <div
      id="settings-sec-export"
      className="space-y-4 pt-1 scroll-mt-14 transition-all duration-300"
    >
      <h4 className="text-[13px] font-semibold tracking-tight text-foreground flex items-center gap-2">
        <span className="w-6 h-6 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center">
          <Download className="w-3.5 h-3.5 text-primary" />
        </span>
        <span>Document Export Settings</span>
      </h4>
      <div className="bg-muted/15 border border-border/50 rounded-xl p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5 pr-4">
            <Label className="text-sm font-semibold">
              Include Document Metadata
            </Label>
            <p className="text-xs text-muted-foreground">
              Appends active workspace YAML frontmatter or JSON headers to file
              output streams
            </p>
          </div>
          <Switch
            aria-label="Include Document Metadata"
            checked={appSettings.includeExportMetadata !== false}
            onCheckedChange={(c) =>
              setAppSettings({
                ...appSettings,
                includeExportMetadata: c,
              })
            }
          />
        </div>

        <Separator className="opacity-40" />

        <div className="flex items-center justify-between">
          <div className="space-y-0.5 pr-4">
            <Label className="text-sm font-semibold">
              Enable Advanced Print / PDF
            </Label>
            <p className="text-xs text-muted-foreground">
              Exposes high-definition system print overlays &amp; PDF generation
              options
            </p>
          </div>
          <Switch
            aria-label="Enable Advanced Print or PDF"
            checked={appSettings.showPdfAndPrint !== false}
            onCheckedChange={(c) =>
              setAppSettings({ ...appSettings, showPdfAndPrint: c })
            }
          />
        </div>

        <Separator className="opacity-40" />

        <div className="flex items-center justify-between">
          <div className="space-y-0.5 pr-4">
            <Label className="text-sm font-semibold">
              Hide Workspace &apos;More&apos; Options
            </Label>
            <p className="text-xs text-muted-foreground">
              Hides advanced formats inside the document action menus
            </p>
          </div>
          <Switch
            aria-label="Hide Workspace More Options"
            checked={!!appSettings.hideMoreExportUtility}
            onCheckedChange={(c) =>
              setAppSettings({
                ...appSettings,
                hideMoreExportUtility: c,
              })
            }
          />
        </div>
      </div>
    </div>
  );
});
SettingsExportSection.displayName = "SettingsExportSection";
