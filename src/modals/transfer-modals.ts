import { App, ButtonComponent, Modal, Setting, TFile } from 'obsidian';
import { getNodePath } from '../desktop-node.ts';
import { getVaultPaths } from '../utils.ts';

export type ImportSourceChoice = {
	kind: 'files' | 'folders';
	defaultPath?: string;
};

export type ExportDestinationChoice = {
	destinationPath: string;
	isVault: boolean;
	browseSubfolder: boolean;
};

export interface TransferConfirmOptions {
	mode: 'import' | 'export';
	itemCount: number;
	destinationLabel: string;
	conflictingNames: string[];
	attachedConflictingNames?: string[];
	attachedLinks?: TFile[];
	initialMove?: boolean;
	openFolderAfter?: boolean;
	onOpenFolderAfterChange?: (value: boolean) => void | Promise<void>;
}

export interface TransferConfirmResult {
	move: boolean;
	collisionMode: 'none' | 'overwrite' | 'increment';
	attached: TFile[];
	openFolderAfter: boolean;
}

export function openImportSourceModal(app: App): Promise<ImportSourceChoice | null> {
	return new Promise((resolve) => {
		new ImportSourceModal(app, resolve).open();
	});
}

export function openExportDestinationModal(
	app: App
): Promise<ExportDestinationChoice | null> {
	return new Promise((resolve) => {
		new ExportDestinationModal(app, resolve).open();
	});
}

export function openTransferConfirmModal(
	app: App,
	options: TransferConfirmOptions
): Promise<TransferConfirmResult | null> {
	return new Promise((resolve) => {
		new TransferConfirmModal(app, options, resolve).open();
	});
}

class ImportSourceModal extends Modal {
	private resolved = false;

	constructor(
		app: App,
		private onSubmit: (result: ImportSourceChoice | null) => void
	) {
		super(app);
	}

	private finish(result: ImportSourceChoice | null): void {
		if (this.resolved) return;
		this.resolved = true;
		this.close();
		this.onSubmit(result);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		this.modalEl.style.width = '520px';

		contentEl.createEl('h2', { text: 'Import to Vault' });
		contentEl.createEl('p', {
			text: 'Choose whether to import files or folders from your computer or from another vault.',
			cls: 'setting-item-description'
		});

		new Setting(contentEl)
			.setName('From computer')
			.addButton((btn) =>
				btn
					.setButtonText('File(s)')
					.setIcon('file-plus')
					.setCta()
					.onClick(() => this.finish({ kind: 'files' }))
			)
			.addButton((btn) =>
				btn
					.setButtonText('Folder(s)')
					.setIcon('folder-plus')
					.onClick(() => this.finish({ kind: 'folders' }))
			);

		const vaultPaths = getVaultPaths(this.app);
		if (vaultPaths.length > 0) {
			const path = getNodePath();
			contentEl.createEl('h3', { text: 'Or from another vault' });
			for (const vaultPath of vaultPaths) {
				const vaultName = path.basename(vaultPath);
				const vaultDir = path.dirname(vaultPath);
				new Setting(contentEl)
					.setName(vaultName)
					.setDesc(vaultDir)
					.addButton((btn) =>
						btn
							.setButtonText('File(s)')
							.setTooltip(`Browse files in ${vaultName}`)
							.onClick(() =>
								this.finish({ kind: 'files', defaultPath: vaultPath })
							)
					)
					.addButton((btn) =>
						btn
							.setButtonText('Folder(s)')
							.setTooltip(`Browse folders in ${vaultName}`)
							.onClick(() =>
								this.finish({ kind: 'folders', defaultPath: vaultPath })
							)
					);
			}
		}

		new Setting(contentEl).addButton((btn) =>
			btn.setButtonText('Cancel').onClick(() => this.finish(null))
		);
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.resolved) {
			this.resolved = true;
			this.onSubmit(null);
		}
	}
}

class ExportDestinationModal extends Modal {
	private resolved = false;

	constructor(
		app: App,
		private onSubmit: (result: ExportDestinationChoice | null) => void
	) {
		super(app);
	}

	private finish(result: ExportDestinationChoice | null): void {
		if (this.resolved) return;
		this.resolved = true;
		this.close();
		this.onSubmit(result);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		this.modalEl.style.width = '520px';

		contentEl.createEl('h2', { text: 'Transfer out of Vault' });
		contentEl.createEl('p', {
			text: 'Choose a destination folder on your computer or another Obsidian vault.',
			cls: 'setting-item-description'
		});

		new Setting(contentEl).setName('To computer').addButton((btn) =>
			btn
				.setButtonText('Choose folder…')
				.setIcon('folder')
				.setCta()
				.onClick(() =>
					this.finish({
						destinationPath: '',
						isVault: false,
						browseSubfolder: true
					})
				)
		);

		const vaultPaths = getVaultPaths(this.app);
		if (vaultPaths.length > 0) {
			const path = getNodePath();
			contentEl.createEl('h3', { text: 'Or to another vault' });
			for (const vaultPath of vaultPaths) {
				const vaultName = path.basename(vaultPath);
				const vaultDir = path.dirname(vaultPath);
				new Setting(contentEl)
					.setName(vaultName)
					.setDesc(vaultDir)
					.addButton((btn) =>
						btn
							.setButtonText('Vault root')
							.setTooltip(`Send directly to the root of ${vaultName}`)
							.onClick(() =>
								this.finish({
									destinationPath: vaultPath,
									isVault: true,
									browseSubfolder: false
								})
							)
					)
					.addButton((btn) =>
						btn
							.setButtonText('Subfolder…')
							.setTooltip(`Pick a subfolder inside ${vaultName}`)
							.onClick(() =>
								this.finish({
									destinationPath: vaultPath,
									isVault: true,
									browseSubfolder: true
								})
							)
					);
			}
		}

		new Setting(contentEl).addButton((btn) =>
			btn.setButtonText('Cancel').onClick(() => this.finish(null))
		);
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.resolved) {
			this.resolved = true;
			this.onSubmit(null);
		}
	}
}

class TransferConfirmModal extends Modal {
	private resolved = false;
	private move: boolean;
	private includeAttached: boolean;
	private openFolderAfter: boolean;
	private proceedBtn: ButtonComponent | null = null;

	constructor(
		app: App,
		private options: TransferConfirmOptions,
		private onSubmit: (result: TransferConfirmResult | null) => void
	) {
		super(app);
		this.move = options.initialMove ?? false;
		this.includeAttached = false;
		this.openFolderAfter = options.openFolderAfter ?? true;
	}

	private getActiveConflicts(): string[] {
		if (
			!this.includeAttached ||
			!this.options.attachedConflictingNames?.length
		) {
			return this.options.conflictingNames;
		}
		return [
			...new Set([
				...this.options.conflictingNames,
				...this.options.attachedConflictingNames
			])
		];
	}

	private finish(collisionMode: 'none' | 'overwrite' | 'increment' | null): void {
		if (this.resolved) return;
		this.resolved = true;
		this.close();
		if (collisionMode === null) {
			this.onSubmit(null);
			return;
		}
		this.onSubmit({
			move: this.move,
			collisionMode,
			attached: this.includeAttached ? (this.options.attachedLinks ?? []) : [],
			openFolderAfter: this.openFolderAfter
		});
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		this.modalEl.style.width = '520px';

		const isImport = this.options.mode === 'import';
		const attachedLinks = this.options.attachedLinks ?? [];

		contentEl.createEl('h2', {
			text: isImport ? 'Import Confirmation' : 'Export Confirmation'
		});

		const summary = contentEl.createEl('p', {
			cls: 'setting-item-description'
		});
		summary.setText(
			`${this.options.itemCount} item${this.options.itemCount !== 1 ? 's' : ''} → ${this.options.destinationLabel}`
		);

		const footerEl = contentEl.createDiv();
		const renderConflictsAndActions = (): void => {
			footerEl.empty();
			this.proceedBtn = null;
			const activeConflicts = this.getActiveConflicts();

			if (activeConflicts.length > 0) {
				const warningEl = footerEl.createEl('p');
				warningEl.createEl('strong', {
					text: '⚠️ Already exists at destination: '
				}).style.color = 'var(--text-warning)';
				const preview = activeConflicts.slice(0, 5).join(', ');
				const extra =
					activeConflicts.length > 5
						? ` (+${activeConflicts.length - 5} more)`
						: '';
				warningEl.appendText(`${preview}${extra}`);

				new Setting(footerEl)
					.addButton((btn) =>
						btn
							.setButtonText('Overwrite')
							.setWarning()
							.setTooltip(
								'Replace existing files and merge existing folders (extra files inside destination folders are kept)'
							)
							.onClick(() => this.finish('overwrite'))
					)
					.addButton((btn) =>
						btn
							.setButtonText('Increment')
							.setCta()
							.setTooltip('Keep both by numbering the transferred item(s)')
							.onClick(() => this.finish('increment'))
					)
					.addButton((btn) =>
						btn.setButtonText('Cancel').onClick(() => this.finish(null))
					);
			} else {
				new Setting(footerEl)
					.addButton((btn) => {
						this.proceedBtn = btn;
						btn.setButtonText(this.move ? 'Move' : 'Copy')
							.setCta()
							.onClick(() => this.finish('none'));
					})
					.addButton((btn) =>
						btn.setButtonText('Cancel').onClick(() => this.finish(null))
					);
			}
		};

		new Setting(contentEl)
			.setName('Move instead of copy')
			.setDesc(
				isImport
					? 'Off: keeps originals outside the vault. On: moves them into the vault.'
					: 'Off: keeps originals in the vault. On: sends them to trash after copying.'
			)
			.addToggle((toggle) =>
				toggle.setValue(this.move).onChange((value) => {
					this.move = value;
					if (this.proceedBtn) {
						this.proceedBtn.setButtonText(value ? 'Move' : 'Copy');
					}
				})
			);

		if (!isImport && attachedLinks.length > 0) {
			new Setting(contentEl)
				.setName(`Include attached resolved links (${attachedLinks.length})`)
				.setDesc(
					'Also transfer linked notes, images, and attachments (with Move, shared links may be trashed).'
				)
				.addToggle((toggle) =>
					toggle.setValue(this.includeAttached).onChange((value) => {
						this.includeAttached = value;
						renderConflictsAndActions();
					})
				);
		}

		if (!isImport) {
			new Setting(contentEl)
				.setName('Open destination folder afterwards')
				.setDesc('Remembered for future exports.')
				.addToggle((toggle) =>
					toggle.setValue(this.openFolderAfter).onChange(async (value) => {
						this.openFolderAfter = value;
						if (this.options.onOpenFolderAfterChange) {
							await this.options.onOpenFolderAfterChange(value);
						}
					})
				);
		}

		// Append footer after toggles so conflict warnings and action buttons stay at the bottom
		contentEl.appendChild(footerEl);
		renderConflictsAndActions();
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.resolved) {
			this.resolved = true;
			this.onSubmit(null);
		}
	}
}
