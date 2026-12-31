# Corrections à appliquer — `3C0D/obsidian-quick-plugin-switcher`

Ce document décrit les corrections inspirées de l'audit de `obsidian-tools` (Points 1 à 3) à appliquer dans le dépôt **`3C0D/obsidian-quick-plugin-switcher`**.

> **À NE PAS modifier** :
> - `manifest.json` a `"isDesktopOnly": false` **volontairement** (le plugin prend en charge mobile via `Platform.isMobile`). Ne pas le passer à `true`.
> - `monkey-around` dans `src/main.ts` est effectivement utilisé (`around(manager, ...)` lignes 459 et 480) : ne pas le retirer.
> - Aucune utilisation de `workspace.off(...)` sans `offref`, ni de `vault.delete`, ni de `resolvedLinks` non gardé détectée.

---

## 1. Centraliser l'accès à Electron / `@electron/remote` (compatibilité Electron 39–43+)

### Contexte
Les installateurs récents d'Obsidian sont passés à **Electron 39** (1.12) puis **Electron 43** (1.13–1.15.1). Le module historique `electron.remote` a été retiré du cœur d'Electron depuis la v14 au profit de `@electron/remote` (exposé à l'exécution par Electron/Obsidian).

### Problèmes actuels repérés
1. **`scripts/constants.ts`** : `'@electron/remote'` manque dans `EXTERNAL_DEPS`. Sans cela, esbuild essaierait de le bundler au lieu de laisser `require('@electron/remote')` être résolu à l'exécution.
2. **`src/community_sync.ts`** (lignes 110–116, 148–153, 767–772, 810–816) : accès direct à `.electron!.remote.dialog.showOpenDialogSync(...)` et `showSaveDialogSync(...)` sans repli `@electron/remote`, sans garde si absent, et en mode synchrone (bloque l'UI).
3. **`src/vault_export.ts`** (lignes 946, 950, 996) : même accès direct à `.electron!.remote.dialog.showOpenDialogSync(...)`.
4. **`src/modal_utils.ts`** (ligne 157) : accès direct à `.electron!.remote.shell.openPath(...)` sans tenter d'abord `window.electron?.shell?.openPath` ni `@electron/remote`.
5. **`src/vault_chooser.ts`** (ligne 24) : utilise `window.require('electron').remote.app.getPath('userData')` sans tenter `@electron/remote` d'abord.

### Correction demandée
1. Ajouter `'@electron/remote'` dans `EXTERNAL_DEPS` dans `scripts/constants.ts` (juste après `'electron'`).
2. Créer un petit helper partagé (ex. `src/electron_utils.ts` ou dans `src/modal_utils.ts`) :
   - `getElectronRemote()` :
     1. Tenter `require('@electron/remote')` (ou `window.require('@electron/remote')` selon le style du dépôt, dans un `try/catch`).
     2. Retomber sur `(window as unknown as WindowWithElectron).electron?.remote` (dans un second `try/catch`, car un getter déprécié peut lever une exception).
     3. Retourner `null` si indisponible.
   - `getElectronDialog()` : renvoie `getElectronRemote()?.dialog ?? null`.
   - `getElectronShell()` : préfère `(window as unknown as WindowWithElectron).electron?.shell` (si `openPath` est présent), sinon retombe sur `getElectronRemote()?.shell ?? null`.
3. Mettre à jour `src/community_sync.ts` et `src/vault_export.ts` :
   - Utiliser `getElectronDialog()` avec une garde explicite (si absent, afficher un `Notice` et sortir proprement).
   - Profiter du passage pour migrer `showOpenDialogSync` → `await dialog.showOpenDialog(...)` (retourne `{ canceled, filePaths }`) et `showSaveDialogSync` → `await dialog.showSaveDialog(...)` (retourne `{ canceled, filePath }`), en adaptant les fonctions appelantes en `async` si nécessaire.
   - Mettre à jour le type `WindowWithElectron` dans `src/types/global.d.ts` en conséquence (rendre `remote` optionnel, ajouter `shell?`, et déclarer les signatures async `showOpenDialog` / `showSaveDialog` si besoin).
4. Mettre à jour `src/modal_utils.ts` (`openDirectoryInFileManager`, lignes 153–174) :
   - Utiliser `getElectronShell()`. Si `null`, afficher le `Notice` d'erreur existant au lieu de lancer un `TypeError` sur `.remote!`.
5. Mettre à jour `src/vault_chooser.ts` (ligne 24) :
   - Utiliser `getElectronRemote()?.app?.getPath('userData')` en priorité avant le bloc `catch` de repli.

---

## 2. Compléter le repli de détection d'`obsidian.json` (`src/vault_chooser.ts`)

### Ce qui est déjà très bien fait (à conserver)
`getKnownVaultEntries` utilise déjà :
- `app.getPath('userData')` en priorité (c'est la méthode la plus fiable quand Electron répond),
- la validation de structure JSON (`config.vaults` objet non tableau),
- `fs.realpathSync` + mise en minuscules sous Windows pour dédupliquer,
- `fs.statSync(entry.path).isDirectory()` pour ignorer les coffres supprimés/inaccessibles,
- la vérification `FileSystemAdapter` et le tri.

### Ce qui manque dans le bloc `catch` de repli (lignes 25–31)
- **Windows** : utiliser `process.env.APPDATA || path.join(home, 'AppData', 'Roaming')` au lieu de coder `AppData/Roaming` en dur.
- **Linux** : au lieu d'un seul chemin `~/.config/obsidian`, tester dans l'ordre :
  1. `path.join(process.env.XDG_CONFIG_HOME, 'obsidian')` (si `XDG_CONFIG_HOME` est défini et absolu),
  2. `path.join(home, '.config', 'obsidian')`,
  3. `path.join(home, '.var', 'app', 'md.obsidian.Obsidian', 'config', 'obsidian')` (installation **Flatpak**),
  et retenir le premier dossier contenant `obsidian.json` (`fs.existsSync(path.join(candidate, 'obsidian.json'))`).

---

## Vérifications après modification
- `yarn build` (typecheck + bundle esbuild) : vérifier que `@electron/remote` apparaît bien comme `require("@electron/remote")` externe dans `main.js` (et n'est pas bundlé).
- `yarn lint` (et les tests existants du dépôt s'il y en a).
- Tester sur desktop :
  - ouverture du sélecteur de coffre (`vault_chooser`),
  - import/export JSON dans `community_sync`,
  - export/import de profil de coffre dans `vault_export`,
  - ouverture du dossier d'un plugin (`openDirectoryInFileManager`).
- Vérifier que les chemins mobiles (`Platform.isMobile`) ne tentent jamais de charger Electron ni `fs`.
