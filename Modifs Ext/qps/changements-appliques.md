# Changements appliqués — Quick Plugin Switcher

Base du patch recréé : `master` QPS **`ecdd009`** (`update`). Ce commit contient déjà la PR #44, les correctifs de `6982f58` et la réorganisation des tests. Le patch ne contient donc plus que l’ajout de la section Tests au README principal.

## Déjà présent sur le master QPS

- **PR #44** : cases `Data` dans les deux sens, sélection symétrique et confirmation, `Export only QPS`, avertissements et modales d’export/import nettoyées.
- **Règles de démarrage et groupes** : entrées différées ou liées à une plateforme retirées seulement lorsque QPS est présent et activé ; `Show/hide group content` sur desktop et comptage des identifiants officiels encore connus.
- **Commit `6982f58`** : les neuf fichiers `.gitattributes`, `scripts/acp.ts`, `scripts/constants.ts`, `scripts/esbuild.config.ts`, `scripts/release.ts`, `scripts/test-platform.ts`, `scripts/update-version.ts`, `scripts/utils.ts` et `src/main.ts` contiennent déjà les correctifs de synchronisation Git, de dépendance `@electron/remote`, d’erreurs Esbuild, de réactivation sans délai et de fins de ligne.
- **Commit `ecdd009`** : les 18 suites sont dans `tests/*.test.ts`, `scripts/test-suites.ts` est retiré, `package.json` utilise une seule commande `test`, et la CI ainsi que la release utilisent `yarn test` en conservant les contrôles de versions, lint et build.

## Contenu du patch recréé

- Le README principal QPS ajoute une section **Tests** avec `yarn test` pour tout lancer et `yarn tsx --test tests/platform.test.ts` pour un seul test.
- Aucun autre fichier n’est modifié par ce patch.

## Validation locale

- Le patch a été appliqué, désappliqué et comparé au diff source sur un clone propre de `ecdd009`.
- `yarn test` : 18 fichiers de tests réussis, dont `mobile-load`.
- `yarn check:versions` et `yarn lint` : réussis.
- `yarn build` reste bloqué par l’erreur `TS2612` dans `src/main.ts` (propriété `settings`), également présente sur la base non patchée ; ce fichier n’est pas modifié par ce patch.
