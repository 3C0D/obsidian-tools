# Transfert des modifications vers un autre dépôt

Guide court pour appliquer dans un autre dépôt (ex. `obsidian-plugin-config`, `obsidian-quick-plugin-switcher`) les modifications préparées dans **`Modifs Ext/`** depuis **`3C0D/obsidian-tools`**.

---

## Organisation du dossier `Modifs Ext/`

Pour chaque dépôt modifié, on crée un sous-dossier dédié. Il contient **`changes.patch`** (`git diff`) — pas besoin de recopier les fichiers entiers.
On conserve `changes.patch` et `changements-appliques.md` pour garder la trace des changements ; une nouvelle version remplace l’ancienne à chaque mise à jour.
- **Jamais de dossier `.git/`** à l’intérieur (sinon Git le traite comme un sous-module cassé).

Contenu actuel :
- `obsidian-plugin-config/` — pour **`3C0D/obsidian-plugin-config`** :
  - `changes.patch` — patch OPC complet recalculé contre **`main` OPC `10017dd`** : gestion du README des plugins cibles avec `templates/README.development.md` (création si absent, sauvegarde du sample Obsidian, mise à jour uniquement de la section Development en conservant le reste du README), avec confirmation même en mode `--yes`. Il ajoute aussi `check:versions` aux templates, la documentation de l’aide et l’ordre **versions → lint → tests → build**. Le `README.md` racine d’OPC est exclu. Les correctifs Git déjà présents sur cette base ne sont pas répétés.
  - `changements-appliques.md` — notes de release, dont `check:versions`, les commandes de tests, l’activation de `yarn test` dans la release et l’ordre des contrôles.
  - `fonctionnement.md` — schéma, flux `.env`, comportement des README et points restants à décider.
  - `idees.md` — évolutions futures à étudier plus tard.
- `vault-name/changes.patch` — correctif `prettier:fix` pour **`3C0D/Obsidian-Vault-Name-in-Status-Bar`** (déjà poussé en `104aca2`).
- `easy-toggle-sidebars/` — pour **`3C0D/obsidian-easy-toggle-sidebars`** : patch recalculé contre **`master 0c7de52`**, qui contient déjà les corrections des gestes et du focus ; le patch courant commente temporairement le timer de 2 secondes dans trois fichiers.
- `gesture-commander/` — pour **`3C0D/obsidian-gesture-commander`** : patch **incrémental recalculé contre le `master` poussé `f3fbd90`** (`patch`), qui contient déjà l’ancien correctif. Il retire la logique modale et conserve l’annulation au `blur`/`focus`/fenêtre cachée. `maxStrokeTime` reste inchangé.
- `qps/` — pour **`3C0D/obsidian-quick-plugin-switcher`** :
  - `changes.patch` — patch recalculé contre le `master` QPS **`07db1b9`**, fraîchement cloné depuis GitHub. Les dix fichiers de documentation, commandes, CI, release et tests de release y sont déjà présents ; le patch ne contient que la compatibilité Windows des liens dans `tests/vault-import.test.ts`.
  - `changements-appliques.md` — notes de release : base `07db1b9`, changements déjà committés sur `master`, correctif Windows et résultats de validation.
  - `Quick Plugin Switcher.md` — corrections techniques (Electron / `@electron/remote`, détection `obsidian.json`).
  - `Transfert Config vers QPS.md` — améliorations fonctionnelles reprises d’`obsidian-tools` (sélection `code`/`data.json`, alertes plugins dev, fusion JSON).
- `securite-fichiers.md` — règles de sécurité réutilisables (`copy`, `move`, symlinks, `COPYFILE_EXCL`, modales).

---

## Quel patch utiliser ?

- Le nom reste **`changes.patch`** : chaque version est commitée et poussée dans Arena, puis appliquée sur le clone de travail avant la modification suivante.
- La version QPS courante est calculée contre `master` **`07db1b9`**. Elle s’applique sur un clone de ce commit ; les autres changements demandés y sont déjà committés.
- Les commandes `git apply` doivent être lancées **depuis le dépôt cible**, pas depuis `obsidian-tools` : `obsidian-quick-plugin-switcher` pour QPS et `obsidian-plugin-config` pour OPC.
- Pour OPC, utilise `Modifs Ext/obsidian-plugin-config/changes.patch`, jamais le patch QPS ; la branche OPC est `main`.
- Un commit n’est pas nécessaire pour que `git apply` fonctionne, mais il change la base du patch. Si tu utilises `git acp` pour sauvegarder/pousser après une application, le patch suivant doit être recalculé sur ce nouveau HEAD **après le push**, afin que `origin/master` et ton clone local aient le même état. Ne lance jamais `git acp` pour masquer un échec de `git apply` ; vérifie d’abord `git status --short` et `git apply --check`.

## Méthode 1 — Depuis VS Code / terminal local (recommandé)

1. Dans **`obsidian-tools`**, fais `git pull` pour récupérer la dernière version de `Modifs Ext/`.
2. Ouvre un terminal dans le **dépôt cible** et teste d’abord le patch :
   ```bash
   git apply --check "CHEMIN/VERS/obsidian-tools/Modifs Ext/<SOUS_DOSSIER>/changes.patch"
   ```
   - **Si rien ne s’affiche (ligne vide)** : c’est bon, 0 erreur !
   - **Sous Windows**, si Git refuse le patch à cause des fins de ligne `CRLF`/`LF`, ajoute `--ignore-space-change --ignore-whitespace` :
     ```powershell
     git apply --check --ignore-space-change --ignore-whitespace "CHEMIN\VERS\obsidian-tools\Modifs Ext\<SOUS_DOSSIER>\changes.patch"
     ```
3. Relance exactement la même commande **sans `--check`** pour appliquer vraiment les modifications :
   ```bash
   git apply "CHEMIN/VERS/obsidian-tools/Modifs Ext/<SOUS_DOSSIER>/changes.patch"
   ```
   *(ou avec `--ignore-space-change --ignore-whitespace` sous Windows).*
4. Vérifie dans l’onglet **Source Control** de VS Code (ou avec `git diff --stat`), lance `yarn build` et les tests, puis committe sur le dépôt cible.

---

## Méthode 2 — Depuis une autre conversation Arena

Ouvre une nouvelle conversation sur le **dépôt cible**, puis colle ce prompt en remplaçant `<SOUS_DOSSIER>`, `<BRANCHE_OU_MASTER>` et `<COMMIT>` :

```text
Applique les corrections préparées dans le dépôt 3C0D/obsidian-tools, branche `<BRANCHE_OU_MASTER>` (commit `<COMMIT>`), dossier `Modifs Ext/<SOUS_DOSSIER>/`.

1. Clone cette branche dans `/tmp/ot` (`git clone --depth 1 -b <BRANCHE_OU_MASTER> https://github.com/3C0D/obsidian-tools.git /tmp/ot`).
2. Vérifie d'abord le patch sans rien modifier (`git apply --check "/tmp/ot/Modifs Ext/<SOUS_DOSSIER>/changes.patch"`).
3. Si ça passe, applique-le (`git apply "/tmp/ot/Modifs Ext/<SOUS_DOSSIER>/changes.patch"`). Sinon, dis-moi quels fichiers posent conflit.
4. Supprime `/tmp/ot`.
5. Lance la vérification (`yarn build` et le lint / les tests du projet).
6. Montre-moi le diff final avant de committer.
```

> **Note** : si la PR est déjà mergée dans `master`, utilise `master` comme branche (la branche de travail `arena/...` pourrait être supprimée après le merge).

---

## État à vérifier avant chaque nouveau patch

1. **Fetch le dépôt cible et note le `HEAD` distant** (`origin/master` ou `origin/main`). Ne pas se fier à un clone `/tmp` ou à un commit local non poussé.
2. Compare ce `HEAD` avec le dernier HEAD utilisé pour le patch précédent :
   - **S’il a avancé** : recalculer un patch incrémental contre ce nouveau HEAD.
   - **S’il est identique au dernier HEAD connu** : ne pas générer un nouveau patch à l’aveugle. Demander d’abord si le patch précédent a été appliqué et poussé avec `acp`, ou si le push a été oublié.
   - **Si le working tree n’est pas propre** : ne pas committer ni pousser ; demander `git status --short` avant toute nouvelle application.
3. Ne jamais réutiliser un patch cumulé sur un HEAD différent. Valider le patch sur un clone propre avec `git apply --check` avant de le publier.

---

## Comment est créé un fichier `changes.patch` ?

Un fichier `.patch` est juste le résultat texte de **`git diff`** enregistré dans un fichier (les lignes `-` retirées et `+` ajoutées) :

```bash
git diff > changes.patch
```

On n’écrit jamais ce fichier à la main : on modifie le code normalement, puis `git diff > changes.patch` enregistre les changements pour pouvoir les rejouer ailleurs avec `git apply`.

---

## Comment on prépare le transfert dans Arena

1. On clone le dépôt cible dans `/tmp/<nom-court>` (hors de ce projet, donc rien n’apparaît dans Git).
2. On modifie les fichiers dans `/tmp/<nom-court>` et on vérifie que tout compile (`tsc`, `eslint`, build).
3. On génère **`Modifs Ext/<nom-court>/changes.patch`** avec `git diff > changes.patch`.
4. On conserve `Modifs Ext/<nom-court>/changes.patch` et les notes dans Arena pour permettre de les récupérer et de les mettre à jour.
5. **Toujours committer puis pousser la branche Arena courante** dans `obsidian-tools` après la préparation des patchs ou des notes. Ensuite, un `git pull` dans le clone local `obsidian-tools` permet de récupérer les fichiers. Ne jamais pousser ces patchs vers les dépôts cibles.
