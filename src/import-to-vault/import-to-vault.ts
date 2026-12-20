import { App, type EventRef, Menu, Notice, Platform, TFolder } from 'obsidian';
import { desktopFs, getNodePath } from '../desktop-node.ts';
import type Tools from '../main.ts';
import { getIncrementedFilePath } from '../move-ou-from-vault/copy-move-out-of-vault.ts';
import {
	openImportSourceModal,
	openTransferConfirmModal
} from '../common/transfer-modals.ts';
import {
	getVaultBasePath,
	isPathInside,
	normalizeVaultPath,
	picker
} from '../utils.ts';

const IMPORT_COMMAND_IDS = ['import-to-vault'] as const;
const INVALID_OBSIDIAN_CHARS = /[#^\[\]|]/g;

let importMenuEventRef: EventRef | null = null;

export function addImportToVault(this: Tools, app: App): void {
	this.addCommand({
		id: 'import-to-vault',
		name: 'Import to Vault',
		callback: async () => {
			await importToVault(app);
		}
	});

	if (!importMenuEventRef) {
		importMenuEventRef = app.workspace.on('file-menu', createMTVFolderMenu(app));
		this.registerEvent(importMenuEventRef);
		this.register(() => {
			importMenuEventRef = null;
		});
	}
}

export function removeImportToVault(app: App): void {
	for (const id of IMPORT_COMMAND_IDS) {
		app.commands.removeCommand(`obsidian-my-tools:${id}`);
	}
	if (importMenuEventRef) {
		app.workspace.offref(importMenuEventRef);
		importMenuEventRef = null;
	}
}

/**
 * Strips Obsidian-forbidden filename characters (`#`, `^`, `[`, `]`, `|`) while preserving file extensions.
 * Directories keep their full name intact even if it contains dots.
 */
function sanitizeObsidianName(name: string, isDirectory: boolean): string {
	const path = getNodePath();
	const parsed = isDirectory ? { name, ext: '' } : path.parse(name);
	const cleanedBase = parsed.name
		.replace(INVALID_OBSIDIAN_CHARS, '')
		.replace(/\s+/g, ' ')
		.trim();
	const safeBase = cleanedBase || 'untitled';
	return `${safeBase}${parsed.ext}`;
}

/**
 * Desktop-only import flow that copies or moves external OS files/folders (or items from another vault) into the current vault.
 * Uses native `fs` via `desktopFs` and sanitizes invalid Obsidian filename characters recursively.
 */
export async function importToVault(app: App, postPath?: string): Promise<void> {
	const sourceChoice = await openImportSourceModal(app);
	if (!sourceChoice) return;

	const path = getNodePath();
	const isDirectory = sourceChoice.kind === 'folders';
	const msg = `Choose ${isDirectory ? 'folder(s)' : 'file(s)'} to import`;
	const selectedPaths = (await picker(
		msg,
		isDirectory
			? ['openDirectory', 'multiSelections']
			: ['openFile', 'multiSelections'],
		sourceChoice.defaultPath
	)) as string[] | undefined;

	if (!selectedPaths || !selectedPaths.length) return;

	const vaultPath = getVaultBasePath(app);
	const destinationPath = postPath ? path.join(vaultPath, postPath) : vaultPath;
	const destinationLabel = postPath && postPath !== '/' ? postPath : 'Vault root';

	const conflictingNames: string[] = [];
	for (const srcPath of selectedPaths) {
		const rawName = path.basename(srcPath);
		const safeName = sanitizeObsidianName(rawName, isDirectory);
		if (await desktopFs.pathExists(path.join(destinationPath, safeName))) {
			conflictingNames.push(safeName);
		}
	}

	const confirm = await openTransferConfirmModal(app, {
		mode: 'import',
		itemCount: selectedPaths.length,
		destinationLabel,
		conflictingNames,
		initialMove: false
	});
	if (!confirm) return;

	const pastOption =
		confirm.collisionMode === 'overwrite'
			? 1
			: confirm.collisionMode === 'increment'
				? 2
				: 0;

	await processFiles(selectedPaths, destinationPath, confirm.move, pastOption);
}

/**
 * Returns a filesystem-appropriate key for detecting filename collisions after sanitization.
 */
function collisionKey(name: string): string {
	return Platform.isWin || Platform.isMacOS ? name.toLowerCase() : name;
}

/**
 * Recursively checks whether a file or any descendant inside a folder needs Obsidian character sanitization (desktop-only `fs`).
 * Uses `lstat` so broken or circular symlinks are neither followed nor crash the check.
 */
async function entryNeedsSanitization(srcPath: string): Promise<boolean> {
	const path = getNodePath();
	const stats = await desktopFs.lstat(srcPath);
	const rawName = path.basename(srcPath);
	if (stats.isSymbolicLink()) {
		return sanitizeObsidianName(rawName, false) !== rawName;
	}
	if (sanitizeObsidianName(rawName, stats.isDirectory()) !== rawName) {
		return true;
	}
	if (!stats.isDirectory()) return false;

	const children = await desktopFs.readdir(srcPath);
	for (const child of children) {
		if (await entryNeedsSanitization(path.join(srcPath, child))) {
			return true;
		}
	}
	return false;
}

/**
 * Recursively copies a directory on desktop while sanitizing unsafe file and folder names,
 * aborting on post-sanitization name collisions and counting renamed or skipped entries.
 */
async function copyDirectorySanitized(
	srcDir: string,
	destDir: string,
	overwrite: boolean,
	stats: { renamedCount: number; skippedCount: number }
): Promise<void> {
	const path = getNodePath();
	await desktopFs.ensureDir(destDir);
	const children = await desktopFs.readdir(srcDir);
	const seen = new Set<string>();

	for (const child of children) {
		const childSrc = path.join(srcDir, child);
		const childStats = await desktopFs.lstat(childSrc);
		const isDir = childStats.isDirectory();
		const safeName = sanitizeObsidianName(child, isDir);
		const key = collisionKey(safeName);
		if (seen.has(key)) {
			throw new Error(`Name collision after sanitizing: ${child}`);
		}
		seen.add(key);

		if (safeName !== child) stats.renamedCount++;
		const childDest = path.join(destDir, safeName);

		if (isDir) {
			await copyDirectorySanitized(childSrc, childDest, overwrite, stats);
		} else {
			if (!overwrite && (await desktopFs.lstatExists(childDest))) {
				stats.skippedCount++;
				continue;
			}
			await desktopFs.copy(childSrc, childDest, { overwrite });
		}
	}
}

async function processFiles(
	selectedPaths: string[],
	destinationPath: string,
	move: boolean,
	pastOption = 0
): Promise<void> {
	const path = getNodePath();
	const renameStats = { renamedCount: 0 };
	const seenTopLevel = new Set<string>();

	for (const srcPath of selectedPaths) {
		const rawName = path.basename(srcPath);
		try {
			const srcStats = await desktopFs.lstat(srcPath);
			const isDir = srcStats.isDirectory();
			const safeName = sanitizeObsidianName(rawName, isDir);

			if (
				normalizeVaultPath(path.join(destinationPath, safeName)) ===
				normalizeVaultPath(srcPath)
			) {
				new Notice(`"${rawName}" is already at this location`, 4000);
				continue;
			}

			if (
				isDir &&
				(normalizeVaultPath(destinationPath) === normalizeVaultPath(srcPath) ||
					isPathInside(srcPath, destinationPath))
			) {
				new Notice(`Cannot import folder "${rawName}" into itself`, 4000);
				continue;
			}

			if (pastOption !== 2) {
				const topKey = collisionKey(safeName);
				if (seenTopLevel.has(topKey)) {
					throw new Error(`Name collision after sanitizing: ${rawName}`);
				}
				seenTopLevel.add(topKey);
			}

			let destination = path.join(destinationPath, safeName);
			if (pastOption === 2) {
				destination = await getIncrementedFilePath(
					destinationPath,
					safeName,
					isDir
				);
			}

			const overwrite = pastOption === 1;
			if (isDir && (await entryNeedsSanitization(srcPath))) {
				const folderStats = {
					renamedCount: safeName !== rawName ? 1 : 0,
					skippedCount: 0
				};
				await copyDirectorySanitized(
					srcPath,
					destination,
					overwrite,
					folderStats
				);
				renameStats.renamedCount += folderStats.renamedCount;
				if (move) {
					if (folderStats.skippedCount > 0) {
						new Notice(
							`Kept source folder "${rawName}" because ${folderStats.skippedCount} file(s) already existed at destination`,
							5000
						);
					} else {
						await desktopFs.remove(srcPath);
					}
				}
			} else if (move) {
				await desktopFs.move(srcPath, destination, { overwrite });
				if (safeName !== rawName) renameStats.renamedCount++;
			} else {
				await desktopFs.copy(srcPath, destination, { overwrite });
				if (safeName !== rawName) renameStats.renamedCount++;
			}

			const finalName = path.basename(destination);
			new Notice(`Successfully ${move ? 'moved' : 'copied'} ${finalName} to vault`);
		} catch (err) {
			console.warn(`Error ${move ? 'moving' : 'copying'} ${rawName}: ${err}`);
			new Notice(`Failed to ${move ? 'move' : 'copy'} ${rawName} to vault`);
		}
	}

	if (renameStats.renamedCount > 0) {
		new Notice(
			`Adjusted ${renameStats.renamedCount} name${renameStats.renamedCount !== 1 ? 's' : ''} to remove invalid Obsidian characters (# ^ [ ] |).`,
			5000
		);
	}
}

function createMTVFolderMenu(app: App) {
	return (menu: Menu, folder: TFolder): void => {
		if (!(folder instanceof TFolder)) return;

		menu.addSeparator();
		menu.addItem((item) => {
			item.setTitle('Import to folder')
				.setIcon('folder-input')
				.onClick(async () => await importToVault(app, folder.path));
		});
	};
}
