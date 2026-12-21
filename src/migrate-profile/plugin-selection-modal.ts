import { App, ButtonComponent, Modal } from 'obsidian';
import { desktopFs, getNodePath } from '../desktop-node.ts';
import { confirmDevPluginOverwrites } from '../common/generic-confirm-modal.ts';

export interface PluginTransferSelection {
	codePluginIds: string[];
	dataPluginIds: string[];
}

export interface DestinationPluginIndex {
	byId: Map<string, string>;
	byDirName: Map<string, string>;
}

/**
 * Indexes plugin folders inside `pluginsDir` by `manifest.id` and directory name (desktop-only `desktopFs`).
 */
export async function indexPluginDirectories(
	pluginsDir: string
): Promise<DestinationPluginIndex> {
	const byId = new Map<string, string>();
	const byDirName = new Map<string, string>();
	const path = getNodePath();
	if (!(await desktopFs.pathExists(pluginsDir))) return { byId, byDirName };

	const entries = await desktopFs.readdir(pluginsDir, { withFileTypes: true });
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const fullPath = path.join(pluginsDir, entry.name);
		byDirName.set(entry.name, fullPath);
		const manifestPath = path.join(fullPath, 'manifest.json');
		if (await desktopFs.pathExists(manifestPath)) {
			try {
				const manifest = await desktopFs.readJson<{ id?: string }>(manifestPath);
				if (manifest.id && !byId.has(manifest.id)) {
					byId.set(manifest.id, fullPath);
				}
			} catch {
				// Ignore unreadable manifest.json
			}
		}
	}

	return { byId, byDirName };
}

/**
 * Resolves an existing destination plugin folder, preferring a `manifest.id` match over directory name.
 */
export function findDestinationPluginDir(
	index: DestinationPluginIndex,
	id: string,
	dirName: string
): string | null {
	return (
		index.byId.get(id) ??
		index.byDirName.get(id) ??
		index.byDirName.get(dirName) ??
		null
	);
}

interface PluginInfo {
	id: string;
	dirName: string;
	name: string;
	version?: string;
	description?: string;
	hasDataJson: boolean;
	hasConflict?: boolean;
	isDevPlugin?: boolean;
	destinationExists: boolean;
	destinationIsDevPlugin: boolean;
	conflictReason?: string;
	destinationVersion?: string;
}

export interface DevPluginOverwriteInfo {
	id: string;
	name: string;
	reason: string;
}

/**
 * Finds plugins that would overwrite a development plugin (or replace a normal plugin with a dev plugin).
 */
export async function findDevPluginOverwrites(
	sourcePluginsPath: string,
	destinationPluginsPath: string,
	selection: PluginTransferSelection | null
): Promise<DevPluginOverwriteInfo[]> {
	const results: DevPluginOverwriteInfo[] = [];
	const path = getNodePath();
	if (!(await desktopFs.pathExists(sourcePluginsPath))) return results;
	if (!(await desktopFs.pathExists(destinationPluginsPath))) return results;

	const codeSet = selection ? new Set(selection.codePluginIds) : null;
	const dataSet = selection ? new Set(selection.dataPluginIds) : null;
	const destIndex = await indexPluginDirectories(destinationPluginsPath);

	const items = await desktopFs.readdir(sourcePluginsPath, { withFileTypes: true });
	for (const item of items) {
		if (!item.isDirectory()) continue;

		const srcPath = path.join(sourcePluginsPath, item.name);
		let id = item.name;
		let name = item.name;
		const manifestPath = path.join(srcPath, 'manifest.json');
		if (await desktopFs.pathExists(manifestPath)) {
			try {
				const manifest = await desktopFs.readJson<{
					id?: string;
					name?: string;
				}>(manifestPath);
				id = manifest.id || item.name;
				name = manifest.name || id;
			} catch {
				// Fallback to folder name
			}
		}

		const wantsCode =
			codeSet === null || codeSet.has(id) || codeSet.has(item.name);
		const wantsData =
			dataSet === null || dataSet.has(id) || dataSet.has(item.name);
		if (!wantsCode && !wantsData) continue;

		const targetPath = findDestinationPluginDir(destIndex, id, item.name);
		if (!targetPath) continue;

		const srcIsDev = await desktopFs.pathExists(path.join(srcPath, 'node_modules'));
		const destIsDev = await desktopFs.pathExists(
			path.join(targetPath, 'node_modules')
		);

		if (destIsDev && !srcIsDev) {
			results.push({
				id,
				name,
				reason: wantsCode
					? 'will overwrite local dev plugin with non-dev version'
					: 'will overwrite local dev plugin data.json'
			});
		} else if (destIsDev && srcIsDev) {
			results.push({
				id,
				name,
				reason: wantsCode
					? 'will overwrite a dev plugin with another dev plugin'
					: 'will overwrite dev plugin data.json'
			});
		} else if (!destIsDev && srcIsDev && wantsCode) {
			results.push({
				id,
				name,
				reason: 'will replace normal plugin with a dev plugin'
			});
		}
	}

	return results.sort((a, b) => a.name.localeCompare(b.name));
}

function confirmOverwrite(
	app: App,
	overwrites: DevPluginOverwriteInfo[]
): Promise<boolean> {
	return confirmDevPluginOverwrites(
		app,
		overwrites,
		`You are about to affect ${overwrites.length} development plugin conflict${overwrites.length === 1 ? '' : 's'}:`,
		'No automatic backup is created. Overwritten files and data.json cannot be undone. Are you sure you want to continue?'
	);
}

/**
 * Modal for selecting plugin code and data.json files independently (QPS-inspired layout).
 */
export class PluginSelectionModal extends Modal {
	private selectedCode: Map<string, boolean> = new Map();
	private selectedData: Map<string, boolean> = new Map();
	private codeCheckboxes: Map<string, HTMLInputElement> = new Map();
	private dataCheckboxes: Map<string, HTMLInputElement> = new Map();
	private selectAllCodeCheckbox: HTMLInputElement | null = null;
	private selectAllDataCheckbox: HTMLInputElement | null = null;
	private countEl: HTMLElement | null = null;
	private confirmButton: ButtonComponent | null = null;
	private plugins: PluginInfo[] = [];
	private conflictCount = 0;
	private devPluginCount = 0;
	private confirming = false;

	constructor(
		app: App,
		private pluginsPath: string,
		private isImport: boolean,
		private onSubmit: (selection: PluginTransferSelection) => void,
		private destinationPluginsPath?: string,
		private initialSelection: PluginTransferSelection | null = null
	) {
		super(app);
	}

	async onOpen(): Promise<void> {
		const { contentEl } = this;
		contentEl.empty();

		this.modalEl.style.width = '680px';
		this.modalEl.style.maxWidth = '92vw';

		await this.loadPluginInfo();

		const action = this.isImport ? 'Import' : 'Export';
		contentEl.createEl('h2', { text: `${action} Plugin Selection` });

		const warningBanner = contentEl.createDiv();
		warningBanner.style.padding = '8px 12px';
		warningBanner.style.marginBottom = '12px';
		warningBanner.style.borderRadius = '6px';
		warningBanner.style.border = '1px solid var(--background-modifier-border)';
		warningBanner.style.background = 'var(--background-secondary)';
		warningBanner.style.fontSize = 'var(--font-ui-small)';

		const noBackupLine = warningBanner.createDiv();
		const warnLabel = noBackupLine.createEl('strong', { text: '⚠️ Warning: ' });
		warnLabel.style.color = 'var(--text-error)';
		noBackupLine.appendText(
			'No automatic backup is created. Overwritten plugin files and data.json cannot be undone.'
		);

		if (this.conflictCount > 0) {
			const conflictLine = warningBanner.createDiv();
			conflictLine.style.marginTop = '4px';
			conflictLine.appendText(
				`${this.conflictCount} plugin${this.conflictCount !== 1 ? 's' : ''} may cause conflicts and ${this.initialSelection ? 'were flagged below' : 'are deselected by default'}.`
			);
		}

		if (this.devPluginCount > 0) {
			const devLine = warningBanner.createDiv();
			devLine.style.marginTop = '4px';
			devLine.createEl('strong', { text: 'dev' });
			devLine.appendText(
				' badge indicates a plugin folder containing node_modules (excluded from copy).'
			);
		}

		const toolbar = contentEl.createDiv();
		toolbar.style.display = 'flex';
		toolbar.style.alignItems = 'center';
		toolbar.style.justifyContent = 'space-between';
		toolbar.style.flexWrap = 'wrap';
		toolbar.style.gap = '12px';
		toolbar.style.marginBottom = '8px';
		toolbar.style.fontSize = 'var(--font-ui-small)';

		const togglesGroup = toolbar.createDiv();
		togglesGroup.style.display = 'flex';
		togglesGroup.style.alignItems = 'center';
		togglesGroup.style.gap = '16px';

		const allCodeLabel = togglesGroup.createEl('label');
		allCodeLabel.style.display = 'inline-flex';
		allCodeLabel.style.alignItems = 'center';
		allCodeLabel.style.gap = '6px';
		allCodeLabel.style.cursor = 'pointer';
		const allCodeCb = allCodeLabel.createEl('input', { type: 'checkbox' });
		allCodeLabel.createSpan({ text: 'All code' });
		allCodeCb.addEventListener('change', () => {
			for (const plugin of this.plugins) {
				this.selectedCode.set(plugin.id, allCodeCb.checked);
				const cb = this.codeCheckboxes.get(plugin.id);
				if (cb) cb.checked = allCodeCb.checked;
			}
			this.updateSummary();
		});
		this.selectAllCodeCheckbox = allCodeCb;

		const hasAnyData = this.plugins.some((p) => p.hasDataJson);
		if (hasAnyData) {
			const allDataLabel = togglesGroup.createEl('label');
			allDataLabel.style.display = 'inline-flex';
			allDataLabel.style.alignItems = 'center';
			allDataLabel.style.gap = '6px';
			allDataLabel.style.cursor = 'pointer';
			const allDataCb = allDataLabel.createEl('input', { type: 'checkbox' });
			allDataLabel.createSpan({ text: 'All data.json' });
			allDataCb.addEventListener('change', () => {
				for (const plugin of this.plugins) {
					if (!plugin.hasDataJson) continue;
					this.selectedData.set(plugin.id, allDataCb.checked);
					const cb = this.dataCheckboxes.get(plugin.id);
					if (cb) cb.checked = allDataCb.checked;
				}
				this.updateSummary();
			});
			this.selectAllDataCheckbox = allDataCb;
		} else {
			this.selectAllDataCheckbox = null;
		}

		this.countEl = toolbar.createSpan({ cls: 'setting-item-description' });

		const listContainer = contentEl.createDiv();
		listContainer.style.maxHeight = '340px';
		listContainer.style.overflowY = 'auto';
		listContainer.style.border = '1px solid var(--background-modifier-border)';
		listContainer.style.borderRadius = '6px';
		listContainer.style.marginBottom = '16px';

		this.codeCheckboxes.clear();
		this.dataCheckboxes.clear();

		if (this.plugins.length === 0) {
			const emptyEl = listContainer.createEl('p', {
				text: 'No plugins found in the selected directory.',
				cls: 'setting-item-description'
			});
			emptyEl.style.padding = '12px';
			emptyEl.style.margin = '0';
		} else {
			this.plugins.forEach((plugin, index) => {
				this.renderPluginRow(listContainer, plugin, index > 0);
			});
		}

		const actionsEl = contentEl.createDiv();
		actionsEl.style.display = 'flex';
		actionsEl.style.justifyContent = 'flex-end';
		actionsEl.style.gap = '8px';

		new ButtonComponent(actionsEl).setButtonText('Cancel').onClick(() => {
			this.close();
		});

		this.confirmButton = new ButtonComponent(actionsEl)
			.setCta()
			.onClick(() => {
				void this.handleConfirm();
			});

		this.updateSummary();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private renderPluginRow(
		container: HTMLElement,
		plugin: PluginInfo,
		withBorderTop: boolean
	): void {
		const row = container.createDiv();
		row.style.display = 'flex';
		row.style.alignItems = 'center';
		row.style.gap = '10px';
		row.style.padding = '8px 12px';
		if (withBorderTop) {
			row.style.borderTop = '1px solid var(--background-modifier-border)';
		}

		const codeCb = row.createEl('input', { type: 'checkbox' });
		codeCb.title =
			'Copy plugin code (main.js, manifest.json, styles.css… excluding node_modules and root data.json)';
		codeCb.checked = this.selectedCode.get(plugin.id) ?? false;
		codeCb.addEventListener('change', () => {
			this.selectedCode.set(plugin.id, codeCb.checked);
			this.updateSummary();
		});
		this.codeCheckboxes.set(plugin.id, codeCb);

		const main = row.createDiv();
		main.style.flex = '1';
		main.style.minWidth = '0';

		const titleLine = main.createDiv();
		titleLine.style.display = 'flex';
		titleLine.style.alignItems = 'center';
		titleLine.style.flexWrap = 'wrap';
		titleLine.style.gap = '6px';

		const nameEl = titleLine.createSpan({ text: plugin.name || plugin.id });
		nameEl.style.fontWeight = '600';

		if (plugin.version) {
			const localLabel = this.isImport ? 'local' : 'destination';
			const verText = plugin.destinationVersion
				? `v${plugin.version} → v${plugin.destinationVersion} (${localLabel})`
				: `v${plugin.version}`;
			const verEl = titleLine.createSpan({
				text: verText,
				cls: 'setting-item-description'
			});
			verEl.style.fontSize = 'var(--font-ui-smaller)';
		}

		if (plugin.isDevPlugin) {
			const devBadge = titleLine.createSpan({ text: 'dev' });
			devBadge.style.fontSize = 'var(--font-ui-smaller)';
			devBadge.style.padding = '1px 6px';
			devBadge.style.borderRadius = '999px';
			devBadge.style.border = '1px solid var(--background-modifier-border)';
			devBadge.style.color = 'var(--text-muted)';
		}

		if (plugin.hasConflict && plugin.conflictReason === 'Lower version') {
			const lowerBadge = titleLine.createSpan({ text: 'Lower version' });
			lowerBadge.style.fontSize = 'var(--font-ui-smaller)';
			lowerBadge.style.color = 'var(--text-warning, orange)';
		}

		const contextualWarning = this.getContextualWarning(plugin);
		if (contextualWarning) {
			const warnEl = main.createDiv({ text: contextualWarning });
			warnEl.style.fontSize = 'var(--font-ui-smaller)';
			warnEl.style.color = 'var(--text-error)';
			warnEl.style.marginTop = '2px';
		}

		const dataCol = row.createDiv();
		dataCol.style.flexShrink = '0';
		dataCol.style.minWidth = '88px';
		dataCol.style.display = 'flex';
		dataCol.style.justifyContent = 'flex-end';

		if (plugin.hasDataJson) {
			const dataLabel = dataCol.createEl('label');
			dataLabel.style.display = 'inline-flex';
			dataLabel.style.alignItems = 'center';
			dataLabel.style.gap = '5px';
			dataLabel.style.fontSize = 'var(--font-ui-smaller)';
			dataLabel.style.cursor = 'pointer';
			dataLabel.title = 'Copy this plugin’s root data.json independently';

			const dataCb = dataLabel.createEl('input', { type: 'checkbox' });
			dataCb.checked = this.selectedData.get(plugin.id) ?? false;
			dataCb.addEventListener('change', () => {
				this.selectedData.set(plugin.id, dataCb.checked);
				this.updateSummary();
			});
			dataLabel.createSpan({ text: 'data.json' });
			this.dataCheckboxes.set(plugin.id, dataCb);
		} else {
			const noneEl = dataCol.createSpan({
				text: 'no data',
				cls: 'setting-item-description'
			});
			noneEl.style.fontSize = 'var(--font-ui-smaller)';
		}
	}

	private updateSummary(): void {
		const totalCode = this.plugins.length;
		const selCode = this.plugins.filter((p) => this.selectedCode.get(p.id)).length;
		const pluginsWithData = this.plugins.filter((p) => p.hasDataJson);
		const totalData = pluginsWithData.length;
		const selData = pluginsWithData.filter((p) =>
			this.selectedData.get(p.id)
		).length;

		if (this.selectAllCodeCheckbox) {
			this.selectAllCodeCheckbox.checked = totalCode > 0 && selCode === totalCode;
			this.selectAllCodeCheckbox.indeterminate = selCode > 0 && selCode < totalCode;
		}
		if (this.selectAllDataCheckbox) {
			this.selectAllDataCheckbox.checked = totalData > 0 && selData === totalData;
			this.selectAllDataCheckbox.indeterminate = selData > 0 && selData < totalData;
		}
		if (this.countEl) {
			const dataPart = totalData > 0 ? ` · ${selData}/${totalData} data.json` : '';
			this.countEl.setText(`${selCode}/${totalCode} code${dataPart}`);
		}
		if (this.confirmButton) {
			const activePlugins = this.plugins.filter(
				(p) => this.selectedCode.get(p.id) || this.selectedData.get(p.id)
			).length;
			this.confirmButton.setButtonText(`Confirm (${activePlugins})`);
		}
	}

	private async handleConfirm(): Promise<void> {
		if (this.confirming) return;
		this.confirming = true;
		try {
			const selection: PluginTransferSelection = {
				codePluginIds: this.plugins
					.filter((p) => this.selectedCode.get(p.id))
					.map((p) => p.id),
				dataPluginIds: this.plugins
					.filter((p) => p.hasDataJson && this.selectedData.get(p.id))
					.map((p) => p.id)
			};

			const overwrites = await findDevPluginOverwrites(
				this.pluginsPath,
				this.getDestinationPluginsPath(),
				selection
			);
			if (overwrites.length > 0) {
				const confirmed = await confirmOverwrite(this.app, overwrites);
				if (!confirmed) return;
			}

			this.close();
			this.onSubmit(selection);
		} finally {
			this.confirming = false;
		}
	}

	private async loadPluginInfo(): Promise<void> {
		this.plugins = [];
		this.conflictCount = 0;
		this.devPluginCount = 0;
		this.selectedCode.clear();
		this.selectedData.clear();

		try {
			const path = getNodePath();
			if (!(await desktopFs.pathExists(this.pluginsPath))) return;

			const destinationPluginsPath = this.getDestinationPluginsPath();
			const destIndex = await indexPluginDirectories(destinationPluginsPath);
			const initialCodeSet = this.initialSelection
				? new Set(this.initialSelection.codePluginIds)
				: null;
			const initialDataSet = this.initialSelection
				? new Set(this.initialSelection.dataPluginIds)
				: null;

			const items = await desktopFs.readdir(this.pluginsPath, {
				withFileTypes: true
			});
			const pluginDirs = items.filter((item) => item.isDirectory());

			for (const dir of pluginDirs) {
				const pluginPath = path.join(this.pluginsPath, dir.name);
				const manifestPath = path.join(pluginPath, 'manifest.json');

				let id = dir.name;
				let name = dir.name;
				let version: string | undefined;
				let description: string | undefined;

				if (await desktopFs.pathExists(manifestPath)) {
					try {
						const manifest = await desktopFs.readJson<{
							id?: string;
							name?: string;
							version?: string;
							description?: string;
						}>(manifestPath);
						id = manifest.id || dir.name;
						name = manifest.name || dir.name;
						version = manifest.version;
						description = manifest.description;
					} catch (error) {
						console.warn(`Error reading manifest for ${dir.name}:`, error);
					}
				}

				const hasDataJson = await desktopFs.pathExists(
					path.join(pluginPath, 'data.json')
				);
				const isDevPlugin = await desktopFs.pathExists(
					path.join(pluginPath, 'node_modules')
				);
				if (isDevPlugin) this.devPluginCount++;

				const destPluginPath = findDestinationPluginDir(
					destIndex,
					id,
					dir.name
				);
				const destinationExists = destPluginPath !== null;
				const destinationIsDevPlugin = destPluginPath
					? await desktopFs.pathExists(
							path.join(destPluginPath, 'node_modules')
						)
					: false;

				let destinationVersion: string | undefined;
				if (destPluginPath) {
					const destManifestPath = path.join(destPluginPath, 'manifest.json');
					if (await desktopFs.pathExists(destManifestPath)) {
						try {
							const destManifest = await desktopFs.readJson<{
								version?: string;
							}>(destManifestPath);
							if (destManifest.version) {
								destinationVersion = destinationIsDevPlugin
									? `${destManifest.version} dev`
									: String(destManifest.version);
							}
						} catch {
							// Ignore unreadable destination manifest
						}
					}
				}

				const pluginInfo: PluginInfo = {
					id,
					dirName: dir.name,
					name,
					version,
					description,
					hasDataJson,
					isDevPlugin,
					destinationExists,
					destinationIsDevPlugin,
					destinationVersion
				};

				const conflictInfo = await this.checkVersionConflict(
					pluginInfo,
					destPluginPath
				);
				const devConflictInfo = this.checkDevPluginConflict(pluginInfo);
				if (conflictInfo || devConflictInfo) {
					pluginInfo.hasConflict = true;
					pluginInfo.conflictReason =
						conflictInfo || devConflictInfo || undefined;
					this.conflictCount++;
				}

				const defaultChecked = !pluginInfo.hasConflict;
				this.selectedCode.set(
					id,
					initialCodeSet
						? initialCodeSet.has(id) || initialCodeSet.has(dir.name)
						: defaultChecked
				);
				if (hasDataJson) {
					this.selectedData.set(
						id,
						initialDataSet
							? initialDataSet.has(id) || initialDataSet.has(dir.name)
							: defaultChecked
					);
				}

				this.plugins.push(pluginInfo);
			}

			this.plugins.sort((a, b) => a.name.localeCompare(b.name));
		} catch (error) {
			console.error('Error loading plugin info:', error);
		}
	}

	private getDestinationPluginsPath(): string {
		const localPluginsPath = this.app.vault.adapter.getFullPath(
			getNodePath().join(this.app.vault.configDir, 'plugins')
		);
		if (this.isImport) {
			return localPluginsPath;
		}
		return this.destinationPluginsPath || localPluginsPath;
	}

	private async checkVersionConflict(
		plugin: PluginInfo,
		destPluginPath: string | null
	): Promise<string | null> {
		if (!destPluginPath || !plugin.version) return null;
		try {
			const destinationManifestPath = getNodePath().join(
				destPluginPath,
				'manifest.json'
			);
			if (!(await desktopFs.pathExists(destinationManifestPath))) return null;
			const destinationManifest = await desktopFs.readJson<{ version?: string }>(
				destinationManifestPath
			);
			const destinationVersion = destinationManifest.version;
			if (!destinationVersion) return null;
			return this.compareVersions(plugin.version, destinationVersion) < 0
				? 'Lower version'
				: null;
		} catch (error) {
			console.warn(`Error checking version conflict for ${plugin.id}:`, error);
			return null;
		}
	}

	private checkDevPluginConflict(plugin: PluginInfo): string | null {
		if (!plugin.destinationExists) return null;
		if (plugin.isDevPlugin && !plugin.destinationIsDevPlugin) {
			return 'Dev plugin conflict';
		}
		if (!plugin.isDevPlugin && plugin.destinationIsDevPlugin) {
			return 'Overwriting dev plugin';
		}
		return null;
	}

	private getContextualWarning(plugin: PluginInfo): string | null {
		if (!plugin.destinationExists) return null;
		if (plugin.destinationIsDevPlugin && !plugin.isDevPlugin) {
			return this.isImport
				? '⚠️ May overwrite local development plugin with non-dev plugin'
				: '⚠️ May overwrite destination development plugin with non-dev plugin';
		}
		if (!plugin.destinationIsDevPlugin && plugin.isDevPlugin) {
			return this.isImport
				? '⚠️ May replace normal plugin with development plugin'
				: '⚠️ May overwrite normal plugin with development plugin';
		}
		if (plugin.destinationIsDevPlugin && plugin.isDevPlugin) {
			return this.isImport
				? '⚠️ May overwrite local dev plugin with another dev plugin'
				: '⚠️ May overwrite destination dev plugin with local dev plugin';
		}
		return null;
	}

	private compareVersions(version1: string, version2: string): number {
		const parse = (v: string): { core: number[]; prerelease: string | null } => {
			const cleaned = v.trim().replace(/^v/i, '');
			const dashIndex = cleaned.indexOf('-');
			const coreStr = dashIndex === -1 ? cleaned : cleaned.slice(0, dashIndex);
			const prerelease =
				dashIndex === -1 ? null : cleaned.slice(dashIndex + 1) || null;
			const core = coreStr.split('.').map((part) => {
				const num = parseInt(part, 10);
				return Number.isNaN(num) ? 0 : num;
			});
			return { core, prerelease };
		};

		const v1 = parse(version1);
		const v2 = parse(version2);
		const maxLength = Math.max(v1.core.length, v2.core.length);

		for (let i = 0; i < maxLength; i++) {
			const a = v1.core[i] ?? 0;
			const b = v2.core[i] ?? 0;
			if (a < b) return -1;
			if (a > b) return 1;
		}

		if (v1.prerelease && !v2.prerelease) return -1;
		if (!v1.prerelease && v2.prerelease) return 1;
		if (v1.prerelease && v2.prerelease) {
			return v1.prerelease.localeCompare(v2.prerelease, undefined, {
				numeric: true
			});
		}

		return 0;
	}
}
