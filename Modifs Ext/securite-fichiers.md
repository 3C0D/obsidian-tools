# Fiche sécurité — `copy`, `move` et manipulation de fichiers

Guide réutilisable (Node.js / Electron / plugins Obsidian) pour auditer ou sécuriser un logiciel qui copie, déplace ou supprime des fichiers et dossiers.

---

## 1. Liens symboliques (symlinks) : toujours `lstat`, jamais `stat`

**Risques**
- `stat()` / `access()` suivent les liens : un lien vers un dossier parent provoque une **boucle infinie**, un lien vers un gros dossier externe provoque une **duplication massive**, et un lien cassé fait planter l’opération (`ENOENT`).
- `pathExists()` basé sur `access()` renvoie `false` pour un lien cassé (il peut donc être écrasé par erreur).

**Bonnes pratiques**
- Vérifier l’existence avec `lstat()` (`lstatExists`) plutôt qu’`access()`.
- Dans `copy()`, si `lstat(src).isSymbolicLink()` : **ne pas suivre**, recréer le lien via `readlink()` + `symlink()`.
- Sous Windows, passer le type (`'dir'` ou `'file'`) si la cible existe (sinon laisser sans type pour un lien cassé). À noter : la création de symlinks peut exiger les droits admin / mode développeur sous Windows (laisser remonter l’erreur proprement au lieu d’ignorer en silence).
- En complément lors d’une récursion sur dossiers, garder un `Set<string>` des chemins canoniques visités (`visitedDirs`) pour bloquer toute boucle (ex. bind-mount).

```ts
async function lstatExists(p: string) {
	try { return await fs.promises.lstat(p); } catch { return null; }
}

const srcLstats = await fs.promises.lstat(src);
if (srcLstats.isSymbolicLink()) {
	const destLstats = await lstatExists(dest);
	if (!overwrite && destLstats) {
		if (exclusive) throw createExistsError(dest); // code: 'EEXIST'
		return;
	}
	await fs.promises.mkdir(path.dirname(dest), { recursive: true });
	const target = await fs.promises.readlink(src);
	let type: 'dir' | 'file' | undefined;
	try { type = (await fs.promises.stat(src)).isDirectory() ? 'dir' : 'file'; } catch {}
	const createLink = async () => {
		await fs.promises.symlink(target, dest, type);
	};
	if (overwrite && destLstats) {
		await replaceWithBackup(dest, createLink); // sauvegarde avant remplacement, rollback si symlink() échoue
	} else {
		await createLink();
	}
	return;
}
```

---

## 2. Déplacement (`move`) et auto-transfert

**Risques**
- Supprimer `dest` avant `rename()` détruit l’ancienne destination si `rename()` ou `copy()` échoue (verrou Windows, droits, disque plein).
- Déplacer/écraser un fichier **sur lui-même** (via symlink, hardlink ou différence de casse Windows) peut effacer ou tronquer les données.
- Déplacer un dossier **dans un de ses sous-dossiers** (même inexistant derrière un symlink) provoque une erreur ou une corruption.

**Bonnes pratiques**
- Tester l’identité source/destination par **inode** (`ino !== 0 && dev/ino` identiques) **et** par chemin canonique (`realpathSync.native`, en minuscules sous Windows).
- Pour résoudre un chemin qui n’existe pas encore, remonter aux dossiers parents existants jusqu’à ce que `realpath` réussisse, puis ré-assembler la fin du chemin.
- Refuser tout déplacement **ou copie** d’un dossier dans lui-même ou un descendant (`path.relative` via `isPathInside`, jamais `startsWith()`) **directement dans `move()` et en tête de `copy()`** (`visitedDirs.size === 0` pour éviter des appels inutiles en récursion), même si les appelants vérifient déjà.
- Extraire un helper commun **`replaceWithBackup(dest, action)`** et l’utiliser partout où une destination existante doit être remplacée (dans `move()` si `dest` est un dossier, un symlink ou d’un type différent, **et** dans `copy()` lors de l’écrasement par un symlink) :
  1. Renommer `dest` vers une **sauvegarde temporaire** voisine (`dest.tmp-backup-...`).
  2. Exécuter `action()` (`rename(src, dest)` / repli `EXDEV`, ou `symlink(...)`).
  3. En cas de succès : supprimer la sauvegarde.
  4. En cas d’échec : supprimer l’ébauche à `dest` et **restaurer** la sauvegarde avant de relancer l’erreur (tracer dans `console.error` si la restauration échoue).
- Si `dest` existe et `!overwrite` : lever une erreur avec `code: 'EEXIST'`.

---

## 3. Overwrite et synchronisation (`COPYFILE_EXCL` / `EEXIST`)

**Risques**
- Avec `overwrite: false`, ignorer silencieusement un fichier existant (comportement de `fs-extra`) est dangereux en mode `Move` : la source finit supprimée alors que rien n’a été copié.
- Une synchro (OneDrive, iCloud, Syncthing, Dropbox…) peut créer un fichier à destination entre la vérification d’existence et le `copyFile()`.

**Bonnes pratiques**
- Distinguer **collisions prévisibles** (gérées avant la copie par la modale *Overwrite / Increment / Cancel* ou par incrémentation) et **collision soudaine pendant l’écriture** (`EEXIST`).
- Lorsque `overwrite` est `false`, passer `fs.constants.COPYFILE_EXCL` à `fs.promises.copyFile()` (et propager `exclusive: true` dans le repli `EXDEV` et la récursion).
- Sur un `EEXIST` inattendu : **ne pas boucler ni deviner** — annuler immédiatement (la source reste intacte) et afficher un message clair :
  > `"<nom>": destination already exists (possibly from sync). Operation cancelled, please try again.`
- Sur toute autre erreur (disque plein, permissions, verrou) :
  > `Failed to move/copy "<nom>". Operation cancelled, please try again.`

---

## 4. Incrémentation et nettoyage des noms

**Risques**
- `path.parse('v1.2')` coupe un **nom de dossier** comme s’il avait une extension `.2` → `v1 (1).2` au lieu de `v1.2 (1)`.
- Deux fichiers source qui donnent le même nom après nettoyage de caractères interdits (ex. `a#.md` et `a.md` → `a.md`) peuvent s’écraser ou faire disparaître un fichier en mode `Move`.
- Deux noms qui ne diffèrent que par la casse entrent en collision sous Windows/macOS.

**Bonnes pratiques**
- Pour les dossiers (`isDirectory = true`), conserver tout le nom sans extraire d’extension.
- Tester les candidats `nom (1).ext`, `nom (2).ext`… avec `lstatExists()` (inclut les liens cassés) **et** une fonction optionnelle `isReserved(candidate)` pour le lot en cours.
- En cas de nettoyage de noms dans un dossier : **trier pour traiter les noms non modifiés en premier** (`a.md` garde son nom, `a#.md` devient `a (1).md`).
- Incrémenter les collisions entre fichiers frères **même en mode `Overwrite`** (pour qu’un fichier source n’en écrase jamais un autre).
- Même emplacement exact :
  - **Copy** (`!move`) → incrémenter (comportement Windows).
  - **Move** ou **Overwrite** → no-op sûr avec notice (ne jamais supprimer ni renommer inutilement).

---

## 5. Mode `Move`, corbeille et fichiers liés

**Règles strictes**
1. **Toujours copier entièrement d’abord**, et ne supprimer / mettre à la corbeille la source **qu’après réussite complète** de la copie.
2. Si une fonctionnalité transfère aussi des **fichiers liés / pièces jointes** (ex. `resolvedLinks` dans Obsidian) :
   - les **inclure** dans la détection de conflits à destination (sinon un fichier lié existant peut être sauté puis mis à la corbeille) ;
   - mettre l’option « inclure les liens joints » à **`false` par défaut** pour éviter d’envoyer à la corbeille un fichier partagé par d’autres notes ;
   - mettre à jour dynamiquement l’avertissement de conflit quand l’utilisateur bascule l’option.
3. Préférer la **corbeille** (OS ou coffre) à la suppression définitive quand c’est possible.

---

## 6. Validation des chemins et modales

- **Chemins** : comparer via `realpath` + `path.relative` (`isPathInside`) ; vérifier qu’un dossier choisi par l’utilisateur existe, est bien un dossier (`isDirectory()`) et correspond au type attendu avant d’y écrire.
- **Anti-double-clic** : protéger les actions async des modales (`handleConfirm`) avec un drapeau `confirming = false` remis dans `finally`.
- **Promesses de modale** : résoudre une seule fois (`resolveOnce`), gérer la fermeture par `Échap` / clic extérieur (`onClose`), et vérifier **`if (this.resolved) return;`** après chaque `await` dans `handleConfirm` pour ne pas ouvrir une seconde modale de confirmation si l’utilisateur a fermé la première entre-temps.
- **Infobulles honnêtes** : préciser qu’`Overwrite` remplace les fichiers mais **fusionne** les dossiers (les fichiers supplémentaires déjà dans la destination sont conservés).
- **Rechargement différé** : ne recharger l’application après un import/migration que si `errors.length === 0`, sinon la notice d’erreur disparaît.

---

## 7. Checklist rapide d’audit (prête à coller à un LLM)

- [ ] Aucun `stat()`/`access()` utilisé pour suivre des liens symboliques lors d’une copie ou d’une récursion (`lstat` + `readlink` + `symlink`).
- [ ] Aucune suppression de destination avant le succès de `rename()` / `copy()` / `symlink()` (helper commun `replaceWithBackup` avec sauvegarde + rollback pour dossiers **et** symlinks ; `readlink` lu avant de toucher `dest`).
- [ ] Gardes même entrée (inode + `realpath` avec casse OS) et dossier dans lui-même (`isPathInside`) dans `move()` **et** en tête de `copy()`.
- [ ] `COPYFILE_EXCL` actif quand `overwrite: false`, avec annulation immédiate et message clair sur `EEXIST` (`destination already exists`).
- [ ] Aucune suppression / mise à la corbeille de la source si une copie échoue ou a été sautée.
- [ ] Collisions après assainissement de noms détectées et incrémentées sans perte (noms exacts d’abord, dossiers avec points préservés, casse Windows/macOS).
- [ ] Fichiers joints/liés inclus dans la détection de conflits et décochés par défaut en mode `Move`.
- [ ] Garde anti-double-clic (`confirming`), `resolveOnce` et vérification `if (this.resolved) return;` après les `await` dans les modales de confirmation.
- [ ] Tests automatisés couvrant : symlink normal, symlink cassé, symlink circulaire, rollback sur échec `symlink()` (`EPERM`), même fichier via symlink, dossier dans sous-dossier via symlink (`copy` et `move`), `EEXIST` (`COPYFILE_EXCL`), collision après assainissement.
