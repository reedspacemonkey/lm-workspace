/**
 * In-Browser POSIX / Bash-Compatible Shell + Pyodide Python Sandbox Bridge
 * Inspired by mayflower/wasmsh & williamsharkey/shiro:
 * - Persistent Virtual Filesystem (MEMFS + IndexedDB backing with one-time localStorage migration)
 * - Bash builtins (ls, cd, pwd, cat, head, tail, wc, grep, find, mkdir, touch, rm, cp, mv, echo, env, export, which, uname, whoami, date, history, clear, help)
 * - Pipes (`|`), command chaining (`&&`, `;`), stdout redirection (`>`, `>>`)
 * - Integrated Python 3.11 WASM execution (`python`, `python3`, `py`, `-c`, file runner, interactive REPL) via pythonRunner.ts
 * - Scoped JavaScript/Node runner (`node -v`, `node -e`, `node <file.js>`, `npm run <script>`)
 */

import { hasUnsafeRegexQuantifiers, validateMcpHttpUrl } from "./serverSecurity";
import { readBoundedResponseText } from "./utils";
import {
  getWorkspaceVfsNodes,
  saveWorkspaceVfsNodes,
  type WorkspaceVfsNodeRecord,
} from "./db";

export interface VirtualFsNode {
  type: "file" | "dir";
  content?: string;
  updatedAt: number;
}

export interface ShellExecutionOutput {
  stdout: string;
  stderr: string;
  exitCode: number;
  clearScreen?: boolean;
  enterPythonRepl?: boolean;
  cwd: string;
}

export interface PythonExecutorFn {
  (code: string, onStatus?: (s: string) => void): Promise<{
    stdout: string;
    stderr: string;
    result: any;
  }>;
}

export interface ShellExecutionOptions {
  fetchFn?: typeof fetch;
}

const LEGACY_VFS_STORAGE_KEY = "uaw_wasm_shell_vfs_v1";

export function sanitizeVirtualFsSnapshot(raw: unknown): Record<string, VirtualFsNode> {
  const clean: Record<string, VirtualFsNode> = Object.create(null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 4096) break;
    if (
      !k ||
      !k.startsWith("/") ||
      k === "__proto__" ||
      k === "constructor" ||
      k === "prototype"
    ) {
      continue;
    }
    if (!v || typeof v !== "object" || Array.isArray(v)) continue;
    const node = v as Record<string, unknown>;
    if (node.type !== "file" && node.type !== "dir") continue;
    const updatedAt =
      typeof node.updatedAt === "number" && Number.isFinite(node.updatedAt)
        ? node.updatedAt
        : Date.now();
    clean[k] =
      node.type === "file"
        ? {
            type: "file",
            content: typeof node.content === "string" ? node.content : "",
            updatedAt,
          }
        : {
            type: "dir",
            updatedAt,
          };
    count++;
  }
  return { ...clean };
}

const DEFAULT_VFS_FILES: Record<string, VirtualFsNode> = {
  "/workspace": { type: "dir", updatedAt: 1 },
  "/workspace/README.md": {
    type: "file",
    content: [
      "# LM Workspace Sandbox",
      "",
      "You are running in the integrated browser POSIX + Pyodide WASM shell.",
      "",
      "Try running:",
      "  ls -la",
      "  cat README.md",
      "  python3 main.py",
      '  python -c "import math; print(math.pi * 2)"',
      "  node index.js",
      "",
    ].join("\n"),
    updatedAt: 1,
  },
  "/workspace/package.json": {
    type: "file",
    content: JSON.stringify(
      {
        name: "lm-sandbox-workspace",
        version: "1.0.0",
        type: "module",
        scripts: {
          start: "node index.js",
          test: "python3 main.py",
        },
      },
      null,
      2
    ),
    updatedAt: 1,
  },
  "/workspace/index.js": {
    type: "file",
    content: [
      "// Sample JavaScript entry file",
      "const nums = [1, 2, 3, 4, 5];",
      "const sum = nums.reduce((a, b) => a + b, 0);",
      'console.log("Workspace sum:", sum);',
      "",
    ].join("\n"),
    updatedAt: 1,
  },
  "/workspace/main.py": {
    type: "file",
    content: [
      "import sys, math",
      'print(f"Python {sys.version.split()[0]} ready in Pyodide WASM sandbox!")',
      'print(f"sqrt(2) = {math.sqrt(2):.6f}")',
      "",
    ].join("\n"),
    updatedAt: 1,
  },
};

export function normalizePosixPath(cwd: string, target: string): string {
  const raw = target.startsWith("/")
    ? target
    : target === "~" || target.startsWith("~/")
    ? `/workspace${target.slice(1)}`
    : `${cwd === "/" ? "" : cwd}/${target}`;

  const segments: string[] = [];
  for (const part of raw.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      segments.pop();
    } else {
      segments.push(part);
    }
  }
  return "/" + segments.join("/");
}

/**
 * Tokenize shell command honoring single quotes, double quotes, and escapes.
 */
export function tokenizeShellLine(line: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;
  let escaped = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];

    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }

    if (ch === "\\" && !inSingle) {
      escaped = true;
      continue;
    }

    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }

    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }

    if (!inSingle && !inDouble) {
      if (/\s/.test(ch)) {
        if (current.length > 0) {
          tokens.push(current);
          current = "";
        }
        continue;
      }
      if (ch === "|" || ch === ";") {
        if (current.length > 0) {
          tokens.push(current);
          current = "";
        }
        tokens.push(ch);
        continue;
      }
      if (ch === ">" && line[i + 1] === ">") {
        if (current.length > 0) {
          tokens.push(current);
          current = "";
        }
        tokens.push(">>");
        i++;
        continue;
      }
      if (ch === ">") {
        if (current.length > 0) {
          tokens.push(current);
          current = "";
        }
        tokens.push(">");
        continue;
      }
      if (ch === "&" && line[i + 1] === "&") {
        if (current.length > 0) {
          tokens.push(current);
          current = "";
        }
        tokens.push("&&");
        i++;
        continue;
      }
    }

    current += ch;
  }

  if (current.length > 0) {
    tokens.push(current);
  }

  return tokens;
}

export class VirtualShellEngine {
  private fs: Map<string, VirtualFsNode>;
  private persistEnabled: boolean;
  private hydrationPromise: Promise<void> | null = null;
  private isHydrated: boolean;
  private localMutations: Map<string, VirtualFsNode | null> = new Map();
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private legacyMigratedPendingSave = false;
  public cwd: string = "/workspace";
  public env: Record<string, string> = {
    HOME: "/workspace",
    PWD: "/workspace",
    USER: "researcher",
    SHELL: "/bin/wasmsh",
    PATH: "/usr/local/bin:/usr/bin:/bin",
    TERM: "xterm-256color",
  };
  public history: string[] = [];

  constructor(persist = true) {
    this.fs = new Map<string, VirtualFsNode>();
    this.persistEnabled = persist;
    this.isHydrated = !persist;
    this.loadDefaults();
    if (persist) {
      if (typeof indexedDB === "undefined") {
        this.restoreFromLocalStorage();
        this.isHydrated = true;
      } else {
        this.legacyMigratedPendingSave = this.restoreFromLocalStorage();
        this.hydrationPromise = this.hydrateFromIndexedDB();
      }
    }
  }

  private loadDefaults() {
    this.fs.set("/", { type: "dir", updatedAt: 1 });
    for (const [path, node] of Object.entries(DEFAULT_VFS_FILES)) {
      this.fs.set(path, { ...node });
    }
  }

  private restoreFromLocalStorage(): boolean {
    try {
      if (typeof localStorage === "undefined") return false;
      const raw = localStorage.getItem(LEGACY_VFS_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      const sanitized = sanitizeVirtualFsSnapshot(parsed);
      const entries = Object.entries(sanitized);
      if (entries.length === 0) return false;
      for (const [k, v] of entries) {
        this.fs.set(k, v);
      }
      return true;
    } catch {
      return false;
    }
  }

  private clearLegacyLocalStorage(): void {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.removeItem(LEGACY_VFS_STORAGE_KEY);
      }
    } catch {
      // ignore storage cleanup errors
    }
  }

  private async hydrateFromIndexedDB(): Promise<void> {
    try {
      const dbNodes = await getWorkspaceVfsNodes();
      if (dbNodes.length > 0) {
        const sanitizedFromDb: Record<string, VirtualFsNode> = {};
        for (const rec of dbNodes) {
          sanitizedFromDb[rec.path] = {
            type: rec.type,
            content: rec.type === "file" ? rec.content || "" : undefined,
            updatedAt: rec.updatedAt,
          };
        }
        const cleanDb = sanitizeVirtualFsSnapshot(sanitizedFromDb);
        if (Object.keys(cleanDb).length > 0) {
          this.fs.clear();
          this.loadDefaults();
          for (const [k, v] of Object.entries(cleanDb)) {
            this.fs.set(k, v);
          }
          for (const [mutPath, mutNode] of this.localMutations.entries()) {
            if (mutNode === null) {
              this.fs.delete(mutPath);
            } else {
              this.fs.set(mutPath, mutNode);
            }
          }
        }
        this.clearLegacyLocalStorage();
        if (this.localMutations.size > 0) {
          this.localMutations.clear();
          await this.writeSnapshotToIndexedDB();
        }
      } else if (this.legacyMigratedPendingSave || this.localMutations.size > 0) {
        this.localMutations.clear();
        await this.writeSnapshotToIndexedDB();
        this.clearLegacyLocalStorage();
      } else {
        this.clearLegacyLocalStorage();
      }
      this.legacyMigratedPendingSave = false;
      this.isHydrated = true;
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("workspace-files-updated", {
            detail: { action: "hydrate" },
          })
        );
      }
    } catch (err) {
      console.warn("[wasmsh] Failed to hydrate VFS from IndexedDB:", err);
      this.isHydrated = true;
    }
  }

  public async ensureHydrated(): Promise<void> {
    if (this.hydrationPromise) {
      await this.hydrationPromise;
    }
  }

  private async writeSnapshotToIndexedDB(): Promise<void> {
    if (!this.persistEnabled || typeof indexedDB === "undefined") return;
    const records: WorkspaceVfsNodeRecord[] = [];
    for (const [path, node] of this.fs.entries()) {
      records.push({
        path,
        type: node.type,
        ...(node.type === "file" ? { content: node.content || "" } : {}),
        updatedAt: node.updatedAt,
      });
    }
    try {
      await saveWorkspaceVfsNodes(records);
    } catch (err) {
      console.warn("[wasmsh] Failed to persist VFS to IndexedDB:", err);
    }
  }

  private persistToStorage() {
    if (!this.persistEnabled) return;
    if (typeof indexedDB === "undefined") {
      try {
        if (typeof localStorage === "undefined") return;
        const obj: Record<string, VirtualFsNode> = {};
        for (const [k, v] of this.fs.entries()) {
          obj[k] = v;
        }
        localStorage.setItem(LEGACY_VFS_STORAGE_KEY, JSON.stringify(obj));
      } catch {
        // ignore storage quota error
      }
      return;
    }
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
    }
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void (async () => {
        await this.ensureHydrated();
        await this.writeSnapshotToIndexedDB();
      })();
    }, 50);
  }

  public async flushPersistence(): Promise<void> {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    await this.ensureHydrated();
    await this.writeSnapshotToIndexedDB();
  }

  public exportSnapshot(): Record<string, VirtualFsNode> {
    const snapshot: Record<string, VirtualFsNode> = {};
    for (const [k, v] of this.fs.entries()) {
      snapshot[k] = { ...v };
    }
    return snapshot;
  }

  public async importSnapshot(rawSnapshot: unknown): Promise<void> {
    await this.ensureHydrated();
    const sanitized = sanitizeVirtualFsSnapshot(rawSnapshot);
    if (Object.keys(sanitized).length === 0) return;
    this.fs.clear();
    this.loadDefaults();
    for (const [k, v] of Object.entries(sanitized)) {
      this.fs.set(k, v);
    }
    this.localMutations.clear();
    if (this.persistEnabled) {
      if (typeof indexedDB !== "undefined") {
        await this.writeSnapshotToIndexedDB();
      } else {
        this.persistToStorage();
      }
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("workspace-files-updated", {
          detail: { action: "import" },
        })
      );
    }
  }

  public hasCustomFiles(): boolean {
    for (const [path, node] of this.fs.entries()) {
      if (path === "/") continue;
      const defaultNode = DEFAULT_VFS_FILES[path];
      if (!defaultNode) {
        return true;
      }
      if (
        node.type !== defaultNode.type ||
        (node.type === "file" && (node.content || "") !== (defaultNode.content || ""))
      ) {
        return true;
      }
    }
    return false;
  }

  public listDirEntries(
    dirPath: string = "."
  ): { name: string; isDirectory: boolean; isFile: boolean }[] {
    const absDir =
      dirPath === "." || !dirPath
        ? this.cwd
        : normalizePosixPath(this.cwd, dirPath);
    const prefix = absDir === "/" ? "/" : `${absDir}/`;
    const results: { name: string; isDirectory: boolean; isFile: boolean }[] = [];

    for (const [path, node] of this.fs.entries()) {
      if (path === absDir || !path.startsWith(prefix)) continue;
      const rest = path.slice(prefix.length);
      if (!rest || rest.includes("/")) continue;
      results.push({
        name: rest,
        isDirectory: node.type === "dir",
        isFile: node.type === "file",
      });
    }

    return results.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  public readFile(filePath: string): string | null {
    const abs = normalizePosixPath(this.cwd, filePath);
    const node = this.fs.get(abs);
    if (!node || node.type !== "file") return null;
    return node.content || "";
  }

  public writeFile(filePath: string, content: string): void {
    const abs = normalizePosixPath(this.cwd, filePath);
    const parts = abs.split("/").filter(Boolean);
    let curr = "";
    for (let i = 0; i < parts.length - 1; i++) {
      curr += "/" + parts[i];
      if (!this.fs.has(curr)) {
        const dirNode: VirtualFsNode = { type: "dir", updatedAt: Date.now() };
        this.fs.set(curr, dirNode);
        if (!this.isHydrated) this.localMutations.set(curr, dirNode);
      }
    }
    const fileNode: VirtualFsNode = { type: "file", content, updatedAt: Date.now() };
    this.fs.set(abs, fileNode);
    if (!this.isHydrated) this.localMutations.set(abs, fileNode);
    this.persistToStorage();
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("workspace-files-updated", {
          detail: { action: "write", path: abs },
        })
      );
    }
  }

  public removePath(targetPath: string, recursive = false): boolean {
    const abs = normalizePosixPath(this.cwd, targetPath);
    if (abs === "/") return false;
    const node = this.fs.get(abs);
    if (!node) return false;
    if (node.type === "dir") {
      const prefix = `${abs}/`;
      const children = Array.from(this.fs.keys()).filter((k) =>
        k.startsWith(prefix)
      );
      if (children.length > 0 && !recursive) {
        return false;
      }
      for (const c of children) {
        this.fs.delete(c);
        if (!this.isHydrated) this.localMutations.set(c, null);
      }
    }
    this.fs.delete(abs);
    if (!this.isHydrated) this.localMutations.set(abs, null);
    this.persistToStorage();
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("workspace-files-updated", {
          detail: { action: "delete", path: abs },
        })
      );
    }
    return true;
  }

  public getTabCompletions(partialLine: string): string[] {
    const trimmed = partialLine;
    const parts = trimmed.split(/\s+/);
    const last = parts[parts.length - 1] || "";

    if (parts.length <= 1) {
      const builtins = [
        "help",
        "clear",
        "ls",
        "cd",
        "pwd",
        "cat",
        "head",
        "tail",
        "wc",
        "grep",
        "find",
        "mkdir",
        "touch",
        "rm",
        "cp",
        "mv",
        "echo",
        "env",
        "export",
        "which",
        "whoami",
        "uname",
        "date",
        "history",
        "python",
        "python3",
        "py",
        "pip",
        "node",
        "npm",
        "curl",
      ];
      return builtins.filter((b) => b.startsWith(last)).sort();
    }

    const slashIdx = last.lastIndexOf("/");
    if (slashIdx !== -1) {
      const dirPrefix = last.slice(0, slashIdx) || "/";
      const namePrefix = last.slice(slashIdx + 1);
      const entries = this.listDirEntries(dirPrefix);
      const normalizedPrefix = dirPrefix === "/" ? "/" : `${dirPrefix}/`;
      return entries
        .map((e) => `${normalizedPrefix}${e.isDirectory ? `${e.name}/` : e.name}`)
        .filter((full) => full.slice(normalizedPrefix.length).startsWith(namePrefix));
    }

    const entries = this.listDirEntries(".");
    return entries
      .map((e) => (e.isDirectory ? `${e.name}/` : e.name))
      .filter((name) => name.startsWith(last));
  }

  private expandEnvVars(arg: string): string {
    return arg.replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, (_, k) => this.env[k] ?? "");
  }

  public async execute(
    rawCommand: string,
    pythonRunner?: PythonExecutorFn,
    options?: ShellExecutionOptions
  ): Promise<ShellExecutionOutput> {
    await this.ensureHydrated();
    const trimmed = rawCommand.trim();
    if (!trimmed) {
      return { stdout: "", stderr: "", exitCode: 0, cwd: this.cwd };
    }

    this.history.push(trimmed);
    if (this.history.length > 200) {
      this.history.splice(0, this.history.length - 200);
    }

    const tokens = tokenizeShellLine(trimmed);
    // Split sequentially on `;` and `&&`
    const groups: { op: ";" | "&&" | null; tokens: string[] }[] = [];
    let currentTokens: string[] = [];
    let pendingOp: ";" | "&&" | null = null;

    for (const tok of tokens) {
      if (tok === ";" || tok === "&&") {
        if (currentTokens.length > 0) {
          groups.push({ op: pendingOp, tokens: currentTokens });
        }
        pendingOp = tok;
        currentTokens = [];
      } else {
        currentTokens.push(tok);
      }
    }
    if (currentTokens.length > 0) {
      groups.push({ op: pendingOp, tokens: currentTokens });
    }

    let combinedStdout = "";
    let combinedStderr = "";
    let lastExitCode = 0;
    let clearScreen = false;
    let enterPythonRepl = false;

    for (const group of groups) {
      if (group.op === "&&" && lastExitCode !== 0) {
        continue;
      }
      const res = await this.executePipeline(group.tokens, pythonRunner, options);
      if (res.stdout) combinedStdout += res.stdout;
      if (res.stderr) combinedStderr += res.stderr;
      lastExitCode = res.exitCode;
      if (res.clearScreen) clearScreen = true;
      if (res.enterPythonRepl) enterPythonRepl = true;
    }

    return {
      stdout: combinedStdout,
      stderr: combinedStderr,
      exitCode: lastExitCode,
      clearScreen,
      enterPythonRepl,
      cwd: this.cwd,
    };
  }

  private async executePipeline(
    tokens: string[],
    pythonRunner?: PythonExecutorFn,
    options?: ShellExecutionOptions
  ): Promise<ShellExecutionOutput> {
    // Check output redirection (`>` or `>>`) at the tail
    let redirectMode: ">" | ">>" | null = null;
    let redirectTarget: string | null = null;
    const cleanTokens = [...tokens];

    const redirIdx = cleanTokens.findIndex((t) => t === ">" || t === ">>");
    if (redirIdx !== -1 && cleanTokens[redirIdx + 1]) {
      redirectMode = cleanTokens[redirIdx] as ">" | ">>";
      redirectTarget = cleanTokens[redirIdx + 1];
      cleanTokens.splice(redirIdx);
    }

    // Split by `|`
    const stages: string[][] = [];
    let stage: string[] = [];
    for (const tok of cleanTokens) {
      if (tok === "|") {
        if (stage.length > 0) stages.push(stage);
        stage = [];
      } else {
        stage.push(tok);
      }
    }
    if (stage.length > 0) stages.push(stage);

    let stdinText = "";
    let lastOut: ShellExecutionOutput = {
      stdout: "",
      stderr: "",
      exitCode: 0,
      cwd: this.cwd,
    };

    for (const st of stages) {
      lastOut = await this.executeSingleCommand(st, stdinText, pythonRunner, options);
      stdinText = lastOut.stdout;
      if (lastOut.exitCode !== 0 && !lastOut.stdout) {
        break;
      }
    }

    if (redirectMode && redirectTarget && lastOut.exitCode === 0) {
      const existing =
        redirectMode === ">>" ? this.readFile(redirectTarget) ?? "" : "";
      this.writeFile(redirectTarget, existing + lastOut.stdout);
      return { stdout: "", stderr: lastOut.stderr, exitCode: 0, cwd: this.cwd };
    }

    return lastOut;
  }

  private async executeSingleCommand(
    rawArgs: string[],
    stdinText: string,
    pythonRunner?: PythonExecutorFn,
    options?: ShellExecutionOptions
  ): Promise<ShellExecutionOutput> {
    const args = rawArgs.map((a) => this.expandEnvVars(a));
    const cmd = args[0] || "";
    const rest = args.slice(1);

    const ok = (stdout = ""): ShellExecutionOutput => ({
      stdout,
      stderr: "",
      exitCode: 0,
      cwd: this.cwd,
    });
    const err = (stderr: string, exitCode = 1): ShellExecutionOutput => ({
      stdout: "",
      stderr: stderr.endsWith("\n") ? stderr : `${stderr}\n`,
      exitCode,
      cwd: this.cwd,
    });

    switch (cmd) {
      case "help":
        return ok(
          [
            "\x1b[36mwasmsh — Browser POSIX Shell + Pyodide Python Sandbox\x1b[0m",
            "  \x1b[33mpython3\x1b[0m [file.py | -c code]   Run Python in Pyodide WASM (or type 'python' for REPL)",
            "  \x1b[33mnode\x1b[0m [file.js | -e code | -v]   Run JavaScript / inspect package.json scripts",
            "  \x1b[33mcurl\x1b[0m [-s] [-i] [-L] [-o f] url Fetch public HTTP(S) URLs via safe backend proxy",
            "  \x1b[33mls\x1b[0m [-la] [path]                List virtual directory contents",
            "  \x1b[33mcd\x1b[0m [dir]                       Change directory",
            "  \x1b[33mpwd\x1b[0m                            Print working directory",
            "  \x1b[33mcat\x1b[0m <file> | \x1b[33mhead\x1b[0m | \x1b[33mtail\x1b[0m       Read file contents",
            "  \x1b[33mtouch\x1b[0m / \x1b[33mmkdir\x1b[0m / \x1b[33mrm\x1b[0m / \x1b[33mcp\x1b[0m / \x1b[33mmv\x1b[0m   Create, copy, move, or remove virtual files",
            "  \x1b[33mgrep\x1b[0m / \x1b[33mwc\x1b[0m / \x1b[33mfind\x1b[0m               Search text, count lines, locate paths (supports pipes `|` & `>`)",
            "  \x1b[33mclear\x1b[0m                          Clear screen (or Ctrl+L)",
            "",
          ].join("\n")
        );

      case "clear":
        return { stdout: "", stderr: "", exitCode: 0, clearScreen: true, cwd: this.cwd };

      case "pwd":
        return ok(`${this.cwd}\n`);

      case "whoami":
        return ok(`${this.env.USER}\n`);

      case "uname":
        return ok(
          rest.includes("-a")
            ? "wasmsh 1.0.0 Browser-WASM x86_64 Pyodide/WebWorker\n"
            : "wasmsh\n"
        );

      case "date":
        return ok(`${new Date().toUTCString()}\n`);

      case "history":
        return ok(
          this.history.map((h, i) => `  ${String(i + 1).padStart(3)}  ${h}`).join("\n") +
            "\n"
        );

      case "env":
        return ok(
          Object.entries(this.env)
            .map(([k, v]) => `${k}=${v}`)
            .join("\n") + "\n"
        );

      case "export": {
        for (const item of rest) {
          const eq = item.indexOf("=");
          if (eq > 0) {
            this.env[item.slice(0, eq)] = item.slice(eq + 1);
          }
        }
        return ok("");
      }

      case "which": {
        const target = rest[0];
        if (!target) return err("which: missing argument");
        const known = new Set([
          "python",
          "python3",
          "py",
          "node",
          "npm",
          "ls",
          "cd",
          "pwd",
          "cat",
          "mkdir",
          "touch",
          "rm",
          "cp",
          "mv",
          "echo",
          "grep",
          "wc",
          "head",
          "tail",
          "find",
          "curl",
        ]);
        return known.has(target)
          ? ok(`/usr/bin/${target}\n`)
          : err(`${target} not found`);
      }

      case "echo":
        return ok(`${rest.join(" ")}\n`);

      case "cd": {
        const target = rest[0] || "/workspace";
        const next = normalizePosixPath(this.cwd, target);
        const node = this.fs.get(next);
        if (!node) return err(`cd: ${target}: No such file or directory`);
        if (node.type !== "dir") return err(`cd: ${target}: Not a directory`);
        this.cwd = next;
        this.env.PWD = next;
        return ok("");
      }

      case "ls": {
        const flags = new Set<string>();
        let targetDir = ".";
        for (const a of rest) {
          if (a.startsWith("-")) {
            for (const ch of a.slice(1)) flags.add(ch);
          } else {
            targetDir = a;
          }
        }
        const abs = normalizePosixPath(this.cwd, targetDir);
        const node = this.fs.get(abs);
        if (!node) return err(`ls: cannot access '${targetDir}': No such file or directory`);
        if (node.type === "file") {
          return ok(`${targetDir}\n`);
        }
        const entries = this.listDirEntries(targetDir);
        if (flags.has("l")) {
          const lines: string[] = [];
          if (flags.has("a")) {
            lines.push(`drwxr-xr-x  researcher  0  .`);
            lines.push(`drwxr-xr-x  researcher  0  ..`);
          }
          for (const e of entries) {
            const fullPath = abs === "/" ? `/${e.name}` : `${abs}/${e.name}`;
            const size = e.isDirectory
              ? 4096
              : (this.fs.get(fullPath)?.content || "").length;
            const perm = e.isDirectory ? "drwxr-xr-x" : "-rw-r--r--";
            const label = e.isDirectory ? `\x1b[34m${e.name}/\x1b[0m` : e.name;
            lines.push(`${perm}  researcher  ${String(size).padStart(6)}  ${label}`);
          }
          return ok(lines.join("\n") + (lines.length ? "\n" : ""));
        }
        if (entries.length === 0) return ok("");
        return ok(
          entries
            .map((e) => (e.isDirectory ? `\x1b[34m${e.name}/\x1b[0m` : e.name))
            .join("   ") + "\n"
        );
      }

      case "mkdir": {
        const paths = rest.filter((a) => !a.startsWith("-"));
        if (paths.length === 0) return err("mkdir: missing operand");
        for (const p of paths) {
          const abs = normalizePosixPath(this.cwd, p);
          const segments = abs.split("/").filter(Boolean);
          let curr = "";
          for (const seg of segments) {
            curr += "/" + seg;
            if (!this.fs.has(curr)) {
              const dirNode: VirtualFsNode = { type: "dir", updatedAt: Date.now() };
              this.fs.set(curr, dirNode);
              if (!this.isHydrated) this.localMutations.set(curr, dirNode);
            }
          }
        }
        this.persistToStorage();
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("workspace-files-updated", {
              detail: { action: "mkdir" },
            })
          );
        }
        return ok("");
      }

      case "touch": {
        if (rest.length === 0) return err("touch: missing file operand");
        for (const p of rest) {
          const existing = this.readFile(p);
          if (existing === null) {
            this.writeFile(p, "");
          } else {
            this.writeFile(p, existing);
          }
        }
        return ok("");
      }

      case "rm": {
        const recursive = rest.some((a) => a.includes("r") || a.includes("R"));
        const targets = rest.filter((a) => !a.startsWith("-"));
        if (targets.length === 0) return err("rm: missing operand");
        for (const t of targets) {
          const removed = this.removePath(t, recursive);
          if (!removed) {
            return err(`rm: cannot remove '${t}': No such file or non-empty directory`);
          }
        }
        return ok("");
      }

      case "cp": {
        if (rest.length < 2) return err("cp: missing destination file operand");
        const content = this.readFile(rest[0]);
        if (content === null) return err(`cp: cannot stat '${rest[0]}': No such file`);
        this.writeFile(rest[1], content);
        return ok("");
      }

      case "mv": {
        if (rest.length < 2) return err("mv: missing destination file operand");
        const content = this.readFile(rest[0]);
        if (content === null) return err(`mv: cannot stat '${rest[0]}': No such file`);
        this.writeFile(rest[1], content);
        this.removePath(rest[0], true);
        return ok("");
      }

      case "cat": {
        if (rest.length === 0) {
          return ok(stdinText);
        }
        let output = "";
        for (const f of rest) {
          const content = this.readFile(f);
          if (content === null) {
            return err(`cat: ${f}: No such file or directory`);
          }
          output += content.endsWith("\n") || content === "" ? content : `${content}\n`;
        }
        return ok(output);
      }

      case "head":
      case "tail": {
        let count = 10;
        const files: string[] = [];
        for (let i = 0; i < rest.length; i++) {
          if (rest[i] === "-n" && rest[i + 1]) {
            count = Math.max(1, parseInt(rest[++i], 10) || 10);
          } else if (rest[i].startsWith("-") && /^\d+$/.test(rest[i].slice(1))) {
            count = Math.max(1, parseInt(rest[i].slice(1), 10) || 10);
          } else {
            files.push(rest[i]);
          }
        }
        let text = stdinText;
        if (files.length > 0) {
          const content = this.readFile(files[0]);
          if (content === null) return err(`${cmd}: ${files[0]}: No such file or directory`);
          text = content;
        }
        const lines = text.split("\n");
        const sliced = cmd === "head" ? lines.slice(0, count) : lines.slice(-count);
        return ok(sliced.join("\n") + (sliced.length ? "\n" : ""));
      }

      case "wc": {
        const files = rest.filter((a) => !a.startsWith("-"));
        let text = stdinText;
        if (files.length > 0) {
          const content = this.readFile(files[0]);
          if (content === null) return err(`wc: ${files[0]}: No such file`);
          text = content;
        }
        const lines = text ? text.split("\n").length - (text.endsWith("\n") ? 1 : 0) : 0;
        const words = text.trim() ? text.trim().split(/\s+/).length : 0;
        const bytes = text.length;
        if (rest.includes("-l")) return ok(`${lines}\n`);
        return ok(`  ${lines}  ${words}  ${bytes}${files[0] ? ` ${files[0]}` : ""}\n`);
      }

      case "grep": {
        const ignoreCase = rest.includes("-i");
        const positional = rest.filter((a) => !a.startsWith("-"));
        const pattern = positional[0];
        if (!pattern) return err("grep: missing pattern");
        const MAX_GREP_PATTERN_CHARS = 256;
        if (pattern.length > MAX_GREP_PATTERN_CHARS) {
          return err(`grep: pattern exceeds maximum length (${MAX_GREP_PATTERN_CHARS} chars)`, 2);
        }
        if (hasUnsafeRegexQuantifiers(pattern)) {
          return err(`grep: unsafe nested quantifier regex '${pattern}' rejected`, 2);
        }
        let text = stdinText;
        if (positional[1]) {
          const content = this.readFile(positional[1]);
          if (content === null) return err(`grep: ${positional[1]}: No such file`);
          text = content;
        }
        let re: RegExp;
        try {
          re = new RegExp(pattern, ignoreCase ? "i" : "");
        } catch {
          return err(`grep: invalid regular expression '${pattern}'`, 2);
        }
        const matched = text.split("\n").filter((l) => re.test(l));
        return matched.length > 0
          ? ok(matched.join("\n") + "\n")
          : { stdout: "", stderr: "", exitCode: 1, cwd: this.cwd };
      }

      case "find": {
        const startDir = rest[0] ? normalizePosixPath(this.cwd, rest[0]) : this.cwd;
        const prefix = startDir === "/" ? "/" : `${startDir}/`;
        const matches = Array.from(this.fs.keys())
          .filter((p) => p === startDir || p.startsWith(prefix))
          .sort();
        return ok(matches.join("\n") + "\n");
      }

      case "python":
      case "python3":
      case "py": {
        if (rest.includes("-v") || rest.includes("--version") || rest.includes("-V")) {
          return ok("Python 3.11.8 (Pyodide WebAssembly Worker)\n");
        }
        if (rest.length === 0) {
          return {
            stdout:
              "\x1b[33mPython 3.11.8 (Pyodide WASM REPL)\x1b[0m — Type expressions or exit() to return to wasmsh.\n",
            stderr: "",
            exitCode: 0,
            enterPythonRepl: true,
            cwd: this.cwd,
          };
        }

        let pyCode = "";
        if (rest[0] === "-c") {
          pyCode = rest.slice(1).join(" ");
        } else {
          const scriptPath = rest[0];
          const content = this.readFile(scriptPath);
          if (content === null) {
            return err(`python3: can't open file '${scriptPath}': [Errno 2] No such file or directory`, 2);
          }
          pyCode = content;
        }

        if (!pythonRunner) {
          return err("Pyodide worker runner is unavailable in this environment.");
        }

        try {
          const res = await pythonRunner(pyCode);
          let out = res.stdout || "";
          if (res.result && !out.includes(String(res.result))) {
            out += `${out && !out.endsWith("\n") ? "\n" : ""}${res.result}\n`;
          }
          return {
            stdout: out,
            stderr: res.stderr || "",
            exitCode: res.stderr ? 1 : 0,
            cwd: this.cwd,
          };
        } catch (pyErr: any) {
          return err(pyErr?.message || String(pyErr));
        }
      }

      case "pip":
      case "pip3": {
        if (rest[0] === "list") {
          return ok("Pyodide runtime packages: numpy, scipy, sympy, pandas, micropip (auto-loaded on import)\n");
        }
        if (rest[0] === "install") {
          const pkgs = rest.slice(1).filter((p) => !p.startsWith("-"));
          if (!pkgs.length) return err("pip: specify package name(s)");
          if (!pythonRunner) return err("Pyodide runtime unavailable");
          const code = `import micropip\nawait micropip.install(${JSON.stringify(pkgs)})\nprint("Installed: ${pkgs.join(", ")}")`;
          const res = await pythonRunner(code);
          return {
            stdout: res.stdout || "",
            stderr: res.stderr || "",
            exitCode: res.stderr ? 1 : 0,
            cwd: this.cwd,
          };
        }
        return ok("pip 24.0 (Pyodide micropip bridge). Try: pip list | pip install <pkg>\n");
      }

      case "node": {
        if (rest.includes("-v") || rest.includes("--version")) {
          return ok("v22.14.0 (Browser Scoped V8)\n");
        }
        let jsSource = "";
        if (rest[0] === "-e" || rest[0] === "--eval") {
          jsSource = rest.slice(1).join(" ");
        } else if (rest[0]) {
          const content = this.readFile(rest[0]);
          if (content === null) {
            return err(`Error: Cannot find module '${rest[0]}'`);
          }
          jsSource = content;
        } else {
          return err("Usage: node <file.js> | node -e 'console.log(2+2)' | node -v");
        }
        return this.runScopedJavaScript(jsSource);
      }

      case "npm": {
        if (rest[0] === "-v" || rest[0] === "--version") {
          return ok("10.9.2\n");
        }
        if (rest[0] === "run" || rest[0] === "test" || rest[0] === "start") {
          const scriptName = rest[0] === "run" ? rest[1] : rest[0];
          const pkgText = this.readFile("package.json");
          if (!pkgText) return err("npm ERR! Missing package.json in workspace");
          try {
            const pkg = JSON.parse(pkgText);
            if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) {
              return err("npm ERR! Invalid package.json structure");
            }
            const scriptCmd = pkg?.scripts?.[scriptName];
            if (typeof scriptCmd !== "string" || !scriptCmd.trim()) {
              return err(`npm ERR! Missing script: "${scriptName}"`);
            }
            return await this.execute(scriptCmd, pythonRunner);
          } catch (e: any) {
            return err(`npm ERR! Invalid package.json: ${e?.message}`);
          }
        }
        return ok("Usage: npm -v | npm start | npm test | npm run <script>\n");
      }

      case "curl": {
        let silent = false;
        let includeHeaders = false;
        let outFile: string | null = null;
        let rawTargetUrl = "";

        for (let i = 0; i < rest.length; i++) {
          const arg = rest[i];
          if (arg === "-s" || arg === "--silent") {
            silent = true;
          } else if (arg === "-i" || arg === "--include") {
            includeHeaders = true;
          } else if (arg === "-L" || arg === "--location") {
            // Backend /api/web/fetch already follows validated HTTP redirects (max 3 hops)
          } else if (arg === "-o" || arg === "--output") {
            if (!rest[i + 1]) {
              return err("curl: option -o requires a filename argument", 2);
            }
            outFile = rest[++i];
          } else if (arg.startsWith("-") && arg.length > 1 && !arg.startsWith("--")) {
            for (const ch of arg.slice(1)) {
              if (ch === "s") silent = true;
              else if (ch === "i") includeHeaders = true;
              else if (ch === "L") {
                // accepted
              } else if (ch === "o") {
                if (!rest[i + 1]) {
                  return err("curl: option -o requires a filename argument", 2);
                }
                outFile = rest[++i];
              }
            }
          } else if (!arg.startsWith("-") && !rawTargetUrl) {
            rawTargetUrl = arg;
          }
        }

        if (!rawTargetUrl) {
          return err("Usage: curl [-s] [-i] [-L] [-o <file>] <https://url>");
        }

        const normalizedUrl = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawTargetUrl)
          ? rawTargetUrl
          : `https://${rawTargetUrl}`;
        const urlCheck = validateMcpHttpUrl(normalizedUrl, { allowLocalhost: false });
        if (!urlCheck.valid || !urlCheck.url) {
          return err(`curl: (3) ${urlCheck.reason || "Blocked or invalid URL"}`, 3);
        }

        const doFetch = options?.fetchFn ?? globalThis.fetch;
        if (typeof doFetch !== "function") {
          return err("curl: fetch runtime is unavailable", 1);
        }

        try {
          const timeoutSignal =
            typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
              ? AbortSignal.timeout(15000)
              : undefined;
          const response = await doFetch("/api/web/fetch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: urlCheck.url.toString() }),
            signal: timeoutSignal,
          });
          const rawJson = await readBoundedResponseText(response, 2 * 1024 * 1024);
          let payload: any = null;
          try {
            payload = JSON.parse(rawJson);
          } catch {
            return err(`curl: invalid proxy response (HTTP ${response.status})`, 22);
          }

          if (!response.ok || !payload || payload.ok === false) {
            return err(
              `curl: (22) ${payload?.error || `HTTP request failed (${response.status})`}`,
              22
            );
          }

          const bodyContent =
            typeof payload.rawExcerpt === "string" && payload.rawExcerpt.length > 0
              ? payload.rawExcerpt
              : typeof payload.text === "string"
                ? payload.text
                : "";

          let fullOutput = "";
          if (includeHeaders) {
            const headerEntries =
              payload.headers && typeof payload.headers === "object"
                ? Object.entries(payload.headers as Record<string, string>)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join("\n")
                : "";
            fullOutput += `HTTP/1.1 ${payload.status ?? 200} OK\n${headerEntries ? headerEntries + "\n" : ""}\n`;
          }
          fullOutput += bodyContent;
          if (fullOutput && !fullOutput.endsWith("\n")) {
            fullOutput += "\n";
          }

          if (outFile) {
            this.writeFile(outFile, fullOutput);
            return ok(silent ? "" : `Saved ${fullOutput.length} bytes to ${outFile}\n`);
          }

          return ok(fullOutput);
        } catch (fetchErr: any) {
          return err(`curl: ${fetchErr?.message || "Request failed"}`, 7);
        }
      }

      default:
        return err(`wasmsh: ${cmd}: command not found (type 'help' for commands)`, 127);
    }
  }

  private runScopedJavaScript(source: string): ShellExecutionOutput {
    return executeSandboxedJavaScript(source, undefined, this.cwd);
  }
}

export function executeSandboxedJavaScript(
  source: string,
  args?: Record<string, unknown>,
  cwd = "/workspace"
): ShellExecutionOutput {
  const logs: string[] = [];
  const formatValue = (val: unknown, pretty = false): string => {
    if (typeof val === "string") return val;
    if (typeof val === "bigint") return `${val}n`;
    if (typeof val === "symbol") return val.toString();
    if (val instanceof Error) return `${val.name}: ${val.message}`;
    if (typeof val === "object" && val !== null) {
      const seen = new WeakSet<object>();
      try {
        return JSON.stringify(
          val,
          (_key, v) => {
            if (typeof v === "bigint") return `${v}n`;
            if (typeof v === "object" && v !== null) {
              if (seen.has(v)) return "[Circular]";
              seen.add(v);
            }
            return v;
          },
          pretty ? 2 : undefined
        );
      } catch {
        return String(val);
      }
    }
    return String(val);
  };

  const customConsole = {
    log: (...vals: any[]) => logs.push(vals.map((v) => formatValue(v)).join(" ")),
    error: (...vals: any[]) => logs.push(vals.map((v) => formatValue(v)).join(" ")),
    warn: (...vals: any[]) => logs.push(vals.map((v) => formatValue(v)).join(" ")),
  };

  const safeArgs =
    args && typeof args === "object" && !Array.isArray(args)
      ? (() => {
          try {
            return JSON.parse(JSON.stringify(args));
          } catch {
            return {};
          }
        })()
      : {};

  const shadowedGlobals = [
    "console",
    "args",
    "window",
    "document",
    "globalThis",
    "self",
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "fetch",
    "XMLHttpRequest",
    "WebSocket",
    "parent",
    "top",
    "frames",
  ] as const;

  try {
    // Execute inside strict Function scope with shadowed host browser/storage/network globals
    const fn = new Function(...shadowedGlobals, `"use strict";\n${source}`);
    const returnVal = fn(customConsole, safeArgs);
    if (returnVal !== undefined && logs.length === 0) {
      logs.push(formatValue(returnVal, true));
    }
    return {
      stdout: logs.length > 0 ? logs.join("\n") + "\n" : "",
      stderr: "",
      exitCode: 0,
      cwd,
    };
  } catch (err: any) {
    return {
      stdout: logs.length > 0 ? logs.join("\n") + "\n" : "",
      stderr: `${err?.name || "Error"}: ${err?.message || String(err)}\n`,
      exitCode: 1,
      cwd,
    };
  }
}
