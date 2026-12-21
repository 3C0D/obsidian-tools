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
- `Quick Plugin Switcher.md` — corrections prévues pour **`3C0D/obsidian-quick-plugin-switcher`**.
- `Transfert Config vers QPS.md` — notes pour transférer la migration de config vers QPS.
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
   *(Sous Windows, si `git apply` signale des conflits dus aux fins de ligne `CRLF`/`LF`, ajoute `--ignore-space-change --ignore-whitespace`.)*
3. Si aucune erreur ne s’affiche, applique-le :
   ```bash
   git apply "CHEMIN/VERS/obsidian-tools/Modifs Ext/<SOUS_DOSSIER>/changes.patch"
   ```
4. Vérifie dans l’onglet **Source Control** de VS Code, lance `yarn build` et les tests, puis committe sur le dépôt cible.

**Solution de secours si `git apply` refuse un fichier** (ex. le dépôt cible a déjà changé entre-temps) : compare ou recopie uniquement les fichiers complets depuis `Modifs Ext/<SOUS_DOSSIER>/` vers le dépôt cible.

---

## Mémo rapide (pièges à éviter)

- Toujours tester avec **`git apply --check`** avant d’appliquer.
- Si tu utilises **uniquement des `.md` de consignes** (pas de patch), précise au LLM cible de lire le guide et d’adapter le code sans toucher à d’autres fichiers.
- Pour les gros plugins, préfère toujours **`changes.patch`** : ça évite d’écraser par erreur des modifications récentes faites sur le dépôt cible.
- Une fois le transfert validé et testé dans le dépôt cible, tu peux supprimer `Modifs Ext/<SOUS_DOSSIER>/` si tu veux alléger `obsidian-tools`.
