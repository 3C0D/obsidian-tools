import { existsSync, readFileSync, statSync } from 'fs';
import { Platform } from 'obsidian';
import * as path from 'path';
import * as os from 'os';
import type { ObsidianJsonConfig } from './interfaces.ts';

interface ElectronRemoteLike {
  app?: {
    getPath?: (name: string) => string;
  };
}

/**
 * Tries to retrieve Electron's userData directory via `@electron/remote` or legacy `window.electron.remote`.
 */
function tryGetElectronUserData(): string | null {
  try {
    const remote = require('@electron/remote') as ElectronRemoteLike | undefined;
    const userData = remote?.app?.getPath?.('userData');
    if (typeof userData === 'string' && userData.trim().length > 0) {
      return userData;
    }
  } catch {
    // Ignore when @electron/remote is unavailable
  }

  try {
    const win = window as unknown as { electron?: { remote?: ElectronRemoteLike } };
    const userData = win.electron?.remote?.app?.getPath?.('userData');
    if (typeof userData === 'string' && userData.trim().length > 0) {
      return userData;
    }
  } catch {
    // Ignore when electron.remote throws on newer Electron versions
  }

  return null;
}

/**
 * Returns the path to the `obsidian.json` config file.
 * Uses Electron's `userData` path when available, then OS-specific fallbacks
 * including `APPDATA`, `XDG_CONFIG_HOME`, and Linux Flatpak.
 */
function getVaultsConfigPath(): string | null {
  const userData = tryGetElectronUserData();
  if (userData) {
    const electronConfigPath = path.join(userData, 'obsidian.json');
    if (existsSync(electronConfigPath)) {
      return electronConfigPath;
    }
  }

  const userDir = os.homedir();
  if (Platform.isWin) {
    const appData = process.env.APPDATA || path.join(userDir, 'AppData', 'Roaming');
    return path.join(appData, 'obsidian', 'obsidian.json');
  }
  if (Platform.isMacOS) {
    return path.join(
      userDir,
      'Library',
      'Application Support',
      'obsidian',
      'obsidian.json'
    );
  }
  if (Platform.isLinux) {
    const candidates: string[] = [];
    const xdgConfigHome = process.env.XDG_CONFIG_HOME;
    if (xdgConfigHome && path.isAbsolute(xdgConfigHome)) {
      candidates.push(path.join(xdgConfigHome, 'obsidian', 'obsidian.json'));
    }
    candidates.push(path.join(userDir, '.config', 'obsidian', 'obsidian.json'));
    candidates.push(
      path.join(
        userDir,
        '.var',
        'app',
        'md.obsidian.Obsidian',
        'config',
        'obsidian',
        'obsidian.json'
      )
    );
    return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0];
  }
  return null;
}

/**
 * Normalizes a vault path for reliable equality comparisons across OSes.
 * Resolves separators/trailing slashes and lowercases on Windows.
 */
export function normalizeVaultPath(vaultPath: string): string {
  const resolved = path.resolve(vaultPath);
  return Platform.isWin ? resolved.toLowerCase() : resolved;
}

/**
 * Checks whether a path exists and points to a directory.
 */
function isExistingDirectory(dirPath: string): boolean {
  try {
    return statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Returns deduplicated paths of all existing vaults listed in `obsidian.json`.
 */
export function getVaultPaths(): string[] {
  try {
    const configPath = getVaultsConfigPath();
    if (!configPath || !existsSync(configPath)) return [];

    const parsed: unknown = JSON.parse(readFileSync(configPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return [];

    const config = parsed as Partial<ObsidianJsonConfig>;
    if (!config.vaults || typeof config.vaults !== 'object' || Array.isArray(config.vaults)) {
      return [];
    }

    const seen = new Set<string>();
    const paths: string[] = [];
    for (const entry of Object.values(config.vaults)) {
      if (!entry || typeof entry !== 'object') continue;
      if (typeof entry.path !== 'string' || entry.path.trim().length === 0) continue;
      if (!isExistingDirectory(entry.path)) continue;

      const normalized = normalizeVaultPath(entry.path);
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      paths.push(entry.path);
    }
    return paths;
  } catch {
    return [];
  }
}
