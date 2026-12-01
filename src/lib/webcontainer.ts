import { WebContainer } from '@webcontainer/api';
import { VirtualShellEngine } from './wasmShell';
import { normalizeSafeVirtualPath } from './serverSecurity';

let webcontainerInstance: WebContainer | null = null;
let bootPromise: Promise<WebContainer> | null = null;
let bootError: Error | null = null;
let sharedShellEngine: VirtualShellEngine | null = null;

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
  return Boolean(window.crossOriginIsolated);
};

export const getWebContainer = async (): Promise<WebContainer> => {
  if (webcontainerInstance) {
    return webcontainerInstance;
  }
  
  if (bootError) {
    bootError = null;
    bootPromise = null;
  }

  if (!bootPromise) {
    bootPromise = WebContainer.boot()
      .then((instance) => {
        webcontainerInstance = instance;
        return instance;
      })
      .catch((err) => {
        bootError = err;
        bootPromise = null;
        throw err;
      });
  }
  
  return bootPromise;
};

/**
 * Cleanly teardown the active WebContainer instance.
 */
export const resetWebContainer = async (): Promise<void> => {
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
    getWasmShell().writeFile(safePath, contents);
    return;
  }
  const wc = await getWebContainer();
  await wc.fs.writeFile(safePath, contents);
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
    const content = getWasmShell().readFile(safePath);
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
    return getWasmShell().listDirEntries(safeDir);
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
    return getWasmShell().removePath(safePath, true);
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

