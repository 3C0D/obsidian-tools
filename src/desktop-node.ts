import { Platform } from 'obsidian';
import type * as FsModule from 'fs';
import type * as PathModule from 'path';
import type * as OsModule from 'os';

let cachedFs: typeof FsModule | null = null;
let cachedPath: typeof PathModule | null = null;
let cachedOs: typeof OsModule | null = null;

function assertDesktop(): void {
	if (Platform.isMobile) {
		throw new Error('Desktop Node.js APIs are unavailable on mobile');
	}
}

export function getNodeFs(): typeof FsModule {
	assertDesktop();
	if (!cachedFs) {
		cachedFs = require('fs') as typeof FsModule;
	}
	return cachedFs;
}

export function getNodePath(): typeof PathModule {
	assertDesktop();
	if (!cachedPath) {
		cachedPath = require('path') as typeof PathModule;
	}
	return cachedPath;
}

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

async function pathExists(targetPath: string): Promise<boolean> {
	try {
		await getNodeFs().promises.access(targetPath);
		return true;
	} catch {
		return false;
	}
}

async function ensureDir(dirPath: string): Promise<void> {
	await getNodeFs().promises.mkdir(dirPath, { recursive: true });
}

async function remove(targetPath: string): Promise<void> {
	await getNodeFs().promises.rm(targetPath, { recursive: true, force: true });
}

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

async function readJson<T = Record<string, unknown>>(filePath: string): Promise<T> {
	const content = await getNodeFs().promises.readFile(filePath, 'utf8');
	return JSON.parse(content) as T;
}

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
