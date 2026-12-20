import * as path from 'path';
import * as fs from 'fs-extra';
import { App, Notice } from 'obsidian';
import type Tools from './main.ts';
import { openMigrateModal } from './migrateProfileModal.ts';
import { picker } from './utils.ts';

export async function migrateProfile(
	plugin: Tools,
	app: App,
	isImport = true,
	customPath?: string
): Promise<void> {
	try {
		const sourceOrDest = customPath
			? path.join(customPath, '.obsidian')
			: await getVaultDirPath('.obsidian', isImport);
		if (!sourceOrDest) return;

		const currentObsidian = app.vault.adapter.getFullPath('.obsidian');
		if (path.resolve(sourceOrDest) === path.resolve(currentObsidian)) {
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
					res.selectedPluginIds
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
				}
				setTimeout(async () => {
					app.commands.executeCommandById('app:reload');
				}, 1500);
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

async function getVaultDirPath(
	complement: string,
	isImport = true
): Promise<string | null> {
	const action = isImport ? 'source' : 'destination';
	const dir = await picker(`Select ${action} vault folder`, ['openDirectory']);
	if (!dir) return null;

	const dirPath = path.join(dir as string, complement);
	if (!(await fs.pathExists(dirPath))) {
		new Notice('Select a valid vault folder!', 2500);
		return null;
	}
	return dirPath;
}

async function migrateVaultDirectories(
	plugin: Tools,
	app: App,
	dirPath: string,
	isImport = true,
	selectedPluginIds: string[] | null = null
): Promise<string[]> {
	const obsidian = app.vault.adapter.getFullPath('.obsidian');
	const { vaultDirs } = plugin.settings;
	const errors: string[] = [];

	for (const [key, isEnabled] of Object.entries(vaultDirs)) {
		if (!isEnabled) continue;

		const srcDir = isImport ? path.join(dirPath, key) : path.join(obsidian, key);
		const destination = isImport ? path.join(obsidian, key) : path.join(dirPath, key);

		if (!(await fs.pathExists(srcDir))) continue;

		try {
			if (key === 'plugins') {
				const allowedIds =
					selectedPluginIds !== null ? new Set(selectedPluginIds) : null;
				await copyPluginDirectory(srcDir, destination, allowedIds, true);
			} else {
				await fs.copy(srcDir, destination);
			}
		} catch (err) {
			console.error(`Error copying ${key}:`, err);
			errors.push(key);
		}
	}

	return errors;
}

async function copyPluginDirectory(
	src: string,
	dest: string,
	allowedPluginIds: Set<string> | null = null,
	isPluginsRoot = false
): Promise<void> {
	await fs.ensureDir(dest);
	const files = await fs.readdir(src);

	for (const file of files) {
		const srcPath = path.join(src, file);
		const destPath = path.join(dest, file);
		const fileStats = await fs.stat(srcPath);

		if (fileStats.isDirectory() && file !== 'node_modules') {
			if (isPluginsRoot && allowedPluginIds !== null) {
				let pluginId = file;
				const manifestPath = path.join(srcPath, 'manifest.json');
				if (await fs.pathExists(manifestPath)) {
					try {
						const manifest = await fs.readJson(manifestPath);
						pluginId = manifest.id || file;
					} catch {
						// Fallback to directory name if manifest.json cannot be parsed
					}
				}
				if (!allowedPluginIds.has(pluginId) && !allowedPluginIds.has(file)) {
					continue;
				}
			}
			await copyPluginDirectory(srcPath, destPath, null, false);
		} else if (fileStats.isFile()) {
			await fs.copy(srcPath, destPath);
		}
	}
}

async function migrateVaultJsonFiles(
	plugin: Tools,
	app: App,
	dirPath: string,
	isImport = true
): Promise<string[]> {
	const obsidian = app.vault.adapter.getFullPath('.obsidian');
	const { vaultFiles } = plugin.settings;
	const errors: string[] = [];

	for (const [key, isEnabled] of Object.entries(vaultFiles)) {
		if (!isEnabled) continue;

		const sourcePath = isImport
			? path.join(dirPath, `${key}.json`)
			: path.join(obsidian, `${key}.json`);
		const destinationPath = isImport
			? path.join(obsidian, `${key}.json`)
			: path.join(dirPath, `${key}.json`);

		if (!(await fs.pathExists(sourcePath))) continue;

		try {
			const sourceContent: unknown = await fs.readJson(sourcePath);
			let destinationContent: unknown = {};

			if (await fs.pathExists(destinationPath)) {
				destinationContent = await fs.readJson(destinationPath);
			}

			const mergedContent = deepMergeJson(destinationContent, sourceContent);
			await fs.writeJson(destinationPath, mergedContent, { spaces: 2 });
		} catch (error) {
			console.error(`Error processing ${key}.json:`, error);
			errors.push(`${key}.json`);
		}
	}

	return errors;
}
