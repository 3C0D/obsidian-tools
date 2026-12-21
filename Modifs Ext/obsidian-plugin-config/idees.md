# Idées futures — `obsidian-plugin-config`

Pistes à évaluer plus tard (non incluses dans `changes.patch` pour l’instant).

---

## 1. Injecter / mettre à jour une section *Development* dans le `README.md` cible
- **Constat actuel** : aucun script de `obsidian-plugin-config` ne lit ni ne modifie `README.md` (seul `.github/workflows/release-body.md` est injecté).
- **Idée** : lors de `obsidian-inject`, proposer (avec confirmation) d’ajouter ou mettre à jour une section courte `## Development` dans le `README.md` du plugin cible expliquant :
  - comment créer/remplir `.env` (`TEST_VAULT`, `REAL_VAULT`, `OBSIDIAN_REST_API_KEY`) ;
  - que `.env` ne doit jamais être committé ;
  - les commandes principales (`yarn dev`, `yarn real`, `yarn build`, `yarn release`).
- **Point d’attention** : utiliser des marqueurs discrets (ou ne créer la section que si elle n’existe pas déjà) pour ne pas écraser la documentation propre de chaque plugin.

## 2. Demander `OBSIDIAN_REST_API_KEY` dans `yarn real` (optionnel)
- **Constat actuel** : `reload.ts` affiche juste un warning si la clé est absente ou encore égale à `your_api_key_here`.
- **Idée** : ne pas bloquer le build, mais éventuellement proposer une seule fois de saisir la clé (ou indiquer comment activer *Local REST API* dans Obsidian).

## 3. Ajouter une gestion de base des tests
- **Pourquoi ce sujet** : aujourd’hui chaque plugin (et chaque LLM) a choisi sa propre façon de tester, sans convention commune.
- **État des lieux des 6 plugins vérifiés** :
  - `Obsidian-Vault-Name-in-Status-Bar` : aucun test.
  - `obsidian-gesture-commander` : aucun test.
  - `obsidian-code-files-modif` : aucun test automatisé (uniquement des fichiers d’exemple `templates-for-obsidian/format-test-samples/`).
  - `obsidian-tools` : 1 fichier `scripts/plugin.test.mjs`, lancé par `"test": "node scripts/plugin.test.mjs"`. Utilise `node:assert/strict` + `esbuild` pour simuler Obsidian (sans `node:test`).
  - `obsidian-repeat-last-commands` : 1 fichier `tests/logic.test.ts`, lancé par `"test": "tsx --test \"tests/**/*.test.ts\""`. Utilise `node:test` (`describe` / `it`) + `node:assert/strict`, avec `"tests/**"` ignoré dans `eslint.config.mts`. **C’est la base la plus propre et la plus standard.**
  - `obsidian-quick-plugin-switcher` : **17 scripts** `scripts/test-*.ts` + 1 script réseau `scripts/check-community-plugin-ids.ts` (**18 commandes séparées** dans `package.json`, **aucun `yarn test` global** !). Tous utilisent `node:assert/strict` comme des scripts indépendants (pas `node:test`) ; plusieurs utilisent `esbuild` ou `typescript` pour simuler Obsidian. Un fichier `.github/workflows/ci.yml` lance `yarn build`, `yarn lint` et les 17 `test:*` à chaque PR (`check:plugin-ids` en est exclu car il demande Internet). Efficace, mais pénible à maintenir (il faut modifier `package.json` **et** `ci.yml` à chaque nouveau test).
- **Explication simple de ce qui existe** :
  - Un test appelle une fonction du plugin avec des valeurs connues et vérifie le résultat avec `assert` (intégré à Node) : si ça correspond, c’est vert ; sinon ça s’arrête en rouge.
  - **Zéro dépendance à ajouter** : `tsx` et Node 22 (`node:test` + `node:assert/strict`) sont déjà dans le modèle.
  - **Attention** : `yarn test` (`tsx --test "tests/**/*.test.ts"`) ne fouille **pas** tout le dépôt — il cherche uniquement les fichiers `*.test.ts` dans le dossier `tests/`. C’est volontaire : ça oblige à tout ranger au même endroit au lieu d’éparpiller des scripts `test-*.ts` dans `scripts/`.
  - **Tests hors-ligne vs vérifications réseau** : garder un éventuel script comme `check:plugin-ids` (qui appelle Internet) hors de `tests/`, dans `scripts/`.
- **Ce qu’il faudrait ajouter dans `obsidian-plugin-config` (quand tu décideras)** :
  - `"test": "tsx --test \"tests/**/*.test.ts\""` dans `templates/package.json.template` (renvoie `0` en ~7 ms sur Node 22 même s’il n’y a aucun fichier de test) ;
  - `"tests/**"` dans `ignores` de `templates/eslint.config.mts` (sinon ESLint échoue tant que `tsconfig.json` n’inclut que `src/` et `scripts/`) ;
  - éventuellement une courte consigne (dans `fonctionnement.md` ou un doc de dev) pour indiquer aux LLM de toujours mettre les nouveaux tests dans `tests/*.test.ts` avec `node:test` ;
  - optionnel : un fichier `.github/workflows/ci.yml` séparé de `release.yml` (modèle inspiré de QPS, mais qui appelle simplement `yarn build`, `yarn lint` et `yarn test` — sans avoir à lister chaque test à la main).
- **Ce qu’il ne faut pas faire** :
  - ne pas injecter un faux test d’exemple vide dans tous les plugins ;
  - ne pas multiplier les commandes `test:xxx` dans `package.json` pour chaque fichier.
