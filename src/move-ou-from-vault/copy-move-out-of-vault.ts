import { App, Notice, TFile, TFolder } from 'obsidian';
import { desktopFs, getNodePath } from '../desktop-node.ts';
import type Tools from '../main.ts';
import {
	openExportDestinationModal,
	openTransferConfirmModal
} from '../common/transfer-modals.ts';
import {
	isPathInside,
	normalizeVaultPath,
	openDirectoryInFileManager,
	picker
} from '../utils.ts';

interface FileOperationResult {
	success: boolean;
	error?: string;
}

/**
 * Desktop-only export flow that copies or moves vault items to an external OS directory or another registered vault.
 * Uses native `fs` via `desktopFs` and optionally includes resolved links and opens the target folder afterwards.
 */
export async function moveOutOfVault(
	plugin: Tools,
	app: App,
	files: (TFile | TFolder)[]
): Promise<void> {
	const choice = await openExportDestinationModal(app);
	if (!choice) return;

	let selectedPath = choice.destinationPath;
	if (choice.browseSubfolder) {
		const picked = (await picker(
			choice.isVault
				? 'Transfer out of Vault: select subfolder'
				: 'Transfer out of Vault: select directory',
			['openDirectory'],
			choice.destinationPath || undefined
		)) as string | undefined;
		if (!picked) return;
		selectedPath = picked;
	}
	if (!selectedPath) return;

	const attached = new Set<TFile>();
	const conflictingNames: string[] = [];
	const selectedPaths = new Set(files.map((f) => f.path));

	for (const file of files) {
		const links = await hasResolvedLinks(app, file);
		links.forEach((link) => attached.add(link));
		if (await fileAlreadyInDest(app, file, selectedPath)) {
			conflictingNames.push(file.name);
		}
	}

	const attachedConflictingNames: string[] = [];
	for (const link of attached) {
		if (selectedPaths.has(link.path)) continue;
		if (await fileAlreadyInDest(app, link, selectedPath)) {
			attachedConflictingNames.push(link.name);
		}
	}

	const result = await openTransferConfirmModal(app, {
		mode: 'export',
		itemCount: files.length,
		destinationLabel: selectedPath,
		conflictingNames,
		attachedConflictingNames,
		attachedLinks: Array.from(attached),
		initialMove: false,
		openFolderAfter: plugin.settings.openFolderAfterExport,
		onOpenFolderAfterChange: async (value) => {
			plugin.settings.openFolderAfterExport = value;
			await plugin.saveSettings();
		}
	});
	if (!result) return;

	const pastOption =
		result.collisionMode === 'overwrite'
			? 1
			: result.collisionMode === 'increment'
				? 2
				: 0;

	const allFiles = [...new Set([...files, ...result.attached])];
	let successCount = 0;
	for (const file of allFiles) {
		const opResult = await moveItem(app, file, selectedPath, pastOption, result.move);
		if (opResult.success) successCount++;
	}

	if (successCount > 0) {
		new Notice(
			`${successCount} item${successCount !== 1 ? 's' : ''} ${result.move ? 'moved' : 'copied'} to ${selectedPath}`,
			4000
		);
	}

	if (result.openFolderAfter && successCount > 0) {
		await openDirectoryInFileManager(selectedPath);
	}
}

/**
 * Resolves all existing vault `TFile`s linked from a note via `metadataCache.resolvedLinks`.
 * Returns `[]` for folders or notes with no resolved links.
 */
async function hasResolvedLinks(app: App, file: TFile | TFolder): Promise<TFile[]> {
	if (file instanceof TFolder) return [];
	const fileLinks: Record<string, number> | undefined =
		app.metadataCache.resolvedLinks[file.path];
	if (!fileLinks) return [];
	const paths = Object.keys(fileLinks);
	if (!paths.length) return [];

	const linkFiles: TFile[] = [];
	for (const linkPath of paths) {
		const linkFile = app.vault.getFileByPath(linkPath);
		if (linkFile) linkFiles.push(linkFile);
	}

	return linkFiles;
}

async function fileAlreadyInDest(
	app: App,
	file: TFile | TFolder,
	selectedPath: string
): Promise<boolean> {
	const { destinationPath } = getDestinationPath(app, file, selectedPath);
	return desktopFs.pathExists(destinationPath);
}

async function moveItem(
	app: App,
	file: TFile | TFolder,
	selectedPath: string,
	pastOption: number,
	move: boolean
): Promise<FileOperationResult> {
	const { filePath, fileName, destinationPath } = getDestinationPath(
		app,
		file,
		selectedPath
	);
	return makeCopy(
		app,
		file,
		fileName,
		selectedPath,
		filePath,
		destinationPath,
		pastOption,
		move
	);
}

function getDestinationPath(
	app: App,
	file: TFile | TFolder,
	selectedPath: string
): { filePath: string; fileName: string; destinationPath: string } {
	const path = getNodePath();
	const filePath = app.vault.adapter.getFullPath(file.path);
	const fileName = path.basename(filePath);
	const destinationPath = path.join(selectedPath, fileName);
	return { filePath, fileName, destinationPath };
}

async function makeCopy(
	app: App,
	file: TFile | TFolder,
	fileName: string,
	selectedPath: string,
	normalizedFullPath: string,
	destinationPath: string,
	choice: number,
	move: boolean
): Promise<FileOperationResult> {
	try {
		if (
			file instanceof TFolder &&
			(normalizeVaultPath(selectedPath) ===
				normalizeVaultPath(normalizedFullPath) ||
				isPathInside(normalizedFullPath, selectedPath))
		) {
			new Notice(`Cannot transfer folder "${file.name}" into itself`, 4000);
			return { success: false, error: 'Destination is inside source folder' };
		}

		if (
			normalizeVaultPath(destinationPath) ===
			normalizeVaultPath(normalizedFullPath)
		) {
			new Notice(`"${file.name}" is already at this location`, 4000);
			return { success: false, error: 'Source and destination are identical' };
		}

		if (choice === 2) {
			destinationPath = await getIncrementedFilePath(
				selectedPath,
				fileName,
				file instanceof TFolder
			);
		}
		if (choice === 0 && (await desktopFs.lstatExists(destinationPath))) {
			new Notice(
				`Skipped "${file.name}": already exists at destination`,
				4000
			);
			return { success: false, error: 'Destination already exists' };
		}
		await desktopFs.copy(normalizedFullPath, destinationPath, {
			overwrite: choice === 1
		});
		if (move) {
			await app.vault.trash(file, true);
		}
		return { success: true };
	} catch (error) {
		console.error(`Error during file operation: ${error}`);
		new Notice(`Failed to ${move ? 'move' : 'copy'} ${file.name}`, 4000);
		return { success: false, error: String(error) };
	}
}

/**
 * Desktop-only helper that computes the next unused `name (N)` path via `desktopFs`.
 * When `isDirectory` is `true`, dots in the folder name are kept instead of treated as file extensions.
 */
export async function getIncrementedFilePath(
	selectedPath: string,
	fileName: string,
	isDirectory = false
): Promise<string> {
	const path = getNodePath();
	const parsed = isDirectory
		? { name: fileName, ext: '' }
		: path.parse(fileName);
	const baseFileName = parsed.name;
	const extension = parsed.ext;
	const match = baseFileName.match(/^(.*) \((\d+)\)$/);

	const stem = match ? match[1] : baseFileName;
	let version = match ? parseInt(match[2], 10) + 1 : 1;
	let versionedFileName = `${stem} (${version})${extension}`;

	while (await desktopFs.pathExists(path.join(selectedPath, versionedFileName))) {
		version++;
		versionedFileName = `${stem} (${version})${extension}`;
	}

	return path.join(selectedPath, versionedFileName);
}
