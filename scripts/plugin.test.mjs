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
		const { deepMergeJson } = await loadTsModule('src/migratetProfile.ts', {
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

	// 4. import-to-vault copyDirectorySanitized collision & broken symlink safety
	await test('copyDirectorySanitized rejects post-sanitization collisions and skips broken symlinks safely', async () => {
		const { copyDirectorySanitized, entryNeedsSanitization } = await loadTsModule(
			'src/import-to-vault/import-to-vault.ts',
			{
				obsidianMock: obsidianDesktop,
				appendSource: 'export { copyDirectorySanitized, entryNeedsSanitization };'
			}
		);
		const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'obsidian-tools-import-'));
		try {
			const collisionSrc = path.join(tmp, 'collision');
			const collisionDest = path.join(tmp, 'collision-dest');
			fs.mkdirSync(collisionSrc);
			fs.writeFileSync(path.join(collisionSrc, 'a#.md'), 'one');
			fs.writeFileSync(path.join(collisionSrc, 'a.md'), 'two');
			await assert.rejects(
				() =>
					copyDirectorySanitized(collisionSrc, collisionDest, false, {
						renamedCount: 0,
						skippedCount: 0
					}),
				/Name collision after sanitizing/
			);

			const symSrc = path.join(tmp, 'sym-src');
			fs.mkdirSync(symSrc);
			fs.symlinkSync('missing.md', path.join(symSrc, 'broken.md'));
			assert.equal(await entryNeedsSanitization(symSrc), false);
			fs.symlinkSync('missing.md', path.join(symSrc, 'bad#.md'));
			assert.equal(await entryNeedsSanitization(symSrc), true);

			// Existing destination file when overwrite=false records skippedCount
			const skipSrc = path.join(tmp, 'skip-src');
			const skipDest = path.join(tmp, 'skip-dest');
			fs.mkdirSync(skipSrc);
			fs.mkdirSync(skipDest);
			fs.writeFileSync(path.join(skipSrc, 'note#1.md'), 'src');
			fs.writeFileSync(path.join(skipDest, 'note1.md'), 'existing');
			const stats = { renamedCount: 0, skippedCount: 0 };
			await copyDirectorySanitized(skipSrc, skipDest, false, stats);
			assert.equal(stats.skippedCount, 1);
			assert.equal(fs.readFileSync(path.join(skipDest, 'note1.md'), 'utf8'), 'existing');
		} finally {
			fs.rmSync(tmp, { recursive: true, force: true });
		}
	});

	// 5. plugin id resolution & orphan data.json prevention
	await test('copyPluginsDirectory matches manifest.id folder and skips orphan data.json', async () => {
		const { copyPluginsDirectory } = await loadTsModule('src/migratetProfile.ts', {
			obsidianMock: obsidianDesktop,
			appendSource: 'export { copyPluginsDirectory };'
		});
		const { findDevPluginOverwrites } = await loadTsModule('src/plugin-selection-modal.ts', {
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
			const { getExternalConfigDir } = await loadTsModule('src/migratetProfile.ts', {
				obsidianMock,
				appendSource: 'export { getExternalConfigDir };'
			});

			// skipPicker skips dialog when .obsidian exists
			const skipped = await getExternalConfigDir(vaultDir, '.obsidian', false, true);
			assert.equal(skipped, obsDir);

			// Non-config folder rejected when picked via dialog
			const absMig = path.join(rootDir, 'src/migratetProfile.ts');
			const patchedSrc = fs
				.readFileSync(absMig, 'utf8')
				.replace("import { isPathInside, normalizeVaultPath, picker } from './utils.ts';", "import { isPathInside, normalizeVaultPath } from './utils.ts';\nconst picker = async () => globalThis.__testPickedPath;")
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
