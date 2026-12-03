/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import { Terminal } from "lucide-react";
import { toast } from "sonner";
import type { GenerationParams, Message } from "../services/geminiService";
import type { AppSettings } from "../constants/settings";
import type { ChatTitlingMode } from "../lib/chatTitle";
import { BASE_SLASH_COMMANDS } from "../constants/presets";
import * as db from "../lib/db";
import {
  extractLatestCodeBlock,
  filterSlashCommands,
  findLatestTraceMessage,
  findMatchingProject,
  parseSlashInput,
  resolveTitleSubcommandMode,
  SLASH_HELP_MARKDOWN,
  stripTrailingSlashToken,
  type CustomSlashCommand,
} from "../lib/slashCommands";

export interface UseSlashCommandsOptions {
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  setAttachedFiles: React.Dispatch<
    React.SetStateAction<{ mimeType: string; data: string; name: string }[]>
  >;
  setSlashMenuIndex: React.Dispatch<React.SetStateAction<number>>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  customSlashCommands: CustomSlashCommand[];
  appSettings: AppSettings;
  setAppSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  params: GenerationParams;
  sessions: db.ChatSession[];
  setSessions: React.Dispatch<React.SetStateAction<db.ChatSession[]>>;
  currentSessionId: string | null;
  setCurrentSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  activeSessionIdRef: React.MutableRefObject<string | null>;
  projects: db.Project[];
  activeProjectId: string | null;
  setActiveProjectId: React.Dispatch<React.SetStateAction<string | null>>;
  draftContent: string;
  projectImportInputRef: React.RefObject<HTMLInputElement | null>;
  saveCurrentSession: (
    newMessages: Message[],
    extBenchmarkResults?: Record<string, any>,
    extDraftContent?: string
  ) => Promise<void>;
  handleGenerateDraft: (isBackground?: boolean) => Promise<void>;
  handleCompactContext: () => Promise<void>;
  generateResponse: (history: Message[], forceThinking?: boolean) => Promise<void>;
  retitleSession: (sessionId: string, overrideMode?: ChatTitlingMode) => Promise<void> | void;
  createNewSession: () => void;
  openCreateProjectModal: () => void;
  handleExportProject: (projectId: string) => void;
  openRightPanel: (tab?: "session" | "doc" | "lab", labSubTab?: "sandbox" | "browser") => void;
  enterBenchmarkMode: () => void;
  exitBenchmarkMode: () => void;
  unlockArtifacts: () => void;
  unlockLab: () => void;
  isBenchmarking: boolean;
  setMathComposerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsSemanticMapOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsKnowledgeHubOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setOpenCommand: React.Dispatch<React.SetStateAction<boolean>>;
  setIsSettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsBranchTreeOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsOpenSourceInterfacesOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setDiffReviewState: React.Dispatch<
    React.SetStateAction<{
      isOpen: boolean;
      oldCode: string;
      newCode: string;
      title: string;
    }>
  >;
  setSelectedTraceMessage: React.Dispatch<React.SetStateAction<Message | null>>;
  setSelectedTraceTurn: React.Dispatch<React.SetStateAction<number | null>>;
}

export function useSlashCommands(opts: UseSlashCommandsOptions) {
  const pendingTimerRef = useRef<number | null>(null);

  const scheduleDeferredAction = useCallback((fn: () => void, delayMs: number) => {
    if (pendingTimerRef.current !== null) {
      window.clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
    pendingTimerRef.current = window.setTimeout(() => {
      pendingTimerRef.current = null;
      fn();
    }, delayMs);
  }, []);

  useEffect(() => {
    return () => {
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
    };
  }, []);

  const {
    input,
    setInput,
    setAttachedFiles,
    setSlashMenuIndex,
    textareaRef,
    customSlashCommands,
    appSettings,
    setAppSettings,
    messages,
    setMessages,
    params,
    sessions,
    setSessions,
    currentSessionId,
    setCurrentSessionId,
    activeSessionIdRef,
    projects,
    activeProjectId,
    setActiveProjectId,
    draftContent,
    projectImportInputRef,
    saveCurrentSession,
    handleGenerateDraft,
    handleCompactContext,
    generateResponse,
    retitleSession,
    createNewSession,
    openCreateProjectModal,
    handleExportProject,
    openRightPanel,
    enterBenchmarkMode,
    exitBenchmarkMode,
    unlockArtifacts,
    unlockLab,
    isBenchmarking,
    setMathComposerOpen,
    setIsSemanticMapOpen,
    setIsKnowledgeHubOpen,
    setOpenCommand,
    setIsSettingsOpen,
    setIsBranchTreeOpen,
    setIsOpenSourceInterfacesOpen,
    setDiffReviewState,
    setSelectedTraceMessage,
    setSelectedTraceTurn,
  } = opts;

  const allSlashCommands = useMemo(() => {
    const customConverted = customSlashCommands.map((c) => ({
      command: c.command,
      label: c.label,
      description: c.description || "Custom trigger prompt shortcut",
      icon: Terminal,
      isSystem: false,
    }));
    return [...BASE_SLASH_COMMANDS, ...customConverted];
  }, [customSlashCommands]);

  const filteredCommands = useMemo(
    () =>
      filterSlashCommands(
        allSlashCommands,
        input,
        Boolean(appSettings.simplePlugAndPlayMode)
      ),
    [input, allSlashCommands, appSettings.simplePlugAndPlayMode]
  );

  const handleSlashCommand = useCallback(
    (cmdText: string): boolean => {
      const parsed = parseSlashInput(cmdText);
      if (!parsed) return false;
      const { command, args, rawArgs } = parsed;
      const trimmed = cmdText.trim();

      const createSystemMessage = (markdown: string) => {
        const systemMsg: Message = {
          id: crypto.randomUUID(),
          role: "model",
          content: markdown,
          timestamp: Date.now(),
        };
        const userMsg: Message = {
          id: crypto.randomUUID(),
          role: "user",
          content: trimmed,
          timestamp: Date.now(),
        };

        const updated = [...messages, userMsg, systemMsg];
        setMessages(updated);
        saveCurrentSession(updated);
        setInput("");
        setAttachedFiles([]);
      };

      switch (command) {
        case "/help":
          createSystemMessage(SLASH_HELP_MARKDOWN);
          return true;

        case "/temporary":
        case "/temp": {
          const newSessionId = crypto.randomUUID();
          const tempSession: db.ChatSession = {
            id: newSessionId,
            title: "Temporary Chat",
            messages: [],
            params: { ...params },
            updatedAt: Date.now(),
            isTemporary: true,
          };
          setSessions((prev) => [tempSession, ...prev]);
          setCurrentSessionId(newSessionId);
          activeSessionIdRef.current = newSessionId;
          setMessages([]);
          setInput("");
          setAttachedFiles([]);
          toast.success("Started an unsaved Temporary Chat session.");
          return true;
        }

        case "/browse": {
          unlockLab();
          openRightPanel("lab", "browser");
          if (rawArgs) {
            scheduleDeferredAction(() => {
              window.dispatchEvent(
                new CustomEvent("workspace-navigate-browser", {
                  detail: { query: rawArgs },
                })
              );
            }, 100);
            toast.success(`Opening Web Reader with query: "${rawArgs}"`);
          } else {
            toast.success("Switched to Unified Web Reader Panel.");
          }
          setInput("");
          setAttachedFiles([]);
          return true;
        }

        case "/artifacts":
        case "/artifact":
        case "/canvas":
        case "/doc":
        case "/latex": {
          unlockArtifacts();
          openRightPanel("doc");
          setInput("");
          setAttachedFiles([]);
          toast.success("Opened Artifacts, Canvas & LaTeX workstation.");
          return true;
        }

        case "/lab":
        case "/sandbox":
        case "/terminal":
        case "/wasmsh":
        case "/files": {
          unlockLab();
          openRightPanel("lab", "sandbox");
          setInput("");
          setAttachedFiles([]);
          toast.success("Opened Sandbox Terminal & Workspace Lab.");
          return true;
        }

        case "/draft":
        case "/summarize":
          unlockArtifacts();
          handleGenerateDraft(true);
          setInput("");
          setAttachedFiles([]);
          return true;

        case "/btw": {
          const parentSession = sessions.find((s) => s.id === currentSessionId);
          const parentTitle = parentSession?.title || "Active Discussion";
          const newSessionId = crypto.randomUUID();
          const copiedMessages = [...messages].map((msg) => ({ ...msg }));

          const branchedSession: db.ChatSession = {
            id: newSessionId,
            title: `BTW Branch: ${parentTitle.replace(" 👻", "").replace(" 🌿", "")}`,
            messages: copiedMessages,
            params: { ...params },
            updatedAt: Date.now(),
            isTemporary: true,
            forkOrigin: parentSession
              ? {
                  parentId: parentSession.id,
                  parentTitle: parentSession.title,
                  turnIndex: messages.length,
                }
              : undefined,
          };

          if (rawArgs) {
            const userMessage: Message = {
              id: crypto.randomUUID(),
              role: "user",
              content: rawArgs,
              timestamp: Date.now(),
            };
            branchedSession.messages.push(userMessage);
            setSessions((prev) => [branchedSession, ...prev]);
            setCurrentSessionId(newSessionId);
            activeSessionIdRef.current = newSessionId;
            setMessages(branchedSession.messages);
            setInput("");
            setAttachedFiles([]);
            toast.success("Spawned a temporary contextual branch.");
            generateResponse(branchedSession.messages);
          } else {
            const systemMsg: Message = {
              id: crypto.randomUUID(),
              role: "model",
              content: `**Contextual Branch Created**\n\nThis is a temporary, unsaved branch of "${parentTitle}". Ask quick side questions here without altering your main chat history.`,
              timestamp: Date.now(),
            };
            branchedSession.messages.push(systemMsg);
            setSessions((prev) => [branchedSession, ...prev]);
            setCurrentSessionId(newSessionId);
            activeSessionIdRef.current = newSessionId;
            setMessages(branchedSession.messages);
            setInput("");
            setAttachedFiles([]);
            toast.success("Spawned an empty contextual branch.");
          }
          return true;
        }

        case "/math":
          setMathComposerOpen(true);
          setInput("");
          toast.success("Opened Equation Editor.");
          return true;

        case "/map":
          setIsSemanticMapOpen(true);
          setIsKnowledgeHubOpen(false);
          setOpenCommand(false);
          setInput("");
          setAttachedFiles([]);
          toast.success("Opened Semantic Workspace Map.");
          return true;

        case "/knowledge":
          setIsKnowledgeHubOpen(true);
          setIsSemanticMapOpen(false);
          setOpenCommand(false);
          setInput("");
          setAttachedFiles([]);
          toast.success("Opened Knowledge Hub Workspace.");
          return true;

        case "/benchmark":
          if (isBenchmarking) {
            exitBenchmarkMode();
          } else {
            enterBenchmarkMode();
          }
          setInput("");
          setAttachedFiles([]);
          toast.success("Toggled Benchmarking Lab.");
          return true;

        case "/clear":
        case "/new":
        case "/reset":
          createNewSession();
          setInput("");
          setAttachedFiles([]);
          toast.success("Started a new chat.");
          return true;

        case "/title":
        case "/retitle": {
          const resolvedMode = resolveTitleSubcommandMode(
            args[0],
            appSettings.chatTitlingMode || "script"
          );
          if (resolvedMode === "settings") {
            setIsSettingsOpen(true);
            scheduleDeferredAction(() => {
              document
                .getElementById("settings-sec-titling")
                ?.scrollIntoView({ behavior: "smooth" });
            }, 200);
          } else if (currentSessionId) {
            retitleSession(currentSessionId, resolvedMode);
          }
          setInput("");
          setAttachedFiles([]);
          return true;
        }

        case "/settings":
          setIsSettingsOpen(true);
          setInput("");
          setAttachedFiles([]);
          return true;

        case "/tree":
        case "/branch":
        case "/branches":
          setIsBranchTreeOpen(true);
          setInput("");
          setAttachedFiles([]);
          toast.success("Opened Conversation Branching Tree.");
          return true;

        case "/interfaces":
        case "/uis":
        case "/opensource":
          setIsOpenSourceInterfacesOpen(true);
          setInput("");
          setAttachedFiles([]);
          toast.success("Opened Open Source LLM Interfaces directory.");
          return true;

        case "/loop":
        case "/selfheal":
        case "/heal": {
          const nextLoop = !appSettings.autonomousSelfHealMode;
          if (nextLoop) {
            unlockLab();
          }
          setAppSettings((prev) => {
            const updated = { ...prev, autonomousSelfHealMode: nextLoop };
            try {
              localStorage.setItem("uaw-settings", JSON.stringify(updated));
            } catch {}
            return updated;
          });
          toast.success(
            nextLoop
              ? "Autonomous Self-Healing Loop: ACTIVATED (Auto-recovering failed tools up to 3 iterations)"
              : "Autonomous Self-Healing Loop: DEACTIVATED"
          );
          setInput("");
          setAttachedFiles([]);
          return true;
        }

        case "/diff":
        case "/patch":
        case "/review": {
          const targetCode = extractLatestCodeBlock(messages);
          setDiffReviewState({
            isOpen: true,
            oldCode: draftContent || "// Empty active draft document\n",
            newCode:
              targetCode || draftContent || "// Propose changes or paste code to review diff\n",
            title: targetCode ? "Review Proposed Code Changes" : "Draft Document Diff Review",
          });
          setInput("");
          setAttachedFiles([]);
          toast.success("Opened Diff & Patch Review.");
          return true;
        }

        case "/trace":
        case "/waterfall": {
          const traceMatch = findLatestTraceMessage(messages);
          if (traceMatch) {
            setSelectedTraceMessage(traceMatch.message);
            setSelectedTraceTurn(traceMatch.turnIndex);
            toast.success(`Opened Execution Waterfall Trace (Turn ${traceMatch.turnIndex + 1}).`);
          } else {
            toast.info(
              "No agent execution traces recorded in active session yet. Run a prompt or tool first."
            );
          }
          setInput("");
          setAttachedFiles([]);
          return true;
        }

        case "/git":
        case "/vcs":
          unlockArtifacts();
          openRightPanel("doc");
          scheduleDeferredAction(() => {
            window.dispatchEvent(new CustomEvent("workspace-open-git"));
          }, 150);
          setInput("");
          setAttachedFiles([]);
          toast.success("Opened Document Workstation & In-Browser Git VCS.");
          return true;

        case "/compact":
        case "/condense":
        case "/distill":
          handleCompactContext();
          setInput("");
          setAttachedFiles([]);
          return true;

        case "/project":
        case "/projects": {
          const targetName = rawArgs.toLowerCase();
          if (!targetName) {
            if (projects.length === 0) {
              openCreateProjectModal();
              toast.info("No projects created yet — create your first project.");
            } else {
              const listText = projects
                .map(
                  (p) =>
                    `• **${p.name}**${p.id === activeProjectId ? " *(Active Scope)*" : ""}${
                      p.description ? ` - ${p.description}` : ""
                    }`
                )
                .join("\n");
              createSystemMessage(
                `### Workspace Projects (${projects.length})\n\n${listText}\n\n*Usage:*\n- \`/project <name>\`: Switch active project scope\n- \`/project all\`: Reset to global workspace scope\n- \`/project export [name]\`: Export project as \`.uaw-project.json\` bundle\n- \`/project import\`: Import portable project bundle\n- \`/project new\`: Open project creation modal`
              );
            }
            setInput("");
            setAttachedFiles([]);
            return true;
          }

          if (["all", "none", "global", "reset"].includes(targetName)) {
            setActiveProjectId(null);
            setInput("");
            setAttachedFiles([]);
            toast.success("Switched to Global Workspace Scope (All Projects).");
            return true;
          }

          if (targetName === "import") {
            setInput("");
            setAttachedFiles([]);
            projectImportInputRef.current?.click();
            return true;
          }

          if (targetName === "new" || targetName === "create") {
            setInput("");
            setAttachedFiles([]);
            openCreateProjectModal();
            return true;
          }

          if (targetName === "export" || targetName.startsWith("export ")) {
            setInput("");
            setAttachedFiles([]);
            const exportQuery = targetName.replace(/^export\s*/, "").trim();
            const found = exportQuery ? findMatchingProject(projects, exportQuery) : undefined;
            const exportTargetId = found ? found.id : activeProjectId;
            if (!exportTargetId) {
              toast.error(
                "No active project to export. Specify a project name: /project export <name>"
              );
            } else {
              handleExportProject(exportTargetId);
            }
            return true;
          }

          const matchedProj = findMatchingProject(projects, targetName);
          if (matchedProj) {
            setActiveProjectId(matchedProj.id);
            setInput("");
            setAttachedFiles([]);
            toast.success(`Switched active workspace to project "${matchedProj.name}".`);
          } else {
            toast.error(`No project matching "${targetName}" found. Type /projects to view all.`);
          }
          return true;
        }

        default:
          createSystemMessage(
            `Unrecognized command: **${command}**. Type **/help** to see the list of all available commands.`
          );
          return true;
      }
    },
    [
      messages,
      setMessages,
      saveCurrentSession,
      setInput,
      setAttachedFiles,
      params,
      setSessions,
      setCurrentSessionId,
      activeSessionIdRef,
      openRightPanel,
      enterBenchmarkMode,
      exitBenchmarkMode,
      unlockArtifacts,
      unlockLab,
      isBenchmarking,
      handleGenerateDraft,
      sessions,
      currentSessionId,
      generateResponse,
      setMathComposerOpen,
      setIsSemanticMapOpen,
      setIsKnowledgeHubOpen,
      setOpenCommand,
      appSettings.autonomousSelfHealMode,
      appSettings.chatTitlingMode,
      setAppSettings,
      setIsSettingsOpen,
      retitleSession,
      createNewSession,
      setIsBranchTreeOpen,
      setIsOpenSourceInterfacesOpen,
      setDiffReviewState,
      draftContent,
      setSelectedTraceMessage,
      setSelectedTraceTurn,
      handleCompactContext,
      projects,
      activeProjectId,
      setActiveProjectId,
      projectImportInputRef,
      openCreateProjectModal,
      handleExportProject,
      scheduleDeferredAction,
    ]
  );

  const selectSlashCommand = useCallback(
    (cmd: string) => {
      const customCmd = customSlashCommands.find((c) => c.command === cmd);
      if (customCmd) {
        const prefix = stripTrailingSlashToken(input);
        const nextVal = `${prefix}${customCmd.promptText || ""}`;
        setInput(nextVal);
        setSlashMenuIndex(0);
        scheduleDeferredAction(() => {
          if (textareaRef.current) {
            textareaRef.current.focus();
            textareaRef.current.setSelectionRange(nextVal.length, nextVal.length);
          }
        }, 80);
        return;
      }

      if (cmd === "/math") {
        setInput((prev) => stripTrailingSlashToken(prev));
        setMathComposerOpen(true);
        setSlashMenuIndex(0);
        return;
      }

      if (cmd === "/btw" || cmd === "/title") {
        setInput(`${cmd} `);
        setSlashMenuIndex(0);
        scheduleDeferredAction(() => {
          textareaRef.current?.focus();
        }, 50);
        return;
      }

      if (cmd === "/browse") {
        setInput("/browse ");
        unlockLab();
        openRightPanel("lab", "browser");
        setSlashMenuIndex(0);
        scheduleDeferredAction(() => {
          textareaRef.current?.focus();
        }, 50);
        return;
      }

      setSlashMenuIndex(0);
      handleSlashCommand(cmd);
    },
    [
      customSlashCommands,
      input,
      setInput,
      setSlashMenuIndex,
      textareaRef,
      setMathComposerOpen,
      openRightPanel,
      unlockLab,
      handleSlashCommand,
      scheduleDeferredAction,
    ]
  );

  return {
    allSlashCommands,
    filteredCommands,
    handleSlashCommand,
    selectSlashCommand,
  };
}
