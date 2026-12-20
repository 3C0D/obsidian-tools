import { App, Editor, Notice } from 'obsidian';

/**
 * Strips basic Markdown formatting from text using regex patterns
 * Removes: headings (#), bold (**), italic (*), code (`), links, images, etc.
 */
const SUPERSCRIPT_DIGITS: Record<string, string> = {
	'0': '⁰',
	'1': '¹',
	'2': '²',
	'3': '³',
	'4': '⁴',
	'5': '⁵',
	'6': '⁶',
	'7': '⁷',
	'8': '⁸',
	'9': '⁹'
};

/**
 * Converts numeric footnote labels to Unicode superscripts (`1` → `¹`) and wraps named labels in parentheses.
 */
function formatFootnoteLabel(label: string): string {
	if (/^\d+$/.test(label)) {
		return label
			.split('')
			.map((digit) => SUPERSCRIPT_DIGITS[digit] ?? digit)
			.join('');
	}
	return `(${label})`;
}

/**
 * Strips Markdown and Obsidian-specific syntax to produce plain text (safe on both desktop and mobile).
 * Rule order is significant: embeds run before wiki-links, comments run after wiki-links, and fenced code blocks run before inline backticks.
 */
export function stripBasicMarkdown(text: string): string {
	let s = text.replace(/\r\n?/g, '\n');

	// Protect fenced code blocks (``` to `````) before any Obsidian or Markdown rule runs.
	// Languages like c++, c#, objective-c are preserved as "code (<lang>)".
	const codeBlocks: string[] = [];
	s = s.replace(
		/(`{3,5})([^\n]*)\n([\s\S]*?)\1/g,
		(_match, _fence: string, lang: string, body: string) => {
			const trimmedLang = lang.trim();
			codeBlocks.push(trimmedLang ? `code (${trimmedLang})\n${body}` : body);
			return `\u0000CODE${codeBlocks.length - 1}\u0000`;
		}
	);

	// Protect inline code spans (single backticks, including multi-line spans)
	// while stripping the surrounding backticks so inner characters (=, _, *, [^...], %%) stay untouched.
	const inlineCodeSpans: string[] = [];
	s = s.replace(/`([^`]+)`/g, (_match, body: string) => {
		inlineCodeSpans.push(body);
		return `\u0000INLINE${inlineCodeSpans.length - 1}\u0000`;
	});

	// ═══════════════════════════════════════════════════════════
	// OBSIDIAN-SPECIFIC STRIPPING (must come first)
	// ═══════════════════════════════════════════════════════════

	// Transform callouts: > [!NOTE] Title → (NOTE) Title, > [!NOTE] → (NOTE)
	s = s.replace(
		/^>[ \t]*\[!([\w-]+)\][+-]?[ \t]*(.*)$/gm,
		(_match, tag: string, title: string) => {
			const trimmedTitle = title.trim();
			return trimmedTitle ? `(${tag}) ${trimmedTitle}` : `(${tag})`;
		}
	);

	// Strip embeds ![[...]] FIRST (before internal links)
	// ![[Note]] or ![[Note|Alias]] → empty string
	s = s.replace(/!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, '');

	// Strip internal wiki links [[...]]
	// [[Link]] → Link, [[Link|Alias]] → Alias
	s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (match, target, alias) => {
		return alias || target;
	});

	// Convert Obsidian comments %%...%% → [[...]] (after wiki-link stripping)
	s = s.replace(/%%([\s\S]*?)%%/g, '[[$1]]');

	// Convert footnotes: [^1] → ¹, [^1]: text → ¹: text, named [^note] → (note)
	s = s.replace(/\[\^([^\]\s]+)\]/g, (_match, label: string) =>
		formatFootnoteLabel(label)
	);

	// Strip block IDs ^abcdef (end-of-line only, safer)
	s = s.replace(/\s+\^[A-Za-z0-9-]+\s*$/gm, '');

	// ═══════════════════════════════════════════════════════════
	// STANDARD MARKDOWN STRIPPING
	// ═══════════════════════════════════════════════════════════

	// 1) Strip heading hashes
	s = s.replace(/^#{1,6}\s+/gm, '');

	// 2) Unwrap bold, underline, strikethrough & highlights (including Obsidian 1.14 colored highlights)
	s = s.replace(/\*\*(.+?)\*\*/g, '$1');
	s = s.replace(/__(.+?)__/g, '$1');
	s = s.replace(/~~(.+?)~~/g, '$1');
	s = s.replace(/==(?:(?:🔴|🟠|🟡|🟢|🔵|🟣)\s*)?(.+?)==/g, '$1');

	// 3) Unwrap italic
	s = s.replace(/\*(.+?)\*/g, '$1');
	s = s.replace(/_(.+?)_/g, '$1');

	// 4) Strip blockquotes (> text)
	s = s.replace(/^>\s+/gm, '');

	// 5) Strip horizontal rules (---, ***, ___)
	s = s.replace(/^[\-\*_]{3,}\s*$/gm, '');

	// 6) Strip table separators (|---|---|)
	s = s.replace(/^\|?[\s\-:|]+\|?\s*$/gm, '');

	// 7) Strip table pipes at start/end of lines
	s = s.replace(/^\|\s*/gm, '');
	s = s.replace(/\s*\|$/gm, '');

	// 8) Strip remaining table pipes (between cells)
	s = s.replace(/\s*\|\s*/g, ' ');

	// 9) Images: ![alt](url) → alt
	s = s.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1');

	// 10) Links: [text](url) → text
	s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

	// 11) Collapse multiple blank lines
	s = s.replace(/\n{3,}/g, '\n\n');

	// Restore protected inline code spans and fenced code blocks verbatim
	s = s.replace(
		/\u0000INLINE(\d+)\u0000/g,
		(_match, i: string) => inlineCodeSpans[Number(i)]
	);
	s = s.replace(
		/\u0000CODE(\d+)\u0000/g,
		(_match, i: string) => codeBlocks[Number(i)]
	);

	return s.trim();
}

/**
 * Copies selected text (or the entire note when nothing is selected) without Markdown formatting to clipboard
 */
export function copyWithoutMarkdown(app: App, editor: Editor): void {
	const selection = editor.getSelection();
	const sourceText = selection || editor.getValue();

	if (!sourceText) {
		new Notice('Note is empty');
		return;
	}

	const plainText = stripBasicMarkdown(sourceText);
	const noticeMessage = selection
		? 'Copied selection as plain text'
		: 'Copied entire note as plain text';

	// Copy to clipboard
	navigator.clipboard
		.writeText(plainText)
		.then(() => {
			new Notice(noticeMessage);
		})
		.catch((err) => {
			new Notice('Failed to copy to clipboard');
			console.error('Copy failed:', err);
		});
}
