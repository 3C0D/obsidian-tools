# Transfert de la configuration de coffre (`.obsidian/`) vers `Quick Plugin Switcher`

Ce guide décrit comment reporter dans `3C0D/obsidian-quick-plugin-switcher` (QPS) l’architecture de migration de configuration affinée dans `3C0D/obsidian-tools`, afin d’offrir une expérience homogène entre les deux plugins.

---

## 1. Principe important mobile vs desktop

- Il n’y a **aucune différence** entre `plugins/` et le reste de `.obsidian/` (`themes/`, `snippets/`, `app.json`, `appearance.json`, `hotkeys.json`, etc.) : dans le **coffre courant**, `app.vault.adapter` sait tout lire et écrire sur mobile comme sur desktop.
- Seules les opérations qui accèdent à **un autre coffre sur le disque** via Node.js (`fs-extra`, `path`, lecture de `obsidian.json`, boîtes de dialogue Electron) doivent rester protégées par `Platform.isDesktopApp` (exactement comme `src/vault_export.ts` le fait déjà).
- Ne **pas** passer `"isDesktopOnly"` à `true` dans QPS.

---

## 2. Aligner le modal plugins (`src/vault_export.ts`)

Améliorations issues d’`obsidian-tools` (`src/migrate-profile/plugin-selection-modal.ts`) à reprendre dans `ExportToVaultModal` :

1. **Sélection indépendante `code` et `data.json` par plugin** :
   - Conserver la case globale `All code` / `All data.json` (avec état `indeterminate`).
   - Ajouter une case **`data.json`** individuelle sur chaque ligne de plugin disposant d’un `data.json` à la racine du plugin (sinon afficher `no data`).
   - Copier le code en ignorant `node_modules` et le `data.json` **racine** (`isPluginRoot && file.toLowerCase() === 'data.json'`) pour éviter les conflits avec le choix `data.json` individuel.
   - Permettre aussi de copier **uniquement `data.json`** (sans écraser `main.js` / `manifest.json` / `styles.css`).
2. **Détection et confirmation des plugins en développement (`node_modules`)** :
   - Afficher un badge `dev` lorsqu’un plugin source ou cible contient `node_modules`.
   - Décocher par défaut les plugins présentant un conflit de version inférieure ou un conflit dev (`dev → normal`, `normal → dev`, `dev → dev`).
   - Demander une **confirmation explicite** (*« Overwrite anyway »* / *« Go back »*) listant les plugins dev touchés si l’utilisateur valide malgré tout (y compris si seul `data.json` est copié sur un plugin dev).
3. **Bannière claire « sans sauvegarde automatique »** :
   - Pas de création de dossier backup : avertir directement que les fichiers écrasés (`main.js`, `data.json`, etc.) ne peuvent pas être annulés automatiquement.
4. **Comparaison de versions robuste** :
   - Gérer les préfixes `v` et les pré-versions (`1.2.3-beta < 1.2.3`, `1.2.3-beta.1 < 1.2.3-beta.2`, `v1.2.0 === 1.2`).

---

## 3. Étendre au transfert de configuration `.obsidian/` (optionnel dans QPS)

Pour ajouter la copie de la config complète (en plus des plugins) dans QPS, reprendre la structure d’`obsidian-tools` (`src/migrate-profile/migrate-profile.ts` + `src/migrate-profile/migrate-profile-modal.ts`) :

1. **Dossiers de `.obsidian/`** :
   - `themes/`, `snippets/`, `plugins/` (plus tout autre sous-dossier détecté dynamiquement).
   - Pour `plugins/`, ouvrir le modal détaillé décrit au §2 avec un libellé indiquant le résumé (`Select Plugins (X code, Y data.json)` ou `all by default`).
2. **Fichiers `.json` de `.obsidian/`** :
   - `app.json`, `appearance.json`, `core-plugins.json`, `community-plugins.json`, `hotkeys.json`, `workspace.json`, `graph.json`, `command-palette.json`, `daily-notes.json`, `templates.json`, `types.json`, etc.
   - Utiliser la fusion récursive `deepMergeJson` :
     - **Tableaux racine** (ex. `community-plugins.json`) : union sans doublons.
     - **Objets imbriqués** : fusion récursive clé par clé.
     - **Tableaux imbriqués** (ex. raccourcis dans `hotkeys.json`) : remplacement par la source pour ne pas empiler deux raccourcis contradictoires sur la même commande.
   - Afficher une note explicite sous `hotkeys.json` précisant que les raccourcis identiques sont écrasés sans retour arrière.
3. **Garde-fous** :
   - Bloquer la migration d’un coffre sur lui-même (`path.resolve(src) === path.resolve(dest)`).
   - Vérifier `exists` avant de copier pour ne pas émettre d’erreur sur les éléments absents.
   - Remonter une `Notice` listant chaque dossier/fichier en erreur au lieu d’afficher un faux succès.
   - Réutiliser les utilitaires Electron/OS de `Modifs Ext/qps/Quick Plugin Switcher.md` (`@electron/remote`, `APPDATA`, `XDG_CONFIG_HOME`, Flatpak).
   - Dans la fenêtre principale de transfert, déclencher la confirmation des plugins dev **même si** l’utilisateur clique sur *Confirm* sans avoir ouvert *Select Plugins*.
4. **Ne pas supprimer dans QPS** :
   - Garder `"isDesktopOnly": false`, `monkey-around`, et les bannières spécifiques de QPS (ex. *« Target vault is open »*).
