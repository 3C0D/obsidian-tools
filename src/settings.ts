import { App, Platform, PluginSettingTab, Setting } from 'obsidian';
import type { ToggleElement, ToolsSettings, toToggle } from 'obsidian-typings';
import type Tools from './main.ts';
import { settingsList } from './types/variables.ts';

type BooleanSettingKey = keyof toToggle | 'openFolderAfterExport';

interface DeclarativeToggleDefinition {
	name: string;
	desc?: string;
	visible?: () => boolean;
	control: {
		type: 'toggle';
		key: BooleanSettingKey;
		defaultValue?: boolean;
	};
}

interface DeclarativeGroupDefinition {
	type: 'group';
	heading: string;
	items: DeclarativeToggleDefinition[];
}

export class ToolsSettingTab extends PluginSettingTab {
	plugin: Tools;

	constructor(app: App, plugin: Tools) {
		super(app, plugin);
		this.plugin = plugin;
	}

	private getVisibleSettings(): ToggleElement[] {
		return Platform.isMobile
			? settingsList.filter((el) => !el.desktopOnly)
			: settingsList;
	}

	/**
	 * Obsidian 1.13+ declarative settings API (searchable, keyboard-navigable).
	 * Keeps display() below for dual support on Obsidian < 1.13.0.
	 */
	getSettingDefinitions(): DeclarativeGroupDefinition[] {
		const groups: DeclarativeGroupDefinition[] = [
			{
				type: 'group',
				heading: 'Features',
				items: this.getVisibleSettings().map((el) => ({
					name: el.name,
					...(el.desc ? { desc: el.desc } : {}),
					control: {
						type: 'toggle',
						key: el.setting as keyof toToggle,
						defaultValue: true
					}
				}))
			}
		];

		if (!Platform.isMobile) {
			groups.push({
				type: 'group',
				heading: 'Transfer & Export',
				items: [
					{
						name: 'Open destination folder after export',
						desc: 'Automatically open the destination folder in your OS file manager after transferring files out of the vault.',
						visible: () => this.plugin.settings['move-out-from-vault'],
						control: {
							type: 'toggle',
							key: 'openFolderAfterExport',
							defaultValue: true
						}
					}
				]
			});
		}

		return groups;
	}

	getControlValue(key: string): unknown {
		return this.plugin.settings[key as keyof ToolsSettings];
	}

	/**
	 * Overrides default declarative write handling so toggling a feature also saves settings
	 * and invokes its live register/unregister callback immediately without requiring a reload.
	 */
	async setControlValue(key: string, value: unknown): Promise<void> {
		const boolValue = Boolean(value);
		if (key === 'openFolderAfterExport') {
			this.plugin.settings.openFolderAfterExport = boolValue;
			await this.plugin.saveSettings();
			return;
		}

		const toggleKey = key as keyof toToggle;
		this.plugin.settings[toggleKey] = boolValue;
		await this.plugin.saveSettings();

		const entry = settingsList.find((el) => el.setting === toggleKey);
		if (entry) {
			await entry.callback.call(this, this.app, this.plugin, boolValue);
		}
	}

	/**
	 * Legacy imperative settings UI for Obsidian < 1.13.0.
	 */
	display(): void {
		const { containerEl: El } = this;
		El.empty();
		El.createEl('h2', { text: 'My tools' });

		let updateExportVisibility: (() => void) | undefined;
		this.addSettingsToggleHandlers(El, this.getVisibleSettings(), (key) => {
			if (key === 'move-out-from-vault') {
				updateExportVisibility?.();
			}
		});

		if (!Platform.isMobile) {
			const exportSectionEl = El.createDiv();
			exportSectionEl.createEl('h3', { text: 'Transfer & Export' });
			new Setting(exportSectionEl)
				.setName('Open destination folder after export')
				.setDesc(
					'Automatically open the destination folder in your OS file manager after transferring files out of the vault.'
				)
				.addToggle((toggle) => {
					toggle
						.setValue(this.plugin.settings.openFolderAfterExport)
						.onChange(async (value) => {
							this.plugin.settings.openFolderAfterExport = value;
							await this.plugin.saveSettings();
						});
				});

			updateExportVisibility = () => {
				exportSectionEl.style.display = this.plugin.settings[
					'move-out-from-vault'
				]
					? ''
					: 'none';
			};
			updateExportVisibility();
		}
	}

	addSettingsToggleHandlers(
		El: HTMLElement,
		items: ToggleElement[],
		onToggle?: (key: keyof toToggle, value: boolean) => void
	): void {
		for (const el of items) {
			const setting = new Setting(El);
			setting
				.addToggle((toggle) => {
					toggle
						.setValue(this.plugin.settings[el.setting as keyof toToggle])
						.onChange(async (value) => {
							const key = el.setting as keyof toToggle;
							this.plugin.settings[key] = value;
							await this.plugin.saveSettings();
							await el.callback.call(this, this.app, this.plugin, value);
							onToggle?.(key, value);
						});
				})
				.setName(el.name);

			if (el.desc) {
				setting.setDesc(el.desc);
			}
		}
	}
}
