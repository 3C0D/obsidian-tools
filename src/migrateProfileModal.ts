import { App, Modal, Setting } from 'obsidian';
import { desktopFs, getNodePath } from './desktop-node.ts';
import { GenericConfirmModal } from './common/generic-confirm-modal.ts';
import type Tools from './main.ts';
import {
	findDevPluginOverwrites,
	PluginSelectionModal,
	type PluginTransferSelection
} from './plugin-selection-modal.ts';

export interface MigrateModalResult {
	confirmed: boolean;
	pluginSelection: PluginTransferSelection | null;
}

export async function openMigrateModal(
	plugin: Tools,
	app: App,
	dirPath: string,
	message: string,
	isImport: boolean
): Promise<MigrateModalResult> {
	return new Promise((resolve) => {
		new MigrateModal(plugin, app, dirPath, message, resolve, isImport).open();
	});
}

class MigrateModal extends Modal {
	private pluginSelection: PluginTransferSelection | null = null;
	private resolved = false;

	constructor(
		public plugin: Tools,
		app: App,
		public dirPath: string,
		public message: string,
		public callback: (result: MigrateModalResult) => void,
		public isImport: boolean
	) {
		super(app);
	}

	private resolveOnce(result: MigrateModalResult): void {
		if (this.resolved) return;
		this.resolved = true;
		this.callback(result);
	}

	async onOpen(): Promise<void> {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h2', { text: this.message });

		const warningBanner = contentEl.createDiv();
		warningBanner.style.padding = '8px 12px';
		warningBanner.style.marginBottom = '12px';
		warningBanner.style.borderRadius = '6px';
		warningBanner.style.border = '1px solid var(--background-modifier-border)';
		warningBanner.style.background = 'var(--background-secondary)';
		warningBanner.style.fontSize = 'var(--font-ui-small)';
		const warnLabel = warningBanner.createEl('strong', { text: '⚠️ Warning: ' });
		warnLabel.style.color = 'var(--text-error)';
		warningBanner.appendText(
			'No automatic backup is created. Overwritten settings (hotkeys.json, app.json, appearance.json, plugin data.json, CSS, plugin code…) cannot be undone.'
		);

		await this.updateVaultItemsList(true);
		await this.updateVaultItemsList(false);

		// Display summary of detected items
		const dirCount = Object.keys(this.plugin.settings.vaultDirs).length;
		const fileCount = Object.keys(this.plugin.settings.vaultFiles).length;
		if (dirCount > 0 || fileCount > 0) {
			const summaryText = `Found ${fileCount} configuration file(s) and ${dirCount} director${dirCount === 1 ? 'y' : 'ies'} in the configuration folder`;
			contentEl.createEl('p', {
				text: summaryText,
				cls: 'setting-item-description'
			});
		}

		this.createMigrateSettingsSection('Directories', this.plugin.settings.vaultDirs);
		this.createMigrateSettingsSection('Files', this.plugin.settings.vaultFiles);

		await this.plugin.saveSettings();

		new Setting(this.contentEl)
			.addButton((btn) => {
				btn.setButtonText('Confirm')
					.setCta()
					.onClick(() => {
						void this.handleConfirm();
					});
			})
			.addButton((btn) =>
				btn.setButtonText('Cancel').onClick(() => {
					this.resolveOnce({
						confirmed: false,
						pluginSelection: null
					});
					this.close();
				})
			);
	}

	private async handleConfirm(): Promise<void> {
		if (this.plugin.settings.vaultDirs.plugins && this.pluginSelection === null) {
			const { source, destination } = this.getPluginPaths();
			const overwrites = await findDevPluginOverwrites(source, destination, null);
			if (overwrites.length > 0) {
				const confirmed = await this.confirmDevOverwrites(overwrites);
				if (!confirmed) return;
			}
		}

		this.resolveOnce({
			confirmed: true,
			pluginSelection: this.pluginSelection
		});
		this.close();
	}

	private getPluginPaths(): { source: string; destination: string } {
		const path = getNodePath();
		const localPluginsPath = this.app.vault.adapter.getFullPath(
			path.join(this.app.vault.configDir, 'plugins')
		);
		if (this.isImport) {
			return {
				source: path.join(this.dirPath, 'plugins'),
				destination: localPluginsPath
			};
		}
		return {
			source: localPluginsPath,
			destination: path.join(this.dirPath, 'plugins')
		};
	}

	private confirmDevOverwrites(
		overwrites: { name: string; reason: string }[]
	): Promise<boolean> {
		const preview = overwrites
			.slice(0, 8)
			.map((item) => `• ${item.name}: ${item.reason}`)
			.join('\n');
		const remainder =
			overwrites.length > 8 ? `\n(+${overwrites.length - 8} more)` : '';

		return new Promise((resolve) => {
			let settled = false;
			const finish = (value: boolean): void => {
				if (settled) return;
				settled = true;
				resolve(value);
			};
			const modal = new GenericConfirmModal(
				this.app,
				'Confirm development plugin overwrite',
				[
					`You did not customize plugin selection, and transferring all plugins will affect ${overwrites.length} development plugin conflict${overwrites.length === 1 ? '' : 's'}:`,
					`${preview}${remainder}`,
					'Consider clicking "Select Plugins" to pick code and data.json individually. No automatic backup is created. Continue anyway?'
				],
				'Overwrite anyway',
				'Go back',
				(confirmed) => finish(confirmed)
			);
			const origOnClose = modal.onClose.bind(modal);
			modal.onClose = (): void => {
				origOnClose();
				finish(false);
			};
			modal.open();
		});
	}

	private createMigrateSettingsSection(
		title: string,
		items: Record<string, boolean>
	): void {
		const path = getNodePath();
		const sectionEl = this.contentEl.createDiv();
		sectionEl.createEl('h3', { text: title });

		// Sort items by category and importance
		const sortedEntries = Object.entries(items).sort(([a], [b]) => {
			const priorityA = this.getItemPriority(a, title === 'Directories');
			const priorityB = this.getItemPriority(b, title === 'Directories');
			return priorityA - priorityB;
		});

		sortedEntries.forEach(([name, isEnabled]) => {
			const itemPath = path.join(
				this.dirPath,
				name + (title === 'Files' ? '.json' : '')
			);
			if (desktopFs.existsSync(itemPath)) {
				const description = this.getItemDescription(
					name,
					title === 'Directories'
				);
				const setting = new Setting(sectionEl)
					.setName(`${this.isImport ? 'Import' : 'Export'} ${name}`)
					.setDesc(description)
					.addToggle((toggle) =>
						toggle.setValue(isEnabled).onChange(async (value) => {
							items[name] = value;

							// Show/hide plugin selection button based on plugins toggle
							if (name === 'plugins' && title === 'Directories') {
								this.togglePluginSelectionButton(setting, value, items);
							}

							await this.plugin.saveSettings();
						})
					);

				// Add button to reopen plugin selection modal for plugins directory (only if enabled)
				if (name === 'plugins' && title === 'Directories') {
					this.togglePluginSelectionButton(setting, isEnabled, items);
				}
			}
		});
	}

	private getItemPriority(name: string, isDirectory: boolean): number {
		if (isDirectory) {
			const dirPriorities: Record<string, number> = {
				themes: 1,
				snippets: 2,
				plugins: 3
			};
			return dirPriorities[name] || 4;
		} else {
			const filePriorities: Record<string, number> = {
				app: 1,
				appearance: 2,
				'core-plugins': 3,
				'community-plugins': 4,
				hotkeys: 5,
				workspace: 6,
				graph: 7,
				'command-palette': 8,
				'daily-notes': 9,
				templates: 10
			};
			return filePriorities[name] || 11;
		}
	}

	private getItemDescription(name: string, isDirectory: boolean): string {
		if (isDirectory) {
			const dirDescriptions: Record<string, string> = {
				themes: 'Custom themes and appearance modifications',
				snippets: 'CSS snippets for custom styling',
				plugins: 'Community plugins and their data'
			};

			let description = dirDescriptions[name] || `${name} directory`;

			// Add count for specific directories
			if (name === 'plugins') {
				const count = this.getPluginCount();
				description += ` (${count} plugin${count !== 1 ? 's' : ''})`;
			} else if (name === 'themes') {
				const count = this.getThemeCount();
				description += ` (${count} theme${count !== 1 ? 's' : ''})`;
			} else if (name === 'snippets') {
				const count = this.getSnippetCount();
				description += ` (${count} snippet${count !== 1 ? 's' : ''})`;
			}

			return description;
		} else {
			const fileDescriptions: Record<string, string> = {
				app: 'General application settings',
				appearance: 'Theme and appearance preferences',
				'core-plugins': 'Core plugins configuration',
				hotkeys:
					'Custom keyboard shortcuts (matching commands overwrite destination bindings with no undo)',
				workspace: 'Window layout and workspace settings',
				graph: 'Graph view configuration',
				'command-palette': 'Command palette customizations',
				'daily-notes': 'Daily notes plugin settings',
				templates: 'Templates plugin configuration',
				types: 'File type associations',
				'core-plugins-migration': 'Core plugins migration data'
			};

			let description = fileDescriptions[name] || `${name} configuration file`;

			// Add dynamic warning for community-plugins
			if (name === 'community-plugins') {
				const action = this.isImport ? 'import' : 'export';
				description = `Community plugins settings (⚠️ activate if you ${action} plugins directory)`;
			}

			return description;
		}
	}

	private async updateVaultItemsList(isDirectory: boolean): Promise<void> {
		const path = getNodePath();
		const items = await desktopFs.readdir(this.dirPath, { withFileTypes: true });
		const vaultItems = isDirectory
			? this.plugin.settings.vaultDirs
			: this.plugin.settings.vaultFiles;
		const itemNames = items
			.filter((item) =>
				isDirectory
					? item.isDirectory()
					: item.isFile() && path.extname(item.name) === '.json'
			)
			.map((item) => path.parse(item.name).name);

		// Remove items that no longer exist
		Object.keys(vaultItems).forEach((key) => {
			if (!itemNames.includes(key)) {
				delete vaultItems[key];
			}
		});

		// Add new items with smart defaults
		itemNames.forEach((name) => {
			if (!(name in vaultItems)) {
				if (isDirectory) {
					// Default to false for plugins directory, true for others
					vaultItems[name] = name !== 'plugins';
				} else {
					// Default to true for most config files, but be selective for some
					vaultItems[name] = this.getDefaultFileState(name);
				}
			}
		});
	}

	private getDefaultFileState(fileName: string): boolean {
		// Files that are commonly useful to import/export
		const commonFiles = [
			'app',
			'appearance',
			'core-plugins',
			'hotkeys',
			'workspace',
			'graph',
			'command-palette',
			'daily-notes',
			'templates',
			'types'
		];

		// Files that might be less commonly needed or require plugins
		const optionalFiles = ['core-plugins-migration', 'plugins', 'community-plugins'];

		if (commonFiles.includes(fileName)) {
			return true;
		} else if (optionalFiles.includes(fileName)) {
			return false;
		} else {
			// Default to true for unknown files (user can disable if needed)
			return true;
		}
	}

	private getPluginCount(): number {
		try {
			const pluginsPath = getNodePath().join(this.dirPath, 'plugins');
			if (!desktopFs.existsSync(pluginsPath)) return 0;

			const items = desktopFs.readdirSync(pluginsPath, { withFileTypes: true });
			return items.filter((item) => item.isDirectory()).length;
		} catch {
			return 0;
		}
	}

	private getThemeCount(): number {
		try {
			const themesPath = getNodePath().join(this.dirPath, 'themes');
			if (!desktopFs.existsSync(themesPath)) return 0;

			const items = desktopFs.readdirSync(themesPath, { withFileTypes: true });
			return items.filter((item) => item.isFile() && item.name.endsWith('.css'))
				.length;
		} catch {
			return 0;
		}
	}

	private getSnippetCount(): number {
		try {
			const snippetsPath = getNodePath().join(this.dirPath, 'snippets');
			if (!desktopFs.existsSync(snippetsPath)) return 0;

			const items = desktopFs.readdirSync(snippetsPath, { withFileTypes: true });
			return items.filter((item) => item.isFile() && item.name.endsWith('.css'))
				.length;
		} catch {
			return 0;
		}
	}

	private getPluginSelectionLabel(): string {
		if (!this.pluginSelection) return 'Select Plugins (all by default)';
		const codeCount = this.pluginSelection.codePluginIds.length;
		const dataCount = this.pluginSelection.dataPluginIds.length;
		return `Select Plugins (${codeCount} code, ${dataCount} data.json)`;
	}

	private togglePluginSelectionButton(
		setting: Setting,
		isEnabled: boolean,
		vaultDirs: Record<string, boolean>
	): void {
		// Remove existing button if any
		const existingButton = setting.controlEl.querySelector('.plugin-selection-btn');
		if (existingButton) {
			existingButton.remove();
		}

		// Add button only if plugins toggle is enabled
		if (isEnabled) {
			setting.addButton((btn) => {
				btn.setButtonText(this.getPluginSelectionLabel())
					.setTooltip(
						'Choose plugin code and data.json files independently'
					)
					.onClick(() => {
						this.openPluginSelectionModal(setting, vaultDirs);
					});

				btn.buttonEl.addClass('plugin-selection-btn');
			});
		}
	}

	private openPluginSelectionModal(
		setting: Setting,
		vaultDirs: Record<string, boolean>
	): void {
		const { source } = this.getPluginPaths();
		const destinationPluginsPath = this.isImport
			? undefined
			: getNodePath().join(this.dirPath, 'plugins');

		new PluginSelectionModal(
			this.app,
			source,
			this.isImport,
			(selection) => {
				this.pluginSelection = selection;
				const combined = new Set([
					...selection.codePluginIds,
					...selection.dataPluginIds
				]);
				this.plugin.settings.selectedPlugins = {};
				combined.forEach((pluginId) => {
					this.plugin.settings.selectedPlugins[pluginId] = true;
				});

				this.togglePluginSelectionButton(setting, vaultDirs.plugins, vaultDirs);
				void this.plugin.saveSettings();
			},
			destinationPluginsPath,
			this.pluginSelection
		).open();
	}

	onClose(): void {
		const { contentEl } = this;
		contentEl.empty();
		this.resolveOnce({
			confirmed: false,
			pluginSelection: null
		});
	}
}
