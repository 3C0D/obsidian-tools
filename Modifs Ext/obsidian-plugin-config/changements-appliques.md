# Changements appliqués — `obsidian-plugin-config`

Les modifications ci-dessous ont été appliquées au projet `obsidian-plugin-config`.
Ce document peut servir de base aux notes de release.

## Synchronisation Git et sécurité

- Avant une mise à jour de version, une publication ou un tag, le projet synchronise sa branche avec `git pull --ff-only`.
- Si la branche a divergé et ne peut pas être synchronisée automatiquement, l’opération s’arrête avec une consigne claire au lieu de créer un conflit de fusion.
- La synchronisation a été déplacée au début des scripts concernés, avant la lecture de la version, les modifications, le commit ou le tag.
- Lors de l’injection, le commit local reste automatique, mais une confirmation est demandée avant `git push`.

## Configuration et fichiers personnels

- Lors d’une réinjection, un `.env` existant est conservé : ses valeurs, ses commentaires, son ordre et ses clés personnelles ne sont pas réécrits.
- Seules les clés manquantes sont ajoutées, chacune avec son commentaire explicatif.
- `CONFIG_DIR` peut être renseigné dans `.env` ; s’il est vide, le dossier `.obsidian` est utilisé par défaut.
- Les fichiers `.env` et `.env.local` sont ignorés par le modèle, tandis que l’exemple des extensions VS Code reste suivi.
- Prettier est configuré comme formateur par défaut pour les fichiers JSON dans VS Code.

## Tests et publication

- Les tests sont regroupés dans `tests/`, avec une commande unique `yarn test`.
- Un mémo `tests/README.md` peut être créé uniquement si le dossier `tests/` n’existe pas encore. En mode normal, sa création est demandée ; avec `--yes`, elle est automatique. Un dossier `tests/` existant n’est jamais modifié.
- Dans le workflow de release, `yarn test` est commenté par défaut. La première injection propose de l’activer ; avec `--yes`, il est activé automatiquement.
- Lors d’une réinjection, commenter ou décommenter `yarn test` n’est pas considéré comme une modification. Le choix actuellement appliqué est conservé lors d’une véritable mise à jour.
- Les tests sont exclus de la configuration ESLint du modèle.
- Le workflow de release installe les dépendances avec le fichier de verrouillage, sans le modifier.
- L’option `artifactErrorsFailBuild` reste désactivée, avec un commentaire expliquant de la réactiver uniquement lorsque le plugin livrera `styles.css`.

## Scripts, build et qualité

- L’injection sans confirmation utilise désormais les options `--yes` ou `-y`, à la place des anciennes options `--no` et `-n`.
- La version minimale de Node.js requise est maintenant `22.0.0`.
- Les commandes de lint sont alignées sur `eslint .` et `eslint . --fix`.
- Le modèle ajoute `eslint-plugin-import` et ses règles d’import.
- `@electron/remote` est déclaré comme dépendance externe dans le modèle de build.
- L’option TypeScript `noImplicitThis` est activée dans le modèle.
- `data.json` est exclu du formatage Prettier.
- Les fichiers `.patch` sont normalisés avec des fins de ligne LF.
- Le build s’arrête correctement lorsqu’Esbuild signale des erreurs.
- Les fichiers JSON générés par les scripts se terminent par un saut de ligne.
- Le nettoyage des anciens fichiers de lint n’a lieu que si la nouvelle configuration ESLint est acceptée.
- La copie des fichiers de configuration réutilise une liste commune, ce qui évite les doublons entre les scripts.
