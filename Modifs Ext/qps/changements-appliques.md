# Changements appliqués — Quick Plugin Switcher

Base du patch recalculé : `master` QPS **`07db1b9`** (`update`), fraîchement cloné depuis GitHub. Ce commit contient déjà les dix fichiers modifiés pour la documentation, les commandes, la CI, la release et les tests de release. Le `changes.patch` courant ne contient donc que le correctif Windows de `tests/vault-import.test.ts` ; il n’a pas été poussé vers QPS.

## Déjà présent sur le master QPS

- **PR #44** : cases `Data` dans les deux sens, sélection symétrique et confirmation, `Export only QPS`, avertissements et modales d’export/import nettoyées.
- **Règles de démarrage et groupes** : entrées différées ou liées à une plateforme retirées seulement lorsque QPS est présent et activé ; `Show/hide group content` sur desktop et comptage des identifiants officiels encore connus.
- **Commit `6982f58`** : les neuf fichiers `.gitattributes`, `scripts/acp.ts`, `scripts/constants.ts`, `scripts/esbuild.config.ts`, `scripts/release.ts`, `scripts/test-platform.ts`, `scripts/update-version.ts`, `scripts/utils.ts` et `src/main.ts` contiennent déjà les correctifs de synchronisation Git, de dépendance `@electron/remote`, d’erreurs Esbuild, de réactivation sans délai et de fins de ligne.
- **Commit `ecdd009`** : les 18 suites sont dans `tests/*.test.ts`, `scripts/test-suites.ts` est retiré, `package.json` utilise une seule commande `test`, et la CI ainsi que la release utilisent `yarn test` en conservant les contrôles de versions, lint et build.

## Changements QPS pris en compte

Les éléments suivants sont déjà présents sur `07db1b9` ; le patch courant ne les réapplique pas.

- Le README documente `yarn check:versions` : vérification de la cohérence de `manifest.json`, `package.json` et `versions.json`. La section Tests avec `yarn test` est déjà présente dans cette base.
- Les alias `update-version`/`v` et `release`/`r` sont regroupés dans `package.json`.
- `scripts/help.ts` documente `yarn test`, `yarn check:versions` et les trois fichiers mis à jour par `yarn v` / `yarn update-version`.
- La CI, `release.yml` et `scripts/release.ts` exécutent les contrôles dans le même ordre : **versions → lint → tests → build**.
- `docs/TESTS.md`, `docs/GUIDE_AGENT_IA.md` et `docs/CONFIGURATION_PLUGIN_OBSIDIAN.md` décrivent ce nouvel ordre.
- `tests/release-checks.test.ts` vérifie maintenant l’ordre des commandes et la présence des deux commandes dans l’aide.
- `tests/vault-import.test.ts` utilise des junctions pour les alias de dossiers sous Windows et une junction de dossier pour le fixture de lien sous Windows, afin d’éviter les erreurs `EPERM` liées aux droits de création des liens symboliques.
- Le nom du patch reste `changes.patch` ; sa base actuelle est `master` QPS `07db1b9`.
- Aucun formatage Prettier n’a été appliqué.

## Validation locale

- Patch recalculé appliqué avec index sur un clone propre de `07db1b9`, contrôle inverse réussi et diff comparé octet par octet au diff source.
- `yarn tsx --test tests/vault-import.test.ts` : 1/1 réussi.
- `yarn test` : 18/18 fichiers de tests réussis sur `07db1b9` patché, dont `mobile-load`, `vault-import` et les nouvelles assertions de release. La correction Windows est validée localement sous Linux et reste à confirmer sur le poste Windows.
- `yarn check:versions`, `yarn lint` et `yarn build` : réussis avec les dépendances du lockfile (`obsidian 1.12.3`).
- `yarn run help` affiche les nouvelles commandes et leurs objectifs.
- L’erreur `TS2612` obtenue avec l’ancien `node_modules` partagé venait de `obsidian 1.16.0`, absent du lockfile ; elle n’est pas causée par ce patch.
