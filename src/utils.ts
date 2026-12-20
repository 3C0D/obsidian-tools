import { App, FileSystemAdapter, Notice, Platform } from 'obsidian';
import { desktopFs, getNodeOs, getNodePath } from './desktop-node.ts';
import { VaultChooser } from './vaultsModal.ts';
import { migrateProfile } from './migratetProfile.ts';
import type Tools from './main.ts';

interface OpenDialogResult {
	canceled: boolean;
	filePaths: string[];
}

interface ElectronDialogLike {
	showOpenDialog: (options: {
		title: string;
		properties: string[];
		defaultPath?: string;
	}) => Promise<OpenDialogResult>;
}

interface ElectronShellLike {
	openPath: (targetPath: string) => Promise<string>;
}

interface ElectronRemoteLike {
	dialog?: ElectronDialogLike;
	shell?: ElectronShellLike;
}

interface ElectronWindowLike {
	electron?: {
		shell?: ElectronShellLike;
		remote?: ElectronRemoteLike;
	};
}

/**
 * Desktop-only accessor for Electron's `remote` module.
 * Tries `@electron/remote` first, then falls back to legacy `window.electron.remote` for older installers.
 */
function getElectronRemote(): ElectronRemoteLike | null {
	if (Platform.isMobile) return null;

	try {
		const remoteModule = require('@electron/remote') as ElectronRemoteLike;
		if (remoteModule?.dialog || remoteModule?.shell) {
			return remoteModule;
		}
	} catch {
		// Fallback to legacy window.electron.remote below
	}

	try {
		const legacyRemote = (window as unknown as ElectronWindowLike).electron?.remote;
		if (legacyRemote?.dialog || legacyRemote?.shell) {
			return legacyRemote;
		}
	} catch {
		// Legacy remote getter may throw on newer Electron versions
	}

	return null;
}

/**
 * Desktop-only native OS file/folder dialog via Electron.
 * Returns a single path, an array (when `multiSelections` is set), or `undefined` if canceled/unavailable.
 */
export async function picker(
	message: string,
	properties: string[],
	defaultPath?: string
): Promise<string | string[] | undefined> {
	const dialog = getElectronRemote()?.dialog;
	if (!dialog?.showOpenDialog) {
		console.error('Electron dialog API is unavailable');
		new Notice('File picker is unavailable in this Obsidian version');
		return;
	}

	const result = await dialog.showOpenDialog({
		title: message,
		properties,
		...(defaultPath ? { defaultPath } : {})
	});
	if (result.canceled || !result.filePaths.length) return;
	if (properties.includes('multiSelections')) return result.filePaths;
	else return result.filePaths[0];
}

/**
 * Desktop-only helper that opens a directory in the OS file manager.
 * Prefers direct `window.electron.shell.openPath` and falls back to `remote.shell.openPath`.
 */
export async function openDirectoryInFileManager(dirPath: string): Promise<void> {
	try {
		const directShell = (window as unknown as ElectronWindowLike).electron?.shell;
		const shell = directShell?.openPath ? directShell : getElectronRemote()?.shell;
		if (!shell?.openPath) {
			console.error('Electron shell API is unavailable');
			new Notice('Cannot open folder in file manager');
			return;
		}

		const errorMessage = await shell.openPath(dirPath);
		if (errorMessage) {
			console.error('Failed to open directory:', errorMessage);
			new Notice(`Failed to open folder: ${errorMessage}`);
		}
	} catch (err) {
		console.error(err);
	}
}

/**
 * Desktop-only lookup for Obsidian's `obsidian.json` registry file.
 * Respects Windows `APPDATA`, macOS Application Support, and Linux `XDG_CONFIG_HOME`, `~/.config`, and Flatpak paths.
 */
function getVaultsConfigPath(): string | null {
	const path = getNodePath();
	const userDir: string = getNodeOs().homedir();
	if (Platform.isWin) {
		const appData = process.env.APPDATA || path.join(userDir, 'AppData', 'Roaming');
		return path.join(appData, 'obsidian', 'obsidian.json');
	} else if (Platform.isMacOS) {
		return path.join(
			userDir,
			'Library',
			'Application Support',
			'obsidian',
			'obsidian.json'
		);
	} else if (Platform.isLinux) {
		const candidates: string[] = [];
		const xdgConfig = process.env.XDG_CONFIG_HOME;
		if (xdgConfig && path.isAbsolute(xdgConfig)) {
			candidates.push(path.join(xdgConfig, 'obsidian', 'obsidian.json'));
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
		return (
			candidates.find((candidate) => desktopFs.existsSync(candidate)) ??
			candidates[0]
		);
	} else {
		console.error('platform not supported');
		new Notice('platform not supported');
		return null;
	}
}

interface Vault {
	path: string;
	ts: number;
	open?: boolean;
}

interface ObsidianJsonConfig {
	vaults: Record<string, Vault>;
	insider?: boolean;
}

function readObsidianConfig(): ObsidianJsonConfig | null {
	try {
		const vaultsConfigPath = getVaultsConfigPath();
		if (vaultsConfigPath) {
			const vaultsConfigContent = JSON.parse(
				desktopFs.readFileSync(vaultsConfigPath, 'utf8')
			);
			return vaultsConfigContent as ObsidianJsonConfig;
		} else {
			return null;
		}
	} catch (err) {
		if (err instanceof SyntaxError) {
			console.error('Invalid JSON format in obsidian.json');
		} else if (err instanceof Error) {
			console.error('Error reading obsidian.json:', err.message);
		}
		return null;
	}
}

/**
 * Returns the filesystem root path of the current vault using the public `FileSystemAdapter.getBasePath()` API.
 * Desktop-only.
 */
export function getVaultBasePath(app: App): string {
	const adapter = app.vault.adapter;
	if (adapter instanceof FileSystemAdapter) {
		return adapter.getBasePath();
	}
	throw new Error('Current vault adapter does not expose a local filesystem path');
}

/**
 * Normalizes a filesystem path for reliable comparisons across symlinks and Windows drive/name casing.
 * Desktop-only; calls native `fs.realpathSync` lazily through `desktopFs`.
 */
export function normalizeVaultPath(vaultPath: string): string {
	const path = getNodePath();
	let resolvedPath = path.resolve(vaultPath);
	try {
		resolvedPath = desktopFs.realpathSyncNative(resolvedPath);
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code !== 'ENOENT' && code !== 'ENOTDIR') {
			console.warn(`Unable to resolve vault path "${vaultPath}":`, error);
		}
	}

	const normalizedPath = path.normalize(resolvedPath);
	return Platform.isWin ? normalizedPath.toLowerCase() : normalizedPath;
}

/**
 * Returns `true` when `childPath` is strictly located inside `parentPath` (desktop-only).
 * Uses normalized `path.relative` comparisons instead of brittle string prefix matching.
 */
export function isPathInside(parentPath: string, childPath: string): boolean {
	const path = getNodePath();
	const relativePath = path.relative(
		normalizeVaultPath(parentPath),
		normalizeVaultPath(childPath)
	);
	return (
		relativePath !== '' &&
		relativePath !== '..' &&
		!relativePath.startsWith(`..${path.sep}`) &&
		!path.isAbsolute(relativePath)
	);
}

/**
 * Returns existing vault paths registered in `obsidian.json`, excluding the current vault.
 * Desktop-only; returns `[]` on mobile.
 */
export function getVaultPaths(app: App): string[] {
	if (Platform.isMobile || !(app.vault.adapter instanceof FileSystemAdapter)) {
		return [];
	}

	const obsidianConfig = readObsidianConfig();
	const normalizedCurrentPath = normalizeVaultPath(getVaultBasePath(app));
	if (obsidianConfig?.vaults) {
		const paths: string[] = [];
		for (const key in obsidianConfig.vaults) {
			if (!Object.prototype.hasOwnProperty.call(obsidianConfig.vaults, key)) {
				continue;
			}
			const vaultPath = obsidianConfig.vaults[key]?.path;
			if (
				vaultPath &&
				normalizeVaultPath(vaultPath) !== normalizedCurrentPath &&
				desktopFs.existsSync(vaultPath)
			) {
				paths.push(vaultPath);
			}
		}
		return paths;
	}
	return [];
}

/**
 * Desktop-only helper that computes the next unused `name (N)` path via `desktopFs`.
 * Uses `lstatExists` so broken symlinks are treated as occupied. When `isDirectory` is `true`,
 * dots in the folder name are preserved instead of treated as file extensions.
 */
export async function getIncrementedFilePath(
	selectedPath: string,
	fileName: string,
	isDirectory = false,
	isReserved?: (candidateName: string) => boolean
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

	while (
		(await desktopFs.lstatExists(path.join(selectedPath, versionedFileName))) ||
		Boolean(isReserved?.(versionedFileName))
	) {
		version++;
		versionedFileName = `${stem} (${version})${extension}`;
	}

	return path.join(selectedPath, versionedFileName);
}

/**
 * Desktop-only helper that formats a concise transfer failure notice.
 * Uses a specific message when a destination entry appeared unexpectedly (`EEXIST`).
 */
export function getTransferErrorMessage(
	name: string,
	move: boolean,
	error: unknown
): string {
	if ((error as NodeJS.ErrnoException)?.code === 'EEXIST') {
		return `"${name}": destination file already exists (possibly from sync). Operation cancelled, please try again.`;
	}
	return `Failed to ${move ? 'move' : 'copy'} "${name}". Operation cancelled, please try again.`;
}

export function showVaultChooserModal(this: Tools, app: App, isImport: boolean): void {
	if (Platform.isMobile) return;

	new VaultChooser(app, isImport, (result) => {
		migrateProfile(this, app, isImport, result).catch((error) => {
			console.error(`Error during ${isImport ? 'import' : 'export'}:`, error);
		});
	}).open();
}
