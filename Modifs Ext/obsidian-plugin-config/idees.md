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
- **Constat actuel** : `obsidian-plugin-config` n’inclut encore aucun script `yarn test` ni modèle de test.
  - `obsidian-repeat-last-commands` a déjà une base propre : `tests/logic.test.ts` avec `"test": "tsx --test \"tests/**/*.test.ts\""` (lanceur natif `node:test` + `node:assert/strict`, zéro dépendance supplémentaire) et `"tests/**"` ignoré dans `eslint.config.mts`.
  - `obsidian-tools` a un seul fichier simple : `scripts/plugin.test.mjs` (`"test": "node scripts/plugin.test.mjs"`).
  - `obsidian-quick-plugin-switcher` a déjà beaucoup de scripts `scripts/test-*.ts` lancés individuellement via `tsx`.
- **Idée** : reprendre la formule de `obsidian-repeat-last-commands` comme base commune :
  - ajouter `"test": "tsx --test \"tests/**/*.test.ts\""` dans `templates/package.json.template` (utilise `tsx` déjà présent ; renvoie `0` même si aucun fichier de test n’existe encore sur Node 22) ;
  - ajouter `"tests/**"` dans `ignores` de `templates/eslint.config.mts` pour éviter que ESLint échoue tant que `tsconfig.json` n’inclut pas `tests/` (note : `tsconfig.json` n’inclut que `src/` et `scripts/` avec `"types": ["obsidian-typings"]`) ;
  - éventuellement proposer un fichier d’exemple minimal `tests/example.test.ts` (ou le laisser au choix du plugin pour ne pas polluer les dépôts qui n’ont pas encore de tests) ;
  - optionnel : exécuter `yarn test` avant la build/release dans `release.yml`.
