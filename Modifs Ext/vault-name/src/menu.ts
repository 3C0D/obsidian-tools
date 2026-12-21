import type { App } from 'obsidian';
import { FileSystemAdapter, Menu } from 'obsidian';
import { getVaultPaths, normalizeVaultPath } from './getVaults.ts';
import type StatusBarVaultName from './main.ts';

/**
 * Creates and displays a context menu for vault management.
 *
 * This function creates a menu that provides the following options:
 * - Toggle minimize/maximize vault name display
 * - List of all available existing vaults to switch to (with checkmark for current vault)
 * - Button to open the vault chooser
 */
export function vaultsMenu(plugin: StatusBarVaultName, app: App, evt: MouseEvent): void {
  const menu = new Menu();

  menu.addItem((item) => {
    item
      .setTitle(`${plugin.settings.reducedAtStart ? 'Maximize' : 'Minimize'} Vault Name`)
      .onClick(async () => {
        plugin.settings.reducedAtStart = !plugin.settings.reducedAtStart;
        await plugin.saveSettings();
      });
  });

  menu.addSeparator();

  const adapter = app.vault.adapter;
  const currentVaultPath =
    adapter instanceof FileSystemAdapter ? adapter.getBasePath() : undefined;
  const normalizedCurrent = currentVaultPath
    ? normalizeVaultPath(currentVaultPath)
    : undefined;
  const vaultPaths = getVaultPaths();

  vaultPaths.forEach((vaultPath) => {
    const vaultName = getName(vaultPath);
    const isCurrentVault =
      normalizedCurrent !== undefined &&
      normalizedCurrent === normalizeVaultPath(vaultPath);
    const title = isCurrentVault ? `${vaultName}\u00A0\u00A0\u00A0\u2713` : vaultName;

    menu.addItem((item) => {
      item.setTitle(title).onClick(async () => {
        if (!isCurrentVault) {
          window.open(`obsidian://open?path=${encodeURIComponent(vaultPath)}`);
        }
      });
    });
  });

  menu.addSeparator();

  menu.addItem((item) => {
    item
      .setTitle('Vaults')
      .setIcon('buttonSVG')
      .onClick(async () => {
        app.openVaultChooser();
      });
  });
  menu.showAtMouseEvent(evt);
}

/**
 * Extracts the folder name of a vault from its file path.
 */
function getName(vaultPath: string): string {
  const trimmed = vaultPath.replace(/[/\\]+$/, '');
  return trimmed.split(/[/\\]/).pop() || '';
}
