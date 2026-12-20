import { App, type EventRef, Menu, Notice, Platform, TFolder } from 'obsidian';
import { desktopFs, getNodePath } from '../desktop-node.ts';
import type Tools from '../main.ts';
import {
	openImportSourceModal,
	openTransferConfirmModal
} from '../common/transfer-modals.ts';
import {
	getIncrementedFilePath,
	getTransferErrorMessage,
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
 * Recursively copies a directory on desktop while sanitizing unsafe file and folder names.
 * Exact (non-renamed) entries are processed first so sanitized siblings auto-increment instead of colliding,
 * and existing destination files are also auto-incremented when `overwrite` is `false` so nothing is skipped or lost.
 */
async function copyDirectorySanitized(
	srcDir: string,
	destDir: string,
	overwrite: boolean,
	stats: { renamedCount: number; incrementedCount: number }
): Promise<void> {
	const path = getNodePath();
	await desktopFs.ensureDir(destDir);
	const children = await desktopFs.readdir(srcDir);
	const entries: {
		child: string;
		childSrc: string;
		isDir: boolean;
		safeName: string;
	}[] = [];

	for (const child of children) {
		const childSrc = path.join(srcDir, child);
		const childStats = await desktopFs.lstat(childSrc);
		const isDir = childStats.isDirectory();
		entries.push({
			child,
			childSrc,
			isDir,
			safeName: sanitizeObsidianName(child, isDir)
		});
	}

	// Process unmodified names first so colliding sanitized siblings receive the (N) suffix
	entries.sort((a, b) => {
		const aExact = a.safeName === a.child ? 0 : 1;
		const bExact = b.safeName === b.child ? 0 : 1;
		return aExact - bExact || a.child.localeCompare(b.child);
	});

	const seen = new Set<string>();
	const isReserved = (name: string): boolean => seen.has(collisionKey(name));

	for (const { child, childSrc, isDir, safeName } of entries) {
		if (safeName !== child) stats.renamedCount++;

		let targetName = safeName;
		let childDest = path.join(destDir, targetName);
		const existingDestStats = await desktopFs.lstatExists(childDest);
		const mustIncrement =
			isReserved(targetName) ||
			(!overwrite &&
				existingDestStats !== null &&
				(!isDir || !existingDestStats.isDirectory()));

		if (mustIncrement) {
			childDest = await getIncrementedFilePath(
				destDir,
				targetName,
				isDir,
				isReserved
			);
			targetName = path.basename(childDest);
			stats.incrementedCount++;
		}
		seen.add(collisionKey(targetName));

		if (isDir) {
			await copyDirectorySanitized(childSrc, childDest, overwrite, stats);
		} else {
			await desktopFs.copy(childSrc, childDest, {
				overwrite,
				exclusive: !overwrite
			});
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
	const renameStats = { renamedCount: 0, incrementedCount: 0 };
	const seenTopLevel = new Set<string>();
	const isReservedTop = (name: string): boolean =>
		seenTopLevel.has(collisionKey(name));

	// Prepare entries and process unmodified names first so sanitized siblings increment cleanly
	const prepared: {
		srcPath: string;
		rawName: string;
		isDir: boolean;
		safeName: string;
	}[] = [];
	for (const srcPath of selectedPaths) {
		const rawName = path.basename(srcPath);
		try {
			const srcStats = await desktopFs.lstat(srcPath);
			const isDir = srcStats.isDirectory();
			prepared.push({
				srcPath,
				rawName,
				isDir,
				safeName: sanitizeObsidianName(rawName, isDir)
			});
		} catch (err) {
			console.warn(`Error ${move ? 'moving' : 'copying'} ${rawName}: ${err}`);
			new Notice(`Failed to ${move ? 'move' : 'copy'} ${rawName} to vault`);
		}
	}
	prepared.sort((a, b) => {
		const aExact = a.safeName === a.rawName ? 0 : 1;
		const bExact = b.safeName === b.rawName ? 0 : 1;
		return aExact - bExact;
	});

	for (const { srcPath, rawName, isDir, safeName } of prepared) {
		try {
			if (
				isDir &&
				(normalizeVaultPath(destinationPath) === normalizeVaultPath(srcPath) ||
					isPathInside(srcPath, destinationPath))
			) {
				new Notice(`Cannot import folder "${rawName}" into itself`, 4000);
				continue;
			}

			let destination = path.join(destinationPath, safeName);
			const isSameLocation =
				normalizeVaultPath(destination) === normalizeVaultPath(srcPath);
			const needsIncrement =
				pastOption === 2 ||
				isReservedTop(safeName) ||
				(isSameLocation && !move && pastOption !== 1) ||
				(pastOption === 0 &&
					!isSameLocation &&
					(await desktopFs.lstatExists(destination)) !== null);

			if (isSameLocation && (move || pastOption === 1)) {
				new Notice(`"${rawName}" is already at this location`, 4000);
				continue;
			}

			if (needsIncrement) {
				destination = await getIncrementedFilePath(
					destinationPath,
					safeName,
					isDir,
					isReservedTop
				);
				if (pastOption !== 2) renameStats.incrementedCount++;
			}

			const finalName = path.basename(destination);
			seenTopLevel.add(collisionKey(finalName));

			const overwrite = pastOption === 1;
			if (isDir && (await entryNeedsSanitization(srcPath))) {
				const folderStats = {
					renamedCount: safeName !== rawName ? 1 : 0,
					incrementedCount: 0
				};
				await copyDirectorySanitized(
					srcPath,
					destination,
					overwrite,
					folderStats
				);
				renameStats.renamedCount += folderStats.renamedCount;
				renameStats.incrementedCount += folderStats.incrementedCount;
				if (move) {
					await desktopFs.remove(srcPath);
				}
			} else if (move) {
				await desktopFs.move(srcPath, destination, { overwrite });
				if (safeName !== rawName) renameStats.renamedCount++;
			} else {
				await desktopFs.copy(srcPath, destination, {
					overwrite,
					exclusive: !overwrite
				});
				if (safeName !== rawName) renameStats.renamedCount++;
			}

			new Notice(`Successfully ${move ? 'moved' : 'copied'} ${finalName} to vault`);
		} catch (err) {
			console.warn(`Error ${move ? 'moving' : 'copying'} ${rawName}: ${err}`);
			new Notice(getTransferErrorMessage(rawName, move, err), 5000);
		}
	}

	if (renameStats.renamedCount > 0) {
		new Notice(
			`Adjusted ${renameStats.renamedCount} name${renameStats.renamedCount !== 1 ? 's' : ''} to remove invalid Obsidian characters (# ^ [ ] |).`,
			5000
		);
	}
	if (renameStats.incrementedCount > 0) {
		new Notice(
			`Auto-incremented ${renameStats.incrementedCount} conflicting name${renameStats.incrementedCount !== 1 ? 's' : ''} to keep all files.`,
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
