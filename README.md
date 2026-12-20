**# obsidian-tools**

## 🚀 Import/Export Vault Profile

A comprehensive system for transferring vault configurations between different Obsidian installations with intelligent conflict detection and safety features.

### ✨ Key Features

**📦 Selective Import/Export**
- Choose exactly what to transfer: themes, snippets, plugins, preferences, hotkeys, workspace layouts, and more
- Smart defaults with the ability to customize every aspect of the transfer
- Existing files and folders are updated intelligently (sync-like behavior)

**🛡️ Smart Plugin Conflict Detection**
- **Version Conflict Detection**: Automatically identifies when source plugins have lower versions than destination
- **Development Plugin Support**: Detects dev plugins (with node_modules) and handles them appropriately
- **Contextual Warnings**: Shows specific warnings based on the type of conflict and operation direction
- **Auto-deselection**: Conflicted plugins are automatically deselected for safety, with clear explanations

**🎯 Intelligent User Interface**
- **Visual Indicators**: Color-coded warnings (orange for version conflicts, red for critical issues)
- **Detailed Information**: Shows plugin versions, types (dev/normal), and potential conflicts
- **Global Overview**: Conflict counter shows total number of problematic plugins at a glance
- **Conditional Language**: Uses "may" instead of "will" for accurate conditional warnings

### 🔧 How It Works

**Import Process**: Source Vault → Current Vault
- Select a source vault from detected Obsidian installations or browse manually
- Review detected configurations with explicit no-undo overwrite warnings
- Choose plugin **code** and **`data.json`** files independently per plugin (with QPS-style toolbar toggles)
- Explicit confirmation dialog before overwriting any development plugin (`node_modules`)

**Export Process**: Current Vault → Destination Vault
- Select destination vault from available installations
- Analyze potential conflicts at destination
- Choose plugin **code** and **`data.json`** files independently with safety checks
- Preserve development work with dev plugin detection and explicit overwrite confirmation

### 🛠️ Advanced Plugin Management

**Development Plugin Detection**
- Automatically detects development plugins by checking for `node_modules` folders
- Provides specific warnings when dev plugins might be overwritten
- Excludes `node_modules` from transfers for faster operations[^1]
- Protects against accidental loss of development work

**Conflict Scenarios Handled**
- **Lower Version Warning**: When importing/exporting older plugin versions
- **Dev → Normal**: When development plugins would overwrite normal installations
- **Normal → Dev**: When normal plugins would overwrite development versions
- **Dev → Dev**: When development plugins would overwrite other development versions

### 💡 Usage Tips

- **For Developers**: Development plugins are clearly marked and protected from accidental overwrites
- **For Users**: Version conflicts are highlighted to prevent downgrading plugins
- **For Teams**: Safe sharing of vault configurations with conflict prevention
- **For Backup**: Reliable vault profile backup and restoration system

### 📋 Example Interface

**Plugin Selection Modal**
```
Export Plugin Selection

⚠️ Warning: 3 plugins may cause conflicts and have been deselected.
Dev plugins: plugins in development.

Select which plugins you want to export.

❌ Comments • Lower version • Dev plugin
   Version: 1.0.3 vs 1.0.4 (destination) • ⚠️ May overwrite development plugin at destination

✅ Dataview
   Version: 0.5.68

❌ Custom Plugin • Dev plugin
   Version: 2.1.0 vs 2.0.0 (destination) • ⚠️ May overwrite normal plugin with development plugin
```

**Key Interface Elements**
- 🔴 **Red warnings**: Critical conflicts requiring attention
- 🟠 **Orange indicators**: Version conflicts (lower version warnings)
- ❌ **Auto-deselected**: Conflicted plugins are unchecked by default
- ✅ **Safe selections**: Non-conflicted plugins ready for transfer
- 📊 **Version comparison**: Clear source vs destination version display
- 🏷️ **Plugin types**: "Dev plugin" labels for development installations

## Transfer out of Vault[^2][^3]:
- Single context menu entry (`Transfer out of Vault`) for files, folders, or multi-selections.
- Send to an external OS folder or directly to another registered Obsidian vault (root or subfolder).
- Toggle **Copy / Move** directly in the confirmation modal, optionally include resolved links (`md`, `jpg`, ...), and choose **Overwrite** or **Increment** on name conflicts.
- Remembered toggle to open the destination folder in your OS file manager after export.

## Import to Vault / folder:
- Single command (`Import to Vault`) and single folder context menu entry (`Import to folder`).
- Pick files or folders from your computer or from another registered Obsidian vault.
- Toggle **Copy / Move** directly in the confirmation modal, choose **Overwrite** or **Increment** on name conflicts, and automatically strips invalid Obsidian characters (`#`, `^`, `[`, `]`, `|`) from imported names.

## Delete folders by name:
- Delete all folders with the same name across your vault
- Select any folder from the suggester - the operation will target all folders with that same name
- Shows both path and folder name in the suggester for clarity
- Includes detailed confirmation dialog explaining exactly what will be deleted
- All matching folders are moved to trash, regardless of their location in the vault

## Search folders:
- Find all folders with the same name across your vault
- Shows folder content information (empty or number of files/subfolders)
- Click or press Enter on a folder to reveal the File Explorer pane and highlight it

## Delete empty folders:
- Recursively find and delete all empty folders in your vault or within a specific folder
- Use the command palette to clean empty folders from the entire vault
- Use the folder context menu to clean empty folders within a specific directory
- Shows a confirmation dialog with checkboxes for each empty folder found
- All selected empty folders are moved to trash

## Copy text without markdown:
- Copy selected text (or the entire note when nothing is selected) without any Markdown formatting
- Removes Markdown syntax: headings (#), bold (**), italic (*), strikethrough (~~), highlights (== and colored highlights), inline code (`) including multi-line spans, links, images, and tables
- Handles Obsidian-specific syntax: callouts (`> [!NOTE] Title` → `(NOTE) Title`), wiki links ([[...]]), embeds (![[...]]), comments (`%%...%%` → `[[...]]`), footnotes (`[^1]` → `¹`), and block IDs (^abc)
- Supports code blocks with 3-5 backticks and labels them `code (<lang>)` when a language is specified
- Especially useful for pasting into chat applications like Claude, avoiding extension conflicts that can cause freezing
- **Recommended hotkey**: Ctrl+Shift+C (or Cmd+Shift+C on Mac)
- Access via command palette: "Copy text without markdown"

## Additional features
- Each part of the plugin can be disabled in settings (with dual support for Obsidian 1.13+ searchable declarative settings and legacy `display()` on older versions).
- Includes a setting to toggle opening the destination folder automatically after export (desktop only).
- **Mobile & Desktop support (`isDesktopOnly: false`)**: `Copy text without markdown`, `Delete empty folders`, `Delete folders by name`, and `Search folders` work on both mobile and desktop. Disk and cross-vault tools (`Import to Vault`, `Transfer out of Vault`, `Import/Export vault profile`) load Node.js/Electron APIs lazily on desktop only and are hidden on mobile.

[^1]: For developpers, copying plugins won't copy node-modules folders, so cloned repo will be copied super fast.
[^2]: You can select several files holding alt.
[^3]: The destination folder is opened at the end to check results...


## Development (Add this to your README)

Automate the development and publication processes on github, including releases. You are supposed to git clone your plugin out of the vault and set the right path in the .env file (1 for your trying vault, 1 for the real vault).

If you want more options like sass, check out other branches

### Environment Setup

- **Development in the plugins folder of your vault:**
  - Set the `REAL` variable to `-1` in the `.env` file. Or delete the file. Run the usual npm commands.

- **Development outside the vault:**
  - If your plugin's source code is outside the vault, the necessary files will be automatically copied to the targeted vault. Set the paths in the .env file. Use TestVault for the development vault and RealVault to simulate production.

- **other steps:**
  - You can then do `npm run version` to update the version and do the push of the changed files (package, manifest, version). Prompts will guide you.

  - You can then do `npm run release` to create the release. Few seconds later you can see the created release in the GitHub releases.

### Available Commands

*I recommend a `npm run start` then `npm run bacp` then `npm run version` then `npm run release`. Super fast and easy.*

- **`npm run dev` and `npm start`**: For development.
  `npm start` opens Visual Studio Code, runs `npm install`, and then `npm run dev`

- **`npm run build`**: Builds the project in the folder containing the source code.

- **`npm run real`**: Equivalent to a traditional installation of the plugin in your REAL vault.

- **`npm run bacp`** & **`npm run acp`**: `b` stands for build, and `acp` stands for add, commit, push. You will be prompted for the commit message.

- **`npm run version`**: Asks for the type of version update, modifies the relevant files, and then performs an add, commit, push.

- **`npm run release`**: Asks for the release title, creates the release. This command works with the configurations in the `.github` folder. The release title can be multiline by using `\n`.