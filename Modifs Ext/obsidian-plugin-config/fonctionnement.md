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
│      ├── Gère le README avec templates/README.development.md : création, sauvegarde du sample ou mise à jour Development (confirmation toujours demandée)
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
- **Lors de `obsidian-inject`** : `templates/env.template` est copié vers `.env` s’il n’existe pas. S’il existe déjà, **seules les clés manquantes sont ajoutées** à la fin (avec leur ligne de commentaire), sans toucher aux valeurs ni aux clés perso existantes.
- **Lors de `yarn dev` / `yarn real`** : `ensureEnvFile()` crée `.env` s’il manque, puis demande uniquement le chemin nécessaire (`TEST_VAULT` ou `REAL_VAULT`).
- **Lors de `yarn install`** : `.env` n’est pas créé (normal).
- **Documentation** : `templates/README.development.md` est le template complet du README, avec deux lignes vides initiales et la section Development. Sans README, l’injection propose de le créer. Si le README est le sample `# Obsidian Sample Plugin`, l’injection propose de le sauvegarder en `README.obsidian-sample.md` puis de créer un nouveau README. Si une section `## Development` ou `## Développement` existe, seul son bloc est remplacé, jusqu’au prochain titre de niveau 1 ou 2 ; le préfixe et tout le reste du README sont conservés. Les autres README existants restent intacts. Toutes ces opérations demandent confirmation en mode interactif comme avec `--yes` ; le template documente les tests globaux/individuels, `yarn check:versions` et l’activation de `yarn test` dans la release.

---

## 3. État des corrections

### Changements appliqués sur `obsidian-plugin-config`

Le patch `Modifs Ext/obsidian-plugin-config/changes.patch` a été recréé contre le `master` OPC **`10017dd`**. Il contient la gestion du README des plugins cibles à partir du template complet, l’ajout de `check:versions` aux templates, la documentation de l’aide et l’ordre des contrôles **versions → lint → tests → build**, sans répéter les correctifs Git déjà présents sur cette base. Le `README.md` racine d’OPC n’est pas modifié.
La liste prête à être reprise dans les notes de release se trouve dans
[`changements-appliques.md`](changements-appliques.md).

### Détail des changements appliqués
- **Saut de ligne final (`\n`) sur 4 `JSON.stringify`** (`scripts/inject-core.ts` ×2, `scripts/update-version-config.ts`, `templates/scripts/update-version.ts`).
- **Retour de `--yes` / `-y`** dans `scripts/build-npm.ts` et `bin/obsidian-inject.js`.
- **`templates/gitignore.template`** : ajout de `.env`, `.env.local` et `!.vscode/extensions.json`.
- **`templates/scripts/constants.ts`** : ajout de `'@electron/remote'` dans `EXTERNAL_DEPS`.
- **`templates/tsconfig.json.template`** : ajout de `"noImplicitThis": true`.
- **`templates/.prettierignore`** : ajout de `data.json`.
- **`templates/.github/workflows/release.yml`** : `yarn install --frozen-lockfile` et commentaire sur `artifactErrorsFailBuild: false`.
- **`templates/eslint.config.mts` + `templates/package.json.template`** : ajout de `eslint-plugin-import` (`^2.32.0`) et des 4 règles `import/*`.
- **`templates/scripts/esbuild.config.ts`** : garde `if (result.errors.length > 0) return;` dans `onEnd`.
- **`templates/package.json.template` + `scripts/inject-core.ts`** : `"node": ">=22.0.0"` (copié aussi dans `updatePackageJson()`), `"lint": "eslint ."`, `"lint:fix": "eslint . --fix"`.
- **`templates/.gitattributes`** : ajout de `*.patch text eol=lf`.
- **`scripts/inject-core.ts`** :
  - `cleanOldLintFiles()` appelé uniquement si `eslint.config.mts` est accepté ;
  - `ensurePluginConfigClean()` demande confirmation `[Y/n]` avant `git push` (commit local toujours automatique) ;
  - `injectScripts()` réutilise `buildFileList(targetPath)` (plus de liste dupliquée).
- **`templates/env.template` + `templates/scripts/utils.ts`** : 1 ligne de commentaire par clé + `CONFIG_DIR=` vide par défaut ; `getConfigDir()` utilise la valeur si remplie, sinon `.obsidian`.
- **`scripts/inject-core.ts` (fusion `.env` sélective)** : garde le `.env` existant intact (y compris les clés perso) et ajoute seulement les clés manquantes avec leur ligne de commentaire juste au-dessus.
- **`templates/.vscode/settings.json`** : ajout du formateur Prettier par défaut pour `[json]`.
- **Tests de base (`package.json.template`, `eslint.config.mts`, `release.yml`, `tests/README.md`, `inject-core.ts`)** :
  - `"test": "tsx --test \"tests/**/*.test.ts\""` dans `templates/package.json.template` ;
  - `"tests/**"` dans `ignores` de `templates/eslint.config.mts` ;
  - `templates/.github/workflows/release.yml` inclut `# yarn test` commenté par défaut ; à la première création (ou si une ancienne version n’a pas encore `yarn test`), `inject-core.ts` demande s’il faut l’activer (`--yes` l’active automatiquement) ; lors des réinjections, la présence ou non du `#` est ignorée dans la comparaison (pas de fausse alerte), et en cas d’autre mise à jour de `release.yml`, ton choix actuel est conservé ;
  - `templates/tests/README.md` (mémo de 4 lignes) créé uniquement si le dossier `tests/` n’existe pas encore (avec confirmation en mode normal, automatique en `--yes` ; jamais touché ensuite).
- **README des plugins cibles (`scripts/inject-core.ts`, `templates/README.development.md`)** : création proposée si `README.md` est absent ; sauvegarde en `README.obsidian-sample.md` puis recréation si le README est le sample `# Obsidian Sample Plugin` ; remplacement uniquement du bloc Development, jusqu’au prochain titre de niveau 1 ou 2, si une section `## Development` ou `## Développement` existe, en conservant le préfixe et tout le reste du README. Les autres README restent intacts. La confirmation est toujours demandée, y compris avec `--yes`.
- **Synchro Git avant commit/tag (`scripts/utils.ts`, `templates/scripts/utils.ts`, `update-version.ts`, `acp.ts`, `release.ts`)** :
  - `ensureGitSync()` utilise désormais `git pull --ff-only` (pas de conflit de merge bloquant si divergence) ;
  - `ensureGitSync()` est appelé **au début** de `update-version.ts`, `acp.ts` et `release.ts` (avant lecture de `package.json`, modification, commit ou tag), puis les appels tardifs après commit/tag ont été retirés.
  - Les correctifs correspondants sont déjà présents dans la base QPS `d0a073d` ; le patch de suivi QPS ne les répète pas.

### Vérifié et OK dans les derniers commits (`b0d8389` → `8e7be5d`)
- `92f2954` : passage propre aux fonctions asynchrones `fs/promises` + correction des imports manquants `unlink`/`rm` et d’un typage TS dans le template JS de `build-npm.ts`.
- `2f8a8c5` : `npx tsc` et `await checkManifest(...)`.
- `21d8e8c` : nettoyage du message de commit (`cleanInput`) et saut de `commit` + `push` s’il n’y a rien à committer dans `release.ts`.
- Version alignée à `1.7.6` dans `package.json` et `bin/obsidian-inject.js`.

### Points encore à décider
- Aucun pour l’instant — les changements validés sont appliqués et décrits dans `changements-appliques.md` *(les pistes futures sont dans `idees.md`)*.
