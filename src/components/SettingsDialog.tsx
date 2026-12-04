import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  Cpu,
  HardDrive,
  Keyboard,
  Layers,
  PanelLeft,
  Palette,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Tag,
  Terminal,
  Wand2,
  X,
  BookOpen,
  Copy,
  CornerDownLeft,
  Download,
  FileText,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import * as db from "@/lib/db";
import { PRESET_PROFILES } from "@/constants/presets";
import { toast } from "sonner";
import { SettingsTitlingSection } from "./SettingsTitlingSection";
import { SettingsSlashSection } from "./SettingsSlashSection";
import { SettingsExportSection } from "./SettingsExportSection";
import { SettingsDataSection } from "./SettingsDataSection";
import { SettingsSystemPromptSection } from "./SettingsSystemPromptSection";
import { detectWebGpuCapability, vectorIndex } from "@/lib/vectorRAG";

const SettingsIntegrationsSectionComp = lazy(() =>
  import("./SettingsIntegrations").then((m) => ({
    default: m.SettingsIntegrationsSection,
  }))
);

const SETTINGS_SECTIONS = [
  {
    id: "ui",
    title: "User Interface",
    icon: Palette,
    matchKeys: [
      "user interface",
      "focus",
      "ring",
      "outline",
      "theme",
      "white",
      "simple",
      "plug",
      "play",
      "minimalist",
      "pnp",
      "greeting",
      "welcome",
      "heading",
      "name",
    ],
  },
  {
    id: "input",
    title: "Input & Clipboard",
    icon: Keyboard,
    matchKeys: [
      "enter",
      "return",
      "send",
      "paste",
      "clipboard",
      "attachment",
      "formatting",
      "pasting",
      "shortcut",
      "keys",
      "input",
      "math",
      "latex",
      "equation",
      "mac",
      "macbook",
      "shortcuts",
    ],
  },
  {
    id: "titling",
    title: "Chat Titling",
    icon: Tag,
    matchKeys: [
      "title",
      "titling",
      "chat title",
      "naming",
      "llm",
      "script",
      "nlp",
      "date",
      "format",
      "first words",
      "compromise",
    ],
  },
  {
    id: "agent",
    title: "Intelligent Agent",
    icon: Wand2,
    matchKeys: [
      "agent",
      "auto-refactor",
      "refactor",
      "consolidate",
      "draft",
      "ai",
      "permissions",
      "capabilities",
      "sandbox",
      "python",
      "google search",
      "cors",
      "webcontainers",
      "memory",
      "approval",
      "hitl",
      "math",
      "learning mode",
      "graph",
      "geogebra",
      "mafs",
    ],
  },
  {
    id: "system",
    title: "System Context",
    icon: Layers,
    matchKeys: [
      "system",
      "instruction",
      "steering",
      "promptions",
      "rag",
      "vector",
      "knowledge",
      "draft",
      "project",
      "session",
      "context",
      "agentic",
      "workspace docs",
      "directive",
      "toggle",
      "embedding",
      "neural",
      "webgpu",
      "hash128",
    ],
  },
  {
    id: "layout",
    title: "Layout & View",
    icon: PanelLeft,
    matchKeys: ["layout", "sidebars", "exclusive", "collapse", "width"],
  },
  {
    id: "slash",
    title: "Slash Commands",
    icon: Terminal,
    matchKeys: [
      "slash",
      "commands",
      "trigger",
      "custom",
      "prompts",
      "shortcuts",
      "macro",
      "macros",
    ],
  },
  {
    id: "export",
    title: "Document Export",
    icon: Download,
    matchKeys: [
      "export",
      "pdf",
      "print",
      "metadata",
      "yaml",
      "yaml frontmatter",
      "json",
      "hide",
      "more",
    ],
  },
  {
    id: "integrations",
    title: "API Add-ons & MCP",
    icon: Cpu,
    matchKeys: [
      "integration",
      "mcp",
      "add-on",
      "url",
      "api key",
      "headers",
      "tools",
      "rest",
      "servers",
      "websocket",
      "sse",
      "test",
      "playground",
      "diagnostic",
      "html",
      "widget",
      "python",
      "interpreter",
      "sandbox",
      "google search",
      "crawler",
      "web reader",
      "graph",
      "geogebra",
      "desmos",
      "math",
      "executable functions",
      "secret",
      "handler",
      "openapi",
    ],
  },
  {
    id: "data",
    title: "Data Backup",
    icon: HardDrive,
    matchKeys: [
      "data",
      "management",
      "backup",
      "restore",
      "json",
      "zip",
      "legacy",
      "history",
      "chats",
      "storage",
      "quota",
      "eviction",
      "persist",
      "disk",
      "indexeddb",
    ],
  },
] as const;

export interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSectionId?: string | null;
  onInitialSectionHandled?: () => void;
  appSettings: any;
  setAppSettings: (s: any) => void;
  settingsSearchQuery: string;
  setSettingsSearchQuery: (q: string) => void;
  profiles: db.Profile[];
  setProfiles: (p: db.Profile[]) => void;
  testTitlingPrompt: string;
  setTestTitlingPrompt: (v: string) => void;
  customSlashCommands: {
    command: string;
    label: string;
    description: string;
    promptText: string;
  }[];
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
  params: any;
  handleParamChange: (p: string, v: any) => void;
  isAgenticMode: boolean;
  toggleAgenticMode: (v: boolean) => void;
  sessions: db.ChatSession[];
  setSessions: (s: db.ChatSession[]) => void;
  folders: db.Folder[];
  setFolders: (f: db.Folder[]) => void;
  knowledge: db.KnowledgeItem[];
  setKnowledge: (k: db.KnowledgeItem[]) => void;
  downloadFolderAsZip: () => void;
  onResetSessionToolApprovals?: () => void;
}

export const SettingsDialog: React.FC<SettingsDialogProps> = ({
  open,
  onOpenChange,
  initialSectionId,
  onInitialSectionHandled,
  appSettings,
  setAppSettings,
  settingsSearchQuery,
  setSettingsSearchQuery,
  profiles,
  setProfiles,
  testTitlingPrompt,
  setTestTitlingPrompt,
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
  params,
  handleParamChange,
  isAgenticMode,
  toggleAgenticMode,
  sessions,
  setSessions,
  folders,
  setFolders,
  knowledge,
  setKnowledge,
  downloadFolderAsZip,
  onResetSessionToolApprovals,
}) => {
  const [activeSectionId, setActiveSectionId] = useState<string>(
    initialSectionId || "ui"
  );
  const [isScrolled, setIsScrolled] = useState<boolean>(false);
  const [isSearchExpanded, setIsSearchExpanded] = useState<boolean>(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const skipAutoSyncUntilRef = useRef<number>(0);

  const queryLower = settingsSearchQuery.trim().toLowerCase();
  const isSectionVisible = useCallback(
    (id: string) => {
      if (!queryLower) return true;
      const sec = SETTINGS_SECTIONS.find((s) => s.id === id);
      return sec ? sec.matchKeys.some((k) => k.includes(queryLower)) : true;
    },
    [queryLower]
  );
  const anySectionMatches =
    !queryLower ||
    SETTINGS_SECTIONS.some((sec) =>
      sec.matchKeys.some((k) => k.includes(queryLower))
    );

  const updateScrollState = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const nextScrolled = container.scrollTop > 18;
    setIsScrolled((prev) => (prev !== nextScrolled ? nextScrolled : prev));

    if (Date.now() < skipAutoSyncUntilRef.current) return;

    const visibleSections = SETTINGS_SECTIONS.filter((sec) =>
      isSectionVisible(sec.id)
    );
    if (visibleSections.length === 0) return;

    const isNearBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight < 36;
    if (isNearBottom) {
      const lastId = visibleSections[visibleSections.length - 1].id;
      setActiveSectionId((prev) => (prev !== lastId ? lastId : prev));
      return;
    }

    const containerTop = container.getBoundingClientRect().top;
    let currentId = visibleSections[0].id;
    for (const sec of visibleSections) {
      const el = document.getElementById(`settings-sec-${sec.id}`);
      if (!el) continue;
      const offsetTop = el.getBoundingClientRect().top - containerTop;
      if (offsetTop <= 110) {
        currentId = sec.id;
      }
    }
    setActiveSectionId((prev) => (prev !== currentId ? currentId : prev));
  }, [isSectionVisible]);

  const pendingScrollSectionRef = useRef<string | null>(initialSectionId || null);

  useEffect(() => {
    if (initialSectionId) {
      pendingScrollSectionRef.current = initialSectionId;
      skipAutoSyncUntilRef.current = Date.now() + 800;
      setActiveSectionId(initialSectionId);
    }
  }, [initialSectionId]);

  const scrollToSettingsSection = useCallback((targetId: string) => {
    const container = scrollContainerRef.current;
    const el = document.getElementById(`settings-sec-${targetId}`);
    if (!container || !el) return false;
    const targetTop = Math.max(0, el.offsetTop - 52);
    container.scrollTo({ top: targetTop, behavior: "auto" });
    setActiveSectionId(targetId);
    setIsScrolled(targetTop > 18);
    return true;
  }, []);

  useEffect(() => {
    const onScrollSection = (e: Event) => {
      const sectionId = (e as CustomEvent<{ sectionId?: string }>).detail?.sectionId;
      if (sectionId) {
        pendingScrollSectionRef.current = sectionId;
        skipAutoSyncUntilRef.current = Date.now() + 800;
        setActiveSectionId(sectionId);
        if (open) {
          scrollToSettingsSection(sectionId);
        }
      }
    };
    window.addEventListener("workspace-scroll-settings-section", onScrollSection);
    return () =>
      window.removeEventListener("workspace-scroll-settings-section", onScrollSection);
  }, [open, scrollToSettingsSection]);

  useEffect(() => {
    if (!open) {
      setIsScrolled(false);
      setIsSearchExpanded(false);
      return;
    }
    const raf = requestAnimationFrame(() => updateScrollState());
    const targetId = initialSectionId || pendingScrollSectionRef.current;
    if (!targetId) {
      return () => cancelAnimationFrame(raf);
    }
    skipAutoSyncUntilRef.current = Date.now() + 800;
    setActiveSectionId(targetId);
    let cancelled = false;
    let attempt = 0;
    let retryTimer: number | null = null;
    const tryScrollTarget = () => {
      if (cancelled) return;
      const jumped = scrollToSettingsSection(targetId);
      if (jumped) {
        pendingScrollSectionRef.current = null;
        // Re-apply once after lazy Suspense/dialog focus settles
        window.setTimeout(() => {
          if (!cancelled) {
            scrollToSettingsSection(targetId);
            onInitialSectionHandled?.();
          }
        }, 120);
        return;
      }
      if (attempt < 20) {
        attempt += 1;
        retryTimer = window.setTimeout(tryScrollTarget, 40);
      }
    };
    const initRaf = requestAnimationFrame(tryScrollTarget);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(initRaf);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [open, initialSectionId, onInitialSectionHandled, scrollToSettingsSection, updateScrollState]);

  const isCollapsedSearch = isScrolled && !isSearchExpanded;

  const handleExpandSearch = () => {
    setIsSearchExpanded(true);
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        initialFocus={
          initialSectionId
            ? () => document.getElementById(`settings-sec-${initialSectionId}`)
            : undefined
        }
        className="max-w-[1060px] w-[92vw] h-[82vh] overflow-hidden flex flex-col p-0 border border-border/70 shadow-lg rounded-xl"
      >
        <DialogHeader className="px-6 py-4 border-b border-border/50 bg-muted/10 shrink-0 flex flex-row items-center justify-between">
          <DialogTitle className="text-sm font-semibold tracking-tight flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center">
              <Settings className="w-3.5 h-3.5 text-primary" />
            </span>
            <span>Settings Workspace</span>
          </DialogTitle>
        </DialogHeader>

        {/* Split Screen Columns: Left interactive TOC, Right scrollable options */}
        <div className="flex-1 overflow-hidden flex min-h-0">
          {/* Left Side: Table of Contents */}
          <div className="w-[236px] shrink-0 border-r border-border/50 p-4 hidden sm:flex flex-col bg-muted/15 select-none">
            <div className="flex flex-col gap-3 overflow-y-auto pr-0.5 scrollbar-custom">
              <div className="flex items-center justify-between px-2.5">
                <span className="text-[11px] font-semibold text-muted-foreground/80 tracking-wide">
                  Settings Index
                </span>
                <span className="text-[11px] font-mono tabular-nums text-muted-foreground/70">
                  {SETTINGS_SECTIONS.filter((s) => isSectionVisible(s.id)).length}/{SETTINGS_SECTIONS.length}
                </span>
              </div>
              <nav className="flex flex-col gap-1 text-[12px]" aria-label="Settings Table of Contents">
                {SETTINGS_SECTIONS.map((sec) => {
                  const Icon = sec.icon;
                  const isMatchedInSearch =
                    !queryLower ||
                    sec.matchKeys.some((k) => k.includes(queryLower));
                  const isActive = activeSectionId === sec.id && isMatchedInSearch;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => {
                        setActiveSectionId(sec.id);
                        const el = document.getElementById(
                          `settings-sec-${sec.id}`
                        );
                        if (el) {
                          el.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                          });
                        }
                      }}
                      className={cn(
                        "relative w-full text-left py-2 px-2.5 rounded-lg transition-all flex items-center gap-2.5 group cursor-pointer border",
                        isActive
                          ? "bg-primary/10 text-foreground font-semibold border-border/60 shadow-2xs"
                          : isMatchedInSearch
                          ? "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40 font-medium"
                          : "border-transparent opacity-35 hover:opacity-65 text-muted-foreground"
                      )}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-primary"
                        />
                      )}
                      <Icon
                        className={cn(
                          "w-3.5 h-3.5 shrink-0 transition-colors",
                          isActive
                            ? "text-primary"
                            : "text-muted-foreground/80 group-hover:text-foreground"
                        )}
                      />
                      <span className="truncate flex-1">{sec.title}</span>
                      {queryLower && isMatchedInSearch && (
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                        />
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>

          {/* Right Side: Scrollable Settings */}
          <div
            ref={scrollContainerRef}
            id="settings-scroll-container"
            onScroll={updateScrollState}
            className="flex-1 overflow-y-auto px-6 pt-3 pb-8 flex flex-col gap-6 scroll-smooth relative"
          >
            {/* Sticky Search Bar: full width at top, collapses to an expandable icon when scrolled */}
            <div className="sticky top-2.5 z-20 h-9 shrink-0 flex items-center justify-end pointer-events-none">
              {isCollapsedSearch ? (
                <button
                  type="button"
                  onClick={handleExpandSearch}
                  title={
                    settingsSearchQuery
                      ? `Search settings (filter: "${settingsSearchQuery}")`
                      : "Search settings"
                  }
                  aria-label="Expand settings search"
                  className="pointer-events-auto relative w-9 h-9 rounded-full bg-background/90 backdrop-blur-md border border-border/70 hover:border-primary/50 hover:bg-muted/60 shadow-md flex items-center justify-center text-muted-foreground hover:text-foreground transition-all duration-200 cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  {settingsSearchQuery.trim().length > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500"
                    />
                  )}
                </button>
              ) : (
                <div
                  className={cn(
                    "pointer-events-auto flex items-center gap-2 px-3 h-9 rounded-xl border transition-all duration-200 w-full",
                    isScrolled
                      ? "bg-background/95 backdrop-blur-md border-primary/45 shadow-lg"
                      : "bg-muted/25 hover:bg-muted/35 border-border/60 focus-within:border-primary/50 shadow-2xs"
                  )}
                >
                  <Search className="w-3.5 h-3.5 text-muted-foreground/80 shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Search settings..."
                    value={settingsSearchQuery}
                    onChange={(e) => setSettingsSearchQuery(e.target.value)}
                    onBlur={() => {
                      if (isScrolled && !settingsSearchQuery.trim()) {
                        setIsSearchExpanded(false);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.stopPropagation();
                        if (settingsSearchQuery) {
                          setSettingsSearchQuery("");
                        } else if (isScrolled) {
                          setIsSearchExpanded(false);
                          searchInputRef.current?.blur();
                        }
                      }
                    }}
                    className="flex-1 text-xs bg-transparent border-0 focus-visible:ring-0 outline-none placeholder:text-muted-foreground/50 h-full text-foreground"
                  />
                  {(settingsSearchQuery || isScrolled) && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (settingsSearchQuery) {
                          setSettingsSearchQuery("");
                          searchInputRef.current?.focus();
                        } else if (isScrolled) {
                          setIsSearchExpanded(false);
                        }
                      }}
                      title={settingsSearchQuery ? "Clear search" : "Collapse search"}
                      aria-label={settingsSearchQuery ? "Clear search" : "Collapse search"}
                      className="text-muted-foreground hover:text-foreground transition-colors p-1 cursor-pointer rounded-md hover:bg-muted/50"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* 1. UI SETTINGS SECTION */}
            {isSectionVisible("ui") && (
              <div
                id="settings-sec-ui"
                className="space-y-4 pt-1 scroll-mt-14 transition-all duration-300"
              >
                <h4 className="text-[13px] font-semibold tracking-tight text-foreground flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <Palette className="w-3.5 h-3.5 text-primary" />
                  </span>
                  <span>User Interface Settings</span>
                </h4>
                <div className="bg-muted/15 border border-border/50 rounded-xl p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5 pr-4">
                      <Label className="text-sm font-semibold">
                        Show Focus Ring
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Enable a stronger focus outline around active text inputs
                        and textareas
                      </p>
                    </div>
                    <Switch
                      aria-label="Show Focus Ring"
                      checked={appSettings.showFocusRing}
                      onCheckedChange={(c) =>
                        setAppSettings({ ...appSettings, showFocusRing: c })
                      }
                    />
                  </div>

                  {/* Simple Plug & Play Mode Toggle */}
                  <div className="flex items-center justify-between border-t border-border/40 pt-4">
                    <div className="space-y-0.5 pr-4">
                      <Label className="text-sm font-semibold">
                        Plug & Play (Simple Mode)
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Simplify the workspace interface. Disables advanced slash
                        commands, complex parameter tuning menus, and displays a
                        clean, minimalist chat layout for direct use.
                      </p>
                    </div>
                    <Switch
                      aria-label="Plug & Play (Simple Mode)"
                      checked={!!appSettings.simplePlugAndPlayMode}
                      onCheckedChange={(c) => {
                        setAppSettings({
                          ...appSettings,
                          simplePlugAndPlayMode: c,
                        });
                        toast.info(
                          c
                            ? "Simplified Mode Enabled!"
                            : "Full Suite Workspace Enabled!"
                        );
                      }}
                    />
                  </div>

                  {/* Optional Inline Notes Toggle */}
                  <div className="flex items-center justify-between border-t border-border/40 pt-4">
                    <div className="space-y-0.5 pr-4">
                      <Label className="text-sm font-semibold">
                        Inline Notes & Annotations
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Show &quot;Add Inline Note/Suggestion&quot; buttons on
                        hover inside message bubbles, enabling detailed inline
                        corrections and collaboration notes.
                      </p>
                    </div>
                    <Switch
                      aria-label="Inline Notes & Annotations"
                      checked={!!appSettings.enableInlineNotes}
                      onCheckedChange={(c) => {
                        setAppSettings({
                          ...appSettings,
                          enableInlineNotes: c,
                        });
                        toast.info(
                          c
                            ? "Inline Notes & Annotations Enabled!"
                            : "Inline Notes & Annotations Disabled!"
                        );
                      }}
                    />
                  </div>

                  {/* Default New Chat Profile Selector Option */}
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-t border-border/40 pt-4 gap-4">
                    <div className="space-y-0.5 pr-4 flex-1">
                      <Label className="text-sm font-semibold">
                        Default New Chat Profile
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Choose a profile to automatically pre-configure whenever
                        you create a brand-new chat.
                      </p>
                    </div>
                    <Select
                      value={appSettings.defaultNewChatProfileId || "default"}
                      onValueChange={(val) => {
                        setAppSettings({
                          ...appSettings,
                          defaultNewChatProfileId: val,
                        });
                        toast.success("Default new chat profile updated!");
                      }}
                    >
                      <SelectTrigger className="w-full sm:w-64 bg-background/50 hover:bg-muted/10 border border-border/50 hover:border-border text-xs h-8 rounded-lg shrink-0 transition-all focus-visible:ring-0 focus-visible:border-primary/50">
                        <SelectValue placeholder="Default Profile">
                          {(() => {
                            const selectedId =
                              appSettings.defaultNewChatProfileId || "default";
                            if (selectedId === "default") {
                              return "Default (No Preset)";
                            }
                            const customMatch = profiles.find(
                              (p: any) => p.id === selectedId
                            );
                            if (customMatch) {
                              return `Custom: ${customMatch.name}`;
                            }
                            const presetMatch = PRESET_PROFILES.find(
                              (p) => p.id === selectedId
                            );
                            if (presetMatch) {
                              return `Preset: ${presetMatch.name}`;
                            }
                            return "Default (No Preset)";
                          })()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent
                        className="max-h-[220px] w-auto min-w-[220px] md:min-w-[280px] overflow-y-auto scrollbar-custom"
                        side="bottom"
                        alignItemWithTrigger={false}
                      >
                        <SelectItem value="default" className="text-xs">
                          Default (No Preset)
                        </SelectItem>
                        {profiles.map((p: any) => (
                          <SelectItem
                            key={p.id || p.name}
                            value={p.id}
                            className="text-xs"
                          >
                            Custom: {p.name}
                          </SelectItem>
                        ))}
                        {PRESET_PROFILES.map((p) => (
                          <SelectItem
                            key={p.id}
                            value={p.id}
                            className="text-xs"
                          >
                            Preset: {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Welcome Heading Style & Optional Display Name */}
                  <div className="border-t border-border/40 pt-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="space-y-0.5 flex-1">
                        <Label className="text-sm font-semibold">
                          New Chat Welcome Heading
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Customize the rotating opening prompt on blank chats from curated time-of-day headings, neutral phrasing, or hide it completely.
                        </p>
                      </div>
                      <div className="w-full sm:w-64 shrink-0 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">
                          Optional Display Name
                        </Label>
                        <input
                          type="text"
                          value={appSettings.welcomeDisplayName || ""}
                          onChange={(e) =>
                            setAppSettings({
                              ...appSettings,
                              welcomeDisplayName: e.target.value,
                            })
                          }
                          placeholder="e.g. Alex"
                          className="w-full h-8 px-2.5 text-xs rounded-lg bg-background/60 border border-border/40 focus:outline-none focus-visible:ring-0 focus-visible:border-primary/50 text-foreground placeholder:text-muted-foreground/50 transition-colors"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {[
                        {
                          id: "playful",
                          title: "Contextual Mix",
                          desc: "Time-of-day greetings from 64 curated prompts",
                        },
                        {
                          id: "neutral",
                          title: "Neutral Minimal",
                          desc: "Concise, utility-first workspace prompts",
                        },
                        {
                          id: "off",
                          title: "Hidden",
                          desc: "Show only workspace & composer",
                        },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setAppSettings({
                              ...appSettings,
                              welcomeGreetingStyle: opt.id as any,
                            })
                          }
                          className={cn(
                            "p-2.5 rounded-xl border text-left transition-all flex flex-col gap-1 cursor-pointer",
                            (appSettings.welcomeGreetingStyle || "playful") === opt.id
                              ? "bg-primary/[0.04] border-primary/50"
                              : "bg-muted/5 hover:bg-muted/15 border-border/40"
                          )}
                        >
                          <span className="text-xs font-bold text-foreground">
                            {opt.title}
                          </span>
                          <span className="text-[11px] text-muted-foreground leading-normal">
                            {opt.desc}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 1.5. INPUT & CLIPBOARD SETTINGS SECTION */}
            {isSectionVisible("input") && (
              <div
                id="settings-sec-input"
                className="space-y-4 pt-1 scroll-mt-14 transition-all duration-300"
              >
                <h4 className="text-[13px] font-semibold tracking-tight text-foreground flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <Keyboard className="w-3.5 h-3.5 text-primary" />
                  </span>
                  <span>Input &amp; Clipboard Settings</span>
                </h4>
                <div className="bg-muted/15 border border-border/50 rounded-xl p-4 space-y-4 font-sans">
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5 pr-4">
                      <Label className="text-sm font-semibold">
                        Enter Key Sends Message
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Pressing Enter immediately sends the message. Uncheck this
                        to make Enter trigger a new line instead. (Ctrl+Enter
                        always sends, Shift+Enter always starts a new line).
                      </p>
                    </div>
                    <Switch
                      aria-label="Enter Key Sends Message"
                      checked={appSettings.enterSendsMessage !== false}
                      onCheckedChange={(c) =>
                        setAppSettings({
                          ...appSettings,
                          enterSendsMessage: c,
                        })
                      }
                    />
                  </div>

                  <Separator className="opacity-45" />

                  <div className="space-y-4">
                    <div className="space-y-1">
                      <Label className="text-[14px] font-bold text-foreground">
                        Long Text Paste Ingestion
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Configure how long text blocks pasted in your chat
                        composer are handled and styled.
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1">
                      {[
                        {
                          id: "attachment",
                          title: "Auto-Attachment",
                          desc: "Turn into a clean .txt file",
                        },
                        {
                          id: "text",
                          title: "Raw Text",
                          desc: "Always insert as raw text",
                        },
                        {
                          id: "ask",
                          title: "Prompt Each Time",
                          desc: "Ask with interactive options",
                        },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setAppSettings({
                              ...appSettings,
                              pasteFormatMode: opt.id as any,
                            })
                          }
                          className={cn(
                            "p-2.5 rounded-xl border text-left transition-all flex flex-col gap-1 cursor-pointer",
                            (appSettings.pasteFormatMode || "attachment") ===
                              opt.id
                              ? "bg-primary/[0.04] border-primary/50"
                              : "bg-muted/5 hover:bg-muted/15 border-border/40"
                          )}
                        >
                          <span className="text-xs font-bold text-foreground">
                            {opt.title}
                          </span>
                          <span className="text-[11px] text-muted-foreground leading-normal">
                            {opt.desc}
                          </span>
                        </button>
                      ))}
                    </div>

                    {(appSettings.pasteFormatMode || "attachment") !== "text" && (
                      <div className="space-y-3 bg-muted/10 border border-border/40 rounded-xl p-3.5 transition-all mt-2.5">
                        <div className="flex items-center justify-between">
                          <div className="space-y-0.5 pr-4">
                            <Label className="text-xs font-bold tracking-tight text-foreground">
                              Attachment Conversion Threshold
                            </Label>
                            <p className="text-[11px] text-muted-foreground">
                              Pasted text with more characters than this value
                              automatically becomes a text file attachment.
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-xs font-mono font-bold text-primary block bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-md">
                              {appSettings.pasteAttachmentMinLength ?? 300} chars
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-muted-foreground select-none block mt-0.5">
                              ~
                              {Math.ceil(
                                (appSettings.pasteAttachmentMinLength ?? 300) /
                                  4
                              )}{" "}
                              tokens
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 py-1">
                          <span className="text-[11px] text-muted-foreground font-mono">
                            100
                          </span>
                          <input
                            type="range"
                            min={100}
                            max={10000}
                            step={100}
                            value={appSettings.pasteAttachmentMinLength ?? 300}
                            onChange={(e) => {
                              const val = parseInt(e.target.value) || 300;
                              setAppSettings({
                                ...appSettings,
                                pasteAttachmentMinLength: val,
                              });
                            }}
                            className="flex-1 h-1.5 bg-muted rounded-lg appearance-none cursor-pointer accent-primary focus:outline-none focus-visible:ring-0"
                          />
                          <span className="text-[11px] text-muted-foreground font-mono">
                            10,000
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-border/40">
                          <span className="text-[11px] text-muted-foreground self-center">
                            Presets:
                          </span>
                          {[200, 300, 500, 1000, 2000, 5000].map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() =>
                                setAppSettings({
                                  ...appSettings,
                                  pasteAttachmentMinLength: val,
                                })
                              }
                              className={cn(
                                "px-1.5 py-0.5 text-[11px] rounded font-mono tabular-nums border transition-all cursor-pointer",
                                (appSettings.pasteAttachmentMinLength ?? 300) ===
                                  val
                                  ? "bg-primary/10 border-primary/30 text-primary"
                                  : "bg-muted/35 hover:bg-muted/85 border-border/40 text-muted-foreground"
                              )}
                            >
                              {val}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Sent Message Attachment Visuals */}
                    <div className="bg-muted/5 border border-border/40 rounded-xl p-3.5 space-y-3 mt-3 transition-all">
                      <div className="space-y-0.5">
                        <Label className="text-xs font-bold tracking-tight text-foreground">
                          Sent Message Attachment Visuals
                        </Label>
                        <p className="text-[11px] text-muted-foreground">
                          Select how files and document chunks appear inside
                          user message bubbles once sent.
                        </p>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-1">
                        {[
                          {
                            id: "card",
                            title: "Card",
                            desc: "Detailed preview box with expander & meta info",
                          },
                          {
                            id: "badge",
                            title: "Badge",
                            desc: "Compact monospaced tag layout",
                          },
                          {
                            id: "minimal",
                            title: "Minimal",
                            desc: "Extremely understated inline file link",
                          },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setAppSettings({
                                ...appSettings,
                                attachmentStyle: opt.id as any,
                              })
                            }
                            className={cn(
                              "p-2.5 rounded-xl border text-left transition-all flex flex-col gap-1 cursor-pointer",
                              (appSettings.attachmentStyle || "card") === opt.id
                                ? "bg-primary/[0.04] border-primary/50"
                                : "bg-muted/5 hover:bg-muted/15 border-border/40"
                            )}
                          >
                            <span className="text-xs font-bold text-foreground">
                              {opt.title}
                            </span>
                            <span className="text-[11px] text-muted-foreground leading-normal">
                              {opt.desc}
                            </span>
                          </button>
                        ))}
                      </div>

                      <div className="mt-3 p-3 rounded-lg border border-border/40 bg-background/30 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            Live preview
                          </span>
                          <span className="text-[11px] font-mono text-primary/90 capitalize">
                            · {appSettings.attachmentStyle || "card"} style
                          </span>
                        </div>

                        <div className="p-3 border border-border/40 bg-background/50 rounded-xl flex items-center justify-center min-h-[56px] transition-all">
                          {(appSettings.attachmentStyle || "card") === "card" && (
                            <div className="w-full max-w-sm bg-secondary/35 border border-border/40 rounded-lg p-2 flex items-center justify-between gap-3 text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="p-1 px-1.5 bg-primary/10 rounded-md text-primary shrink-0 select-none">
                                  <FileText className="w-3.5 h-3.5" />
                                </div>
                                <div className="min-w-0">
                                  <h5 className="font-semibold truncate text-[11px] text-foreground leading-tight">
                                    dataset_stats.csv
                                  </h5>
                                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-mono tabular-nums leading-none mt-0.5">
                                    <span>CSV</span>
                                    <span>·</span>
                                    <span>3 KB</span>
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 select-none shrink-0 opacity-80">
                                <div className="p-1 text-muted-foreground">
                                  <CornerDownLeft className="w-3 h-3" />
                                </div>
                                <div className="p-1 text-muted-foreground">
                                  <Copy className="w-3 h-3" />
                                </div>
                                <div className="p-1 text-muted-foreground">
                                  <Download className="w-3 h-3" />
                                </div>
                              </div>
                            </div>
                          )}

                          {(appSettings.attachmentStyle || "card") === "badge" && (
                            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-background/20 border border-border/40 text-[11px] font-mono font-medium text-foreground">
                              <FileText className="w-3 h-3 text-primary shrink-0" />
                              <span className="truncate max-w-[120px]">
                                dataset_stats.csv
                              </span>
                              <div className="flex items-center border-l border-border/40 pl-1.5 ml-0.5">
                                <CornerDownLeft className="w-3 h-3 text-muted-foreground" />
                              </div>
                            </div>
                          )}

                          {(appSettings.attachmentStyle || "card") === "minimal" && (
                            <div className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground font-sans">
                              <FileText className="w-3.5 h-3.5 text-muted-foreground/50 shrink-0" />
                              <span className="underline decoration-dotted underline-offset-2">
                                dataset_stats.csv
                              </span>
                              <span className="text-muted-foreground/35 select-none">
                                ·
                              </span>
                              <span className="text-[11px] text-muted-foreground/75 flex items-center gap-0.5">
                                <CornerDownLeft className="w-2.5 h-2.5 opacity-60" />
                                Insert Raw
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <Separator className="opacity-45 my-2" />

                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5 pr-4">
                        <Label className="text-[14px] font-bold text-foreground">
                          Mac-Specialized Math Keyboard
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Optimizes the inline mathematical equation toolbar for
                          macOS Option-key shortcuts (Option+P = π, Option+&lt; =
                          ≤, Option+&gt; = ≥, Option+= = ≠, Option+/ = ÷,
                          Option+V = √, Option+B = ∫, Option+W = ∑, Option+5 =
                          ∞).
                        </p>
                      </div>
                      <Switch
                        aria-label="Mac-Specialized Math Keyboard"
                        checked={appSettings.mathMacShortcutsEnabled ?? false}
                        onCheckedChange={(c) => {
                          setAppSettings({
                            ...appSettings,
                            mathMacShortcutsEnabled: c,
                          });
                          try {
                            localStorage.setItem(
                              "uaw-math-mac-mode",
                              String(c)
                            );
                          } catch {}
                        }}
                      />
                    </div>

                    {appSettings.mathMacShortcutsEnabled && (
                      <div className="flex items-center justify-between pl-4 border-l-2 border-border/40">
                        <div className="space-y-0.5 pr-4">
                          <Label className="text-[13px] font-semibold text-foreground">
                            Show Optional Mac Shortcut Reference Bar
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            Displays the compact Option-key cheat sheet inside the
                            equation builder toolbar (hidden by default).
                          </p>
                        </div>
                        <Switch
                          aria-label="Show Optional Mac Shortcut Reference Bar"
                          checked={appSettings.showMathMacShortcutBar ?? false}
                          onCheckedChange={(c) =>
                            setAppSettings({
                              ...appSettings,
                              showMathMacShortcutBar: c,
                            })
                          }
                        />
                      </div>
                    )}
                  </div>

                  <Separator className="opacity-45 my-2" />

                  {/* Prompt History Navigation Options */}
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5 pr-4">
                        <Label className="text-[14px] font-bold text-foreground">
                          Prompt History Keys Navigation
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Use the Up and Down arrow keys to navigate through
                          previously typed unique prompts while preserving active
                          unsent drafts.
                        </p>
                      </div>
                      <Switch
                        aria-label="Prompt History Keys Navigation"
                        checked={appSettings.promptHistoryNavEnabled !== false}
                        onCheckedChange={(c) =>
                          setAppSettings({
                            ...appSettings,
                            promptHistoryNavEnabled: c,
                          })
                        }
                      />
                    </div>

                    {appSettings.promptHistoryNavEnabled && (
                      <div className="space-y-4 bg-muted/10 border border-border/40 rounded-xl p-3.5 transition-all">
                        <div className="space-y-1">
                          <Label className="text-xs font-semibold text-foreground">
                            Activation Window Mode
                          </Label>
                          <p className="text-[11px] text-muted-foreground">
                            Select when the arrow key navigation takes effect in
                            your composer box.
                          </p>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          {[
                            {
                              id: "empty",
                              title: "Only When Empty",
                              desc: "Only triggers navigation if empty",
                            },
                            {
                              id: "chars",
                              title: "Character Threshold",
                              desc: "Triggers if text length is below limits",
                            },
                            {
                              id: "words",
                              title: "Word Threshold",
                              desc: "Triggers if word count is below limits",
                            },
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setAppSettings({
                                  ...appSettings,
                                  promptHistoryNavLimitType: opt.id as any,
                                })
                              }
                              className={cn(
                                "p-2.5 rounded-xl border text-left transition-all flex flex-col gap-1 cursor-pointer",
                                (appSettings.promptHistoryNavLimitType ||
                                  "empty") === opt.id
                                  ? "bg-primary/[0.04] border-primary/50"
                                  : "bg-muted/5 hover:bg-muted/15 border-border/40"
                              )}
                            >
                              <span className="text-xs font-bold text-foreground">
                                {opt.title}
                              </span>
                              <span className="text-[11px] text-muted-foreground leading-normal">
                                {opt.desc}
                              </span>
                            </button>
                          ))}
                        </div>

                        {appSettings.promptHistoryNavLimitType !== "empty" && (
                          <div className="space-y-3 pt-2 border-t border-border/40">
                            <div className="flex items-center justify-between">
                              <Label className="text-xs font-semibold text-foreground">
                                Limit Threshold:{" "}
                                {appSettings.promptHistoryNavLimitVal ?? 10}{" "}
                                {appSettings.promptHistoryNavLimitType ===
                                "chars"
                                  ? "characters"
                                  : "words"}
                              </Label>
                            </div>
                            <div className="flex items-center gap-3 py-1">
                              <span className="text-[11px] text-muted-foreground font-mono">
                                1
                              </span>
                              <input
                                type="range"
                                min={1}
                                max={
                                  appSettings.promptHistoryNavLimitType ===
                                  "chars"
                                    ? 200
                                    : 50
                                }
                                step={1}
                                value={
                                  appSettings.promptHistoryNavLimitVal ?? 10
                                }
                                onChange={(e) => {
                                  const eVal = parseInt(e.target.value) || 10;
                                  setAppSettings({
                                    ...appSettings,
                                    promptHistoryNavLimitVal: eVal,
                                  });
                                }}
                                className="flex-1 h-1.5 bg-muted rounded-lg appearance-none cursor-pointer accent-primary focus:outline-none focus-visible:ring-0"
                              />
                              <span className="text-[11px] text-muted-foreground font-mono">
                                {appSettings.promptHistoryNavLimitType ===
                                "chars"
                                  ? 200
                                  : 50}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <Separator className="opacity-45 my-2" />

                  {/* Regenerate Options Config */}
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <Label className="text-[14px] font-bold text-foreground">
                        Regenerate Older Response Settings
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Configure the system preference and popup warning
                        timings when regenerating historical chat segments.
                      </p>
                    </div>

                    <div className="bg-muted/10 border border-border/40 rounded-xl p-3.5 space-y-4">
                      <div className="flex flex-col gap-2">
                        <Label className="text-xs font-semibold text-foreground">
                          Default Actions Integration Style
                        </Label>
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          {[
                            {
                              id: "ask",
                              title: "Prompt Choice",
                              desc: "Opens options dialog on historical reruns",
                            },
                            {
                              id: "truncate",
                              title: "Always Truncate",
                              desc: "Deletes subsequent turns automatically",
                            },
                            {
                              id: "branch",
                              title: "Always Branch",
                              desc: "Duplicates branch to a new session automatically",
                            },
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setAppSettings({
                                  ...appSettings,
                                  preferredRegenerateStyle: opt.id as any,
                                })
                              }
                              className={cn(
                                "p-2.5 rounded-xl border text-left transition-all flex flex-col gap-1 cursor-pointer",
                                (appSettings.preferredRegenerateStyle ||
                                  "ask") === opt.id
                                  ? "bg-primary/[0.04] border-primary/50"
                                  : "bg-muted/5 hover:bg-muted/15 border-border/40"
                              )}
                            >
                              <span className="text-xs font-bold text-foreground">
                                {opt.title}
                              </span>
                              <span className="text-[11px] text-muted-foreground leading-normal">
                                {opt.desc}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-3 pt-2 border-t border-border/40">
                        <div className="flex items-center justify-between">
                          <div className="space-y-0.5">
                            <Label className="text-xs font-semibold text-foreground">
                              Dialog Snooze Cooldown Length
                            </Label>
                            <p className="text-[11px] text-muted-foreground">
                              Determines how many days &quot;Snooze&quot;
                              silences the regenerate warning.
                            </p>
                          </div>
                          <span className="text-xs font-mono font-bold text-primary block bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-md">
                            {appSettings.regeneratePopupCooldownDays ?? 7} days
                          </span>
                        </div>

                        <div className="flex items-center gap-3 py-1">
                          <span className="text-[11px] text-muted-foreground font-mono">
                            1
                          </span>
                          <input
                            type="range"
                            min={1}
                            max={30}
                            step={1}
                            value={
                              appSettings.regeneratePopupCooldownDays ?? 7
                            }
                            onChange={(e) => {
                              const cVal = parseInt(e.target.value) || 7;
                              setAppSettings({
                                ...appSettings,
                                regeneratePopupCooldownDays: cVal,
                              });
                            }}
                            className="flex-1 h-1.5 bg-muted rounded-lg appearance-none cursor-pointer accent-primary focus:outline-none focus-visible:ring-0"
                          />
                          <span className="text-[11px] text-muted-foreground font-mono">
                            30
                          </span>
                        </div>

                        {Date.now() <
                          (appSettings.snoozeRegeneratePopupUntil || 0) && (
                          <div className="flex items-center justify-between p-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-[11px] text-yellow-600 dark:text-yellow-400 font-mono mt-1">
                            <span>
                              Active Snooze remaining:{" "}
                              {Math.ceil(
                                ((appSettings.snoozeRegeneratePopupUntil || 0) -
                                  Date.now()) /
                                  (1000 * 60 * 60 * 24)
                              )}{" "}
                              days
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setAppSettings({
                                  ...appSettings,
                                  snoozeRegeneratePopupUntil: 0,
                                })
                              }
                              className="underline hover:text-foreground cursor-pointer"
                            >
                              Reset Cooldown
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 1.5 CHAT TITLING SETTINGS SECTION */}
            {isSectionVisible("titling") && (
              <SettingsTitlingSection
                appSettings={appSettings}
                setAppSettings={setAppSettings}
                testTitlingPrompt={testTitlingPrompt}
                setTestTitlingPrompt={setTestTitlingPrompt}
              />
            )}

            {/* 2. AGENT SETTINGS SECTION */}
            {isSectionVisible("agent") && (
              <div
                id="settings-sec-agent"
                className="space-y-5 pt-1 scroll-mt-14 transition-all duration-300"
              >
                <h4 className="text-[13px] font-semibold tracking-tight text-foreground flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <Wand2 className="w-3.5 h-3.5 text-primary" />
                  </span>
                  <span>Intelligent Agent Settings</span>
                </h4>
                <div className="bg-muted/15 border border-border/50 rounded-xl p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5 pr-4">
                      <Label className="text-sm font-semibold">
                        Auto-Refactor Agent
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Periodically consolidates session conversation content
                        into the Document Draft in the background
                      </p>
                    </div>
                    <Switch
                      aria-label="Auto-Refactor Agent"
                      checked={appSettings.autoRefactorAgent}
                      onCheckedChange={(c) =>
                        setAppSettings({ ...appSettings, autoRefactorAgent: c })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between border-t border-border/40 pt-4">
                    <div className="space-y-0.5 pr-4">
                      <Label className="text-sm font-semibold flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-primary" />{" "}
                        Auto-Capture Knowledge Hub
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Automatically registers high-value model code
                        implementations, proofs, and summaries into the
                        Knowledge Hub as searchable{" "}
                        <code className="text-[11px] font-mono px-1 py-0.5 bg-muted rounded border border-border/40">
                          @subject
                        </code>{" "}
                        items.
                      </p>
                    </div>
                    <Switch
                      aria-label="Auto-Capture Knowledge Hub"
                      checked={!!appSettings.autoCaptureKnowledge}
                      onCheckedChange={(c) =>
                        setAppSettings({
                          ...appSettings,
                          autoCaptureKnowledge: c,
                        })
                      }
                    />
                  </div>
                </div>

                {/* Workspace Capabilities & Permissions Card */}
                <div className="bg-muted/15 border border-border/50 rounded-xl p-4 space-y-4">
                  <div>
                    <h5 className="text-xs font-semibold tracking-tight text-foreground mb-1">
                      Workspace Capabilities & Permissions
                    </h5>
                    <p className="text-xs text-muted-foreground">
                      Configure active capabilities and human-in-the-loop
                      safeguards within this workspace sandbox.
                    </p>
                  </div>

                  <div className="space-y-4 divide-y divide-border/40">
                    {/* Interactive HITL Tool Approval Gate */}
                    <div className="flex items-center justify-between pt-1">
                      <div className="space-y-0.5 pr-4">
                        <Label className="text-sm font-semibold flex items-center gap-1.5">
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                          Human-in-the-Loop Tool Approval Gate
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Require explicit approval before executing external MCP
                          calls, mutating custom APIs, terminal commands, or
                          workspace file writes/deletes.
                        </p>
                        {onResetSessionToolApprovals && (
                          <button
                            type="button"
                            onClick={() => {
                              onResetSessionToolApprovals();
                              toast.success(
                                "Session tool approvals cleared; prompts will ask again."
                              );
                            }}
                            className="text-[11px] text-primary hover:underline mt-1 cursor-pointer"
                          >
                            Reset session allow-all overrides
                          </button>
                        )}
                      </div>
                      <Switch
                        aria-label="Human-in-the-Loop Tool Approval Gate"
                        checked={appSettings.requireToolApproval !== false}
                        onCheckedChange={(c) =>
                          setAppSettings({
                            ...appSettings,
                            requireToolApproval: c,
                          })
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between pt-4">
                      <div className="space-y-0.5 pr-4">
                        <Label className="text-sm font-semibold">
                          Google Search Grounding
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Grounds the output with Google Search
                        </p>
                      </div>
                      <Switch
                        aria-label="Google Search Grounding permission"
                        checked={appSettings.permissionGoogleSearch !== false}
                        onCheckedChange={(c) =>
                          setAppSettings({
                            ...appSettings,
                            permissionGoogleSearch: c,
                          })
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between pt-4">
                      <div className="space-y-0.5 pr-4">
                        <Label className="text-sm font-semibold">
                          Search Memory & History
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Allows agent to search past sessions and semantic RAG
                          vectors
                        </p>
                      </div>
                      <Switch
                        aria-label="Search Memory and History permission"
                        checked={appSettings.permissionSearchSessions !== false}
                        onCheckedChange={(c) =>
                          setAppSettings({
                            ...appSettings,
                            permissionSearchSessions: c,
                          })
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between pt-4">
                      <div className="space-y-0.5 pr-4">
                        <Label className="text-sm font-semibold">
                          Recursive Agentic Loops
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Allows LLM to run autonomous multi-step tool iteration
                          loops
                        </p>
                      </div>
                      <Switch
                        aria-label="Recursive Agentic Loops permission"
                        checked={
                          appSettings.permissionAutonomousRefactor !== false
                        }
                        onCheckedChange={(c) =>
                          setAppSettings({
                            ...appSettings,
                            permissionAutonomousRefactor: c,
                          })
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between pt-4">
                      <div className="space-y-0.5 pr-4">
                        <Label className="text-sm font-semibold">
                          Autonomous Self-Healing Loop (/loop)
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Automatically diagnose failed shell/Python/tool calls
                          and execute corrective reflection retries up to 3 turns
                        </p>
                      </div>
                      <Switch
                        aria-label="Autonomous Self-Healing Loop permission"
                        checked={appSettings.autonomousSelfHealMode !== false}
                        onCheckedChange={(c) =>
                          setAppSettings({
                            ...appSettings,
                            autonomousSelfHealMode: c,
                          })
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between pt-4">
                      <div className="space-y-0.5 pr-4">
                        <Label className="text-sm font-semibold">
                          Client-Side Python (Pyodide)
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Allows LLM to run Python execution inside an isolated
                          Pyodide Web Worker
                        </p>
                      </div>
                      <Switch
                        aria-label="Client-Side Python Pyodide permission"
                        checked={appSettings.permissionPyodidePython !== false}
                        onCheckedChange={(c) =>
                          setAppSettings({
                            ...appSettings,
                            permissionPyodidePython: c,
                          })
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between pt-4">
                      <div className="space-y-0.5 pr-4">
                        <Label className="text-sm font-semibold">
                          WebContainer Sandbox Filesystem
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Allows agent to read/write files & run terminal
                          commands in a client-side WebContainer sandbox
                        </p>
                      </div>
                      <Switch
                        aria-label="WebContainer Sandbox Filesystem permission"
                        checked={
                          appSettings.permissionWebContainerSandbox !== false
                        }
                        onCheckedChange={(c) =>
                          setAppSettings({
                            ...appSettings,
                            permissionWebContainerSandbox: c,
                          })
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between pt-4">
                      <div className="space-y-0.5 pr-4">
                        <Label className="text-sm font-semibold">
                          CORS-Bypassed Link Crawling
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Allows model to fetch and read raw website text via
                          proxy
                        </p>
                      </div>
                      <Switch
                        aria-label="CORS-Bypassed Link Crawling permission"
                        checked={appSettings.permissionFetchWebsiteCORS !== false}
                        onCheckedChange={(c) =>
                          setAppSettings({
                            ...appSettings,
                            permissionFetchWebsiteCORS: c,
                          })
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between pt-4">
                      <div className="space-y-0.5 pr-4">
                        <Label className="text-sm font-semibold">
                          Interactive Graphing Canvas (Mafs &amp; GeoGebra)
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Allows agentic models to plot interactive 2D graphs and GeoGebra applets in chat
                        </p>
                      </div>
                      <Switch
                        aria-label="Interactive Graphing Canvas permission"
                        checked={appSettings.permissionGraphingCanvas !== false}
                        onCheckedChange={(c) =>
                          setAppSettings({
                            ...appSettings,
                            permissionGraphingCanvas: c,
                          })
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between pt-4">
                      <div className="space-y-0.5 pr-4">
                        <Label className="text-sm font-semibold">
                          Math Mode: Learning Mode (Teach by Default)
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Opens Math Workbench in guided Socratic teaching mode (hints &amp; step checking) instead of showing answers immediately
                        </p>
                      </div>
                      <Switch
                        aria-label="Math Learning Mode default"
                        checked={appSettings.mathLearningMode !== false}
                        onCheckedChange={(c) =>
                          setAppSettings({
                            ...appSettings,
                            mathLearningMode: c,
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 2.5. SYSTEM INSTRUCTION ELEMENTS SECTION */}
            {isSectionVisible("system") && (
              <div className="space-y-4">
                <SettingsSystemPromptSection
                  appSettings={appSettings}
                  setAppSettings={setAppSettings}
                />

                <div className="bg-muted/10 border border-border/40 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-semibold">
                        Local Vector RAG Embedding Engine
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Select how local Knowledge Hub and session chunks are projected into 128-dimensional IndexedDB v5 vectors.
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      Compute: {detectWebGpuCapability().backend === "webgpu" ? "WebGPU Ready" : "CPU SIMD"}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      {
                        id: "neural",
                        title: "Neural Subword + Bigram 128D",
                        desc: "Multi-scale stem, sequential bigram attention & trigram resonance",
                      },
                      {
                        id: "hash128",
                        title: "Classic Hash 128D",
                        desc: "Lightweight deterministic token & character-trigram projection",
                      },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const mode = opt.id as "neural" | "hash128";
                          setAppSettings({
                            ...appSettings,
                            embeddingEngine: mode,
                          });
                          vectorIndex.setEngineMode(mode);
                          vectorIndex.indexKnowledge(knowledge);
                          toast.success(`Switched Vector RAG engine to ${opt.title}`);
                        }}
                        className={cn(
                          "p-2.5 rounded-xl border text-left transition-all flex flex-col gap-1 cursor-pointer",
                          (appSettings.embeddingEngine || "neural") === opt.id
                            ? "bg-primary/[0.04] border-primary/50"
                            : "bg-muted/5 hover:bg-muted/15 border-border/40"
                        )}
                      >
                        <span className="text-xs font-bold text-foreground">
                          {opt.title}
                        </span>
                        <span className="text-[11px] text-muted-foreground leading-normal">
                          {opt.desc}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 3. LAYOUT SETTINGS SECTION */}
            {isSectionVisible("layout") && (
              <div
                id="settings-sec-layout"
                className="space-y-4 pt-1 scroll-mt-14 transition-all duration-300"
              >
                <h4 className="text-[13px] font-semibold tracking-tight text-foreground flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <PanelLeft className="w-3.5 h-3.5 text-primary" />
                  </span>
                  <span>Layout and View Settings</span>
                </h4>
                <div className="bg-muted/15 border border-border/50 rounded-xl p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5 pr-4">
                      <Label className="text-sm font-semibold">
                        Exclusive Sidebars
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Opening a sidebar automatically collapses the opposite
                        one to free up widescreen real estate
                      </p>
                    </div>
                    <Switch
                      aria-label="Exclusive Sidebars"
                      checked={appSettings.exclusiveSidebars}
                      onCheckedChange={(c) =>
                        setAppSettings({ ...appSettings, exclusiveSidebars: c })
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 3.5. CUSTOM SLASH COMMAND SHORTCUTS SECTION */}
            {isSectionVisible("slash") && (
              <SettingsSlashSection
                showSlashDescriptionBar={appSettings.showSlashDescriptionBar}
                onToggleSlashDescriptionBar={(c) =>
                  setAppSettings({
                    ...appSettings,
                    showSlashDescriptionBar: c,
                  })
                }
                customSlashCommands={customSlashCommands}
                newSlashCommand={newSlashCommand}
                setNewSlashCommand={setNewSlashCommand}
                newSlashLabel={newSlashLabel}
                setNewSlashLabel={setNewSlashLabel}
                newSlashDescription={newSlashDescription}
                setNewSlashDescription={setNewSlashDescription}
                newSlashPrompt={newSlashPrompt}
                setNewSlashPrompt={setNewSlashPrompt}
                addCustomSlashCommand={addCustomSlashCommand}
                removeCustomSlashCommand={removeCustomSlashCommand}
              />
            )}

            {/* 4. EXPORT SETTINGS SECTION */}
            {isSectionVisible("export") && (
              <SettingsExportSection
                appSettings={appSettings}
                setAppSettings={setAppSettings}
              />
            )}

            {/* API ADD-ONS & MCP TOOLS SECTION */}
            {isSectionVisible("integrations") && (
              <div
                id="settings-sec-integrations"
                tabIndex={-1}
                className="scroll-mt-14 outline-none"
              >
                <Suspense
                  fallback={
                    <div className="py-8 text-center text-xs text-muted-foreground">
                      Loading Integrations...
                    </div>
                  }
                >
                  <SettingsIntegrationsSectionComp
                    appSettings={appSettings}
                    setAppSettings={setAppSettings}
                    params={params}
                    handleParamChange={handleParamChange}
                    isAgenticMode={isAgenticMode}
                    toggleAgenticMode={toggleAgenticMode}
                  />
                </Suspense>
              </div>
            )}

            {/* 5. DATA MANAGEMENT SECTION */}
            {isSectionVisible("data") && (
              <SettingsDataSection
                sessions={sessions}
                setSessions={setSessions}
                folders={folders}
                setFolders={setFolders}
                knowledge={knowledge}
                setKnowledge={setKnowledge}
                profiles={profiles}
                setProfiles={setProfiles}
                setAppSettings={setAppSettings}
                downloadFolderAsZip={downloadFolderAsZip}
                onCloseDialog={() => onOpenChange(false)}
              />
            )}

            {/* Empty search fallback covering ALL 9 sections */}
            {!anySectionMatches && (
              <div className="py-12 text-center text-muted-foreground italic flex flex-col items-center justify-center gap-3">
                <Sparkles className="w-8 h-8 text-primary/30" />
                <div className="space-y-1">
                  <p className="font-semibold text-sm">
                    No settings match your search
                  </p>
                  <p className="text-xs">
                    Try different keywords or clear the filter.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
