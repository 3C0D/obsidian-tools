import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const require = createRequire(import.meta.url);
const rootDir = process.cwd();

function makeObsidianMock(isMobile = false) {
	class FileSystemAdapter {
		constructor(basePath = '') {
			this.basePath = basePath;
		}
		getBasePath() {
			return this.basePath;
		}
		getFullPath(relPath) {
			return path.join(this.basePath, relPath);
		}
	}
	class Modal {
		constructor(app) {
			this.app = app;
			this.contentEl = makeMockEl();
			this.modalEl = makeMockEl();
		}
		open() {}
		close() {}
	}
	class FuzzySuggestModal extends Modal {
		setPlaceholder() {}
	}
	class PluginSettingTab {
		constructor(app, plugin) {
			this.app = app;
			this.plugin = plugin;
			this.containerEl = makeMockEl();
		}
	}
	class Setting {
		constructor() {
			this.controlEl = makeMockEl();
		}
		setName() { return this; }
		setDesc() { return this; }
		addToggle(cb) {
			cb({ setValue() { return this; }, onChange() { return this; } });
			return this;
		}
		addButton(cb) {
			cb({ setButtonText() { return this; }, setCta() { return this; }, setWarning() { return this; }, setTooltip() { return this; }, onClick() { return this; }, buttonEl: makeMockEl() });
			return this;
		}
	}
	class ButtonComponent {}
	class Menu {}
	class TFolder {}
	class TFile {}
	class Notice {
		static messages = [];
		constructor(msg) {
			this.msg = msg;
			Notice.messages.push(msg);
		}
	}
	class Plugin {
		constructor(app, manifest) {
			this.app = app;
			this.manifest = manifest;
			this.commands = [];
		}
		addCommand(cmd) { this.commands.push(cmd); }
		registerEvent() {}
		register() {}
		addSettingTab(tab) { this.settingTab = tab; }
		async loadData() { return {}; }
		async saveData() {}
	}
	return {
		App: class {},
		Editor: class {},
		FileSystemAdapter,
		Modal,
		FuzzySuggestModal,
		PluginSettingTab,
		Setting,
		ButtonComponent,
		Menu,
		TFolder,
		TFile,
		Notice,
		Plugin,
		Platform: {
			isMobile,
			isWin: process.platform === 'win32',
			isMacOS: process.platform === 'darwin',
			isLinux: process.platform === 'linux'
		}
	};
}

function makeMockEl() {
	return {
		style: {},
		empty() {},
		createEl() { return makeMockEl(); },
		createDiv() { return makeMockEl(); },
		createSpan() { return makeMockEl(); },
		appendText() {},
		appendChild() {},
		addClass() {},
		setText() {},
		querySelector() { return null; }
	};
}

async function loadTsModule(relPath, { obsidianMock, appendSource = '' } = {}) {
	const absPath = path.join(rootDir, relPath);
	const source = fs.readFileSync(absPath, 'utf8') + '\n' + appendSource;
	const result = await esbuild.build({
		stdin: {
			contents: source,
			resolveDir: path.dirname(absPath),
			sourcefile: absPath,
			loader: 'ts'
		},
		bundle: true,
		format: 'cjs',
		platform: 'node',
		write: false,
		external: ['obsidian', 'electron', '@electron/remote']
	});
	const code = result.outputFiles[0].text;
	const mod = { exports: {} };
	const fn = new Function('require', 'module', 'exports', code);
	const customRequire = (id) => {
		if (id === 'obsidian') return obsidianMock ?? makeObsidianMock(false);
		return require(id);
	};
	fn(customRequire, mod, mod.exports);
	return mod.exports;
}

async function runTests() {
	let passed = 0;
	const test = async (name, fn) => {
		await fn();
		console.log(`PASS: ${name}`);
		passed++;
	};

	const obsidianDesktop = makeObsidianMock(false);

	// 1. copy-without-markdown
	await test('stripBasicMarkdown protects fenced and inline code blocks', async () => {
		const { stripBasicMarkdown } = await loadTsModule(
			'src/copy-without-markdown/copy-without-markdown.ts',
			{ obsidianMock: obsidianDesktop }
		);
		const input = [
			'# Heading',
			'> [!NOTE] My Title',
			'==🔴 Highlight== and %%comment%% and [^1] and [[Link|Alias]]',
			'Inline: `a == b == c`, `foo_bar_baz`, `[^a-z]`, `%%raw%%`, `multi',
			'line_var`',
			'```python',
			'# python comment',
			'if a == b == c and foo_bar_baz:',
			'    pattern = r"[^a-z] %%keep%% [[wiki]] $& $1 $$"',
			'    x = *ptr*',
			'```',
			'```c++',
			'int main() { return 0; }',
			'```'
		].join('\n');

		const out = stripBasicMarkdown(input);
		assert.ok(out.includes('Heading'));
		assert.ok(out.includes('(NOTE) My Title'));
		assert.ok(out.includes('Highlight and [[comment]] and ¹ and Alias'));
		assert.ok(out.includes('Inline: a == b == c, foo_bar_baz, [^a-z], %%raw%%, multi\nline_var'));
		assert.ok(out.includes('code (python)\n# python comment'));
		assert.ok(out.includes('if a == b == c and foo_bar_baz:'));
		assert.ok(out.includes('pattern = r"[^a-z] %%keep%% [[wiki]] $& $1 $$"'));
		assert.ok(out.includes('x = *ptr*'));
		assert.ok(out.includes('code (c++)\nint main() { return 0; }'));
	});

	// 2. deepMergeJson
	await test('deepMergeJson merges objects and root arrays, replaces nested arrays', async () => {
		const { deepMergeJson } = await loadTsModule('src/migrate-profile/migrate-profile.ts', {
			obsidianMock: obsidianDesktop
		});
		assert.deepEqual(deepMergeJson(['a', 'b'], ['b', 'c']), ['a', 'b', 'c']);
		assert.deepEqual(
			deepMergeJson(
				{ hotkeys: { cmd: [{ key: 'A' }] }, nested: { a: 1, b: 2 } },
				{ hotkeys: { cmd: [{ key: 'B' }] }, nested: { b: 3, c: 4 } }
			),
			{ hotkeys: { cmd: [{ key: 'B' }] }, nested: { a: 1, b: 3, c: 4 } }
		);
	});

	// 3. desktopFs copy/move/symlink/circular/self-move
	await test('desktopFs handles symlinks, circular links, same-entry move, and self-descendant move', async () => {
		const { desktopFs } = await loadTsModule('src/desktop-node.ts', {
			obsidianMock: obsidianDesktop
		});
		const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'obsidian-tools-test-'));
		try {
			const srcDir = path.join(tmp, 'src');
			const destDir = path.join(tmp, 'dest');
			fs.mkdirSync(srcDir, { recursive: true });
			fs.writeFileSync(path.join(srcDir, 'a.txt'), 'hello');
			fs.symlinkSync('a.txt', path.join(srcDir, 'link-a.txt'));
			fs.symlinkSync('missing.txt', path.join(srcDir, 'broken.txt'));
			fs.symlinkSync(srcDir, path.join(srcDir, 'loop'));

			// Copy must not recurse infinitely and must recreate symlinks
			await desktopFs.copy(srcDir, destDir, { overwrite: true });
			assert.equal(fs.readFileSync(path.join(destDir, 'a.txt'), 'utf8'), 'hello');
			assert.equal(fs.lstatSync(path.join(destDir, 'link-a.txt')).isSymbolicLink(), true);
			assert.equal(fs.lstatSync(path.join(destDir, 'broken.txt')).isSymbolicLink(), true);
			assert.equal(fs.lstatSync(path.join(destDir, 'loop')).isSymbolicLink(), true);

			// Overwriting an existing file with a symlink preserves the old file if symlink() fails
			const origSymlink = fs.promises.symlink;
			const targetExisting = path.join(tmp, 'keep-on-fail.txt');
			fs.writeFileSync(targetExisting, 'original-data');
			fs.promises.symlink = async () => {
				const err = new Error('Simulated Windows symlink EPERM');
				err.code = 'EPERM';
				throw err;
			};
			try {
				await assert.rejects(
					() => desktopFs.copy(path.join(srcDir, 'link-a.txt'), targetExisting, { overwrite: true }),
					/EPERM|Simulated Windows/
				);
			} finally {
				fs.promises.symlink = origSymlink;
			}
			assert.equal(fs.readFileSync(targetExisting, 'utf8'), 'original-data');

			// Move same file via symlink must be a no-op and preserve contents
			const realFile = path.join(tmp, 'real.txt');
			fs.writeFileSync(realFile, 'keep-me');
			const dirLink = path.join(tmp, 'dir-link');
			fs.mkdirSync(path.join(tmp, 'real-dir'));
			fs.writeFileSync(path.join(tmp, 'real-dir', 'f.txt'), 'important');
			fs.symlinkSync(path.join(tmp, 'real-dir'), dirLink);
			await desktopFs.move(
				path.join(tmp, 'real-dir', 'f.txt'),
				path.join(dirLink, 'f.txt'),
				{ overwrite: true }
			);
			assert.equal(fs.readFileSync(path.join(tmp, 'real-dir', 'f.txt'), 'utf8'), 'important');

			// Copy directory into nonexistent child via symlink must throw and keep source
			await assert.rejects(
				() => desktopFs.copy(path.join(tmp, 'real-dir'), path.join(dirLink, 'copy-sub'), { overwrite: true }),
				/Cannot copy directory/
			);

			// Move directory into nonexistent child via symlink must throw and keep source
			await assert.rejects(
				() => desktopFs.move(path.join(tmp, 'real-dir'), path.join(dirLink, 'new-sub'), { overwrite: true }),
				/Cannot move directory/
			);
			assert.equal(fs.readFileSync(path.join(tmp, 'real-dir', 'f.txt'), 'utf8'), 'important');

			// Copy onto same file with overwrite=true must not truncate
			await desktopFs.copy(realFile, realFile, { overwrite: true });
			assert.equal(fs.readFileSync(realFile, 'utf8'), 'keep-me');
		} finally {
			fs.rmSync(tmp, { recursive: true, force: true });
		}
	});

	// 4. getIncrementedFilePath, exclusive copy (COPYFILE_EXCL), and error formatting
	await test('getIncrementedFilePath, exclusive COPYFILE_EXCL, and getTransferErrorMessage work cleanly', async () => {
		const { getIncrementedFilePath, getTransferErrorMessage } = await loadTsModule('src/utils.ts', {
			obsidianMock: obsidianDesktop
		});
		const { desktopFs } = await loadTsModule('src/desktop-node.ts', {
			obsidianMock: obsidianDesktop
		});
		const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'obsidian-tools-inc-'));
		try {
			fs.writeFileSync(path.join(tmp, 'note.md'), '0');
			fs.symlinkSync('missing.md', path.join(tmp, 'note (1).md'));
			assert.equal(
				await getIncrementedFilePath(tmp, 'note.md', false),
				path.join(tmp, 'note (2).md')
			);

			const reserved = new Set(['note (2).md']);
			assert.equal(
				await getIncrementedFilePath(tmp, 'note.md', false, (n) => reserved.has(n)),
				path.join(tmp, 'note (3).md')
			);

			fs.mkdirSync(path.join(tmp, 'v1.2'));
			assert.equal(
				await getIncrementedFilePath(tmp, 'v1.2', true),
				path.join(tmp, 'v1.2 (1)')
			);

			// exclusive: true raises EEXIST instead of skipping
			const src = path.join(tmp, 'src.md');
			fs.writeFileSync(src, 'new-content');
			let copyErr = null;
			try {
				await desktopFs.copy(src, path.join(tmp, 'note.md'), { overwrite: false, exclusive: true });
			} catch (err) {
				copyErr = err;
			}
			assert.equal(copyErr?.code, 'EEXIST');
			assert.equal(fs.readFileSync(path.join(tmp, 'note.md'), 'utf8'), '0');
			assert.ok(
				getTransferErrorMessage('note.md', false, copyErr).includes(
					'destination file already exists (possibly from sync). Operation cancelled, please try again.'
				)
			);
			assert.equal(
				getTransferErrorMessage('note.md', true, new Error('disk full')),
				'Failed to move "note.md". Operation cancelled, please try again.'
			);

			// move with overwrite=false also raises code EEXIST
			await assert.rejects(
				() => desktopFs.move(src, path.join(tmp, 'note.md'), { overwrite: false }),
				(err) => err && err.code === 'EEXIST'
			);
		} finally {
			fs.rmSync(tmp, { recursive: true, force: true });
		}
	});

	// 5. import-to-vault copyDirectorySanitized & processFiles auto-increment + broken symlink safety
	await test('import-to-vault auto-increments collisions and same-folder copies without data loss', async () => {
		const { copyDirectorySanitized, entryNeedsSanitization, processFiles } = await loadTsModule(
			'src/import-to-vault/import-to-vault.ts',
			{
				obsidianMock: obsidianDesktop,
				appendSource: 'export { copyDirectorySanitized, entryNeedsSanitization, processFiles };'
			}
		);
		const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'obsidian-tools-import-'));
		try {
			// Two source siblings sanitizing to the same name: exact name wins, sanitized one increments
			const collisionSrc = path.join(tmp, 'collision');
			const collisionDest = path.join(tmp, 'collision-dest');
			fs.mkdirSync(collisionSrc);
			fs.writeFileSync(path.join(collisionSrc, 'a#.md'), 'sanitized');
			fs.writeFileSync(path.join(collisionSrc, 'a.md'), 'original');
			const collisionStats = { renamedCount: 0, incrementedCount: 0 };
			await copyDirectorySanitized(collisionSrc, collisionDest, false, collisionStats);
			assert.equal(collisionStats.renamedCount, 1);
			assert.equal(collisionStats.incrementedCount, 1);
			assert.equal(fs.readFileSync(path.join(collisionDest, 'a.md'), 'utf8'), 'original');
			assert.equal(fs.readFileSync(path.join(collisionDest, 'a (1).md'), 'utf8'), 'sanitized');

			const symSrc = path.join(tmp, 'sym-src');
			fs.mkdirSync(symSrc);
			fs.symlinkSync('missing.md', path.join(symSrc, 'broken.md'));
			assert.equal(await entryNeedsSanitization(symSrc), false);
			fs.symlinkSync('missing.md', path.join(symSrc, 'bad#.md'));
			assert.equal(await entryNeedsSanitization(symSrc), true);

			// Existing destination file when overwrite=false auto-increments instead of skipping
			const incSrc = path.join(tmp, 'inc-src');
			const incDest = path.join(tmp, 'inc-dest');
			fs.mkdirSync(incSrc);
			fs.mkdirSync(incDest);
			fs.writeFileSync(path.join(incSrc, 'note#1.md'), 'src');
			fs.writeFileSync(path.join(incDest, 'note1.md'), 'existing');
			const incStats = { renamedCount: 0, incrementedCount: 0 };
			await copyDirectorySanitized(incSrc, incDest, false, incStats);
			assert.equal(incStats.renamedCount, 1);
			assert.equal(incStats.incrementedCount, 1);
			assert.equal(fs.readFileSync(path.join(incDest, 'note1.md'), 'utf8'), 'existing');
			assert.equal(fs.readFileSync(path.join(incDest, 'note1 (1).md'), 'utf8'), 'src');

			// Copying a file into its own folder auto-increments (Windows Copy-Paste behavior)
			const sameDir = path.join(tmp, 'same');
			fs.mkdirSync(sameDir);
			const sameFile = path.join(sameDir, 'doc.md');
			fs.writeFileSync(sameFile, 'content');
			await processFiles([sameFile], sameDir, false, 0);
			assert.equal(fs.readFileSync(path.join(sameDir, 'doc.md'), 'utf8'), 'content');
			assert.equal(fs.readFileSync(path.join(sameDir, 'doc (1).md'), 'utf8'), 'content');

			// Moving a file into its own folder stays a safe no-op
			await processFiles([sameFile], sameDir, true, 0);
			assert.equal(fs.readFileSync(path.join(sameDir, 'doc.md'), 'utf8'), 'content');
			assert.equal(fs.existsSync(path.join(sameDir, 'doc (2).md')), false);

			// Moving a folder with colliding sanitized children keeps ALL files
			const moveSrc = path.join(tmp, 'move-src');
			const moveDestRoot = path.join(tmp, 'move-dest-root');
			fs.mkdirSync(moveSrc);
			fs.mkdirSync(moveDestRoot);
			fs.writeFileSync(path.join(moveSrc, 'x#.md'), 'from-hash');
			fs.writeFileSync(path.join(moveSrc, 'x^.md'), 'from-caret');
			await processFiles([moveSrc], moveDestRoot, true, 0);
			assert.equal(fs.existsSync(moveSrc), false);
			const movedFiles = fs.readdirSync(path.join(moveDestRoot, 'move-src')).sort();
			assert.deepEqual(movedFiles, ['x (1).md', 'x.md']);
		} finally {
			fs.rmSync(tmp, { recursive: true, force: true });
		}
	});

	// 6. export makeCopy auto-increment on same-folder copy & unexpected destination conflict
	await test('export makeCopy auto-increments on same-location copy and choice=0 conflicts', async () => {
		const { makeCopy } = await loadTsModule(
			'src/move-out-from-vault/copy-move-out-of-vault.ts',
			{
				obsidianMock: obsidianDesktop,
				appendSource: 'export { makeCopy };'
			}
		);
		const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'obsidian-tools-export-'));
		try {
			const srcFile = path.join(tmp, 'exp.md');
			fs.writeFileSync(srcFile, 'payload');
			const trashed = [];
			const app = {
				vault: {
					trash: async (f) => { trashed.push(f.name); }
				}
			};
			const fakeFile = { name: 'exp.md', path: 'exp.md' };

			// Copy to same directory auto-increments to exp (1).md
			const r1 = await makeCopy(app, fakeFile, 'exp.md', tmp, srcFile, srcFile, 0, false);
			assert.equal(r1.success, true);
			assert.equal(fs.readFileSync(path.join(tmp, 'exp (1).md'), 'utf8'), 'payload');

			// Export with choice=0 when destination already exists auto-increments and safely trashes source on move
			const outDir = path.join(tmp, 'out');
			fs.mkdirSync(outDir);
			fs.writeFileSync(path.join(outDir, 'exp.md'), 'existing');
			const r2 = await makeCopy(app, fakeFile, 'exp.md', outDir, srcFile, path.join(outDir, 'exp.md'), 0, true);
			assert.equal(r2.success, true);
			assert.equal(fs.readFileSync(path.join(outDir, 'exp.md'), 'utf8'), 'existing');
			assert.equal(fs.readFileSync(path.join(outDir, 'exp (1).md'), 'utf8'), 'payload');
			assert.deepEqual(trashed, ['exp.md']);
		} finally {
			fs.rmSync(tmp, { recursive: true, force: true });
		}
	});

	// 5. plugin id resolution & orphan data.json prevention
	await test('copyPluginsDirectory matches manifest.id folder and skips orphan data.json', async () => {
		const { copyPluginsDirectory } = await loadTsModule('src/migrate-profile/migrate-profile.ts', {
			obsidianMock: obsidianDesktop,
			appendSource: 'export { copyPluginsDirectory };'
		});
		const { findDevPluginOverwrites } = await loadTsModule('src/migrate-profile/plugin-selection-modal.ts', {
			obsidianMock: obsidianDesktop
		});
		const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'obsidian-tools-plugins-'));
		try {
			const srcPlugins = path.join(tmp, 'src-plugins');
			const destPlugins = path.join(tmp, 'dest-plugins');
			fs.mkdirSync(path.join(srcPlugins, 'my-plugin-src'), { recursive: true });
			fs.mkdirSync(path.join(srcPlugins, 'my-plugin-src', 'node_modules'), { recursive: true });
			fs.mkdirSync(path.join(srcPlugins, 'my-plugin-src', 'assets'), { recursive: true });
			fs.writeFileSync(
				path.join(srcPlugins, 'my-plugin-src', 'manifest.json'),
				JSON.stringify({ id: 'my-plugin', name: 'My Plugin' })
			);
			fs.writeFileSync(path.join(srcPlugins, 'my-plugin-src', 'main.js'), 'code');
			fs.writeFileSync(path.join(srcPlugins, 'my-plugin-src', 'data.json'), '{"v":2}');
			fs.writeFileSync(path.join(srcPlugins, 'my-plugin-src', 'assets', 'data.json'), '{"asset":true}');

			fs.mkdirSync(path.join(srcPlugins, 'orphan-plugin'), { recursive: true });
			fs.writeFileSync(
				path.join(srcPlugins, 'orphan-plugin', 'manifest.json'),
				JSON.stringify({ id: 'orphan-plugin', name: 'Orphan' })
			);
			fs.writeFileSync(path.join(srcPlugins, 'orphan-plugin', 'data.json'), '{}');

			// Destination stores 'my-plugin' under a DIFFERENT folder name ('custom-dest-dir')
			fs.mkdirSync(path.join(destPlugins, 'custom-dest-dir', 'node_modules'), { recursive: true });
			fs.writeFileSync(
				path.join(destPlugins, 'custom-dest-dir', 'manifest.json'),
				JSON.stringify({ id: 'my-plugin', name: 'My Plugin' })
			);

			const overwrites = await findDevPluginOverwrites(srcPlugins, destPlugins, {
				codePluginIds: ['my-plugin'],
				dataPluginIds: []
			});
			assert.equal(overwrites.length, 1);
			assert.equal(overwrites[0].id, 'my-plugin');

			await copyPluginsDirectory(srcPlugins, destPlugins, {
				codePluginIds: ['my-plugin'],
				dataPluginIds: ['my-plugin', 'orphan-plugin']
			});

			// Must update custom-dest-dir, NOT create my-plugin-src duplicate
			assert.equal(fs.existsSync(path.join(destPlugins, 'my-plugin-src')), false);
			assert.equal(fs.readFileSync(path.join(destPlugins, 'custom-dest-dir', 'main.js'), 'utf8'), 'code');
			assert.equal(fs.readFileSync(path.join(destPlugins, 'custom-dest-dir', 'data.json'), 'utf8'), '{"v":2}');
			assert.equal(
				fs.readFileSync(path.join(destPlugins, 'custom-dest-dir', 'assets', 'data.json'), 'utf8'),
				'{"asset":true}'
			);
			assert.equal(fs.existsSync(path.join(destPlugins, 'custom-dest-dir', 'node_modules', 'dummy')), false);
			// Must NOT create orphan-plugin folder when only data.json is checked
			assert.equal(fs.existsSync(path.join(destPlugins, 'orphan-plugin')), false);
		} finally {
			fs.rmSync(tmp, { recursive: true, force: true });
		}
	});

	// 6. getExternalConfigDir validation & skipPicker
	await test('getExternalConfigDir supports skipPicker and rejects non-config folders', async () => {
		const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'obsidian-tools-cfg-'));
		try {
			const vaultDir = path.join(tmp, 'Vault');
			const obsDir = path.join(vaultDir, '.obsidian');
			const notesDir = path.join(vaultDir, 'Notes');
			fs.mkdirSync(obsDir, { recursive: true });
			fs.mkdirSync(notesDir, { recursive: true });

			const obsidianMock = makeObsidianMock(false);
			const { getExternalConfigDir } = await loadTsModule('src/migrate-profile/migrate-profile.ts', {
				obsidianMock,
				appendSource: 'export { getExternalConfigDir };'
			});

			// skipPicker skips dialog when .obsidian exists
			const skipped = await getExternalConfigDir(vaultDir, '.obsidian', false, true);
			assert.equal(skipped, obsDir);

			// Non-config folder rejected when picked via dialog
			const absMig = path.join(rootDir, 'src/migrate-profile/migrate-profile.ts');
			const patchedSrc = fs
				.readFileSync(absMig, 'utf8')
				.replace("import { isPathInside, normalizeVaultPath, picker } from '../utils.ts';", "import { isPathInside, normalizeVaultPath } from '../utils.ts';\nconst picker = async () => globalThis.__testPickedPath;")
				+ '\nexport { getExternalConfigDir };';
			const built = await esbuild.build({
				stdin: {
					contents: patchedSrc,
					resolveDir: path.dirname(absMig),
					sourcefile: absMig,
					loader: 'ts'
				},
				bundle: true,
				format: 'cjs',
				platform: 'node',
				write: false,
				external: ['obsidian', 'electron', '@electron/remote']
			});
			const mod = { exports: {} };
			new Function('require', 'module', 'exports', built.outputFiles[0].text)(
				(id) => (id === 'obsidian' ? obsidianMock : require(id)),
				mod,
				mod.exports
			);
			globalThis.__testPickedPath = notesDir;
			const rejected = await mod.exports.getExternalConfigDir(vaultDir, '.obsidian', false, false);
			assert.equal(rejected, null);
			delete globalThis.__testPickedPath;
		} finally {
			fs.rmSync(tmp, { recursive: true, force: true });
		}
	});

	// 7. Mobile VM smoke test against compiled main.js
	await test('compiled main.js loads on mobile without touching Node or Electron APIs', async () => {
		const mainJsPath = path.join(rootDir, 'main.js');
		assert.ok(fs.existsSync(mainJsPath), 'main.js must be built before running plugin.test.mjs');
		const bundle = fs.readFileSync(mainJsPath, 'utf8');
		assert.equal(bundle.includes('fs-extra'), false, 'bundle must not reference fs-extra');
		assert.equal(bundle.includes('graceful-fs'), false, 'bundle must not reference graceful-fs');

		const forbidden = new Set(['fs', 'path', 'os', 'electron', '@electron/remote']);
		const mobileObsidian = makeObsidianMock(true);
		const sandbox = {
			module: { exports: {} },
			exports: {},
			require: (id) => {
				if (id === 'obsidian') return mobileObsidian;
				if (forbidden.has(id)) {
					throw new Error(`Mobile VM must not require "${id}"`);
				}
				return require(id);
			},
			console,
			setTimeout,
			clearTimeout,
			window: {},
			document: {},
			navigator: {}
		};
		sandbox.exports = sandbox.module.exports;
		vm.runInNewContext(bundle, sandbox);
		const PluginClass = sandbox.module.exports.default ?? sandbox.module.exports;
		const app = {
			vault: {
				configDir: '.obsidian',
				adapter: new mobileObsidian.FileSystemAdapter('/mobile')
			},
			workspace: {
				on() { return {}; },
				offref() {},
				onLayoutReady(cb) { cb(); }
			},
			commands: { removeCommand() {}, executeCommandById() {} },
			metadataCache: { resolvedLinks: {} }
		};
		const plugin = new PluginClass(app, { id: 'obsidian-my-tools', version: '1.8.1' });
		await plugin.onload();
		assert.equal(plugin.commands.length, 4);
		const defs = plugin.settingTab.getSettingDefinitions();
		assert.equal(defs.length, 1);
		assert.equal(defs[0].items.length, 4);
		plugin.settingTab.display();
	});

	console.log(`\nAll ${passed} test(s) passed.`);
}

runTests().catch((err) => {
	console.error(err);
	process.exit(1);
});
