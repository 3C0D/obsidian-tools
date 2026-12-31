# Changements appliqués — Quick Plugin Switcher

Ce document regroupe les points à reprendre dans les notes de release de QPS.
La PR #44 est déjà fusionnée dans `master` (`04ecadd`). Le patch `changes.patch` a été régénéré sur ce `master` pour les correctifs encore nécessaires.

## Intégré à QPS avec la PR #44

- **Export et import des données plugins** : une case `Data` est disponible pour chaque plugin, dans les deux sens, avec une case maîtresse `Data for all`.
- La sélection est symétrique à l’export et à l’import, sans présélection, et une confirmation indique quelles données seront remplacées.
- Le raccourci **Export only QPS** ne passe plus par la liste des plugins. Il affiche les informations de version, les avertissements de rétrogradation et de coffre cible ouvert.
- Les deux modales d’export/import ont des en-têtes de colonnes alignés et une seule zone de défilement pour la liste des plugins.
- **Règles de démarrage** : les entrées différées ou liées à une plateforme ne sont retirées de `community-plugins.json` que si QPS est présent et activé dans le coffre cible.
- **Groupes** : `Show/hide group content` est proposé aussi sur desktop, et le compteur du filtre `By Group` utilise les identifiants officiels encore connus.
- **Lisibilité** : la couleur du nom des plugins a été ajustée pour améliorer le contraste, notamment sur les thèmes clairs.
- **Publication sécurisée** : `check:versions`, le lint, le build et `test:all` sont exécutés avant de publier ou de taguer. La découverte des suites et le contrôle des chemins sous Windows ont été corrigés.

## Correctifs inclus dans le patch mis à jour

- **Synchronisation Git** : avant une mise à jour de version, un commit ou un tag, les scripts utilisent `git pull --ff-only` et lisent la version après synchronisation.
- Les anciens appels de synchronisation placés après les commits ou avant les pushes ont été retirés pour éviter de committer sur une branche pas à jour.
- Les fichiers JSON modifiés par le script de version se terminent par un saut de ligne.
- **Build** : `@electron/remote` est déclaré comme dépendance externe, et la copie vers le dossier des plugins ne continue pas si Esbuild signale des erreurs.
- **Réactivation après “Disable all plugins”** : les plugins réactivés immédiatement ignorent leur délai de démarrage configuré, y compris lorsqu’ils sont aussi liés à une plateforme. Le délai reste conservé pour les prochains démarrages.
- Un test de non-régression couvre ce comportement dans `scripts/test-platform.ts`.
- Les fins de ligne des fichiers `.patch` sont normalisées en LF.

## Organisation conservée

La PR #44 a déjà défini l’organisation actuelle des tests et de la CI (`test:all` et suites nommées). L’ancienne réorganisation `scripts/test-*` vers `tests/`, ainsi que l’ancienne CI unique, ne sont donc pas réappliquées : cela éviterait d’annuler le travail fusionné.
