# Changements appliqués — Quick Plugin Switcher

Base du patch : `master` QPS `6982f58` (`update`). Ce commit contient le merge de la PR #44 (`04ecadd`) ainsi que les neuf correctifs déjà préparés. Le nouveau `changes.patch` est un diff contre `6982f58` : il ne réapplique pas ces correctifs.

## Déjà présent sur le master QPS

- **PR #44** : cases `Data` dans les deux sens, sélection symétrique et confirmation, `Export only QPS`, avertissements et modales d’export/import nettoyées.
- **Règles de démarrage et groupes** : entrées différées ou liées à une plateforme retirées seulement lorsque QPS est présent et activé ; `Show/hide group content` sur desktop et comptage des identifiants officiels encore connus.
- **Publication** : `check:versions`, lint, build et tests avant publication ou tag, avec correction des chemins Windows.
- **Commit `6982f58`** : les neuf fichiers `.gitattributes`, `scripts/acp.ts`, `scripts/constants.ts`, `scripts/esbuild.config.ts`, `scripts/release.ts`, `scripts/test-platform.ts`, `scripts/update-version.ts`, `scripts/utils.ts` et `src/main.ts` contiennent déjà les correctifs de synchronisation Git, de dépendance `@electron/remote`, d’erreurs Esbuild, de réactivation sans délai et de fins de ligne. Ils ne sont pas répétés dans le patch.

## Nouveaux changements du patch

- Les 18 suites sont déplacées de `scripts/test-*.ts` vers `tests/*.test.ts` ; `scripts/test-suites.ts` est retiré.
- `package.json` ne contient plus les commandes `test:*` : une seule commande `test` exécute `tsx --test "tests/**/*.test.ts"`.
- `tests/release-checks.test.ts` conserve les contrôles de versions, de CI et de release et vérifie aussi que les tests sont bien dans `tests/`.
- La CI utilise une étape `yarn test`. `release.yml` et `scripts/release.ts` utilisent la même commande, en conservant `check:versions`, lint et build avant la publication.
- Le README principal QPS, `docs/TESTS.md`, `tests/README.md` et les guides courants expliquent `yarn test` pour tout lancer et, par exemple, `yarn tsx --test tests/platform.test.ts` pour un seul test.
- Les contrôles réseau `check:plugin-ids` et de versions `check:versions` restent séparés.

## Validation locale

- `yarn test` : 18 fichiers de tests réussis, dont `mobile-load`.
- `yarn tsx --test tests/platform.test.ts` : 32 scénarios réussis.
- `yarn check:versions`, `yarn lint` et `git diff --check` sur le diff QPS : réussis.
- `yarn build` reste bloqué par l’erreur `TS2612` dans `src/main.ts` (propriété `settings`), reproduite sur le `6982f58` non patché ; ce fichier n’est pas modifié par ce patch.
