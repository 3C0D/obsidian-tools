# Fonctionnement de `obsidian-plugin-config`

Mémo court et structuré pour ne pas avoir à relire tout le dépôt `3C0D/obsidian-plugin-config` à chaque fois. On le complète au fur et à mesure.

---

## 1. Vue d’ensemble (schéma simple)

```text
3C0D/obsidian-plugin-config  (modèle central)
   │
   ├── 1. obsidian-inject [--yes]
   │      ├── Compare les modèles (templates/) avec le plugin cible
   │      ├── Demande confirmation fichier par fichier (sauf avec --yes / -y)
   │      ├── Copie scripts/, tsconfig, eslint, prettier, .gitattributes, .vscode, .github
   │      ├── Crée .env depuis templates/env.template (ou garde tes valeurs existantes)
   │      ├── Met à jour package.json (scripts + dépendances) et lance yarn install
   │      └── Écrit .injection-info.json (version + date d'injection)
   │
   ├── 2. Développement dans le plugin cible
   │      ├── yarn dev   → vérifie/crée .env, demande TEST_VAULT si manquant, compile en continu
   │      ├── yarn real  → vérifie/crée .env, demande REAL_VAULT si manquant, compile + recharge Obsidian
   │      └── reload.ts  → appelle Local REST API (app:reload) si OBSIDIAN_REST_API_KEY est réglé
   │                       (sinon simple avertissement, ne demande pas la clé)
   │
   └── 3. Versions & publication
          ├── yarn v / update-version  → met à jour manifest.json, package.json, versions.json
          ├── yarn release             → tag + commit (si changements) + push (message nettoyé)
          └── release.yml (GitHub)     → build sur Node 22 + release (manifest.json, main.js, styles.css)
```

---

## 2. Comment fonctionne `.env`

- **Dans `obsidian-plugin-config`** : `.env` et `.env.local` sont déjà ignorés par son propre `.gitignore`. Seul `templates/env.template` (avec valeurs d’exemple) est versionné et publié sur NPM (NPM exclut les fichiers cachés commençant par un point).
- **Lors de `obsidian-inject`** : `templates/env.template` est copié vers `.env`. Si `.env` existe déjà, les valeurs déjà saisies sont **conservées**.
- **Lors de `yarn dev` / `yarn real`** : `ensureEnvFile()` crée `.env` s’il manque, puis demande uniquement le chemin nécessaire (`TEST_VAULT` ou `REAL_VAULT`).
- **Lors de `yarn install`** : `.env` n’est pas créé (normal).
- **Documentation** : aucun `README.md` n’est injecté ni complété automatiquement dans les plugins cibles.

---

## 3. État des corrections (`changes.patch`)

### Déjà dans `Modifs Ext/obsidian-plugin-config/changes.patch`
- **Saut de ligne final (`\n`) sur 4 `JSON.stringify`** (`scripts/inject-core.ts` ×2, `scripts/update-version-config.ts`, `templates/scripts/update-version.ts`) → évite les warnings `prettier` sur `manifest.json`, `package.json`, `versions.json`, `.injection-info.json`.
- **Retour de `--yes` / `-y`** dans `scripts/build-npm.ts` et `bin/obsidian-inject.js` (le commit `92f2954` avait remis `--no` / `-n` par erreur, cassant le README et la tâche VS Code `obsidian-inject --yes`).

### Vérifié et OK dans les derniers commits (`b0d8389` → `8e7be5d`)
- `92f2954` : passage propre aux fonctions asynchrones `fs/promises` + correction des imports manquants `unlink`/`rm` et d’un typage TS dans le template JS de `build-npm.ts`.
- `2f8a8c5` : `npx tsc` et `await checkManifest(...)`.
- `21d8e8c` : nettoyage du message de commit (`cleanInput`) et saut de `commit` + `push` s’il n’y a rien à committer dans `release.ts`.
- Version alignée à `1.7.6` dans `package.json` et `bin/obsidian-inject.js`.

### Points encore à décider (un par un)
1. **`templates/gitignore.template`** : ajouter `.env`, `.env.local` (sinon `yarn acp` peut pousser `OBSIDIAN_REST_API_KEY` et tes chemins privés) et `!.vscode/extensions.json`.
2. **`templates/scripts/constants.ts`** : ajouter `'@electron/remote'` dans `EXTERNAL_DEPS`.
3. **`templates/scripts/esbuild.config.ts`** : dans `onEnd`, ne copier / recharger Obsidian que si `result.errors.length === 0`.
4. **`templates/package.json.template`** : remplacer `eslint . --ext .ts` par `eslint .` (ESLint 9 flat config) et passer `node` à `>=20.0.0`.
5. **`templates/.gitattributes`** : ajouter `*.patch text eol=lf` (évite les soucis Windows `CRLF`/`LF`).
6. **`scripts/inject-core.ts`** :
   - ne supprimer les anciens fichiers ESLint que si la mise à jour de `eslint.config.mts` est acceptée ;
   - revoir l’auto-commit/push silencieux de `ensurePluginConfigClean()` ;
   - factoriser la liste de fichiers dupliquée entre `buildFileList()` et `injectScripts()`.
7. **`templates/scripts/utils.ts`** *(mineur)* : `.obsidian` codé en dur pour le coffre de dev (`copyFilesToTargetDir` / `getVaultPath`).
