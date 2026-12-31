import { App, Modal, Setting } from 'obsidian';
import type { ConfirmCallback } from '../types/global.d.ts';

/**
 * A generic confirmation modal that can be used by different features
 */
export class GenericConfirmModal extends Modal {
	constructor(
		app: App,
		public title: string,
		public messages: string[],
		public confirmButtonText: string = 'Confirm',
		public cancelButtonText: string = 'Cancel',
		public onSubmit: ConfirmCallback
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();

		// Set modal size for better readability
		this.modalEl.style.width = `500px`;

		// Add title
		contentEl.createEl('h2', { text: this.title });

		// Add messages
		for (const message of this.messages) {
			contentEl.createEl('p', { text: message });
		}

		// Add buttons
		new Setting(contentEl)
			.addButton((btn) => {
				btn.setButtonText(this.confirmButtonText)
					.setCta()
					.onClick(() => {
						this.onSubmit(true);
						this.close();
					});
			})
			.addButton((btn) =>
				btn.setButtonText(this.cancelButtonText).onClick(() => {
					this.onSubmit(false);
					this.close();
				})
			);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export function openConfirmModal(
	app: App,
	title: string,
	messages: string[],
	confirmButtonText: string = 'Confirm',
	cancelButtonText: string = 'Cancel'
): Promise<boolean> {
	return new Promise((resolve) => {
		let settled = false;
		const finish = (value: boolean): void => {
			if (settled) return;
			settled = true;
			resolve(value);
		};
		const modal = new GenericConfirmModal(
			app,
			title,
			messages,
			confirmButtonText,
			cancelButtonText,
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

export function confirmDevPluginOverwrites(
	app: App,
	overwrites: { name: string; reason: string }[],
	leadLine: string,
	footerLine: string
): Promise<boolean> {
	const preview = overwrites
		.slice(0, 8)
		.map((item) => `• ${item.name}: ${item.reason}`)
		.join('\n');
	const remainder =
		overwrites.length > 8 ? `\n(+${overwrites.length - 8} more)` : '';

	return openConfirmModal(
		app,
		'Confirm development plugin overwrite',
		[leadLine, `${preview}${remainder}`, footerLine],
		'Overwrite anyway',
		'Go back'
	);
}
