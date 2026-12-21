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

## 3. Supporter un dossier de config personnalisé dans `templates/scripts/utils.ts` (à vérifier plus tard)
- **Ce que c’est** : dans Obsidian, on peut renommer le dossier caché `.obsidian` (par exemple en `.obsidian-dev`).
- **Constat actuel** : les scripts de dev (`yarn dev`, `yarn real`) cherchent uniquement `.obsidian/plugins/`.
- **À vérifier plus tard** : ajouter un champ optionnel dans `.env` (ex. `CONFIG_DIR`) seulement si tu utilises un jour un dossier de config renommé.

## 4. Ajouter une gestion de base des tests
- **Constat actuel** : `obsidian-plugin-config` n’inclut encore aucun script `yarn test` ni modèle de test.
  - `obsidian-tools` a un seul fichier simple : `scripts/plugin.test.mjs` (`"test": "node scripts/plugin.test.mjs"`).
  - `obsidian-quick-plugin-switcher` a déjà beaucoup de scripts `scripts/test-*.ts` lancés individuellement via `tsx`.
- **Idée** : prévoir une base légère commune (ex. script `yarn test` standard + petit fichier modèle optionnel, et éventuellement lancer les tests avant une release dans `release.yml` / `yarn build`).
