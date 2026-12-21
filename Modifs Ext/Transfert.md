# Transfert des modifications vers un autre dépôt

Guide court pour appliquer dans un autre plugin (ex. `Obsidian-Vault-Name-in-Status-Bar`, `obsidian-quick-plugin-switcher`) les modifications préparées dans **`Modifs Ext/`** depuis **`3C0D/obsidian-tools`**.

---

## Organisation du dossier `Modifs Ext/`

Pour chaque plugin modifié, on crée un sous-dossier dédié contenant :
- **Uniquement les fichiers modifiés**, en entier, avec leurs chemins d’origine (`src/...`, `scripts/...`).
- **Un fichier `changes.patch`** (`git diff`) qui résume exactement les lignes changées.
- **Jamais de dossier `.git/`** à l’intérieur (sinon Git le traite comme un sous-module cassé).

Contenu actuel :
- `vault-name/` — 6 fichiers modifiés + `changes.patch` pour **`3C0D/Obsidian-Vault-Name-in-Status-Bar`** (commit `c9cf125`, branche `arena/aebcdba1-obsidian-tools` ou `master` après merge de la PR #2).
- `qps/` — notes pour **`3C0D/obsidian-quick-plugin-switcher`** :
  - `Quick Plugin Switcher.md` — corrections techniques (Electron / `@electron/remote`, détection `obsidian.json`).
  - `Transfert Config vers QPS.md` — améliorations fonctionnelles reprises d’`obsidian-tools` (sélection `code`/`data.json`, alertes plugins dev, fusion JSON).
- `securite-fichiers.md` — règles de sécurité réutilisables (`copy`, `move`, symlinks, `COPYFILE_EXCL`, modales).

---

## Méthode 1 — Depuis une autre conversation Arena (recommandé)

Ouvre une nouvelle conversation sur le **dépôt cible**, puis colle ce prompt en remplaçant `<SOUS_DOSSIER>`, `<BRANCHE_OU_MASTER>` et `<COMMIT>` :

```text
Applique les corrections préparées dans le dépôt 3C0D/obsidian-tools, branche `<BRANCHE_OU_MASTER>` (commit `<COMMIT>`), dossier `Modifs Ext/<SOUS_DOSSIER>/`.

1. Clone cette branche dans `/tmp/ot` (`git clone --depth 1 -b <BRANCHE_OU_MASTER> https://github.com/3C0D/obsidian-tools.git /tmp/ot`).
2. Vérifie d'abord le patch sans rien modifier (`git apply --check "/tmp/ot/Modifs Ext/<SOUS_DOSSIER>/changes.patch"`).
3. Si ça passe, applique-le (`git apply "/tmp/ot/Modifs Ext/<SOUS_DOSSIER>/changes.patch"`). Sinon, dis-moi quels fichiers posent conflit avant de recopier les fichiers complets.
4. Supprime `/tmp/ot`.
5. Lance la vérification (`yarn build` et le lint / les tests du projet).
6. Montre-moi le diff final avant de committer.
```

> **Note** : si la PR #2 est déjà mergée dans `master`, utilise `master` comme branche (la branche de travail `arena/...` pourrait être supprimée après le merge).

### Exemple prêt à coller pour `Obsidian-Vault-Name-in-Status-Bar`

```text
Applique les corrections préparées dans le dépôt 3C0D/obsidian-tools, branche `arena/aebcdba1-obsidian-tools` (commit `c9cf125`), dossier `Modifs Ext/vault-name/`.

1. Clone cette branche dans `/tmp/ot` (`git clone --depth 1 -b arena/aebcdba1-obsidian-tools https://github.com/3C0D/obsidian-tools.git /tmp/ot`).
2. Vérifie le patch (`git apply --check "/tmp/ot/Modifs Ext/vault-name/changes.patch"`), puis applique-le avec `git apply`.
3. Supprime `/tmp/ot`.
4. Lance `yarn build` et `yarn lint`.
5. Montre-moi le diff final.
```

---

## Méthode 2 — Depuis VS Code / terminal local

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

**Solution de secours si `git apply` refuse un fichier** (ex. le dépôt cible a déjà changé entre-temps) : compare ou recopie uniquement les fichiers complets depuis `Modifs Ext/<SOUS_DOSSIER>/` vers le dépôt cible.

---

## Comment est créé un fichier `changes.patch` ?

C’est tout simple : un fichier `.patch` est juste le résultat texte de **`git diff`** enregistré dans un fichier (les lignes `-` retirées et `+` ajoutées) :

```bash
git diff > changes.patch
```

On n’écrit jamais ce fichier à la main : on modifie le code normalement, puis `git diff > changes.patch` enregistre les changements pour pouvoir les rejouer ailleurs avec `git apply`.

---

## Comment on prépare le transfert dans Arena

Dans cette session, pour préparer les corrections sans jamais toucher au vrai dépôt :
1. On clone le dépôt cible dans un dossier temporaire `/tmp/<nom-court>` (hors de ce projet, donc rien n’apparaît dans Git).
2. On modifie les fichiers dans `/tmp/<nom-court>` et on vérifie que tout compile (`tsc`, `eslint`, build `esbuild`).
3. On génère **`changes.patch`** avec `git diff > changes.patch`, puis on supprime `/tmp/<nom-court>`.
4. En pratique, **le fichier `changes.patch` seul suffit** pour transférer les modifications. Copier aussi les fichiers complets modifiés dans `Modifs Ext/<nom-court>/` reste optionnel (utile seulement en secours si `git apply` rencontre un conflit ou pour relire un fichier entier plus facilement).

---

## Mémo rapide (pièges à éviter)

- Toujours tester avec **`git apply --check`** avant d’appliquer.
- Si tu utilises **uniquement des `.md` de consignes** (pas de patch), précise au LLM cible de lire le guide et d’adapter le code sans toucher à d’autres fichiers.
- Pour les gros plugins, préfère toujours **`changes.patch`** : ça évite d’écraser par erreur des modifications récentes faites sur le dépôt cible.
- Une fois le transfert validé et testé dans le dépôt cible, tu peux supprimer `Modifs Ext/<SOUS_DOSSIER>/` si tu veux alléger `obsidian-tools`.
