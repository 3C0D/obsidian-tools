# Idées futures — `obsidian-plugin-config`

Pistes à évaluer plus tard (non incluses dans les changements appliqués pour l’instant).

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

## 3. Ajouter un workflow CI sur les PR (`.github/workflows/ci.yml`)
- **Contexte** : la base des tests (`yarn test`, `tests/**` ignoré dans ESLint, `tests/README.md` optionnel et `yarn test` optionnel dans `release.yml`) est **déjà appliquée et décrite dans `changements-appliques.md`**.
- **Constat** : `obsidian-quick-plugin-switcher` a un `.github/workflows/ci.yml` séparé de `release.yml` qui vérifie `yarn build`, `yarn lint` et les tests sur chaque pull request (tandis que `release.yml` ne tourne qu’au moment d’un tag).
- **Idée** : ajouter plus tard un modèle simple `.github/workflows/ci.yml` qui lance simplement `yarn build`, `yarn lint` et `yarn test` (sans avoir à lister chaque test à la main).
- **Conventions à garder** :
  - tous les nouveaux tests hors-ligne vont dans `tests/*.test.ts` avec `node:test` + `node:assert/strict` (ne pas multiplier les commandes `test:xxx` dans `package.json`) ;
  - les vérifications qui demandent Internet (ex. `check:plugin-ids` dans QPS) restent à part dans `scripts/`.
