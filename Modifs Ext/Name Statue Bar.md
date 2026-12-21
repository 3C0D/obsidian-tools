# Corrections à appliquer — `3C0D/Obsidian-Vault-Name-in-Status-Bar`

Ce document décrit les corrections inspirées de l'audit de `obsidian-tools` (Points 1 à 3) à appliquer dans le dépôt **`3C0D/Obsidian-Vault-Name-in-Status-Bar`**.

> **État déjà conforme** :
> - `manifest.json` a déjà `"isDesktopOnly": true`.
> - Aucune utilisation de `window.electron.remote.dialog`, `shell.openPath`, `resolvedLinks`, `vault.delete`, `monkey-around`, ni de `workspace.off(...)`.
> - `innerHTML = ''` dans `src/vault-name.ts` (ligne 88) sert uniquement à vider l'élément : aucun risque.

---

## 1. Fiabiliser la détection d'`obsidian.json` et des coffres (`src/getVaults.ts`)

### Problème actuel
- Les chemins vers `obsidian.json` sont codés en dur (`AppData/Roaming` sous Windows, `~/.config` sous Linux) :
  - Ne respecte pas la variable d'environnement `APPDATA` sous Windows (si le dossier Roaming est déplacé).
  - Ne respecte pas `XDG_CONFIG_HOME` sous Linux (comme le note déjà le commentaire ligne 22 : `// Obsidian uses ~/.config on Linux; $XDG_CONFIG_HOME is not supported here`).
  - Ne gère pas l'installation **Flatpak** sous Linux (`~/.var/app/md.obsidian.Obsidian/config/obsidian/obsidian.json`).
  - Ne tente pas `app.getPath('userData')` via `@electron/remote` / `electron.remote` (méthode déjà utilisée dans `obsidian-quick-plugin-switcher/src/vault_chooser.ts` pour connaître l'emplacement exact utilisé par Electron, y compris en cas de surcharge).
- `getVaultPaths()` renvoie tous les chemins enregistrés dans `obsidian.json` sans vérifier qu'ils existent encore sur disque (`existsSync`). Les coffres déplacés ou supprimés restent donc affichés dans le menu.
- Ne vérifie pas que `config.vaults` est bien un objet valide (non null, non tableau) ni que chaque `entry.path` est une chaîne non vide.

### Correction demandée
1. Ajouter `'@electron/remote'` dans `EXTERNAL_DEPS` dans `scripts/constants.ts` (pour éviter qu'esbuild tente de bundler `@electron/remote` dans `main.js` — il doit être résolu à l'exécution par Electron/Obsidian).
2. Dans `src/getVaults.ts` :
   - Importer `existsSync` depuis `'fs'`.
   - Essayer d'abord d'obtenir `userData` via `require('@electron/remote')?.app?.getPath('userData')`, puis en repli via `(window as any).electron?.remote?.app?.getPath('userData')` (chaque appel dans un `try/catch` séparé, car l'accès à `electron.remote` peut lever une erreur sur les versions récentes d'Electron).
   - Sinon, retomber sur la résolution manuelle par OS :
     - **Windows** : `process.env.APPDATA || path.join(userDir, 'AppData', 'Roaming')` → `.../obsidian/obsidian.json`.
     - **macOS** : `path.join(userDir, 'Library', 'Application Support', 'obsidian', 'obsidian.json')`.
     - **Linux** : tester dans l'ordre :
       1. `path.join(process.env.XDG_CONFIG_HOME, 'obsidian', 'obsidian.json')` (si `XDG_CONFIG_HOME` est défini et absolu),
       2. `path.join(userDir, '.config', 'obsidian', 'obsidian.json')`,
       3. `path.join(userDir, '.var', 'app', 'md.obsidian.Obsidian', 'config', 'obsidian', 'obsidian.json')` (Flatpak),
       et prendre le premier fichier existant (`candidates.find((c) => existsSync(c))`).
   - Valider la structure JSON (`config && typeof config === 'object' && config.vaults && typeof config.vaults === 'object' && !Array.isArray(config.vaults)`).
   - Filtrer les entrées pour ne garder que les chemins valides qui existent et sont des dossiers (`existsSync(vaultPath)`).

---

## 2. Normaliser la comparaison du coffre courant (`src/menu.ts`)

### Problème actuel
- Aux lignes 36 et 40, le code compare `currentVaultPath === vaultPath` par égalité stricte de chaînes.
- Sous Windows (différences de casse de lettre de lecteur `C:`/`c:`, séparateurs `/` vs `\\`, ou slash final), le coffre actif peut ne pas recevoir la coche `✓` et tenter de se rouvrir lui-même.

### Correction demandée
- Importer `path` (ou créer un helper `normalizeVaultPath(p: string): string` utilisant `path.resolve(p)` et `.toLowerCase()` sous `Platform.isWin`).
- Utiliser ce helper pour comparer `currentVaultPath` et `vaultPath` aux lignes 36 et 40.

---

## Vérifications après modification
- `yarn build` (typecheck + bundle esbuild) : vérifier que `@electron/remote` reste bien externe dans `main.js` (non bundlé).
- `yarn lint` (ou eslint sur `src/getVaults.ts`, `src/menu.ts`, `scripts/constants.ts`).
- Tester dans Obsidian le clic sur le nom du coffre dans la barre d'état : la liste n'affiche que les coffres existants et le coffre actif porte bien la coche `✓`.
