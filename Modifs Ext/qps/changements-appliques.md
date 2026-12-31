# Changements appliqués — Quick Plugin Switcher

La version complète du patch a été préparée contre `master` QPS **`d0a073d`** (`update`). Ce commit contient déjà la PR #44, les correctifs de `6982f58`, la réorganisation des tests et la section Tests du README. Le `changes.patch` courant est le delta Windows pour un clone QPS ayant déjà appliqué la version précédente ; il n’a pas été poussé vers QPS.

## Déjà présent sur le master QPS

- **PR #44** : cases `Data` dans les deux sens, sélection symétrique et confirmation, `Export only QPS`, avertissements et modales d’export/import nettoyées.
- **Règles de démarrage et groupes** : entrées différées ou liées à une plateforme retirées seulement lorsque QPS est présent et activé ; `Show/hide group content` sur desktop et comptage des identifiants officiels encore connus.
- **Commit `6982f58`** : les neuf fichiers `.gitattributes`, `scripts/acp.ts`, `scripts/constants.ts`, `scripts/esbuild.config.ts`, `scripts/release.ts`, `scripts/test-platform.ts`, `scripts/update-version.ts`, `scripts/utils.ts` et `src/main.ts` contiennent déjà les correctifs de synchronisation Git, de dépendance `@electron/remote`, d’erreurs Esbuild, de réactivation sans délai et de fins de ligne.
- **Commit `ecdd009`** : les 18 suites sont dans `tests/*.test.ts`, `scripts/test-suites.ts` est retiré, `package.json` utilise une seule commande `test`, et la CI ainsi que la release utilisent `yarn test` en conservant les contrôles de versions, lint et build.

## Contenu du patch recréé

- Le README documente `yarn check:versions` : vérification de la cohérence de `manifest.json`, `package.json` et `versions.json`. La section Tests avec `yarn test` est déjà présente dans la base `d0a073d`.
- Les alias `update-version`/`v` et `release`/`r` sont regroupés dans `package.json`.
- `scripts/help.ts` documente `yarn test`, `yarn check:versions` et les trois fichiers mis à jour par `yarn v` / `yarn update-version`.
- La CI, `release.yml` et `scripts/release.ts` exécutent les contrôles dans le même ordre : **versions → lint → tests → build**.
- `docs/TESTS.md`, `docs/GUIDE_AGENT_IA.md` et `docs/CONFIGURATION_PLUGIN_OBSIDIAN.md` décrivent ce nouvel ordre.
- `tests/release-checks.test.ts` vérifie maintenant l’ordre des commandes et la présence des deux commandes dans l’aide.
- `tests/vault-import.test.ts` utilise des junctions pour les alias de dossiers sous Windows et une junction de dossier pour le fixture de lien sous Windows, afin d’éviter les erreurs `EPERM` liées aux droits de création des liens symboliques.
- Le nom du patch reste `changes.patch` ; la version courante est remplacée par le delta calculé contre l’état déjà patché.
- Aucun formatage Prettier n’a été appliqué.

## Validation locale

- Version complète appliquée avec index sur un clone propre de `d0a073d`, contrôle inverse réussi et diff comparé octet par octet au diff source.
- Le delta courant a été appliqué sur une copie ayant déjà la version précédente ; le résultat a été comparé octet par octet au patch complet.
- `yarn test` : 18 fichiers de tests réussis après la correction des liens Windows, dont `mobile-load`, `vault-import` et les nouvelles assertions de release. La correction Windows est validée localement sous Linux et reste à confirmer sur le poste Windows.
- `yarn check:versions`, `yarn lint` et `yarn build` : réussis avec les dépendances du lockfile (`obsidian 1.12.3`).
- `yarn run help` affiche les nouvelles commandes et leurs objectifs.
- L’erreur `TS2612` obtenue avec l’ancien `node_modules` partagé venait de `obsidian 1.16.0`, absent du lockfile ; elle n’est pas causée par ce patch.
