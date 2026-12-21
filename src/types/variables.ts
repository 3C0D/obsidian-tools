import { App } from 'obsidian';
import type Tools from '../main.ts';
import type { ToggleElement, ToolsSettings } from 'obsidian-typings';
import { registerDeleteFoldersByName } from '../delete-folders-by-name/delete-folders-by-name.ts';
import { registerSearchFolders } from '../search-folders/search-folders.ts';
import { addImportToVault, removeImportToVault } from '../import-to-vault/import-to-vault.ts';
import {
	registerOutOfVault,
	unregisterOutOfVault
} from '../move-out-from-vault/move-out-menus.ts';
import {
	addDeleteEmptyFolders,
	removeDeleteEmptyFolders
} from '../delete-empty-folders/delete-empty-folders.ts';
import { copyWithoutMarkdown } from '../copy-without-markdown/copy-without-markdown.ts';

export const DEFAULT_SETTINGS: Readonly<ToolsSettings> = {
	'move-out-from-vault': true,
	'import-to-vault': true,
	'delete-folders-by-name': true,
	'search-folders': true,
	'delete-empty-folders': true,
	'copy-without-markdown': true,
	vaultDirs: {},
	vaultFiles: {},
	selectedPlugins: {},
	openFolderAfterExport: true
};

export const settingsList: ToggleElement[] = [
	{
		setting: 'import-to-vault',
		callback: async function (
			app: App,
			plugin: Tools,
			value: boolean
		): Promise<void> {
			if (value) {
				addImportToVault.call(plugin, app);
			} else {
				removeImportToVault(app);
			}
		},
		name: 'Import to vault / folder',
		desc: 'Copy or move files and folders from your computer or another vault, sanitizing invalid Obsidian characters.',
		desktopOnly: true
	},
	{
		setting: 'move-out-from-vault',
		callback: async function (
			app: App,
			plugin: Tools,
			value: boolean
		): Promise<void> {
			if (value) {
				registerOutOfVault.call(plugin, app);
			} else {
				unregisterOutOfVault(app);
			}
		},
		name: 'Transfer out of vault',
		desc: 'Copy or move selected files and folders to an external folder or another Obsidian vault, optionally including linked files.',
		desktopOnly: true
	},
	{
		setting: 'delete-folders-by-name',
		callback: async function (
			app: App,
			plugin: Tools,
			value: boolean
		): Promise<void> {
			if (value) {
				// Add the command if it's enabled
				plugin.addCommand({
					id: 'delete-folders-by-name',
					name: 'Delete folders by name',
					callback: () => registerDeleteFoldersByName(app)
				});
			} else {
				// Remove the command if it's disabled
				app.commands.removeCommand('obsidian-my-tools:delete-folders-by-name');
			}
		},
		name: 'Delete folders by name',
		desc: 'Find and move to trash all folders sharing a chosen name across the vault.'
	},
	{
		setting: 'search-folders',
		callback: async function (
			app: App,
			plugin: Tools,
			value: boolean
		): Promise<void> {
			if (value) {
				// Add the command if it's enabled
				plugin.addCommand({
					id: 'search-folders',
					name: 'Search folders',
					callback: () => registerSearchFolders(app)
				});
			} else {
				// Remove the command if it's disabled
				app.commands.removeCommand('obsidian-my-tools:search-folders');
			}
		},
		name: 'Search folders',
		desc: 'Group duplicate folder names with item counts and reveal any match in the File Explorer.'
	},
	{
		setting: 'delete-empty-folders',
		callback: async function (
			app: App,
			plugin: Tools,
			value: boolean
		): Promise<void> {
			if (value) {
				addDeleteEmptyFolders.call(plugin, app);
			} else {
				removeDeleteEmptyFolders(app);
			}
		},
		name: 'Delete empty folders',
		desc: 'Recursively find empty folders in the vault or a selected directory and move them to trash.'
	},
	{
		setting: 'copy-without-markdown',
		callback: async function (
			app: App,
			plugin: Tools,
			value: boolean
		): Promise<void> {
			if (value) {
				// Register the command
				plugin.addCommand({
					id: 'copy-without-markdown',
					name: 'Copy text without markdown',
					editorCallback: (editor) => {
						copyWithoutMarkdown(app, editor);
					}
				});
			} else {
				// Remove the command
				app.commands.removeCommand('obsidian-my-tools:copy-without-markdown');
			}
		},
		name: 'Copy text without markdown',
		desc: 'Copy the selection (or full note) as plain text stripped of Markdown and Obsidian syntax.'
	}
];
