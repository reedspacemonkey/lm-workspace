import React, { useEffect, useRef, useState, useCallback } from 'react';
import { WebContainer } from '@webcontainer/api';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { Button } from "@/components/ui/button";
import {
  Terminal as TermIcon,
  Play,
  Square,
  RotateCcw,
  Download,
  Copy,
  Plus,
  X,
  Globe,
  ExternalLink,
  ChevronDown,
  Trash2,
  Loader2,
  Check,
  Code2,
  Sparkles,
  Command as CommandIcon,
  FileText,
  Send,
  RefreshCw,
  Folder,
  ArrowUp,
} from 'lucide-react';
import { cn, copyToClipboard } from '../lib/utils';
import { triggerBlobDownload } from '../lib/workspaceArchive';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { toast } from 'sonner';
import {
  getWasmShell,
  getWebContainer,
  isWebContainerSupported,
  listVirtualFiles,
  readVirtualFile,
  writeVirtualFile,
  removeVirtualFile,
} from '../lib/webcontainer';

export interface TerminalTab {
  id: string;
  name: string;
  command: string;
  type: 'shell' | 'node' | 'custom' | 'virtual';
  status: 'idle' | 'running' | 'exited' | 'error';
  exitCode?: number | null;
  createdAt: number;
}

interface ActiveSessionRef {
  terminal: Terminal;
  fitAddon: FitAddon;
  inputWriter: WritableStreamDefaultWriter<string> | null;
  process: any | null;
  logs: string[];
  resizeObserver?: ResizeObserver;
  runVirtualCommand?: (cmd: string) => void;
  interruptVirtual?: () => void;
  clearVirtual?: () => void;
}

const COMMON_PRESET_COMMANDS = [
  { label: 'ls -la', cmd: 'ls -la' },
  { label: 'python3 main.py', cmd: 'python3 main.py' },
  { label: 'cat README.md', cmd: 'cat README.md' },
  { label: 'node index.js', cmd: 'node index.js' },
  { label: 'pip list', cmd: 'pip list' },
  { label: 'clear', cmd: 'clear' },
];

export const WebContainerPanel = ({
  code,
  language,
  onSwitchToPython,
  onSendToChat,
}: {
  code?: string;
  language?: string;
  onSwitchToPython?: () => void;
  onSendToChat?: (text: string) => void;
}) => {
  // Sandbox State
  const [booting, setBooting] = useState(true);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isVirtualMode, setIsVirtualMode] = useState(false);
  const [serverUrl, setServerUrl] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'terminal' | 'browser' | 'files'>('terminal');

  // Virtual Filesystem Explorer State
  const [virtualFiles, setVirtualFiles] = useState<{ name: string; isDirectory: boolean; isFile: boolean }[]>([]);
  const [currentVirtualDir, setCurrentVirtualDir] = useState<string>('.');
  const [selectedVirtualFile, setSelectedVirtualFile] = useState<{ path: string; name: string; content: string } | null>(null);
  const [isLoadingFiles, setIsLoadingFiles] = useState<boolean>(false);
  const [isCreatingVirtualFile, setIsCreatingVirtualFile] = useState<boolean>(false);
  const [newVirtualFileName, setNewVirtualFileName] = useState<string>('');
  const [copiedFile, setCopiedFile] = useState<boolean>(false);

  const loadWorkspaceFiles = useCallback(async (dir: string = currentVirtualDir) => {
    setIsLoadingFiles(true);
    try {
      const entries = await listVirtualFiles(dir);
      entries.sort((a, b) => {
        if (a.isDirectory && !b.isDirectory) return -1;
        if (!a.isDirectory && b.isDirectory) return 1;
        return a.name.localeCompare(b.name);
      });
      setVirtualFiles(entries);
    } catch (err: any) {
      console.warn("Could not list virtual files:", err);
      setVirtualFiles([]);
    } finally {
      setIsLoadingFiles(false);
    }
  }, [currentVirtualDir]);

  useEffect(() => {
    const handleFilesUpdated = () => {
      loadWorkspaceFiles(currentVirtualDir);
    };
    window.addEventListener('workspace-files-updated', handleFilesUpdated);
    return () => window.removeEventListener('workspace-files-updated', handleFilesUpdated);
  }, [loadWorkspaceFiles, currentVirtualDir]);

  const handleOpenEntry = async (entry: { name: string; isDirectory: boolean; isFile: boolean }) => {
    if (entry.isDirectory) {
      const nextDir = currentVirtualDir === '.' ? entry.name : `${currentVirtualDir}/${entry.name}`;
      setCurrentVirtualDir(nextDir);
      setSelectedVirtualFile(null);
      loadWorkspaceFiles(nextDir);
    } else {
      const filePath = currentVirtualDir === '.' ? entry.name : `${currentVirtualDir}/${entry.name}`;
      try {
        const content = await readVirtualFile(filePath);
        setSelectedVirtualFile({ path: filePath, name: entry.name, content });
      } catch (err: any) {
        toast.error(`Failed to read file: ${err.message}`);
      }
    }
  };

  const handleNavigateUp = () => {
    if (currentVirtualDir === '.') return;
    const parts = currentVirtualDir.split('/');
    parts.pop();
    const nextDir = parts.length === 0 ? '.' : parts.join('/');
    setCurrentVirtualDir(nextDir);
    setSelectedVirtualFile(null);
    loadWorkspaceFiles(nextDir);
  };

  const handleDeleteVirtualFile = async (entryName: string, isDir: boolean, e: React.MouseEvent) => {
    e.stopPropagation();
    const targetPath = currentVirtualDir === '.' ? entryName : `${currentVirtualDir}/${entryName}`;
    try {
      const ok = await removeVirtualFile(targetPath);
      if (ok) {
        toast.success(`Deleted ${isDir ? 'directory' : 'file'} "${entryName}".`);
        if (selectedVirtualFile?.path === targetPath) {
          setSelectedVirtualFile(null);
        }
        loadWorkspaceFiles(currentVirtualDir);
      } else {
        toast.error(`Could not delete "${entryName}".`);
      }
    } catch (err: any) {
      toast.error(`Delete failed: ${err.message}`);
    }
  };

  const handleCreateVirtualFile = async () => {
    if (!newVirtualFileName.trim()) return;
    const cleanName = newVirtualFileName.trim();
    const targetPath = currentVirtualDir === '.' ? cleanName : `${currentVirtualDir}/${cleanName}`;
    try {
      await writeVirtualFile(targetPath, '');
      toast.success(`Created file "${cleanName}".`);
      setNewVirtualFileName('');
      setIsCreatingVirtualFile(false);
      loadWorkspaceFiles(currentVirtualDir);
    } catch (err: any) {
      toast.error(`Create failed: ${err.message}`);
    }
  };

  // Multi-Tab Management
  const [tabs, setTabs] = useState<TerminalTab[]>([
    {
      id: 'tab-shell-1',
      name: 'wasmsh',
      command: 'wasmsh',
      type: 'shell',
      status: 'running',
      createdAt: Date.now(),
    },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('tab-shell-1');

  // References
  const webcontainerRef = useRef<WebContainer | null>(null);
  const containerRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const sessionsRef = useRef<Map<string, ActiveSessionRef>>(new Map());
  const virtualHistoryRef = useRef<{ [tabId: string]: string[] }>({});
  const fitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedFileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (fitTimerRef.current) clearTimeout(fitTimerRef.current);
      if (copiedFileTimerRef.current) clearTimeout(copiedFileTimerRef.current);
      sessionsRef.current.forEach((session) => {
        try {
          session.resizeObserver?.disconnect();
          session.process?.kill?.();
          session.terminal?.dispose?.();
        } catch {
          // ignore disposal errors during unmount
        }
      });
      sessionsRef.current.clear();
    };
  }, []);

  // Clean raw log text (strip ANSI escape codes)
  const stripAnsi = (str: string) => {
    // eslint-disable-next-line no-control-regex
    return str.replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '');
  };

  // Helper to attach terminal instance to DOM container
  const initTerminalForTab = useCallback(
    async (tab: TerminalTab, containerEl: HTMLDivElement, webcontainer: WebContainer | null) => {
      if (sessionsRef.current.has(tab.id)) return;

      const fitAddon = new FitAddon();
      const terminal = new Terminal({
        convertEol: true,
        cursorBlink: true,
        scrollback: 5000,
        fontSize: 12,
        fontFamily: 'JetBrains Mono, Menlo, Monaco, Consolas, monospace',
        theme: {
          background: '#09090b', // zinc-950
          foreground: '#f4f4f5', // zinc-100
          cursor: '#38bdf8', // sky-400
          selectionBackground: '#27272a',
          black: '#18181b',
          red: '#f87171',
          green: '#4ade80',
          yellow: '#facc15',
          blue: '#60a5fa',
          magenta: '#c084fc',
          cyan: '#38bdf8',
          white: '#fafafa',
          brightBlack: '#71717a',
          brightRed: '#ef4444',
          brightGreen: '#22c55e',
          brightYellow: '#eab308',
          brightBlue: '#3b82f6',
          brightMagenta: '#a855f7',
          brightCyan: '#06b6d4',
          brightWhite: '#ffffff',
        },
      });

      terminal.loadAddon(fitAddon);
      terminal.open(containerEl);
      requestAnimationFrame(() => fitAddon.fit());

      const resizeObserver = new ResizeObserver(() => {
        try {
          fitAddon.fit();
        } catch {
          // ignore unmounted container resize
        }
      });
      resizeObserver.observe(containerEl);

      const session: ActiveSessionRef = {
        terminal,
        fitAddon,
        inputWriter: null,
        process: null,
        logs: [],
        resizeObserver,
      };
      sessionsRef.current.set(tab.id, session);

      // WebContainer Native Mode
      if (webcontainer && !isVirtualMode) {
        try {
          let process: any;
          if (tab.type === 'node') {
            process = await webcontainer.spawn('node');
          } else if (tab.type === 'custom' && tab.command) {
            const parts = tab.command.trim().split(/\s+/);
            const cmd = parts[0];
            const args = parts.slice(1);
            process = await webcontainer.spawn(cmd, args);
          } else {
            process = await webcontainer.spawn('jsh');
          }

          session.process = process;

          process.output.pipeTo(
            new WritableStream({
              write(data) {
                terminal.write(data);
                session.logs.push(data);
              },
            })
          );

          const inputWriter = process.input.getWriter();
          session.inputWriter = inputWriter;

          terminal.onData((data) => {
            inputWriter.write(data);
          });

          // Monitor process completion
          process.exit.then((exitCode: number) => {
            setTabs((prev) =>
              prev.map((t) =>
                t.id === tab.id
                  ? { ...t, status: exitCode === 0 ? 'idle' : 'exited', exitCode }
                  : t
              )
            );
          });
        } catch (err: any) {
          terminal.write(`\r\n\x1b[31mFailed to spawn ${tab.command}: ${err?.message || err}\x1b[0m\r\n`);
          setTabs((prev) =>
            prev.map((t) => (t.id === tab.id ? { ...t, status: 'error' } : t))
          );
        }
      } else {
        // Unified wasmsh POSIX Shell + Pyodide Python Sandbox
        setupVirtualTerminal(tab, terminal, session);
      }
    },
    [isVirtualMode]
  );

  // Run Python inside Pyodide Web Worker via lazy module load
  const executePyodideCode = useCallback(async (pyCode: string, onStatus?: (s: string) => void) => {
    const { runPythonCode } = await import('../lib/pythonRunner');
    return await runPythonCode(pyCode, onStatus, 60000);
  }, []);

  // Unified wasmsh Interactive Terminal (Single inline prompt, Arrow history, Tab complete, Python REPL)
  const setupVirtualTerminal = (
    tab: TerminalTab,
    terminal: Terminal,
    session: ActiveSessionRef
  ) => {
    const shell = getWasmShell();
    let currentLine = '';
    let historyCursor = -1;
    let isPythonRepl = false;
    let isBusy = false;

    const getPrompt = () => {
      if (isPythonRepl) return '\x1b[35m>>> \x1b[0m';
      const shortCwd = shell.cwd === '/workspace' ? '~' : shell.cwd.replace(/^\/workspace/, '~');
      return `\x1b[36mwasmsh\x1b[0m:\x1b[34m${shortCwd}\x1b[0m$ `;
    };

    const writeLog = (text: string) => {
      terminal.write(text);
      session.logs.push(text);
    };

    const replaceInputLine = (nextLine: string) => {
      if (currentLine.length > 0) {
        writeLog('\b \b'.repeat(currentLine.length));
      }
      currentLine = nextLine;
      if (currentLine.length > 0) {
        writeLog(currentLine);
      }
    };

    const runLine = async (rawCmd: string) => {
      const trimmed = rawCmd.trim();
      if (!trimmed) {
        writeLog(getPrompt());
        return;
      }

      if (!virtualHistoryRef.current[tab.id]) {
        virtualHistoryRef.current[tab.id] = [];
      }
      virtualHistoryRef.current[tab.id].push(trimmed);
      historyCursor = -1;

      if (isPythonRepl) {
        if (trimmed === 'exit()' || trimmed === 'quit()' || trimmed === 'exit') {
          isPythonRepl = false;
          writeLog(getPrompt());
          return;
        }
        isBusy = true;
        try {
          const res = await executePyodideCode(trimmed);
          if (res.stdout) writeLog(res.stdout.replace(/\n/g, '\r\n'));
          if (res.stderr) writeLog(`\x1b[31m${res.stderr.replace(/\n/g, '\r\n')}\x1b[0m`);
          if (res.result && !res.stdout.includes(String(res.result))) {
            writeLog(`\x1b[32m${String(res.result)}\x1b[0m\r\n`);
          }
        } catch (err: any) {
          writeLog(`\x1b[31m${err?.message || String(err)}\x1b[0m\r\n`);
        } finally {
          isBusy = false;
          writeLog(getPrompt());
        }
        return;
      }

      isBusy = true;
      try {
        const res = await shell.execute(trimmed, executePyodideCode);
        if (res.clearScreen) {
          terminal.clear();
        }
        if (res.stdout) {
          writeLog(res.stdout.replace(/\r?\n/g, '\r\n'));
        }
        if (res.stderr) {
          writeLog(`\x1b[31m${res.stderr.replace(/\r?\n/g, '\r\n')}\x1b[0m`);
        }
        if (res.enterPythonRepl) {
          isPythonRepl = true;
        }
      } catch (err: any) {
        writeLog(`\x1b[31mwasmsh: ${err?.message || String(err)}\x1b[0m\r\n`);
      } finally {
        isBusy = false;
        writeLog(getPrompt());
        terminal.scrollToBottom();
      }
    };

    session.runVirtualCommand = (cmd: string) => {
      const cleaned = cmd.replace(/[\r\n]+$/, '');
      if (!cleaned.trim() || isBusy) return;
      if (currentLine) {
        writeLog('\r\n');
        currentLine = '';
      }
      writeLog(cleaned + '\r\n');
      void runLine(cleaned);
    };

    session.interruptVirtual = () => {
      if (isBusy) {
        import('../lib/pythonRunner').then(({ terminatePythonExecution }) => {
          terminatePythonExecution();
        });
        isBusy = false;
      }
      currentLine = '';
      writeLog('^C\r\n' + getPrompt());
    };

    session.clearVirtual = () => {
      terminal.clear();
      writeLog(getPrompt() + currentLine);
    };

    writeLog(
      `\x1b[36m[wasmsh]\x1b[0m Browser POSIX Shell + \x1b[33mPyodide Python 3.11\x1b[0m Sandbox\r\n` +
      `Type \x1b[32mhelp\x1b[0m for commands, \x1b[33mpython3\x1b[0m for Python REPL, or \x1b[35mls -la\x1b[0m to inspect files.\r\n`
    );
    writeLog(getPrompt());

    if (tab.type === 'custom' && tab.command && tab.command !== 'wasmsh') {
      session.runVirtualCommand(tab.command);
    } else if (tab.type === 'node') {
      session.runVirtualCommand('node -v');
    }

    if (!virtualHistoryRef.current[tab.id]) {
      virtualHistoryRef.current[tab.id] = [];
    }

    terminal.onData((data) => {
      if (data === '\u0003') {
        // Ctrl+C interrupts active Pyodide worker or clears line
        if (isBusy) {
          import('../lib/pythonRunner').then(({ terminatePythonExecution }) => {
            terminatePythonExecution();
          });
          isBusy = false;
        }
        currentLine = '';
        writeLog('^C\r\n' + getPrompt());
        return;
      }

      if (isBusy) return;

      // Ctrl+D exits Python REPL
      if (data === '\u0004' && isPythonRepl && currentLine.length === 0) {
        isPythonRepl = false;
        writeLog('\r\n' + getPrompt());
        return;
      }

      // Ctrl+L clears screen
      if (data === '\u000c') {
        terminal.clear();
        writeLog(getPrompt() + currentLine);
        return;
      }

      // Arrow Up / Arrow Down history
      if (data === '\x1b[A') {
        const hist = virtualHistoryRef.current[tab.id] || [];
        if (hist.length === 0) return;
        historyCursor =
          historyCursor === -1 ? hist.length - 1 : Math.max(0, historyCursor - 1);
        replaceInputLine(hist[historyCursor]);
        return;
      }
      if (data === '\x1b[B') {
        const hist = virtualHistoryRef.current[tab.id] || [];
        if (historyCursor === -1) return;
        if (historyCursor >= hist.length - 1) {
          historyCursor = -1;
          replaceInputLine('');
        } else {
          historyCursor += 1;
          replaceInputLine(hist[historyCursor]);
        }
        return;
      }

      // Tab completion
      if (data === '\t') {
        if (!isPythonRepl) {
          const matches = shell.getTabCompletions(currentLine);
          if (matches.length === 1) {
            const parts = currentLine.split(/\s+/);
            parts[parts.length - 1] = matches[0];
            replaceInputLine(parts.join(' '));
          } else if (matches.length > 1) {
            writeLog('\r\n' + matches.join('  ') + '\r\n' + getPrompt() + currentLine);
          }
        }
        return;
      }

      // Enter
      if (data === '\r' || data === '\n') {
        writeLog('\r\n');
        const submitted = currentLine;
        currentLine = '';
        void runLine(submitted);
        return;
      }

      // Backspace
      if (data === '\u007F' || data === '\b') {
        if (currentLine.length > 0) {
          currentLine = currentLine.slice(0, -1);
          writeLog('\b \b');
        }
        return;
      }

      // Standard printable chars & multi-char paste
      if (!data.startsWith('\x1b')) {
        const printable = data.replace(/[\x00-\x1f\x7f]/g, '');
        if (printable) {
          currentLine += printable;
          writeLog(printable);
        }
      }
    });
  };

  // Boot WebContainer on mount
  useEffect(() => {
    let mounted = true;

    async function boot() {
      if (!isWebContainerSupported()) {
        if (mounted) {
          setIsVirtualMode(true);
          setBooting(false);
          setIsReady(true);
        }
        return;
      }

      try {
        const webcontainer = await getWebContainer();
        webcontainerRef.current = webcontainer;

        webcontainer.on('server-ready', (_port, url) => {
          if (mounted) {
            setServerUrl(url);
            toast.info(`Server ready at ${url}`, {
              description: 'Switched to live browser preview.',
            });
          }
        });

        if (mounted) {
          setBooting(false);
          setIsReady(true);
        }
      } catch (e: any) {
        if (mounted) {
          setError(e.message || 'Failed to initialize WebContainer');
          setIsVirtualMode(true);
          setBooting(false);
          setIsReady(true);
        }
      }
    }

    boot();

    return () => {
      mounted = false;
    };
  }, []);

  // When active tab changes or container mounts, initialize or resize terminal
  useEffect(() => {
    const tab = tabs.find((t) => t.id === activeTabId);
    if (!tab) return;

    const el = containerRefs.current.get(tab.id);
    if (el) {
      if (!sessionsRef.current.has(tab.id) && isReady) {
        initTerminalForTab(tab, el, webcontainerRef.current);
      } else {
        const session = sessionsRef.current.get(tab.id);
        if (session) {
          if (fitTimerRef.current) clearTimeout(fitTimerRef.current);
          fitTimerRef.current = setTimeout(() => {
            fitTimerRef.current = null;
            session.fitAddon.fit();
          }, 30);
        }
      }
    }
  }, [activeTabId, isReady, tabs, initTerminalForTab]);

  // Window resize handler
  useEffect(() => {
    const handleResize = () => {
      const activeSession = sessionsRef.current.get(activeTabId);
      if (activeSession) {
        activeSession.fitAddon.fit();
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [activeTabId]);

  // Auto-run provided code if passed via props
  useEffect(() => {
    if (isReady && code) {
      handleRunProvidedCode(code, language || 'javascript');
    }
  }, [isReady, code, language]);

  const handleRunProvidedCode = async (sourceCode: string, lang: string) => {
    if (lang === 'html') {
      toast.info('HTML is best previewed in the Artifacts panel.');
      return;
    }

    const isPy = lang === 'python' || lang === 'py' || lang === 'python3';
    const targetFile = isPy ? 'main.py' : 'index.js';
    const runCmd = isPy ? 'python3 main.py' : 'node index.js';

    // If WebContainer is available, write to virtual fs
    if (webcontainerRef.current && !isVirtualMode) {
      try {
        await webcontainerRef.current.fs.writeFile(targetFile, sourceCode);
        const session = sessionsRef.current.get(activeTabId);
        if (session && session.inputWriter) {
          session.inputWriter.write(`${runCmd}\r`);
        }
      } catch (err: any) {
        toast.error(`Failed to write code file: ${err?.message || err}`);
      }
    } else {
      // Unified wasmsh + Pyodide execution
      getWasmShell().writeFile(targetFile, sourceCode);
      const session = sessionsRef.current.get(activeTabId);
      if (session?.runVirtualCommand) {
        session.runVirtualCommand(runCmd);
      }
    }
  };

  // Add a new tab
  const handleAddTab = (type: 'shell' | 'node' | 'custom', customCmd?: string) => {
    const nextIdx = tabs.length + 1;
    let name = isVirtualMode ? `wasmsh ${nextIdx}` : `Shell ${nextIdx}`;
    let command = isVirtualMode ? 'wasmsh' : 'jsh';

    if (type === 'node') {
      name = `Node REPL ${nextIdx}`;
      command = 'node';
    } else if (type === 'custom') {
      command = customCmd || 'npm test';
      name = command === 'python3' ? `Python ${nextIdx}` : `Run: ${command.slice(0, 12)}`;
    }

    const newTab: TerminalTab = {
      id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      command,
      type,
      status: 'running',
      createdAt: Date.now(),
    };

    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
  };

  // Close tab
  const handleCloseTab = (tabId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (tabs.length <= 1) {
      toast.info('Cannot close the last terminal session.');
      return;
    }

    const session = sessionsRef.current.get(tabId);
    if (session) {
      try {
        session.resizeObserver?.disconnect();
        if (session.process && typeof session.process.kill === 'function') {
          session.process.kill();
        }
        session.terminal.dispose();
      } catch {
        // ignore disposal errors
      }
      sessionsRef.current.delete(tabId);
    }

    setTabs((prev) => {
      const filtered = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId && filtered.length > 0) {
        setActiveTabId(filtered[filtered.length - 1].id);
      }
      return filtered;
    });
  };

  // Process Controls: Interrupt (Ctrl+C)
  const handleInterrupt = () => {
    const session = sessionsRef.current.get(activeTabId);
    if (!session) return;

    if (session.inputWriter) {
      session.inputWriter.write('\u0003'); // ASCII ETX / SIGINT
      toast.info('Sent SIGINT (Ctrl+C) to process');
    } else if (session.interruptVirtual) {
      session.interruptVirtual();
    }
    session.terminal.focus();
  };

  // Process Controls: Clear Terminal
  const handleClearTerminal = () => {
    const session = sessionsRef.current.get(activeTabId);
    if (!session) return;
    if (session.clearVirtual) {
      session.clearVirtual();
    } else {
      session.terminal.clear();
    }
    session.terminal.focus();
  };

  // Process Controls: Restart Tab Session
  const handleRestartSession = async () => {
    const currentTab = tabs.find((t) => t.id === activeTabId);
    if (!currentTab) return;

    const session = sessionsRef.current.get(activeTabId);
    if (session) {
      try {
        session.resizeObserver?.disconnect();
        if (session.process && typeof session.process.kill === 'function') {
          session.process.kill();
        }
        session.terminal.dispose();
      } catch {
        // ignore
      }
      sessionsRef.current.delete(activeTabId);
    }

    const el = containerRefs.current.get(activeTabId);
    if (el) {
      el.innerHTML = '';
      await initTerminalForTab(currentTab, el, webcontainerRef.current);
      toast.success(`Session "${currentTab.name}" restarted`);
    }
  };

  // Export Logs (Copy or Download)
  const handleExportLogs = async (mode: 'copy' | 'download') => {
    const session = sessionsRef.current.get(activeTabId);
    const currentTab = tabs.find((t) => t.id === activeTabId);
    if (!session || !currentTab) {
      toast.error('No active logs found.');
      return;
    }

    const rawLogs = session.logs.join('') || '(Terminal session active. Output streamed directly.)';
    const cleanLogs = stripAnsi(rawLogs);

    if (mode === 'copy') {
      const ok = await copyToClipboard(cleanLogs);
      if (ok) {
        toast.success('Terminal output copied to clipboard');
      } else {
        toast.error('Clipboard access denied by browser.');
      }
    } else {
      const blob = new Blob([cleanLogs], { type: 'text/plain;charset=utf-8' });
      triggerBlobDownload(
        blob,
        `terminal-${currentTab.name.toLowerCase().replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}.log`
      );
      toast.success('Terminal log file downloaded');
    }
  };

  // Self-Healing Agentic Reflection: Send diagnostic context and logs to AI Chat
  const handleSelfHeal = () => {
    if (!onSendToChat) {
      toast.info('Chat interface not connected to terminal self-heal');
      return;
    }
    const currentTab = tabs.find((t) => t.id === activeTabId);
    const session = sessionsRef.current.get(activeTabId);
    const rawLogs = session?.logs.join('') || '';
    const cleanLogs = stripAnsi(rawLogs).trim();
    const lastLines = cleanLogs.split('\n').slice(-40).join('\n');

    const prompt = `I encountered an error running command \`${currentTab?.command || 'in terminal'}\` (exit code: ${currentTab?.exitCode ?? 'failed'}).

Here is the terminal output leading up to the failure:
\`\`\`
${lastLines || 'No explicit stdout/stderr captured.'}
\`\`\`

Please analyze the root cause of this error, determine why it failed, and provide the exact fix or corrective commands to resolve it.`;

    onSendToChat(prompt);
    toast.success('Sent terminal diagnostic logs to AI chat');
  };

  // Run a preset command directly inside the single interactive terminal
  const handleRunPresetCommand = (cmd: string) => {
    if (!cmd.trim()) return;
    const session = sessionsRef.current.get(activeTabId);
    if (!session) return;

    if (session.inputWriter) {
      const payload = cmd.endsWith('\r') ? cmd : `${cmd}\r`;
      session.inputWriter.write(payload);
    } else if (session.runVirtualCommand) {
      session.runVirtualCommand(cmd);
    }
    session.terminal.focus();
  };

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  return (
    <div className="flex flex-col h-full bg-zinc-950 text-white rounded-xl overflow-hidden border border-zinc-800 shadow-md">
      {/* Top Header & Tab Bar */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-zinc-800/80 bg-zinc-900/90 select-none">
        {/* Left: Tab list with status pills */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
          <div className="flex items-center gap-1">
            {tabs.map((tab) => {
              const isActive = tab.id === activeTabId;
              return (
                <div
                  key={tab.id}
                  onClick={() => setActiveTabId(tab.id)}
                  className={`group flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded-md border transition-all cursor-pointer ${
                    isActive
                      ? 'bg-zinc-800 text-zinc-100 border-zinc-700 shadow-xs'
                      : 'bg-zinc-900/60 text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-zinc-800/50'
                  }`}
                >
                  {/* Status Indicator Dot */}
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      tab.status === 'running'
                        ? 'bg-emerald-400 animate-pulse'
                        : tab.status === 'error'
                        ? 'bg-rose-500'
                        : 'bg-zinc-500'
                    }`}
                  />
                  <span className="truncate max-w-[110px]">{tab.name}</span>

                  {tabs.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => handleCloseTab(tab.id, e)}
                      aria-label={`Close terminal tab ${tab.name}`}
                      className="opacity-0 group-hover:opacity-100 hover:text-rose-400 p-0.5 rounded transition-opacity"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}

            {/* Add Tab Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    aria-label="Open new sandbox tab menu"
                    className="flex items-center justify-center p-1 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                }
              />
              <DropdownMenuContent align="start" className="w-48 bg-zinc-900 border-zinc-800 text-zinc-200">
                <DropdownMenuLabel className="text-[11px] font-medium text-zinc-300">
                  New Sandbox Session
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => handleAddTab('shell')}
                  className="cursor-pointer text-xs flex items-center gap-2 focus:bg-zinc-800 focus:text-white"
                >
                  <TermIcon className="w-3.5 h-3.5 text-emerald-400" />
                  {isVirtualMode ? 'POSIX Shell (wasmsh)' : 'Shell (jsh)'}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handleAddTab('custom', 'python3')}
                  className="cursor-pointer text-xs flex items-center gap-2 focus:bg-zinc-800 focus:text-white"
                >
                  <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                  Python 3.11 (Pyodide)
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handleAddTab('node')}
                  className="cursor-pointer text-xs flex items-center gap-2 focus:bg-zinc-800 focus:text-white"
                >
                  <Code2 className="w-3.5 h-3.5 text-amber-400" />
                  Node.js REPL
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-zinc-800" />
                <DropdownMenuItem
                  onClick={() => handleAddTab('custom', 'npm test')}
                  className="cursor-pointer text-xs flex items-center gap-2 focus:bg-zinc-800 focus:text-white"
                >
                  <Play className="w-3.5 h-3.5 text-emerald-400" />
                  npm test
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handleAddTab('custom', 'npm start')}
                  className="cursor-pointer text-xs flex items-center gap-2 focus:bg-zinc-800 focus:text-white"
                >
                  <Play className="w-3.5 h-3.5 text-sky-400" />
                  npm start
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Right: Runtime info & Global view switcher */}
        <div className="flex items-center gap-2">
          <div className="flex bg-zinc-950 p-0.5 rounded-md border border-zinc-800">
            <button
              type="button"
              onClick={() => setViewMode('terminal')}
              className={`flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                viewMode === 'terminal' ? 'bg-zinc-800 text-white' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <TermIcon className="w-3 h-3" /> Terminal
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('files');
                loadWorkspaceFiles();
              }}
              className={`flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                viewMode === 'files' ? 'bg-zinc-800 text-white' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Folder className="w-3 h-3 text-amber-400" /> Files
            </button>
            {serverUrl && (
              <button
                type="button"
                onClick={() => setViewMode('browser')}
                className={`flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                  viewMode === 'browser' ? 'bg-zinc-800 text-white' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <Globe className="w-3 h-3 text-sky-400" /> Browser
              </button>
            )}
          </div>

          {booting ? (
            <span className="text-[11px] text-zinc-400 flex items-center gap-1 font-sans">
              <Loader2 className="w-3 h-3 animate-spin text-primary" /> Booting...
            </span>
          ) : isVirtualMode ? (
            <span className="text-[11px] text-sky-300 bg-sky-500/10 px-2 py-0.5 rounded-md border border-sky-500/20 font-mono">
              wasmsh + Pyodide
            </span>
          ) : (
            <span className="text-[11px] text-emerald-400/90 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20 font-mono">
              WebContainer Isolated
            </span>
          )}
        </div>
      </div>

      {/* Process Control & Hardening Toolbar */}
      <div className="flex items-center justify-between px-3 py-1 bg-zinc-900/60 border-b border-zinc-800 text-xs shrink-0">
        {/* Left: Quick preset command chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          <span className="text-[11px] font-medium text-zinc-400 flex items-center gap-1 shrink-0">
            <CommandIcon className="w-3 h-3" /> Presets:
          </span>
          {COMMON_PRESET_COMMANDS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => handleRunPresetCommand(p.cmd)}
              className="px-2 py-0.5 text-[11px] font-mono rounded bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors cursor-pointer border border-zinc-700/50 whitespace-nowrap shrink-0"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Right: Action buttons (Interrupt, Clear, Restart, Export) */}
        <div className="flex items-center gap-1 shrink-0">
          <TooltipProvider delay={200}>
            {/* SIGINT / Interrupt */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={handleInterrupt}
                    className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded transition-colors cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-rose-500/30" />
                    <span className="hidden sm:inline">Interrupt (Ctrl+C)</span>
                  </button>
                }
              />
              <TooltipContent side="bottom" className="text-xs bg-zinc-900 border-zinc-800 text-zinc-200">
                Send SIGINT signal to terminate active process
              </TooltipContent>
            </Tooltip>

            {/* Clear Screen */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label="Clear terminal screen"
                    onClick={handleClearTerminal}
                    className="p-1 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                }
              />
              <TooltipContent side="bottom" className="text-xs bg-zinc-900 border-zinc-800 text-zinc-200">
                Clear Terminal Screen (Ctrl+L)
              </TooltipContent>
            </Tooltip>

            {/* Restart Session */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label="Restart current terminal session"
                    onClick={handleRestartSession}
                    className="p-1 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                }
              />
              <TooltipContent side="bottom" className="text-xs bg-zinc-900 border-zinc-800 text-zinc-200">
                Restart Current Session
              </TooltipContent>
            </Tooltip>

            {/* Self-Heal with AI */}
            {onSendToChat && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      onClick={handleSelfHeal}
                      className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded transition-all cursor-pointer ${
                        activeTab.status === 'error' || (activeTab.exitCode !== 0 && activeTab.exitCode != null)
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
                          : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
                      }`}
                    >
                      <Sparkles className="w-3 h-3 text-amber-400" />
                      <span>Self-Heal</span>
                    </button>
                  }
                />
                <TooltipContent side="bottom" className="text-xs bg-zinc-900 border-zinc-800 text-zinc-200">
                  Send terminal logs to AI to diagnose root cause and suggest fixes
                </TooltipContent>
              </Tooltip>
            )}

            {/* Export Logs Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 rounded transition-colors cursor-pointer"
                  >
                    <Download className="w-3 h-3 text-sky-400" />
                    <span>Export</span>
                    <ChevronDown className="w-2.5 h-2.5 text-zinc-500" />
                  </button>
                }
              />
              <DropdownMenuContent align="end" className="w-48 bg-zinc-900 border-zinc-800 text-zinc-200">
                <DropdownMenuItem
                  onClick={() => handleExportLogs('copy')}
                  className="cursor-pointer text-xs flex items-center gap-2 focus:bg-zinc-800 focus:text-white"
                >
                  <Copy className="w-3.5 h-3.5 text-sky-400" />
                  Copy Terminal Logs
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handleExportLogs('download')}
                  className="cursor-pointer text-xs flex items-center gap-2 focus:bg-zinc-800 focus:text-white"
                >
                  <FileText className="w-3.5 h-3.5 text-emerald-400" />
                  Download .log File
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </TooltipProvider>
        </div>
      </div>

      {/* Cross-Origin Isolated Notice when wasmsh Sandbox is Active */}
      {isVirtualMode && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-zinc-900/80 border-b border-zinc-800 text-xs text-zinc-300 font-sans shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <TermIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="text-[11px] leading-tight truncate">
              <strong className="text-zinc-100 font-medium">wasmsh POSIX + Pyodide Sandbox</strong> — Click terminal below and type directly.
            </span>
          </div>
          <a
            href={typeof window !== 'undefined' ? window.location.href : '#'}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-medium text-sky-400 hover:text-sky-300 hover:underline flex items-center gap-1 shrink-0 whitespace-nowrap"
            title="Full multi-threaded WebContainers require top-level cross-origin isolation"
          >
            Standalone Tab <ExternalLink className="w-2.5 h-2.5" />
          </a>
        </div>
      )}

      {/* Main Terminal Stage */}
      <div className="relative flex-1 w-full min-h-0 bg-zinc-950 overflow-hidden">
        {/* Render separate container for each tab to preserve state/history */}
        {tabs.map((tab) => (
          <div
            key={tab.id}
            ref={(el) => {
              if (el) containerRefs.current.set(tab.id, el);
              else containerRefs.current.delete(tab.id);
            }}
            onClick={() => sessionsRef.current.get(tab.id)?.terminal.focus()}
            className={`w-full h-full terminal-container bg-zinc-950 cursor-text ${
              viewMode === 'terminal' && tab.id === activeTabId ? 'block' : 'hidden'
            }`}
          />
        ))}

        {/* Live Browser Preview if WebContainer has an active HTTP server */}
        {viewMode === 'browser' && serverUrl && (
          <div className="w-full h-full flex flex-col bg-white">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-zinc-100 border-b border-zinc-300 text-zinc-900 text-xs font-mono">
              <Globe className="w-3.5 h-3.5 text-sky-600" />
              <input
                type="text"
                readOnly
                value={serverUrl}
                className="flex-1 bg-white px-2 py-1 text-xs border border-zinc-300 rounded font-mono select-all outline-none"
              />
              <button
                type="button"
                aria-label="Copy live server URL"
                onClick={async () => {
                  const ok = await copyToClipboard(serverUrl);
                  if (ok) {
                    toast.success("Server URL copied to clipboard!");
                  } else {
                    toast.error("Clipboard access denied by browser.");
                  }
                }}
                className="p-1 hover:bg-zinc-200 rounded text-zinc-700"
                title="Copy Server URL"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
            <iframe
              src={serverUrl}
              className="w-full flex-1 border-none bg-white"
              allow="cross-origin-isolated"
              title="WebContainer Live Server"
            />
          </div>
        )}

        {/* Virtual Filesystem Explorer Mode */}
        {viewMode === 'files' && (
          <div className="w-full h-full flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden font-sans">
            {/* Explorer Toolbar / Breadcrumbs */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-zinc-800 bg-zinc-900/70 text-xs">
              <div className="flex items-center gap-1.5 overflow-hidden">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Go up one folder"
                  onClick={handleNavigateUp}
                  disabled={currentVirtualDir === '.'}
                  className="h-6 w-6 p-0 text-zinc-400 hover:text-white disabled:opacity-30"
                  title="Go up one folder"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </Button>
                <span className="text-zinc-500 font-mono text-[11px] select-none">root /</span>
                <span className="font-mono text-zinc-300 font-semibold truncate max-w-[200px]">
                  {currentVirtualDir === '.' ? '' : currentVirtualDir}
                </span>
                {isLoadingFiles && <Loader2 className="w-3 h-3 animate-spin text-primary ml-1" />}
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsCreatingVirtualFile((prev) => !prev)}
                  className="h-6 px-2 text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 border border-zinc-800"
                >
                  <Plus className="w-3 h-3 mr-1 text-primary" /> New File
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Refresh workspace files"
                  onClick={() => loadWorkspaceFiles(currentVirtualDir)}
                  className="h-6 w-6 p-0 text-zinc-400 hover:text-white hover:bg-zinc-800"
                  title="Refresh files"
                >
                  <RefreshCw className={cn("w-3 h-3", isLoadingFiles && "animate-spin text-primary")} />
                </Button>
              </div>
            </div>

            {/* Inline New File Creator */}
            {isCreatingVirtualFile && (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-zinc-900 border-b border-zinc-800">
                <span className="text-[11px] font-mono text-zinc-400">Filename:</span>
                <input
                  type="text"
                  value={newVirtualFileName}
                  onChange={(e) => setNewVirtualFileName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateVirtualFile();
                    if (e.key === 'Escape') setIsCreatingVirtualFile(false);
                  }}
                  placeholder="e.g. script.js, config.json"
                  autoFocus
                  className="flex-1 bg-zinc-950 text-xs font-mono text-zinc-100 px-2 py-1 rounded border border-zinc-700 outline-none focus:border-primary"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={handleCreateVirtualFile}
                  disabled={!newVirtualFileName.trim()}
                  className="h-6 text-[11px] px-2 bg-primary text-primary-foreground"
                >
                  Create
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsCreatingVirtualFile(false)}
                  className="h-6 text-[11px] px-1.5 text-zinc-400"
                >
                  Cancel
                </Button>
              </div>
            )}

            {/* Explorer Body: File List + Preview Drawer */}
            <div className="flex-1 flex min-h-0 overflow-hidden">
              {/* File List */}
              <div className={cn(
                "overflow-y-auto scrollbar-custom p-2 transition-all",
                selectedVirtualFile ? "w-1/2 border-r border-zinc-800" : "w-full"
              )}>
                {virtualFiles.length === 0 && !isLoadingFiles ? (
                  <div className="py-12 text-center text-xs text-zinc-500 font-mono">
                    <Folder className="w-8 h-8 text-zinc-700 mx-auto mb-2 opacity-50" />
                    Directory is empty. Create a file or execute terminal commands to populate.
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {virtualFiles.map((entry) => {
                      const isSelected = selectedVirtualFile?.name === entry.name;
                      return (
                        <div
                          key={entry.name}
                          onClick={() => handleOpenEntry(entry)}
                          className={cn(
                            "group flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-mono cursor-pointer transition-colors",
                            isSelected
                              ? "bg-primary/15 text-primary border border-primary/20"
                              : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
                          )}
                        >
                          <div className="flex items-center gap-2 truncate">
                            {entry.isDirectory ? (
                              <Folder className="w-4 h-4 text-amber-400 shrink-0" />
                            ) : (
                              <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                            )}
                            <span className="truncate">{entry.name}</span>
                          </div>

                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              aria-label={`Delete ${entry.name}`}
                              onClick={(e) => handleDeleteVirtualFile(entry.name, entry.isDirectory, e)}
                              className="p-1 text-zinc-500 hover:text-red-400 rounded transition-colors"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* File Preview Drawer */}
              {selectedVirtualFile && (
                <div className="w-1/2 flex flex-col bg-zinc-900/30 overflow-hidden">
                  <div className="flex items-center justify-between px-3 py-1.5 border-b border-zinc-800 bg-zinc-900/90 text-xs">
                    <div className="flex items-center gap-1.5 truncate">
                      <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span className="font-mono text-zinc-200 font-semibold truncate text-[11px]">
                        {selectedVirtualFile.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {onSendToChat && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            onSendToChat(`\`\`\`${selectedVirtualFile.name.split('.').pop() || ''}\n// File: ${selectedVirtualFile.path}\n${selectedVirtualFile.content}\n\`\`\``);
                            toast.success(`Inserted ${selectedVirtualFile.name} into prompt composer!`);
                          }}
                          className="h-6 px-1.5 text-[11px] text-primary hover:bg-primary/10"
                          title="Insert file into chat composer"
                        >
                          <Send className="w-3 h-3 mr-1" /> To Chat
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          const ok = await copyToClipboard(selectedVirtualFile.content);
                          if (!ok) {
                            toast.error("Clipboard access denied by browser.");
                            return;
                          }
                          setCopiedFile(true);
                          if (copiedFileTimerRef.current) clearTimeout(copiedFileTimerRef.current);
                          copiedFileTimerRef.current = setTimeout(() => {
                            copiedFileTimerRef.current = null;
                            setCopiedFile(false);
                          }, 2000);
                          toast.success("File content copied to clipboard!");
                        }}
                        className="h-6 px-1.5 text-[11px] text-zinc-400 hover:text-white"
                        title="Copy content"
                        aria-label={`Copy ${selectedVirtualFile.name}`}
                      >
                        {copiedFile ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedVirtualFile(null)}
                        className="h-6 w-6 p-0 text-zinc-400 hover:text-white"
                        title="Close preview"
                        aria-label="Close file preview"
                      >
                        <X className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-auto p-3 font-mono text-xs text-zinc-200 bg-zinc-950/80 leading-relaxed whitespace-pre select-text">
                    {selectedVirtualFile.content || <span className="text-zinc-600 italic">Empty file</span>}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Terminal Viewport CSS styling (single interactive terminal prompt, smooth scrollback) */}
      <style>{`
        .terminal-container {
          position: relative;
          width: 100%;
          height: 100%;
          overflow: hidden;
        }
        .terminal-container .xterm {
          height: 100%;
          padding: 6px 8px;
        }
        .terminal-container .xterm-viewport {
          overflow-y: auto !important;
          scrollbar-width: thin;
          scrollbar-color: rgba(161, 161, 170, 0.35) transparent;
        }
        .terminal-container .xterm-viewport::-webkit-scrollbar {
          width: 6px;
        }
        .terminal-container .xterm-viewport::-webkit-scrollbar-thumb {
          background-color: rgba(161, 161, 170, 0.35);
          border-radius: 3px;
        }
      `}</style>
    </div>
  );
};
