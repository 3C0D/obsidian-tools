import { Platform } from 'obsidian';
import type * as FsModule from 'fs';
import type * as PathModule from 'path';
import type * as OsModule from 'os';

let cachedFs: typeof FsModule | null = null;
let cachedPath: typeof PathModule | null = null;
let cachedOs: typeof OsModule | null = null;

/**
 * Throws when invoked on mobile, where Node.js built-ins (`fs`, `path`, `os`) do not exist.
 */
function assertDesktop(): void {
	if (Platform.isMobile) {
		throw new Error('Desktop Node.js APIs are unavailable on mobile');
	}
}

/**
 * Lazily loads and caches Node's `fs` module on desktop only.
 * Keeping `require('fs')` inside a function prevents esbuild from running it at bundle load on mobile.
 */
export function getNodeFs(): typeof FsModule {
	assertDesktop();
	if (!cachedFs) {
		cachedFs = require('fs') as typeof FsModule;
	}
	return cachedFs;
}

/**
 * Lazily loads and caches Node's `path` module on desktop only.
 */
export function getNodePath(): typeof PathModule {
	assertDesktop();
	if (!cachedPath) {
		cachedPath = require('path') as typeof PathModule;
	}
	return cachedPath;
}

/**
 * Lazily loads and caches Node's `os` module on desktop only.
 */
export function getNodeOs(): typeof OsModule {
	assertDesktop();
	if (!cachedOs) {
		cachedOs = require('os') as typeof OsModule;
	}
	return cachedOs;
}

export interface CopyOptions {
	overwrite?: boolean;
}

export interface MoveOptions {
	overwrite?: boolean;
}

export interface WriteJsonOptions {
	spaces?: number;
}

/**
 * Desktop-only replacement for `fs-extra.pathExists` using native `fs.promises.access`.
 */
async function pathExists(targetPath: string): Promise<boolean> {
	try {
		await getNodeFs().promises.access(targetPath);
		return true;
	} catch {
		return false;
	}
}

/**
 * Desktop-only recursive directory creation (`mkdir -p`) using native `fs.promises`.
 */
async function ensureDir(dirPath: string): Promise<void> {
	await getNodeFs().promises.mkdir(dirPath, { recursive: true });
}

/**
 * Desktop-only recursive deletion (no-op if the path does not exist) using native `fs.promises.rm`.
 */
async function remove(targetPath: string): Promise<void> {
	await getNodeFs().promises.rm(targetPath, { recursive: true, force: true });
}

/**
 * Desktop-only recursive file/directory copy built on native `fs.promises`.
 * When `overwrite` is `false`, existing destination files are silently preserved (matching `fs-extra`).
 */
async function copy(
	src: string,
	dest: string,
	options: CopyOptions = {}
): Promise<void> {
	const overwrite = options.overwrite ?? true;
	const fs = getNodeFs();
	const path = getNodePath();
	const srcStats = await fs.promises.stat(src);

	if (srcStats.isDirectory()) {
		await ensureDir(dest);
		const entries = await fs.promises.readdir(src);
		for (const entry of entries) {
			await copy(path.join(src, entry), path.join(dest, entry), { overwrite });
		}
		return;
	}

	if (!overwrite && (await pathExists(dest))) {
		return;
	}
	await ensureDir(path.dirname(dest));
	await fs.promises.copyFile(src, dest);
}

/**
 * Desktop-only move built on native `fs.promises`.
 * Throws if destination exists and `overwrite` is `false`; falls back to copy+remove on `EXDEV` (cross-drive moves).
 */
async function move(
	src: string,
	dest: string,
	options: MoveOptions = {}
): Promise<void> {
	const overwrite = options.overwrite ?? false;
	const fs = getNodeFs();
	const path = getNodePath();
	const destExists = await pathExists(dest);

	if (destExists && !overwrite) {
		throw new Error(`Destination already exists: ${dest}`);
	}

	await ensureDir(path.dirname(dest));
	if (destExists && overwrite) {
		await remove(dest);
	}

	try {
		await fs.promises.rename(src, dest);
	} catch (error) {
		if ((error as NodeJS.ErrnoException)?.code === 'EXDEV') {
			await copy(src, dest, { overwrite });
			await remove(src);
			return;
		}
		throw error;
	}
}

/**
 * Desktop-only JSON file reader built on native `fs.promises.readFile`.
 */
async function readJson<T = Record<string, unknown>>(filePath: string): Promise<T> {
	const content = await getNodeFs().promises.readFile(filePath, 'utf8');
	return JSON.parse(content) as T;
}

/**
 * Desktop-only JSON file writer; creates missing parent directories automatically.
 */
async function writeJson(
	filePath: string,
	data: unknown,
	options: WriteJsonOptions = {}
): Promise<void> {
	const path = getNodePath();
	await ensureDir(path.dirname(filePath));
	const serialized = JSON.stringify(data, null, options.spaces ?? 0) + '\n';
	await getNodeFs().promises.writeFile(filePath, serialized, 'utf8');
}

/**
 * Desktop-only filesystem helpers backed by lazy native Node.js `fs` (replaces `fs-extra`).
 * Do not call any method on mobile; gate callers with `Platform.isMobile`.
 */
export const desktopFs = {
	pathExists,
	ensureDir,
	remove,
	copy,
	move,
	readJson,
	writeJson,
	stat: (targetPath: string): Promise<FsModule.Stats> =>
		getNodeFs().promises.stat(targetPath),
	readdir: ((
		dirPath: string,
		options?: { withFileTypes?: boolean }
	): Promise<string[] | FsModule.Dirent[]> => {
		const fs = getNodeFs();
		if (options?.withFileTypes) {
			return fs.promises.readdir(dirPath, { withFileTypes: true });
		}
		return fs.promises.readdir(dirPath);
	}) as {
		(dirPath: string): Promise<string[]>;
		(dirPath: string, options: { withFileTypes: true }): Promise<FsModule.Dirent[]>;
	},
	existsSync: (targetPath: string): boolean => getNodeFs().existsSync(targetPath),
	readFileSync: (filePath: string, encoding: BufferEncoding): string =>
		getNodeFs().readFileSync(filePath, encoding),
	realpathSyncNative: (targetPath: string): string => {
		const fs = getNodeFs();
		return fs.realpathSync.native
			? fs.realpathSync.native(targetPath)
			: fs.realpathSync(targetPath);
	},
	readdirSync: ((
		dirPath: string,
		options?: { withFileTypes?: boolean }
	): string[] | FsModule.Dirent[] => {
		const fs = getNodeFs();
		if (options?.withFileTypes) {
			return fs.readdirSync(dirPath, { withFileTypes: true });
		}
		return fs.readdirSync(dirPath);
	}) as {
		(dirPath: string): string[];
		(dirPath: string, options: { withFileTypes: true }): FsModule.Dirent[];
	}
};
