import { App, type EventRef, Menu, Notice, TFolder } from 'obsidian';
import { desktopFs, getNodePath } from '../desktop-node.ts';
import type Tools from '../main.ts';
import { getIncrementedFilePath } from '../move-ou-from-vault/copy-move-out-of-vault.ts';
import {
	openImportSourceModal,
	openTransferConfirmModal
} from '../common/transfer-modals.ts';
import { picker } from '../utils.ts';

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

	const vaultPath = app.vault.adapter.basePath;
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
 * Recursively checks whether a file or any descendant inside a folder needs Obsidian character sanitization (desktop-only `fs`).
 */
async function entryNeedsSanitization(srcPath: string): Promise<boolean> {
	const path = getNodePath();
	const stats = await desktopFs.stat(srcPath);
	const rawName = path.basename(srcPath);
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
 * Recursively copies a directory on desktop while sanitizing unsafe file and folder names and counting renames.
 */
async function copyDirectorySanitized(
	srcDir: string,
	destDir: string,
	overwrite: boolean,
	stats: { renamedCount: number }
): Promise<void> {
	const path = getNodePath();
	await desktopFs.ensureDir(destDir);
	const children = await desktopFs.readdir(srcDir);

	for (const child of children) {
		const childSrc = path.join(srcDir, child);
		const childStats = await desktopFs.stat(childSrc);
		const isDir = childStats.isDirectory();
		const safeName = sanitizeObsidianName(child, isDir);
		if (safeName !== child) stats.renamedCount++;
		const childDest = path.join(destDir, safeName);

		if (isDir) {
			await copyDirectorySanitized(childSrc, childDest, overwrite, stats);
		} else {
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

	for (const srcPath of selectedPaths) {
		const rawName = path.basename(srcPath);
		try {
			const srcStats = await desktopFs.stat(srcPath);
			const isDir = srcStats.isDirectory();
			const safeName = sanitizeObsidianName(rawName, isDir);
			if (safeName !== rawName) renameStats.renamedCount++;

			const resolvedSrc = path.resolve(srcPath);
			const resolvedDestDir = path.resolve(destinationPath);
			if (
				isDir &&
				(resolvedDestDir === resolvedSrc ||
					resolvedDestDir.startsWith(resolvedSrc + path.sep))
			) {
				new Notice(`Cannot import folder "${rawName}" into itself`, 4000);
				continue;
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
				await copyDirectorySanitized(srcPath, destination, overwrite, renameStats);
				if (move) {
					await desktopFs.remove(srcPath);
				}
			} else if (move) {
				await desktopFs.move(srcPath, destination, { overwrite });
			} else {
				await desktopFs.copy(srcPath, destination, { overwrite });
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
