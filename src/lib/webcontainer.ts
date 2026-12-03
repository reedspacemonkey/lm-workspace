import { WebContainer } from '@webcontainer/api';
import { VirtualShellEngine } from './wasmShell';
import { normalizeSafeVirtualPath } from './serverSecurity';

let webcontainerInstance: WebContainer | null = null;
let bootPromise: Promise<WebContainer> | null = null;
let bootError: Error | null = null;
let sharedShellEngine: VirtualShellEngine | null = null;
let webcontainerFallbackActive = false;

export const getWasmShell = (): VirtualShellEngine => {
  if (!sharedShellEngine) {
    sharedShellEngine = new VirtualShellEngine(true);
  }
  return sharedShellEngine;
};

/**
 * Check if the current browser execution context supports WebContainers.
 * WebContainers require SharedArrayBuffer and cross-origin isolation (COOP/COEP).
 */
export const isWebContainerSupported = (): boolean => {
  if (typeof window === 'undefined') return false;
  return Boolean(window.crossOriginIsolated) && !webcontainerFallbackActive;
};

export const setWebContainerFallback = (enabled: boolean): void => {
  webcontainerFallbackActive = enabled;
  if (enabled) {
    bootPromise = null;
  }
};

export const isWebContainerFallbackActive = (): boolean => webcontainerFallbackActive;

export const getWebContainer = async (timeoutMs: number = 4000): Promise<WebContainer> => {
  if (webcontainerInstance) {
    return webcontainerInstance;
  }

  if (!isWebContainerSupported()) {
    throw new Error('WebContainer runtime unavailable; using wasmsh fallback.');
  }

  if (bootError) {
    bootError = null;
    bootPromise = null;
  }

  if (!bootPromise) {
    const rawBoot = WebContainer.boot()
      .then((instance) => {
        if (webcontainerFallbackActive) {
          throw new Error('WebContainer boot superseded by wasmsh fallback.');
        }
        webcontainerInstance = instance;
        return instance;
      })
      .catch((err) => {
        bootError = err instanceof Error ? err : new Error(String(err));
        webcontainerFallbackActive = true;
        bootPromise = null;
        throw bootError;
      });

    if (timeoutMs > 0) {
      let timerId: ReturnType<typeof setTimeout> | null = null;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timerId = setTimeout(() => {
          const timeoutErr = new Error(`WebContainer boot timed out after ${timeoutMs}ms`);
          bootError = timeoutErr;
          webcontainerFallbackActive = true;
          bootPromise = null;
          reject(timeoutErr);
        }, timeoutMs);
      });
      bootPromise = Promise.race([rawBoot, timeoutPromise]).finally(() => {
        if (timerId !== null) clearTimeout(timerId);
      });
    } else {
      bootPromise = rawBoot;
    }
  }

  return bootPromise;
};

/**
 * Cleanly teardown the active WebContainer instance.
 */
export const resetWebContainer = async (): Promise<void> => {
  webcontainerFallbackActive = false;
  if (webcontainerInstance) {
    try {
      await webcontainerInstance.teardown();
    } catch {
      // ignore teardown errors
    }
    webcontainerInstance = null;
    bootPromise = null;
    bootError = null;
  }
};

/**
 * Write a file into WebContainer or the fallback wasmShell virtual file system.
 */
export const writeVirtualFile = async (filePath: string, contents: string): Promise<void> => {
  const safePath = normalizeSafeVirtualPath(filePath);
  if (!safePath || safePath === '.') {
    throw new Error('Invalid virtual file path: traversal segments or null bytes are not permitted.');
  }
  if (!isWebContainerSupported()) {
    const shell = getWasmShell();
    await shell.ensureHydrated();
    shell.writeFile(safePath, contents);
    return;
  }
  const wc = await getWebContainer();
  const parts = safePath.split('/');
  if (parts.length > 1) {
    const dir = parts.slice(0, -1).join('/');
    if (dir) {
      await wc.fs.mkdir(dir, { recursive: true });
    }
  }
  await wc.fs.writeFile(safePath, contents);
};

/**
 * Execute a shell command inside WebContainer or the unified wasmsh + Pyodide virtual shell.
 */
export const executeVirtualCommand = async (
  command: string,
  maxOutputChars: number = 256 * 1024
): Promise<{ output: string; exitCode: number; truncated?: boolean }> => {
  if (!isWebContainerSupported()) {
    const { runPythonCode } = await import('./pythonRunner');
    const shell = getWasmShell();
    await shell.ensureHydrated();
    const res = await shell.execute(command, (code, onStatus) =>
      runPythonCode(code, onStatus, 60000)
    );
    let combined = [res.stdout, res.stderr]
      .filter(Boolean)
      .join(res.stdout && res.stderr ? '\n' : '');
    let truncated = false;
    if (combined.length > maxOutputChars) {
      combined =
        combined.slice(0, maxOutputChars) + '\n...[output truncated at 256 KB]';
      truncated = true;
    }
    return {
      output: combined,
      exitCode: res.exitCode,
      truncated: truncated || undefined,
    };
  }

  const wc = await getWebContainer();
  const shell = await wc.spawn('jsh', ['-c', command]);

  let output = '';
  let truncated = false;
  const pipePromise = shell.output
    .pipeTo(
      new WritableStream({
        write(data) {
          if (truncated) return;
          const chunk = String(data);
          if (output.length + chunk.length > maxOutputChars) {
            output +=
              chunk.slice(0, Math.max(0, maxOutputChars - output.length)) +
              '\n...[output truncated at 256 KB]';
            truncated = true;
          } else {
            output += chunk;
          }
        },
      })
    )
    .catch(() => {});

  const exitCode = await shell.exit;
  await Promise.race([pipePromise, new Promise<void>((r) => setTimeout(r, 40))]);
  return {
    output,
    exitCode,
    truncated: truncated || undefined,
  };
};

/**
 * Read a file from WebContainer or the fallback wasmShell virtual file system.
 */
export const readVirtualFile = async (filePath: string): Promise<string> => {
  const safePath = normalizeSafeVirtualPath(filePath);
  if (!safePath || safePath === '.') {
    throw new Error('Invalid virtual file path: traversal segments or null bytes are not permitted.');
  }
  if (!isWebContainerSupported()) {
    const shell = getWasmShell();
    await shell.ensureHydrated();
    const content = shell.readFile(safePath);
    if (content === null) {
      throw new Error(`ENOENT: no such file or directory '${safePath}'`);
    }
    return content;
  }
  const wc = await getWebContainer();
  return await wc.fs.readFile(safePath, 'utf-8');
};

/**
 * List files and directories from WebContainer or the fallback wasmShell virtual file system.
 */
export const listVirtualFiles = async (
  dirPath: string = '.'
): Promise<{ name: string; isDirectory: boolean; isFile: boolean }[]> => {
  const safeDir = normalizeSafeVirtualPath(dirPath);
  if (!safeDir) {
    throw new Error('Invalid virtual directory path: traversal segments or null bytes are not permitted.');
  }
  if (!isWebContainerSupported()) {
    const shell = getWasmShell();
    await shell.ensureHydrated();
    return shell.listDirEntries(safeDir);
  }
  const wc = await getWebContainer();
  try {
    const entries = await wc.fs.readdir(safeDir, { withFileTypes: true });
    return entries.map((e) => ({
      name: e.name,
      isDirectory: e.isDirectory(),
      isFile: e.isFile(),
    }));
  } catch {
    const rawEntries = await wc.fs.readdir(safeDir);
    return rawEntries.map((name) => ({
      name,
      isDirectory: false,
      isFile: true,
    }));
  }
};

/**
 * Remove a file or directory from WebContainer or the fallback wasmShell virtual file system.
 */
export const removeVirtualFile = async (targetPath: string): Promise<boolean> => {
  const safePath = normalizeSafeVirtualPath(targetPath);
  if (!safePath || safePath === '.') {
    throw new Error('Invalid virtual target path: traversal segments or null bytes are not permitted.');
  }
  if (!isWebContainerSupported()) {
    const shell = getWasmShell();
    await shell.ensureHydrated();
    return shell.removePath(safePath, true);
  }
  const wc = await getWebContainer();
  try {
    await wc.fs.rm(safePath, { recursive: true, force: true });
    return true;
  } catch {
    const proc = await wc.spawn('rm', ['-rf', safePath]);
    const exitCode = await proc.exit;
    return exitCode === 0;
  }
};

