import {
	App,
	type EventRef,
	Menu,
	MenuItem,
	TAbstractFile,
	TFile,
	TFolder
} from 'obsidian';
import type Tools from '../main.ts';
import { moveOutOfVault } from './copy-move-out-of-vault.ts';

let moveOutEventRefs: EventRef[] = [];

export function registerOutOfVault(this: Tools, app: App): void {
	if (moveOutEventRefs.length > 0) return;

	const fileMenuRef = this.app.workspace.on('file-menu', (menu, file) => {
		handleMoveFilesMenu(this, app, menu, [file]);
	});
	const filesMenuRef = this.app.workspace.on('files-menu', (menu, files) => {
		handleMoveFilesMenu(this, app, menu, files);
	});
	this.registerEvent(fileMenuRef);
	this.registerEvent(filesMenuRef);
	this.register(() => {
		moveOutEventRefs = [];
	});
	moveOutEventRefs = [fileMenuRef, filesMenuRef];
}

export function unregisterOutOfVault(app: App): void {
	for (const ref of moveOutEventRefs) {
		app.workspace.offref(ref);
	}
	moveOutEventRefs = [];
}

function handleMoveFilesMenu(
	plugin: Tools,
	app: App,
	menu: Menu,
	files: TAbstractFile[]
): void {
	const fileArray = files.filter(
		(file): file is TFile | TFolder => file instanceof TFile || file instanceof TFolder
	);
	if (fileArray.length === 0) return;
	if (fileArray.length === 1 && fileArray[0].path === '/') return;

	menu.addSeparator();

	addMenuItem(menu, {
		title: 'Transfer out of Vault',
		icon: 'folder-output',
		callback: async () => await moveOutOfVault(plugin, app, fileArray)
	});
}

interface MenuItemOptions {
	title: string;
	icon: string;
	callback: () => Promise<void>;
}

function addMenuItem(menu: Menu, options: MenuItemOptions): void {
	menu.addItem((item: MenuItem) => {
		item.setTitle(options.title).setIcon(options.icon).onClick(options.callback);
	});
}
