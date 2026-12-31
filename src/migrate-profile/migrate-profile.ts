import { App, Notice } from 'obsidian';
import { desktopFs, getNodePath } from '../desktop-node.ts';
import type Tools from '../main.ts';
import { openMigrateModal } from './migrate-profile-modal.ts';
import {
	findDestinationPluginDir,
	indexPluginDirectories,
	type PluginTransferSelection
} from './plugin-selection-modal.ts';
import { isPathInside, normalizeVaultPath, picker } from '../utils.ts';

/**
 * Desktop-only migration of vault configuration directories and JSON files between two vaults.
 * Respects custom `app.vault.configDir` names (not only `.obsidian`) and lets the user confirm the external config folder.
 */
export async function migrateProfile(
	plugin: Tools,
	app: App,
	isImport = true,
	customPath?: string
): Promise<void> {
	try {
		const externalVaultPath = customPath || (await getVaultDirPath(isImport));
		if (!externalVaultPath) return;

		const sourceOrDest = await getExternalConfigDir(
			externalVaultPath,
			app.vault.configDir,
			isImport,
			Boolean(customPath)
		);
		if (!sourceOrDest) return;

		const currentConfigDir = app.vault.adapter.getFullPath(app.vault.configDir);
		if (normalizeVaultPath(sourceOrDest) === normalizeVaultPath(currentConfigDir)) {
			new Notice('Cannot migrate a vault profile onto itself', 4000);
			return;
		}

		const action = isImport ? 'Import' : 'Export';
		const res = await openMigrateModal(
			plugin,
			app,
			sourceOrDest,
			`${action} vault options`,
			isImport
		);

		if (res.confirmed) {
			const [dirErrors, fileErrors] = await Promise.all([
				migrateVaultDirectories(
					plugin,
					app,
					sourceOrDest,
					isImport,
					res.pluginSelection
				),
				migrateVaultJsonFiles(plugin, app, sourceOrDest, isImport)
			]);
			const errors = [...dirErrors, ...fileErrors];

			if (errors.length > 0) {
				new Notice(
					`${action} completed with ${errors.length} error(s): ${errors.join(', ')}. Check console for details.`,
					6000
				);
			}

			if (isImport) {
				if (errors.length === 0) {
					new Notice('Success!, App will reload...');
					setTimeout(() => {
						app.commands.executeCommandById('app:reload');
					}, 1500);
				}
			} else if (errors.length === 0) {
				new Notice(`${action} operations finished successfully`);
			}
		}
	} catch (error) {
		console.error('Error during profile migration:', error);
		const message = error instanceof Error ? error.message : String(error);
		new Notice(`Error during ${isImport ? 'import' : 'export'}: ${message}`);
	}
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Deep-merges JSON configs: merges plain objects recursively, unions root-level arrays
 * (such as `community-plugins.json`), and replaces nested arrays (such as `hotkeys.json` bindings).
 */
export function deepMergeJson(target: unknown, source: unknown): unknown {
	if (Array.isArray(source) && Array.isArray(target)) {
		return [...new Set([...target, ...source])];
	}
	if (isPlainObject(target) && isPlainObject(source)) {
		const result: Record<string, unknown> = { ...target };
		for (const [key, sourceVal] of Object.entries(source)) {
			if (key in result && isPlainObject(result[key]) && isPlainObject(sourceVal)) {
				result[key] = deepMergeJson(result[key], sourceVal);
			} else {
				result[key] = sourceVal;
			}
		}
		return result;
	}
	if (Array.isArray(target) && !Array.isArray(source)) {
		return target;
	}
	return source;
}

async function getVaultDirPath(isImport = true): Promise<string | null> {
	const action = isImport ? 'source' : 'destination';
	const dir = await picker(`Select ${action} vault folder`, ['openDirectory']);
	if (typeof dir !== 'string') return null;

	if (!(await desktopFs.pathExists(dir)) || !(await desktopFs.stat(dir)).isDirectory()) {
		new Notice('Select a valid vault folder!', 2500);
		return null;
	}
	return dir;
}

/**
 * Prompts the user to pick/confirm the configuration directory inside an external vault (desktop-only `fs`).
 * Pre-suggests `.obsidian` or the current vault's `configDir`, optionally skips the second picker
 * when the vault came from `VaultChooser`, and rejects non-config folders or paths outside `vaultPath`.
 */
async function getExternalConfigDir(
	vaultPath: string,
	currentConfigDir: string,
	isImport: boolean,
	skipPicker = false
): Promise<string | null> {
	const path = getNodePath();
	const candidateNames = [...new Set(['.obsidian', currentConfigDir])];
	let suggestedPath = vaultPath;

	for (const name of candidateNames) {
		const candidate = path.join(vaultPath, name);
		if (
			isPathInside(vaultPath, candidate) &&
			(await desktopFs.pathExists(candidate)) &&
			(await desktopFs.stat(candidate)).isDirectory()
		) {
			suggestedPath = candidate;
			break;
		}
	}

	if (skipPicker && suggestedPath !== vaultPath) {
		return suggestedPath;
	}

	const action = isImport ? 'source' : 'destination';
	const selectedPath = await picker(
		`Select ${action} vault configuration folder`,
		['openDirectory', 'showHiddenFiles'],
		suggestedPath
	);
	if (typeof selectedPath !== 'string') return null;

	if (
		!isPathInside(vaultPath, selectedPath) ||
		normalizeVaultPath(vaultPath) === normalizeVaultPath(selectedPath) ||
		!(await desktopFs.pathExists(selectedPath)) ||
		!(await desktopFs.stat(selectedPath)).isDirectory()
	) {
		new Notice('Select a configuration folder inside the selected vault.', 3000);
		return null;
	}

	const selectedName = path.basename(selectedPath);
	const matchesCandidateName = candidateNames.includes(selectedName);
	const hasConfigMarker =
		(await desktopFs.pathExists(path.join(selectedPath, 'app.json'))) ||
		(await desktopFs.pathExists(path.join(selectedPath, 'community-plugins.json'))) ||
		(await desktopFs.pathExists(path.join(selectedPath, 'plugins')));

	if (!matchesCandidateName && !hasConfigMarker) {
		new Notice(
			'Selected folder does not look like an Obsidian configuration folder (missing app.json, community-plugins.json, or plugins/).',
			4500
		);
		return null;
	}

	return selectedPath;
}

async function migrateVaultDirectories(
	plugin: Tools,
	app: App,
	dirPath: string,
	isImport = true,
	pluginSelection: PluginTransferSelection | null = null
): Promise<string[]> {
	const path = getNodePath();
	const currentConfigDir = app.vault.adapter.getFullPath(app.vault.configDir);
	const { vaultDirs } = plugin.settings;
	const errors: string[] = [];

	for (const [key, isEnabled] of Object.entries(vaultDirs)) {
		if (!isEnabled) continue;

		const srcDir = isImport
			? path.join(dirPath, key)
			: path.join(currentConfigDir, key);
		const destination = isImport
			? path.join(currentConfigDir, key)
			: path.join(dirPath, key);

		if (!(await desktopFs.pathExists(srcDir))) continue;

		try {
			if (key === 'plugins') {
				await copyPluginsDirectory(srcDir, destination, pluginSelection);
			} else {
				await desktopFs.copy(srcDir, destination);
			}
		} catch (err) {
			console.error(`Error copying ${key}:`, err);
			errors.push(key);
		}
	}

	return errors;
}

/**
 * Desktop-only plugin copier honoring independent `codePluginIds` and `dataPluginIds` selections.
 * Matches existing destination plugin folders by `manifest.id` (falling back to folder name),
 * skips creating orphan folders when only `data.json` is selected for an absent plugin, and always skips `node_modules`.
 */
async function copyPluginsDirectory(
	srcPluginsDir: string,
	destPluginsDir: string,
	pluginSelection: PluginTransferSelection | null
): Promise<void> {
	const path = getNodePath();
	await desktopFs.ensureDir(destPluginsDir);
	const codeSet = pluginSelection ? new Set(pluginSelection.codePluginIds) : null;
	const dataSet = pluginSelection ? new Set(pluginSelection.dataPluginIds) : null;
	const destIndex = await indexPluginDirectories(destPluginsDir);

	const entries = await desktopFs.readdir(srcPluginsDir, { withFileTypes: true });
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;

		const srcPluginDir = path.join(srcPluginsDir, entry.name);

		let pluginId = entry.name;
		const manifestPath = path.join(srcPluginDir, 'manifest.json');
		if (await desktopFs.pathExists(manifestPath)) {
			try {
				const manifest = await desktopFs.readJson<{ id?: string }>(manifestPath);
				pluginId = manifest.id || entry.name;
			} catch {
				// Fallback to directory name if manifest.json cannot be parsed
			}
		}

		const wantsCode =
			codeSet === null || codeSet.has(pluginId) || codeSet.has(entry.name);
		const wantsData =
			dataSet === null || dataSet.has(pluginId) || dataSet.has(entry.name);

		if (!wantsCode && !wantsData) continue;

		const existingDestDir = findDestinationPluginDir(
			destIndex,
			pluginId,
			entry.name
		);
		const destPluginDir = existingDestDir ?? path.join(destPluginsDir, entry.name);
		const srcDataPath = path.join(srcPluginDir, 'data.json');
		const hasSrcData = wantsData && (await desktopFs.pathExists(srcDataPath));

		// Avoid creating an orphan folder containing only data.json when the plugin is absent at destination
		if (!wantsCode && (!existingDestDir || !hasSrcData)) continue;

		await desktopFs.ensureDir(destPluginDir);

		if (wantsCode) {
			await copyPluginCodeRecursive(srcPluginDir, destPluginDir, true);
		}

		if (hasSrcData) {
			await desktopFs.copy(srcDataPath, path.join(destPluginDir, 'data.json'), {
				overwrite: true
			});
		}
	}
}

/**
 * Recursively copies plugin files on desktop while skipping `node_modules` and root-level `data.json`
 * (nested files such as `assets/data.json` are preserved). Uses `lstat` to handle symlinks safely.
 */
async function copyPluginCodeRecursive(
	src: string,
	dest: string,
	isPluginRoot: boolean
): Promise<void> {
	const path = getNodePath();
	await desktopFs.ensureDir(dest);
	const entries = await desktopFs.readdir(src);

	for (const file of entries) {
		if (isPluginRoot && file.toLowerCase() === 'data.json') continue;
		const srcPath = path.join(src, file);
		const destPath = path.join(dest, file);
		const stats = await desktopFs.lstat(srcPath);

		if (stats.isDirectory()) {
			if (file === 'node_modules') continue;
			await copyPluginCodeRecursive(srcPath, destPath, false);
		} else if (stats.isFile() || stats.isSymbolicLink()) {
			await desktopFs.copy(srcPath, destPath, { overwrite: true });
		}
	}
}

async function migrateVaultJsonFiles(
	plugin: Tools,
	app: App,
	dirPath: string,
	isImport = true
): Promise<string[]> {
	const path = getNodePath();
	const currentConfigDir = app.vault.adapter.getFullPath(app.vault.configDir);
	const { vaultFiles } = plugin.settings;
	const errors: string[] = [];

	for (const [key, isEnabled] of Object.entries(vaultFiles)) {
		if (!isEnabled) continue;

		const sourcePath = isImport
			? path.join(dirPath, `${key}.json`)
			: path.join(currentConfigDir, `${key}.json`);
		const destinationPath = isImport
			? path.join(currentConfigDir, `${key}.json`)
			: path.join(dirPath, `${key}.json`);

		if (!(await desktopFs.pathExists(sourcePath))) continue;

		try {
			const sourceContent: unknown = await desktopFs.readJson(sourcePath);
			let destinationContent: unknown = {};

			if (await desktopFs.pathExists(destinationPath)) {
				destinationContent = await desktopFs.readJson(destinationPath);
			}

			const mergedContent = deepMergeJson(destinationContent, sourceContent);
			await desktopFs.writeJson(destinationPath, mergedContent, { spaces: 2 });
		} catch (error) {
			console.error(`Error processing ${key}.json:`, error);
			errors.push(`${key}.json`);
		}
	}

	return errors;
}
