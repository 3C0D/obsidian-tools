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
	exclusive?: boolean;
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
 * Checks whether a path exists without following symlinks (detects broken symlinks safely).
 */
async function lstatExists(targetPath: string): Promise<FsModule.Stats | null> {
	try {
		return await getNodeFs().promises.lstat(targetPath);
	} catch {
		return null;
	}
}

/**
 * Resolves a path via native `realpath` when available, falling back to `path.resolve`.
 * Lowercases on Windows so drive/name casing comparisons stay consistent.
 */
async function canonicalizePath(targetPath: string): Promise<string> {
	const fs = getNodeFs();
	const path = getNodePath();
	let resolved = path.resolve(targetPath);
	const missingParts: string[] = [];
	let probe = resolved;

	while (true) {
		try {
			const real = fs.realpathSync.native
				? fs.realpathSync.native(probe)
				: await fs.promises.realpath(probe);
			resolved = missingParts.length
				? path.join(real, ...missingParts.reverse())
				: real;
			break;
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code;
			if (code !== 'ENOENT' && code !== 'ENOTDIR') {
				console.warn(`Unable to canonicalize path "${targetPath}":`, error);
				break;
			}
			const parent = path.dirname(probe);
			if (parent === probe) break;
			missingParts.push(path.basename(probe));
			probe = parent;
		}
	}

	const normalized = path.normalize(resolved);
	return Platform.isWin ? normalized.toLowerCase() : normalized;
}

/**
 * Returns `true` when `src` and `dest` point to the same underlying filesystem entry
 * (handles symlinks, hardlinks/inodes, and case-insensitive paths).
 */
async function isSameEntry(
	src: string,
	dest: string,
	srcLstats: FsModule.Stats,
	destLstats: FsModule.Stats
): Promise<boolean> {
	if (srcLstats.ino !== 0 && srcLstats.dev === destLstats.dev && srcLstats.ino === destLstats.ino) {
		return true;
	}
	return (await canonicalizePath(src)) === (await canonicalizePath(dest));
}

/**
 * Returns `true` when `child` is strictly inside `parent` using canonicalized paths.
 */
async function isDescendantPath(parent: string, child: string): Promise<boolean> {
	const path = getNodePath();
	const canonicalParent = await canonicalizePath(parent);
	const canonicalChild = await canonicalizePath(child);
	const rel = path.relative(canonicalParent, canonicalChild);
	return (
		rel !== '' &&
		rel !== '..' &&
		!rel.startsWith(`..${path.sep}`) &&
		!path.isAbsolute(rel)
	);
}

/**
 * Moves an existing destination aside to a temporary sibling path while `action` runs.
 * Removes the backup on success, or restores it if `action` throws.
 */
async function replaceWithBackup(
	dest: string,
	action: () => Promise<void>
): Promise<void> {
	const fs = getNodeFs();
	const backupPath = `${dest}.tmp-backup-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
	await fs.promises.rename(dest, backupPath);
	try {
		await action();
		await remove(backupPath);
	} catch (error) {
		try {
			await remove(dest);
			await fs.promises.rename(backupPath, dest);
		} catch (restoreErr) {
			console.error(
				`Failed to restore backup "${backupPath}" to "${dest}":`,
				restoreErr
			);
		}
		throw error;
	}
}

/**
 * Creates an `EEXIST` error matching Node's filesystem error shape.
 */
function createExistsError(dest: string): NodeJS.ErrnoException {
	const err = new Error(`File already exists: ${dest}`) as NodeJS.ErrnoException;
	err.code = 'EEXIST';
	return err;
}

/**
 * Desktop-only recursive file/directory copy built on native `fs.promises`.
 * Uses `lstat` to avoid following circular or broken symlinks (recreates symlinks in place).
 * When `overwrite` is `false`, existing destination entries are silently preserved unless
 * `exclusive` is `true`, in which case `COPYFILE_EXCL` raises `EEXIST` instead of skipping.
 */
async function copy(
	src: string,
	dest: string,
	options: CopyOptions = {},
	visitedDirs: Set<string> = new Set()
): Promise<void> {
	const overwrite = options.overwrite ?? true;
	const exclusive = Boolean(options.exclusive && !overwrite);
	const fs = getNodeFs();
	const path = getNodePath();
	const srcLstats = await fs.promises.lstat(src);
	const destLstats = await lstatExists(dest);

	if (destLstats && (await isSameEntry(src, dest, srcLstats, destLstats))) {
		if (exclusive) throw createExistsError(dest);
		return;
	}

	if (srcLstats.isSymbolicLink()) {
		if (!overwrite && destLstats) {
			if (exclusive) throw createExistsError(dest);
			return;
		}
		await ensureDir(path.dirname(dest));
		const linkTarget = await fs.promises.readlink(src);
		let linkType: 'dir' | 'file' | undefined;
		try {
			const targetStats = await fs.promises.stat(src);
			linkType = targetStats.isDirectory() ? 'dir' : 'file';
		} catch {
			// Broken symlink: preserve the link target without a type hint
		}
		const createLink = async (): Promise<void> => {
			await fs.promises.symlink(linkTarget, dest, linkType);
		};
		if (overwrite && destLstats) {
			await replaceWithBackup(dest, createLink);
		} else {
			await createLink();
		}
		return;
	}

	if (srcLstats.isDirectory()) {
		if (visitedDirs.size === 0 && (await isDescendantPath(src, dest))) {
			throw new Error(`Cannot copy directory "${src}" into itself ("${dest}")`);
		}
		const canonicalSrc = await canonicalizePath(src);
		if (visitedDirs.has(canonicalSrc)) {
			return;
		}
		visitedDirs.add(canonicalSrc);
		try {
			if (destLstats && !destLstats.isDirectory()) {
				if (exclusive) throw createExistsError(dest);
				if (!overwrite) return;
				await remove(dest);
			}
			await ensureDir(dest);
			const entries = await fs.promises.readdir(src);
			for (const entry of entries) {
				await copy(
					path.join(src, entry),
					path.join(dest, entry),
					{ overwrite, exclusive },
					visitedDirs
				);
			}
		} finally {
			visitedDirs.delete(canonicalSrc);
		}
		return;
	}

	if (!overwrite && destLstats && !exclusive) {
		return;
	}
	await ensureDir(path.dirname(dest));
	await fs.promises.copyFile(
		src,
		dest,
		exclusive ? fs.constants.COPYFILE_EXCL : 0
	);
}

/**
 * Desktop-only move built on native `fs.promises`.
 * Never deletes `dest` when it refers to the same entry as `src` or lies inside `src`.
 * Moves an existing destination directory/type-mismatched entry aside to a temporary backup
 * before renaming/copying so a failed move restores the original destination cleanly.
 * Falls back to copy+remove on `EXDEV` (cross-drive moves).
 */
async function move(
	src: string,
	dest: string,
	options: MoveOptions = {}
): Promise<void> {
	const overwrite = options.overwrite ?? false;
	const fs = getNodeFs();
	const path = getNodePath();
	const srcLstats = await fs.promises.lstat(src);
	const destLstats = await lstatExists(dest);

	if (destLstats && (await isSameEntry(src, dest, srcLstats, destLstats))) {
		return;
	}

	if (srcLstats.isDirectory() && (await isDescendantPath(src, dest))) {
		throw new Error(`Cannot move directory "${src}" into itself ("${dest}")`);
	}

	if (destLstats && !overwrite) {
		throw createExistsError(dest);
	}

	await ensureDir(path.dirname(dest));

	const needsBackup = Boolean(
		destLstats &&
			overwrite &&
			(destLstats.isDirectory() ||
				destLstats.isSymbolicLink() ||
				destLstats.isDirectory() !== srcLstats.isDirectory())
	);

	const performMove = async (): Promise<void> => {
		try {
			await fs.promises.rename(src, dest);
		} catch (error) {
			if ((error as NodeJS.ErrnoException)?.code === 'EXDEV') {
				await copy(src, dest, { overwrite, exclusive: !overwrite });
				await remove(src);
			} else {
				throw error;
			}
		}
	};

	if (needsBackup) {
		await replaceWithBackup(dest, performMove);
	} else {
		await performMove();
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
	lstatExists,
	ensureDir,
	remove,
	copy,
	move,
	readJson,
	writeJson,
	stat: (targetPath: string): Promise<FsModule.Stats> =>
		getNodeFs().promises.stat(targetPath),
	lstat: (targetPath: string): Promise<FsModule.Stats> =>
		getNodeFs().promises.lstat(targetPath),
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
