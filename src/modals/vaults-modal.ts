import { App, Modal, Platform, Setting } from 'obsidian';
import { getNodePath } from '../desktop-node.ts';
import type Tools from '../main.ts';
import { migrateProfile } from '../migrate-profile/migrate-profile.ts';
import { getVaultPaths } from '../utils.ts';

export class VaultChooser extends Modal {
	result: string;
	onSubmit: (result: string) => void;

	constructor(
		app: App,
		public source: boolean,
		onSubmit: (result: string) => void
	) {
		super(app);
		this.onSubmit = onSubmit;
	}

	onOpen(): void {
		const { contentEl } = this;

		contentEl.createEl('h3', {
			text: this.source ? 'Select the source vault' : 'Select the destination vault'
		});
		contentEl.createEl('p', {
			text: 'Click on a vault to select it, or choose from explorer.'
		});

		// Add CSS for clickable items
		contentEl.createEl('style', {
			text: `
            .clickable-setting {
                cursor: pointer;
                border-radius: 5px;
                transition: background-color 0.1s ease;
            }
            .clickable-setting:hover {
                background-color: var(--background-secondary);
            }
            `
		});

		new Setting(contentEl).addButton((btn) =>
			btn
				.setButtonText('Choose vault folder from explorer')
				.setIcon('folder')
				.onClick(() => {
					this.close();
					this.onSubmit('');
				})
		);

		getVaultPaths(this.app).forEach((_path: string) => {
			this.createVaultButtons(contentEl, _path);
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}

	createVaultButtons(El: HTMLElement, _path: string): void {
		const path = getNodePath();
		const vaultDir: string = path.dirname(_path);
		const vaultName: string = path.basename(_path);

		const setting = new Setting(El)
			.setName(vaultName)
			.setDesc(vaultDir)
			.addButton((btn) => {
				btn.setButtonText('Select')
					.setCta()
					.setIcon('checkmark')
					.onClick(() => {
						this.close();
						this.onSubmit(_path);
					});
			});

		// Make the entire row clickable
		setting.settingEl.addClass('clickable-setting');
		setting.settingEl.addEventListener('click', (e) => {
			// Avoid triggering if the button itself was clicked
			if (!(e.target as HTMLElement).closest('.setting-item-control')) {
				this.close();
				this.onSubmit(_path);
			}
		});
	}
}

export function showVaultChooserModal(this: Tools, app: App, isImport: boolean): void {
	if (Platform.isMobile) return;

	new VaultChooser(app, isImport, (result) => {
		migrateProfile(this, app, isImport, result).catch((error) => {
			console.error(`Error during ${isImport ? 'import' : 'export'}:`, error);
		});
	}).open();
}
