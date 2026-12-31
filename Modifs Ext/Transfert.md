# Transfert des modifications vers un autre dépôt

Guide court pour appliquer dans un autre dépôt (ex. `obsidian-plugin-config`, `obsidian-quick-plugin-switcher`) les modifications préparées dans **`Modifs Ext/`** depuis **`3C0D/obsidian-tools`**.

---

## Organisation du dossier `Modifs Ext/`

Pour chaque dépôt modifié, on crée un sous-dossier dédié. Tant que le patch n’est pas appliqué, il contient **`changes.patch`** (`git diff`) — pas besoin de recopier les fichiers entiers.
Une fois le patch appliqué, on supprime `changes.patch` et on conserve ou crée `changements-appliques.md` pour garder la trace des changements.
- **Jamais de dossier `.git/`** à l’intérieur (sinon Git le traite comme un sous-module cassé).

Contenu actuel :
- `obsidian-plugin-config/` — pour **`3C0D/obsidian-plugin-config`** :
  - `changes.patch` — patch recréé contre le `master` OPC **`10017dd`** : gestion du README des plugins cibles avec `templates/README.development.md` (création si absent, sauvegarde du sample Obsidian, mise à jour uniquement de la section Development en conservant le reste du README), avec confirmation même en mode `--yes`. Il ajoute aussi `check:versions` aux templates, la documentation de l’aide et l’ordre **versions → lint → tests → build**. Le `README.md` racine d’OPC est exclu. Les correctifs Git déjà présents sur cette base ne sont pas répétés.
  - `changements-appliques.md` — notes de release, dont `check:versions`, les commandes de tests, l’activation de `yarn test` dans la release et l’ordre des contrôles.
  - `fonctionnement.md` — schéma, flux `.env`, comportement des README et points restants à décider.
  - `idees.md` — évolutions futures à étudier plus tard.
- `vault-name/changes.patch` — correctif `prettier:fix` pour **`3C0D/Obsidian-Vault-Name-in-Status-Bar`** (déjà poussé en `104aca2`).
- `qps/` — pour **`3C0D/obsidian-quick-plugin-switcher`** :
  - `changes.patch` — patch recréé contre le `master` QPS **`d0a073d`** : documentation de `check:versions`, aide avec `yarn test` et `yarn check:versions`, alias regroupés, ordre **versions → lint → tests → build** dans la CI, la release et le script local, documentation, tests de release et compatibilité Windows des liens dans `tests/vault-import.test.ts`. La section Tests du README est déjà présente dans cette base.
  - `changements-appliques.md` — notes de release : base `d0a073d`, PR #44, nouveaux changements de tests, commandes, ordre des contrôles et résultats de validation.
  - `Quick Plugin Switcher.md` — corrections techniques (Electron / `@electron/remote`, détection `obsidian.json`).
  - `Transfert Config vers QPS.md` — améliorations fonctionnelles reprises d’`obsidian-tools` (sélection `code`/`data.json`, alertes plugins dev, fusion JSON).
- `securite-fichiers.md` — règles de sécurité réutilisables (`copy`, `move`, symlinks, `COPYFILE_EXCL`, modales).

---

## Quel patch utiliser ?

- Le nom reste **`changes.patch`** : il est remplacé par la version cumulée la plus récente à chaque mise à jour.
- Il est calculé contre la base indiquée dans le dossier et s’applique **une seule fois sur un clone propre à cette base**.
- On peut parfois appliquer un second patch par-dessus le premier, mais uniquement s’il est calculé contre l’état résultant du premier. Deux patchs cumulés contre la même base ne peuvent pas être enchaînés.
- Si ton clone est déjà patché, ne réapplique pas le nouveau `changes.patch` : repars de la base indiquée ou demande un patch recalculé contre son état actuel.
- Ne pas faire de `git add`, `commit` ou `pull` ne rend pas un patch cumulé rejouable. Dans le dépôt cible, on peut appliquer des correctifs successifs, lancer les validations, puis faire **un seul commit final** si on veut sauvegarder le résultat. Les commits et pushes de la branche Arena servent à partager les patchs et les notes.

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
4. Une fois le patch vérifié et appliqué sur le dépôt cible, on peut supprimer `Modifs Ext/<nom-court>/` pour garder `obsidian-tools` léger.
5. **Toujours committer puis pousser la branche Arena courante** dans `obsidian-tools` après la préparation des patchs ou des notes. Ensuite, un `git pull` dans le clone local `obsidian-tools` permet de récupérer les fichiers. Ne jamais pousser ces patchs vers les dépôts cibles.
