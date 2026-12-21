import type { ToolsSettings } from 'obsidian-typings';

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
