import { App } from 'obsidian';
import type Tools from '../main.ts';

declare module 'obsidian-typings' {
	interface toToggle {
		'move-out-from-vault': boolean;
		'import-to-vault': boolean;
		'delete-folders-by-name': boolean;
		'search-folders': boolean;
		'delete-empty-folders': boolean;
		'copy-without-markdown': boolean;
	}

	interface ToolsSettings extends toToggle {
		vaultDirs: Record<string, boolean>;
		vaultFiles: Record<string, boolean>;
		selectedPlugins: Record<string, boolean>;
		openFolderAfterExport: boolean;
	}

	interface ToggleElement {
		setting: string;
		callback: (app: App, plugin: Tools, value: boolean) => Promise<void>;
		name: string;
		desc?: string;
		desktopOnly?: boolean;
	}
}

export type ConfirmCallback = (confirmed: boolean) => void;
