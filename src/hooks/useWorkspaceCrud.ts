/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useCallback } from "react";
import { toast } from "sonner";
import * as db from "../lib/db";
import { streamChat, type Message, type GenerationParams } from "../services/geminiService";
import { getModelDisplayName } from "../constants/models";
import { TAG_PRESETS } from "../constants/presets";
import { normalizeGenerationParams, type AppSettings } from "../constants/settings";
import {
  generateTitleWithFormat,
  generateScriptTitle,
  applyCasing,
  type ChatTitlingMode,
} from "../lib/chatTitle";
import {
  CUSTOM_SLASH_COMMANDS_STORAGE_KEY,
  loadCustomSlashCommands,
  removeCustomSlashCommandEntry,
  upsertCustomSlashCommand,
  type CustomSlashCommand,
} from "../lib/slashCommands";
import {
  buildFolderBackupPayload,
  buildSessionsZipBlob,
  createTimestampedSlug,
  getNestedFolderIds,
  parseAndValidateProjectBundle,
  parseKnowledgeImportPayload,
  sanitizeFileSlug,
  serializeProjectBundle,
  triggerBlobDownload,
} from "../lib/workspaceArchive";
import { exportAllGitRepos } from "../lib/gitEngine";
import { getWasmShell } from "../lib/webcontainer";

export interface UseWorkspaceCrudParams {
  sessions: db.ChatSession[];
  setSessions: React.Dispatch<React.SetStateAction<db.ChatSession[]>>;
  folders: db.Folder[];
  setFolders: React.Dispatch<React.SetStateAction<db.Folder[]>>;
  projects: db.Project[];
  setProjects: React.Dispatch<React.SetStateAction<db.Project[]>>;
  knowledge: db.KnowledgeItem[];
  setKnowledge: React.Dispatch<React.SetStateAction<db.KnowledgeItem[]>>;
  currentSessionId: string | null;
  setCurrentSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  activeSessionIdRef: React.MutableRefObject<string | null>;
  activeProjectId: string | null;
  setActiveProjectId: React.Dispatch<React.SetStateAction<string | null>>;
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  params: GenerationParams;
  setParams: React.Dispatch<React.SetStateAction<GenerationParams>>;
  appSettings: AppSettings;
  showArchived: boolean;
  setIsBenchmarking: React.Dispatch<React.SetStateAction<boolean>>;
  loadSession: (session: db.ChatSession) => void;
  createNewSession: () => void;
  broadcastSyncSignal: (store: "sessions" | "projects" | "folders" | "knowledge" | "profiles", id?: string) => void;
  editingProject: db.Project | null;
  setEditingProject: React.Dispatch<React.SetStateAction<db.Project | null>>;
  projectName: string;
  setProjectName: React.Dispatch<React.SetStateAction<string>>;
  projectDescription: string;
  setProjectDescription: React.Dispatch<React.SetStateAction<string>>;
  projectColor: string;
  setProjectColor: React.Dispatch<React.SetStateAction<string>>;
  projectSystemPrompt: string;
  setProjectSystemPrompt: React.Dispatch<React.SetStateAction<string>>;
  setIsProjectDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  selectedKnowledgeId: string | null;
  setSelectedKnowledgeId: React.Dispatch<React.SetStateAction<string | null>>;
  khSubject: string;
  khDescription: string;
  khContent: string;
  khTags: string;
  selectedSessionIds: string[];
  setSelectedSessionIds: React.Dispatch<React.SetStateAction<string[]>>;
  setIsBulkSelectMode: React.Dispatch<React.SetStateAction<boolean>>;
  setSessionRenameId: React.Dispatch<React.SetStateAction<string | null>>;
  setFolderRenameId: React.Dispatch<React.SetStateAction<string | null>>;
}

export function useWorkspaceCrud({
  sessions,
  setSessions,
  folders,
  setFolders,
  projects,
  setProjects,
  knowledge,
  setKnowledge,
  currentSessionId,
  setCurrentSessionId,
  activeSessionIdRef,
  activeProjectId,
  setActiveProjectId,
  messages,
  setMessages,
  params,
  setParams,
  appSettings,
  showArchived,
  setIsBenchmarking,
  loadSession,
  createNewSession,
  broadcastSyncSignal,
  editingProject,
  setEditingProject,
  projectName,
  setProjectName,
  projectDescription,
  setProjectDescription,
  projectColor,
  setProjectColor,
  projectSystemPrompt,
  setProjectSystemPrompt,
  setIsProjectDialogOpen,
  selectedKnowledgeId,
  setSelectedKnowledgeId,
  khSubject,
  khDescription,
  khContent,
  khTags,
  selectedSessionIds,
  setSelectedSessionIds,
  setIsBulkSelectMode,
  setSessionRenameId,
  setFolderRenameId,
}: UseWorkspaceCrudParams) {
  const [customSlashCommands, setCustomSlashCommands] = useState<CustomSlashCommand[]>(loadCustomSlashCommands);

  const addCustomSlashCommand = useCallback(
    (cmd: string, label: string, desc: string, prompt: string) => {
      setCustomSlashCommands((prev) => {
        const res = upsertCustomSlashCommand(prev, {
          command: cmd,
          label,
          description: desc,
          promptText: prompt,
        });
        if (!res) return prev;
        try {
          localStorage.setItem(CUSTOM_SLASH_COMMANDS_STORAGE_KEY, JSON.stringify(res.next));
        } catch {}
        toast.success(`Custom command ${res.added.command} added!`);
        return res.next;
      });
    },
    []
  );

  const removeCustomSlashCommand = useCallback((cmd: string) => {
    setCustomSlashCommands((prev) => {
      const updated = removeCustomSlashCommandEntry(prev, cmd);
      try {
        localStorage.setItem(CUSTOM_SLASH_COMMANDS_STORAGE_KEY, JSON.stringify(updated));
      } catch {}
      toast.success(`Custom command ${cmd} removed!`);
      return updated;
    });
  }, []);

  const branchFromBenchmark = useCallback(
    async (modelId: string, resultOutput: string) => {
      const newSessionId = crypto.randomUUID();
      setCurrentSessionId(newSessionId);
      activeSessionIdRef.current = newSessionId;

      const clonedMessages = messages.filter(
        (m) => !(m.role === "model" && m.content.includes("Benchmarking complete"))
      );
      clonedMessages.push({
        id: crypto.randomUUID(),
        role: "model",
        content: resultOutput,
        timestamp: Date.now(),
      });

      setMessages(clonedMessages);
      setIsBenchmarking(false);

      const newParams = { ...params, model: modelId };
      setParams(newParams);

      const sessionToSave: db.ChatSession = {
        id: newSessionId,
        title: (clonedMessages[0]?.content || "Branched Session").substring(0, 30),
        messages: clonedMessages,
        params: newParams,
        updatedAt: Date.now(),
        isBenchmarkRun: false,
      };

      setSessions((prev) => [sessionToSave, ...prev]);
      await db.saveSession(sessionToSave);
    },
    [activeSessionIdRef, messages, params, setCurrentSessionId, setIsBenchmarking, setMessages, setParams, setSessions]
  );

  const branchAllFromBenchmark = useCallback(
    async (session: db.ChatSession) => {
      const newSessionId = crypto.randomUUID();

      let combinedOutput = "Please compare these different model outputs for the previous prompt:\n\n";
      if (session.benchmarkResults && session.benchmarkCompetitors) {
        session.benchmarkCompetitors.forEach((comp) => {
          const modelName = getModelDisplayName(comp.params.model);
          combinedOutput += `### ${modelName} (${comp.params.thinking !== "none" ? "Think: " + comp.params.thinking : "Standard"}) output:\n`;
          combinedOutput += `${session.benchmarkResults![comp.id]?.content || "No output"}\n\n`;
        });
      }

      const clonedMessages = session.messages.filter(
        (m) => !(m.role === "model" && m.content.includes("Benchmarking complete"))
      );
      clonedMessages.push({
        id: crypto.randomUUID(),
        role: "user",
        content: combinedOutput,
        timestamp: Date.now(),
      });

      const sessionToSave: db.ChatSession = {
        id: newSessionId,
        title: `${session.title.replace(" (Combined)", "")} (Combined)`,
        messages: clonedMessages,
        params: normalizeGenerationParams(session.params),
        updatedAt: Date.now(),
        isBenchmarkRun: false,
      };

      setSessions((prev) => [sessionToSave, ...prev]);
      await db.saveSession(sessionToSave);
      loadSession(sessionToSave);
    },
    [loadSession, setSessions]
  );

  const generateChatTitle = useCallback(
    async (sessionId: string, initialMessage: string, forcedMode?: ChatTitlingMode) => {
      const mode = forcedMode || appSettings.chatTitlingMode || "script";

      if (
        mode === "script" ||
        mode === "date_script" ||
        mode === "date_prompt" ||
        mode === "prompt_start" ||
        mode === "date_time_script" ||
        mode === "date_time_prompt"
      ) {
        const formatted = generateTitleWithFormat(initialMessage, mode, {
          dateFormat: appSettings.chatTitlingDateFormat,
          separator: appSettings.chatTitlingDateSeparator,
          maxWords: appSettings.chatTitlingMaxWords,
          maxChars: appSettings.chatTitlingMaxChars,
          includeTime: appSettings.chatTitlingIncludeTime,
          casing: appSettings.chatTitlingCasing,
          dateOrder: appSettings.chatTitlingDateOrder,
        });
        if (formatted) {
          setSessions((prev) => {
            const updated = [...prev];
            const index = updated.findIndex((s) => s.id === sessionId);
            if (index !== -1) {
              updated[index] = { ...updated[index], title: formatted, updatedAt: Date.now() };
              db.saveSession(updated[index]);
            }
            return updated;
          });
        }
        return;
      }

      try {
        const promptTemplate =
          appSettings.chatTitlingLlmPromptTemplate ||
          'Summarize the intent of the following text in a concise title of 2 to 4 words. The text is:\n"{{prompt}}"';
        const promptPayload = promptTemplate.replace("{{prompt}}", initialMessage.slice(0, 1000));

        const stream = streamChat(
          [
            {
              id: crypto.randomUUID(),
              role: "user",
              content: promptPayload,
              timestamp: Date.now(),
            },
          ],
          {
            model: "gemini-flash-latest",
            thinking: "none",
            systemInstruction:
              "You are a title generator. Respond ONLY with the requested title in Title Case. No quotes, no markdown, no conversational filler, no extra punctuation.",
            temperature: 0.1,
            topP: 0.95,
            topK: 64,
            maxOutputTokens: 25,
            stopSequences: ["\n"],
            frequencyPenalty: 0,
            presencePenalty: 0,
            googleSearch: false,
            toolsJson: "",
          }
        );
        let generatedTitle = "";
        for await (const chunk of stream) {
          generatedTitle += chunk.text;
        }

        let finalTitle = generatedTitle
          .trim()
          .replace(/^["'“”‘']|["'“”‘']$/g, "")
          .replace(/^[#\-*\s•]+/, "")
          .replace(/\.$/, "")
          .trim();

        if (!finalTitle && initialMessage) {
          finalTitle = generateScriptTitle(initialMessage, {
            maxWords: appSettings.chatTitlingMaxWords,
            maxChars: appSettings.chatTitlingMaxChars,
          });
        }

        if (mode === "date_llm") {
          finalTitle = generateTitleWithFormat(initialMessage, "date_llm", {
            dateFormat: appSettings.chatTitlingDateFormat,
            separator: appSettings.chatTitlingDateSeparator,
            maxWords: appSettings.chatTitlingMaxWords,
            maxChars: appSettings.chatTitlingMaxChars,
            includeTime: appSettings.chatTitlingIncludeTime,
            casing: appSettings.chatTitlingCasing,
            dateOrder: appSettings.chatTitlingDateOrder,
            llmTitle: finalTitle,
          });
        } else {
          finalTitle = applyCasing(finalTitle, appSettings.chatTitlingCasing);
        }

        if (finalTitle) {
          setSessions((prev) => {
            const updated = [...prev];
            const index = updated.findIndex((s) => s.id === sessionId);
            if (index !== -1) {
              updated[index] = { ...updated[index], title: finalTitle, updatedAt: Date.now() };
              db.saveSession(updated[index]);
            }
            return updated;
          });
        }
      } catch (e) {
        console.error("Failed to generate chat title with LLM payload", e);
        const fallbackTitle = generateTitleWithFormat(
          initialMessage,
          mode === "date_llm" ? "date_script" : "script",
          {
            dateFormat: appSettings.chatTitlingDateFormat,
            separator: appSettings.chatTitlingDateSeparator,
            maxWords: appSettings.chatTitlingMaxWords,
            maxChars: appSettings.chatTitlingMaxChars,
            includeTime: appSettings.chatTitlingIncludeTime,
            casing: appSettings.chatTitlingCasing,
            dateOrder: appSettings.chatTitlingDateOrder,
          }
        );
        if (fallbackTitle) {
          setSessions((prev) => {
            const updated = [...prev];
            const index = updated.findIndex((s) => s.id === sessionId);
            if (index !== -1) {
              updated[index] = { ...updated[index], title: fallbackTitle, updatedAt: Date.now() };
              db.saveSession(updated[index]);
            }
            return updated;
          });
        }
      }
    },
    [appSettings, setSessions]
  );

  const retitleSession = useCallback(
    async (sessionId: string, mode: ChatTitlingMode) => {
      const session = sessions.find((s) => s.id === sessionId);
      if (!session || !session.messages || session.messages.length === 0) {
        toast.error("No messages in chat to generate title from.");
        return;
      }
      const firstUserMsg = session.messages.find((m) => m.role === "user") || session.messages[0];
      if (!firstUserMsg || !firstUserMsg.content) {
        toast.error("No prompt text found in this session.");
        return;
      }

      if (
        mode === "script" ||
        mode === "date_script" ||
        mode === "date_prompt" ||
        mode === "prompt_start" ||
        mode === "date_time_script" ||
        mode === "date_time_prompt"
      ) {
        const newTitle = generateTitleWithFormat(firstUserMsg.content, mode, {
          dateFormat: appSettings.chatTitlingDateFormat,
          separator: appSettings.chatTitlingDateSeparator,
          maxWords: appSettings.chatTitlingMaxWords,
          maxChars: appSettings.chatTitlingMaxChars,
          includeTime: appSettings.chatTitlingIncludeTime,
          casing: appSettings.chatTitlingCasing,
          dateOrder: appSettings.chatTitlingDateOrder,
          timestamp: session.updatedAt || Date.now(),
        });
        if (newTitle) {
          setSessions((prev) => {
            const updated = [...prev];
            const idx = updated.findIndex((s) => s.id === sessionId);
            if (idx !== -1) {
              updated[idx] = { ...updated[idx], title: newTitle, updatedAt: Date.now() };
              db.saveSession(updated[idx]);
            }
            return updated;
          });
          toast.success(`Title updated: "${newTitle}"`);
        }
      } else {
        toast.info("Generating AI title via Gemini LLM payload...");
        await generateChatTitle(sessionId, firstUserMsg.content, mode);
        toast.success("AI Title updated!");
      }
    },
    [appSettings, generateChatTitle, sessions, setSessions]
  );

  const deleteSession = useCallback(
    async (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      setSessions((prev) => prev.filter((s) => s.id !== id));
      await db.deleteSession(id);
      if (currentSessionId === id) {
        createNewSession();
      }
    },
    [createNewSession, currentSessionId, setSessions]
  );

  const toggleArchiveSession = useCallback(
    async (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      const target = sessions.find((s) => s.id === id);
      if (!target) return;
      const updatedSession: db.ChatSession = {
        ...target,
        isArchived: !target.isArchived,
        updatedAt: Date.now(),
      };
      setSessions((prev) =>
        prev.map((s) => (s.id === id ? updatedSession : s))
      );
      await db.saveSession(updatedSession);
      toast.success(
        updatedSession.isArchived
          ? "Session moved to archive"
          : "Session restored from archive"
      );
      if (currentSessionId === id && updatedSession.isArchived && !showArchived) {
        createNewSession();
      }
    },
    [createNewSession, currentSessionId, sessions, setSessions, showArchived]
  );

  const togglePinSession = useCallback(
    async (id: string, e?: React.MouseEvent) => {
      e?.stopPropagation();
      const target = sessions.find((s) => s.id === id);
      if (!target) return;
      const updatedSession: db.ChatSession = {
        ...target,
        isPinned: !target.isPinned,
        updatedAt: Date.now(),
      };
      setSessions((prev) =>
        prev.map((s) => (s.id === id ? updatedSession : s))
      );
      await db.saveSession(updatedSession);
      toast.success(
        updatedSession.isPinned ? "Chat pinned to top!" : "Chat unpinned!"
      );
    },
    [sessions, setSessions]
  );

  const mergeSessionToParent = useCallback(
    async (sessionId: string) => {
      const fork = sessions.find((s) => s.id === sessionId);
      if (!fork || !fork.forkOrigin) return;

      const parentId = fork.forkOrigin.parentId;
      const parentSession = sessions.find((s) => s.id === parentId);
      if (!parentSession) {
        toast.error("Parent chat could not be found.");
        return;
      }

      const forkTurnIndex = fork.forkOrigin.turnIndex;
      const newMessages = fork.messages.slice(forkTurnIndex + 1);
      if (newMessages.length === 0) {
        toast.error("No new messages in this fork to merge.");
        return;
      }

      const updatedParent: db.ChatSession = {
        ...parentSession,
        messages: [...parentSession.messages, ...newMessages],
        updatedAt: Date.now(),
      };

      setSessions((prev) => prev.map((s) => (s.id === parentId ? updatedParent : s)));
      await db.saveSession(updatedParent);

      toast.success(`Successfully merged ${newMessages.length} message(s) back into "${parentSession.title}"!`);
      loadSession(updatedParent);
    },
    [loadSession, sessions, setSessions]
  );

  const toggleSessionTag = useCallback(
    async (sessionId: string, tagId: string) => {
      const sessionToUpdate = sessions.find((s) => s.id === sessionId);
      if (!sessionToUpdate) return;
      const currentTags = sessionToUpdate.tags || [];
      const hasTag = currentTags.includes(tagId);
      const newTags = hasTag ? currentTags.filter((t) => t !== tagId) : [...currentTags, tagId];

      const updated = { ...sessionToUpdate, tags: newTags, updatedAt: Date.now() };
      await db.saveSession(updated);
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? updated : s)));
      const preset = TAG_PRESETS.find((p) => p.id === tagId);
      toast.success(hasTag ? `Removed tag #${preset?.label || tagId}` : `Tagged with #${preset?.label || tagId}`);
    },
    [sessions, setSessions]
  );

  const openCreateProjectModal = useCallback(() => {
    setEditingProject(null);
    setProjectName("");
    setProjectDescription("");
    setProjectColor("#8b5cf6");
    setProjectSystemPrompt("");
    setIsProjectDialogOpen(true);
  }, [setEditingProject, setIsProjectDialogOpen, setProjectColor, setProjectDescription, setProjectName, setProjectSystemPrompt]);

  const openEditProjectModal = useCallback(
    (proj: db.Project) => {
      setEditingProject(proj);
      setProjectName(proj.name);
      setProjectDescription(proj.description || "");
      setProjectColor(proj.color || "#8b5cf6");
      setProjectSystemPrompt(proj.systemPrompt || "");
      setIsProjectDialogOpen(true);
    },
    [setEditingProject, setIsProjectDialogOpen, setProjectColor, setProjectDescription, setProjectName, setProjectSystemPrompt]
  );

  const handleSaveProject = useCallback(async () => {
    const cleanName = projectName.trim();
    if (!cleanName) {
      toast.error("Project name cannot be empty");
      return;
    }

    if (editingProject) {
      const updated: db.Project = {
        ...editingProject,
        name: cleanName,
        description: projectDescription.trim() || undefined,
        color: projectColor,
        systemPrompt: projectSystemPrompt.trim() || undefined,
        updatedAt: Date.now(),
      };
      await db.saveProject(updated);
      broadcastSyncSignal("projects", updated.id);
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      toast.success(`Project "${cleanName}" updated`);
    } else {
      const newProj: db.Project = {
        id: crypto.randomUUID(),
        name: cleanName,
        description: projectDescription.trim() || undefined,
        color: projectColor,
        systemPrompt: projectSystemPrompt.trim() || undefined,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await db.saveProject(newProj);
      broadcastSyncSignal("projects", newProj.id);
      setProjects((prev) => [newProj, ...prev]);
      setActiveProjectId(newProj.id);
      toast.success(`Project "${cleanName}" created and activated`);
    }
    setIsProjectDialogOpen(false);
  }, [
    broadcastSyncSignal,
    editingProject,
    projectColor,
    projectDescription,
    projectName,
    projectSystemPrompt,
    setActiveProjectId,
    setIsProjectDialogOpen,
    setProjects,
  ]);

  const handleDeleteProject = useCallback(
    async (id: string) => {
      const proj = projects.find((p) => p.id === id);
      await db.deleteProject(id);
      broadcastSyncSignal("projects", id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (activeProjectId === id) {
        setActiveProjectId(null);
      }
      toast.success(`Project "${proj?.name || "Project"}" deleted`);
    },
    [activeProjectId, broadcastSyncSignal, projects, setActiveProjectId, setProjects]
  );

  const handleExportProject = useCallback(
    (projectId: string) => {
      const proj = projects.find((p) => p.id === projectId);
      if (!proj) {
        toast.error("Project not found");
        return;
      }
      const payload = serializeProjectBundle(proj, sessions, knowledge);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const safeName = sanitizeFileSlug(proj.name, "project").toLowerCase();
      triggerBlobDownload(blob, `${safeName}.uaw-project.json`);
      toast.success(`Exported project "${proj.name}" (${payload.sessions.length} sessions, ${payload.knowledge.length} knowledge items)`);
    },
    [knowledge, projects, sessions]
  );

  const handleImportProject = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const data = parseAndValidateProjectBundle(text);

        const existing = projects.find((p) => p.id === data.project.id);
        const newId = existing ? crypto.randomUUID() : data.project.id;
        const newName = existing ? `${data.project.name} (Imported)` : data.project.name;

        const importedProject: db.Project = {
          ...data.project,
          id: newId,
          name: newName,
          createdAt: data.project.createdAt || Date.now(),
          updatedAt: Date.now(),
        };
        await db.saveProject(importedProject);

        const validFolderIds = new Set(folders.map((f) => f.id));
        let sessionCount = 0;
        for (const s of data.sessions) {
          const safeFolderId =
            typeof s.folderId === "string" && validFolderIds.has(s.folderId)
              ? s.folderId
              : undefined;
          await db.saveSession({
            ...s,
            id: crypto.randomUUID(),
            projectId: newId,
            folderId: safeFolderId,
            updatedAt: s.updatedAt || Date.now(),
          });
          sessionCount++;
        }

        let knowledgeCount = 0;
        for (const k of data.knowledge) {
          await db.saveKnowledge({
            ...k,
            id: crypto.randomUUID(),
            createdAt: k.createdAt || Date.now(),
          });
          knowledgeCount++;
        }

        const [allProjects, allSessions, allKnowledge] = await Promise.all([
          db.getProjects(),
          db.getSessions(),
          db.getKnowledge(),
        ]);
        setProjects(allProjects);
        setSessions(allSessions);
        setKnowledge(allKnowledge);

        setActiveProjectId(newId);
        broadcastSyncSignal("projects", newId);
        toast.success(`Imported project "${importedProject.name}" with ${sessionCount} chats and ${knowledgeCount} notes.`);
      } catch (err: any) {
        toast.error(`Failed to import project: ${err.message || "Unknown error"}`);
      }
    },
    [broadcastSyncSignal, folders, projects, setActiveProjectId, setKnowledge, setProjects, setSessions]
  );

  const exportKnowledgeBase = useCallback(() => {
    try {
      if (knowledge.length === 0) {
        toast.info("No knowledge items to export.");
        return;
      }
      const blob = new Blob([JSON.stringify(knowledge, null, 2)], { type: "application/json" });
      triggerBlobDownload(blob, `lm_workspace_knowledge_export_${createTimestampedSlug()}.json`);
      toast.success("Knowledge collection exported successfully!");
    } catch {
      toast.error("Failed to export knowledge collection.");
    }
  }, [knowledge]);

  const saveKnowledgeItem = useCallback(async () => {
    if (!khSubject.trim()) {
      toast.error("Trigger Keyword (Subject) is required.");
      return;
    }

    const cleanSubject = khSubject.trim().replace(/^@/, "").replace(/\s+/g, "_");
    const existingIndex = selectedKnowledgeId === "new" ? -1 : knowledge.findIndex((k) => k.id === selectedKnowledgeId);
    const targetId = selectedKnowledgeId === "new" || !selectedKnowledgeId ? crypto.randomUUID() : selectedKnowledgeId;

    const item: db.KnowledgeItem = {
      id: targetId,
      subject: cleanSubject,
      description: khDescription.trim() || "No description provided.",
      content: khContent.trim() || "",
      tags: khTags ? khTags.split(",").map((t) => t.trim()).filter(Boolean) : [],
      createdAt: existingIndex >= 0 ? knowledge[existingIndex].createdAt : Date.now(),
    };

    try {
      await db.saveKnowledge(item);
      const newKnowledge = [...knowledge];
      if (existingIndex >= 0) {
        newKnowledge[existingIndex] = item;
      } else {
        newKnowledge.unshift(item);
      }
      setKnowledge(newKnowledge);
      setSelectedKnowledgeId(item.id);
      toast.success(selectedKnowledgeId === "new" ? "Created new knowledge element!" : "Saved knowledge element!");
    } catch {
      toast.error("Failed to save knowledge element.");
    }
  }, [khContent, khDescription, khSubject, khTags, knowledge, selectedKnowledgeId, setKnowledge, setSelectedKnowledgeId]);

  const handleImportKnowledge = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = async (event) => {
        try {
          const raw = event.target?.result as string;
          const itemsToImport = parseKnowledgeImportPayload(raw);

          if (itemsToImport.length === 0) {
            toast.info("No valid knowledge items found to import.");
            return;
          }

          const currentKnowledge = [...knowledge];
          for (const newItem of itemsToImport) {
            await db.saveKnowledge(newItem);
            const idx = currentKnowledge.findIndex((k) => k.id === newItem.id);
            if (idx >= 0) {
              currentKnowledge[idx] = newItem;
            } else {
              currentKnowledge.unshift(newItem);
            }
          }

          setKnowledge(currentKnowledge);
          toast.success(`Successfully imported ${itemsToImport.length} documents into the Knowledge Hub!`);
        } catch (err: any) {
          console.error(err);
          toast.error(err?.message === "Invalid knowledge export format." ? err.message : "Failed to parse the knowledge JSON file.");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    },
    [knowledge, setKnowledge]
  );

  const forkSession = useCallback(
    async (turnIndex: number) => {
      if (!currentSessionId) return;
      const parentSession = sessions.find((s) => s.id === currentSessionId);
      if (!parentSession) return;

      const newMessages = parentSession.messages.slice(0, turnIndex + 1);
      const newSession: db.ChatSession = {
        id: crypto.randomUUID(),
        title: `Fork of ${parentSession.title}`,
        messages: newMessages,
        params: normalizeGenerationParams(parentSession.params),
        updatedAt: Date.now(),
        forkOrigin: {
          parentId: parentSession.id,
          parentTitle: parentSession.title,
          turnIndex,
        },
      };

      setSessions((prev) => [newSession, ...prev]);
      await db.saveSession(newSession);
      loadSession(newSession);
    },
    [currentSessionId, loadSession, sessions, setSessions]
  );

  const captureKnowledge = useCallback(
    async (turnIndex: number) => {
      const msg = messages[turnIndex];
      if (!msg || msg.role !== "model") return;

      const summaryPrompt = `Summarize the following content into a concise Subject and Description. 
    Format: Subject: [Subject] \\n Description: [Description]
    
    Content: ${msg.content.slice(0, 2000)}`;

      try {
        const stream = streamChat(
          [{ role: "user", content: summaryPrompt, timestamp: Date.now() }],
          {
            ...params,
            model: "gemini-flash-lite-latest",
            maxOutputTokens: 200,
            temperature: 0.3,
          }
        );

        let summary = "";
        for await (const chunk of stream) {
          summary += chunk.text;
        }

        const subjectMatch = summary.match(/Subject:\s*(.*)/i);
        const descMatch = summary.match(/Description:\s*(.*)/is);

        const item: db.KnowledgeItem = {
          id: crypto.randomUUID(),
          subject: subjectMatch ? subjectMatch[1].trim() : "New Knowledge",
          description: descMatch ? descMatch[1].trim() : "No description provided.",
          content: msg.content,
          tags: [],
          createdAt: Date.now(),
        };

        await db.saveKnowledge(item);
        setKnowledge((prev) => [item, ...prev]);
        toast.success("Captured to Knowledge Hub!");
      } catch (error) {
        console.error("Failed to capture knowledge", error);
        toast.error("Failed to capture knowledge");
      }
    },
    [messages, params, setKnowledge]
  );

  const handleImportWebPageContent = useCallback(
    async (title: string, url: string, content: string) => {
      try {
        const cleanedTitle = title.replace(/[^\w\s-]/gi, "").slice(0, 50).trim();
        const host = new URL(url).hostname || "Webpage";
        const subjectName = `scrape-${cleanedTitle.toLowerCase().replace(/\s+/g, "-") || "web"}`;

        const item: db.KnowledgeItem = {
          id: crypto.randomUUID(),
          subject: subjectName,
          description: `Scraped content from ${url} (Title: ${title})`,
          content: `URL: ${url}\nTitle: ${title}\n\n${content}`,
          tags: ["web-scrape", host],
          createdAt: Date.now(),
        };

        await db.saveKnowledge(item);
        setKnowledge((prev) => [item, ...prev]);
        toast.success(`Scraped page saved to Knowledge Hub as @${subjectName}!`);
      } catch (error: any) {
        console.error("Failed to save WebPage content", error);
        toast.error("Failed to save scraped content: " + error.message);
      }
    },
    [setKnowledge]
  );

  const createFolder = useCallback(
    async (name: string, parentId?: string) => {
      const newFolder: db.Folder = {
        id: crypto.randomUUID(),
        name,
        parentId,
        createdAt: Date.now(),
        order: folders.length,
      };
      setFolders((prev) => [...prev, newFolder]);
      await db.saveFolder(newFolder);
    },
    [folders.length, setFolders]
  );

  const downloadFolder = useCallback(
    (folderId: string) => {
      const folder = folders.find((f) => f.id === folderId);
      if (!folder) return;
      const backup = buildFolderBackupPayload(folders, sessions, folderId);
      const data = {
        type: "uaw-folder-backup",
        folder: folder.name,
        sessions: backup.sessions,
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      triggerBlobDownload(blob, `folder_${sanitizeFileSlug(folder.name, "folder")}_backup.json`);
    },
    [folders, sessions]
  );

  const downloadFolderAsZip = useCallback(
    async (folderId?: string) => {
      const timestamp = createTimestampedSlug();
      let workspaceFiles: Record<string, import("../lib/wasmShell").VirtualFsNode> | undefined;
      let gitRepos: import("../lib/gitEngine").GitRepoState[] | undefined;
      if (!folderId) {
        const shell = getWasmShell();
        await shell.ensureHydrated();
        workspaceFiles = shell.exportSnapshot();
        gitRepos = await exportAllGitRepos();
      }
      const backup = buildFolderBackupPayload(folders, sessions, folderId, {
        workspaceFiles,
        gitRepos,
      });
      const folderToExport = folderId ? folders.find((f) => f.id === folderId) : undefined;
      const zipName = folderToExport
        ? `lm_workspace_folder_${sanitizeFileSlug(folderToExport.name, "folder").toLowerCase()}_${timestamp}.zip`
        : `lm_workspace_backup_${timestamp}.zip`;

      const content = await buildSessionsZipBlob({
        sessions: backup.sessions,
        includeMetadata: appSettings.includeExportMetadata !== false,
        jsonBackup: backup,
        workspaceFiles,
        gitRepos,
      });
      triggerBlobDownload(content, zipName);
    },
    [appSettings.includeExportMetadata, folders, sessions]
  );

  const handleBulkExport = useCallback(async () => {
    if (selectedSessionIds.length === 0) return;
    try {
      const exportSessions = sessions.filter((s) => selectedSessionIds.includes(s.id));
      const zipName = `lm_workspace_bulk_export_${createTimestampedSlug()}.zip`;
      const content = await buildSessionsZipBlob({
        sessions: exportSessions,
        includeMetadata: appSettings.includeExportMetadata !== false,
      });
      triggerBlobDownload(content, zipName);

      toast.success(`Successfully exported ${selectedSessionIds.length} sessions to ZIP!`);
      setIsBulkSelectMode(false);
      setSelectedSessionIds([]);
    } catch (err) {
      console.error(err);
      toast.error("Failed to export sessions to ZIP.");
    }
  }, [appSettings.includeExportMetadata, selectedSessionIds, sessions, setIsBulkSelectMode, setSelectedSessionIds]);

  const renameFolder = useCallback(
    async (id: string, newName: string) => {
      if (!newName.trim()) return;
      setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, name: newName.trim() } : f)));
      const folder = folders.find((f) => f.id === id);
      if (folder) {
        await db.saveFolder({ ...folder, name: newName.trim() });
      }
      setFolderRenameId(null);
    },
    [folders, setFolderRenameId, setFolders]
  );

  const renameSession = useCallback(
    async (id: string, newTitle: string) => {
      if (!newTitle.trim()) return;
      setSessions((prev) => {
        const updated = [...prev];
        const index = updated.findIndex((s) => s.id === id);
        if (index !== -1) {
          updated[index] = { ...updated[index], title: newTitle.trim() };
          db.saveSession(updated[index]);
        }
        return updated;
      });
      setSessionRenameId(null);
    },
    [setSessionRenameId, setSessions]
  );

  const deleteFolder = useCallback(
    async (id: string) => {
      const idsToDelete = getNestedFolderIds(folders, id);
      const deletedSet = new Set(idsToDelete);
      setFolders((prev) => prev.filter((f) => !deletedSet.has(f.id)));
      setSessions((prev) =>
        prev.map((s) =>
          s.folderId && deletedSet.has(s.folderId) ? { ...s, folderId: undefined } : s
        )
      );
      for (const dId of idsToDelete) {
        await db.deleteFolder(dId);
      }
    },
    [folders, setFolders, setSessions]
  );

  const moveSessionToFolder = useCallback(
    async (sessionId: string, folderId: string | undefined) => {
      setSessions((prev) => {
        const index = prev.findIndex((s) => s.id === sessionId);
        if (index !== -1) {
          const updated = [...prev];
          updated[index] = { ...updated[index], folderId };
          db.saveSession(updated[index]);
          return updated;
        }
        return prev;
      });
    },
    [setSessions]
  );

  const handleDragStart = useCallback(
    (e: React.DragEvent, id: string, type: "folder" | "session") => {
      e.dataTransfer.setData("application/json", JSON.stringify({ id, type }));
      e.dataTransfer.effectAllowed = "move";
    },
    []
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  }, []);

  const handleDropOnFolder = useCallback(
    async (e: React.DragEvent, targetFolderId: string) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        const dataStr = e.dataTransfer.getData("application/json");
        if (!dataStr) return;
        const data = JSON.parse(dataStr);
        if (!data || typeof data !== "object" || Array.isArray(data) || typeof data.id !== "string") {
          return;
        }
        if (data.type === "session") {
          moveSessionToFolder(data.id, targetFolderId);
        } else if (data.type === "folder" && data.id !== targetFolderId) {
          const descendants = getNestedFolderIds(folders, data.id);
          if (descendants.includes(targetFolderId)) {
            toast.error("Cannot move a folder into its own subfolder");
            return;
          }

          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const y = e.clientY - rect.top;
          if (y < rect.height * 0.25 || y > rect.height * 0.75) {
            const isAfter = y > rect.height * 0.5;
            setFolders((prev) => {
              const targetFolder = prev.find((f) => f.id === targetFolderId);
              if (!targetFolder) return prev;

              const siblings = prev
                .filter((f) => f.parentId === targetFolder.parentId)
                .sort((a, b) => (a.order || 0) - (b.order || 0));
              const targetIndex = siblings.findIndex((f) => f.id === targetFolderId);

              let newOrder = targetFolder.order || 0;
              if (isAfter) {
                const nextSibling = siblings[targetIndex + 1];
                newOrder = nextSibling ? (newOrder + (nextSibling.order || 0)) / 2 : newOrder + 1000;
              } else {
                const prevSibling = siblings[targetIndex - 1];
                newOrder = prevSibling ? (newOrder + (prevSibling.order || 0)) / 2 : newOrder - 1000;
              }

              const updated = prev.map((f) =>
                f.id === data.id ? { ...f, parentId: targetFolder.parentId, order: newOrder } : f
              );
              const folder = updated.find((f) => f.id === data.id);
              if (folder) db.saveFolder(folder);
              return updated;
            });
          } else {
            setFolders((prev) => {
              const updated = prev.map((f) =>
                f.id === data.id ? { ...f, parentId: targetFolderId, order: Date.now() } : f
              );
              const folder = updated.find((f) => f.id === data.id);
              if (folder) db.saveFolder(folder);
              return updated;
            });
          }
        }
      } catch (err) {
        console.error(err);
      }
    },
    [folders, moveSessionToFolder, setFolders]
  );

  const toggleSessionSelection = useCallback(
    (sessionId: string) => {
      setSelectedSessionIds((prev) =>
        prev.includes(sessionId) ? prev.filter((id) => id !== sessionId) : [...prev, sessionId]
      );
    },
    [setSelectedSessionIds]
  );

  return {
    customSlashCommands,
    addCustomSlashCommand,
    removeCustomSlashCommand,
    branchFromBenchmark,
    branchAllFromBenchmark,
    generateChatTitle,
    retitleSession,
    deleteSession,
    toggleArchiveSession,
    togglePinSession,
    mergeSessionToParent,
    toggleSessionTag,
    openCreateProjectModal,
    openEditProjectModal,
    handleSaveProject,
    handleDeleteProject,
    handleExportProject,
    handleImportProject,
    exportKnowledgeBase,
    saveKnowledgeItem,
    handleImportKnowledge,
    forkSession,
    captureKnowledge,
    handleImportWebPageContent,
    createFolder,
    downloadFolder,
    downloadFolderAsZip,
    handleBulkExport,
    renameFolder,
    renameSession,
    deleteFolder,
    moveSessionToFolder,
    handleDragStart,
    handleDragOver,
    handleDropOnFolder,
    toggleSessionSelection,
  };
}
