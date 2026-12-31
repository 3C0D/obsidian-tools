# Audit Gesture Commander

## Périmètre et état audité

- Dépôt : `3C0D/obsidian-gesture-commander`.
- Commit audité : **`e3e1509bad3ca5283d6333a5951ca455ad53407c`**, tag **`1.2.2`** (`master` distant au moment de l'audit).
- Périmètre : `src/`, API Obsidian, événements, cycle de vie, recognizer, settings et import/export.
- **Aucun fichier source du plugin a été modifié.**

## Vérifications effectuées

- `yarn build` : **réussi**.
- `yarn lint` : **réussi**.
- `tsc --noEmit` sans `skipLibCheck` : erreurs dans les dépendances tierces, aucune erreur dans `src/` ou `scripts/` ; le build utilise `skipLibCheck`.
- **Aucun script `test` et aucun fichier de tests automatisés** dans le dépôt.
- Tests temporaires ciblés sur le timeout, le clic-glisser, les entrées dégénérées du recognizer et l'import/export.

## Problèmes confirmés — priorité haute

### 1. `maxStrokeTime` n'est pas respecté au `keyup`

`src/gesture-capture.ts`, `handlePointerMove` et `handleKeyUp`.

Le délai est vérifié uniquement pendant `pointermove`. Si le pointeur s'arrête, puis que le modificateur est relâché après le délai, `handleKeyUp` appelle `completeCapture()` sans nouvelle vérification. Le geste peut donc être exécuté après `maxStrokeTime`.

Test temporaire : avec `maxStrokeTime = 3000`, un `keyup` à 5000 ms a produit **1 callback de commande**.

### 2. Un clic-glisser avec le bouton droit peut déclencher un geste

`src/gesture-capture.ts`, `handlePointerDown`, `handlePointerMove` et `handlePointerUp`.

Seul `event.button === 0` met `mouseButtonPressed` à `true`, et `handlePointerMove` ne vérifie pas `event.buttons`. Un drag avec le bouton droit ou le bouton du milieu peut donc démarrer et terminer un geste, ce qui risque d'interférer avec les autres commandes.

Test temporaire : un drag avec `button = 2` et `buttons = 2` a produit **1 callback de commande**.

### 3. Le recognizer plante sur certaines entrées simples ou importées

`src/gesture-recognizer.ts`, `addGesture`, `resample` et `pathDistance`.

Il n'y a pas de validation des points, des valeurs finies ou de la longueur des tableaux. Les cas suivants ont produit des exceptions dans les tests :

- `addGesture('empty', [])` ;
- ajout d'un geste composé de points identiques, puis reconnaissance.

`resample` peut produire des points `NaN` ou un nombre de points insuffisant ; `pathDistance` suppose ensuite que les deux tableaux ont la même longueur. Un JSON importé non validé peut atteindre ce code.

### 4. Plusieurs gestes peuvent partager le même nom

`src/gesture-creation-modal.ts`, `generateGestureName`, et `src/gesture-recognizer.ts`, `addGesture` / `removeTemplatesByName`.

Le nom est généralement l'ID de la commande. Deux gestes différents pour une même commande peuvent donc avoir le même nom. Le recognizer autorise les doublons, tandis que la suppression par nom supprime tous les templates correspondants et la recherche de mapping prend le premier mapping compatible. Cela peut provoquer des recognitions ambiguës ou des suppressions involontaires.

Test temporaire : deux templates avec le même nom ont été créés avec **`count = 2`**.

### 5. Les mappings désactivés restent dans le recognizer

`src/gesture-manager.ts`, `reloadGestures`.

Tous les mappings sont rechargés dans le recognizer, y compris ceux avec `enabled = false`. Un template désactivé peut donc gagner la reconnaissance et empêcher l'exécution du mapping actif correct, ou produire un message « no command mapped ».

## Problèmes confirmés — priorité moyenne

### 6. La commande « Toggle Gesture Recognition » ne fait pas de toggle

`src/main.ts`, `toggleGestureRecognition`.

La méthode est explicitement un placeholder : elle affiche seulement un `Notice`. L'état d'activation n'existe pas et la commande ne permet pas de désactiver la reconnaissance.

### 7. La réinitialisation des settings ne met pas à jour le manager

`src/settings.ts`, bouton Reset, et `src/main.ts`, `loadSettings` / construction de `GestureManager`.

Le reset remplace `plugin.settings` par un nouvel objet, mais `GestureManager` conserve l'ancienne référence et ses templates ne sont pas rechargés. Le reset peut donc laisser l'ancienne reconnaissance active. Le merge des settings est aussi superficiel : les objets imbriqués `modifierKeys` et le tableau `gestureMappings` peuvent partager des références avec `DEFAULT_SETTINGS`.

### 8. La confirmation peut rester en attente indéfiniment

`src/confirm-modal.ts`.

La Promise de `confirmation()` n'est résolue que par les boutons. Fermer la modale avec Échap ou en cliquant à l'extérieur appelle `onClose`, qui ne résout pas la Promise avec `false`. Une opération `await confirmation(...)` peut rester bloquée.

### 9. Les popout windows ne sont pas gérées de façon cohérente

`src/main.ts`, `registerAllWindows`, et `src/gesture-capture.ts`, curseur/SVG.

Seuls le document principal et les futures fenêtres `window-open` sont enregistrés ; les popouts déjà ouverts au chargement ne le sont pas. De plus, les handlers utilisent le `document` global pour le curseur et le SVG, alors que les événements peuvent venir d'un autre document. Le rendu et le nettoyage peuvent donc être incorrects dans les popouts.

### 10. Pas de cleanup de l'état actif à la désactivation du plugin

`src/main.ts` et `src/gesture-capture.ts`.

`registerDomEvent` nettoie les listeners à la décharge du plugin, mais il n'y a pas de `reset()`/`dispose()` pour annuler une capture active, retirer le SVG et restaurer le curseur. `window-close` n'est pas géré non plus.

### 11. Dépendance à l'API interne `app.commands`

`src/main.ts`, `src/command-suggester.ts` et `src/gesture-creation-modal.ts`.

`app.commands.commands` et `executeCommandById` sont utilisés via les typings internes `obsidian-typings`, mais ne font pas partie de l'API publique `App` déclarée dans `obsidian.d.ts`. Cela crée un risque de compatibilité entre versions d'Obsidian. De plus, le retour de `executeCommandById` est ignoré et `GestureManager` peut annoncer « Command executed » même si la commande est absente ou refuse de s'exécuter.

### 12. Import des settings sans validation de schéma

`src/settings.ts`, `importGestures`, et `src/gesture-recognizer.ts`, `importTemplates`.

Le JSON est accepté sans vérifier la structure des mappings, des points, des nombres ou des valeurs. Des données malformées peuvent provoquer des exceptions ou des états incohérents. L'import des templates normalisés passe aussi par une nouvelle normalisation : le test export → import → export n'est **pas identique**.

### 13. Sélection de commande potentiellement obsolète

`src/command-suggester.ts`, `selectSuggestion` et `getSelectedCommand`.

L'attribut `data-command-id` n'est pas effacé quand l'utilisateur modifie manuellement le texte. La sélection peut donc rester associée à l'ancienne commande.

### 14. Aperçu absent pour les traits horizontaux ou verticaux

`src/settings.ts`, `drawGesturePreview`.

La fonction retourne si `gestureWidth === 0` ou `gestureHeight === 0`. Les gestes en ligne droite, pourtant courants, n'ont donc pas d'aperçu.

## Points à vérifier ou dette de maintenance

- **Canvas** : les listeners sont ajoutés avec `bind(this)` sans cleanup explicite, et il n'y a pas de gestion `pointercancel`. Le bouton de la souris n'est pas filtré dans le modal de création.
- **Mobile** : `manifest.json` indique `isDesktopOnly: false`, mais export/import utilise des API de téléchargement et de fichier input du navigateur ; le comportement mobile doit être vérifié ou le plugin limité au desktop.
- **TypeScript** : `strict` n'est pas activé et le build utilise `skipLibCheck`. Les casts `as HTMLElement`, les non-null assertions et l'API interne réduisent la sécurité du typage.
- **Dépendances** : `lodash` et `@types/lodash` sont présents mais ne sont importés nulle part dans `src/` ou `scripts/`.
- **Documentation** : le README mentionne un champ de nom et une option « Use Protractor » qui ne correspondent pas au code actuel ; le seuil affiché (0,7) diffère de la valeur par défaut (0,75).
- **Scripts de release** : `scripts/utils.ts` utilise `execSync` avec des commandes construites par interpolation. `cleanInput` ne constitue pas une protection shell complète ; il serait préférable d'utiliser `execFileSync` avec des arguments séparés.

## Points positifs

- Utilisation des Pointer Events pour la capture principale.
- Utilisation de `registerDomEvent` pour le cleanup des listeners Obsidian.
- Vérification exacte des modificateurs et prise en charge d'AltGr.
- Réinitialisation au changement de focus ajoutée récemment.
- Normalisation du recognizer qui conserve l'orientation des gestes.
- Aucun appel réseau ou secret dans le code runtime du plugin.

## Ordre de correction recommandé

1. Corriger les cinq problèmes de priorité haute et ajouter des tests de régression pour eux.
2. Corriger le toggle, le reset des settings, la confirmation et le cycle de vie des fenêtres.
3. Isoler l'API `app.commands`, valider les imports et fiabiliser l'import/export.
4. Ajouter une suite de tests automatisés, puis nettoyer la documentation, les dépendances et la configuration TypeScript.
