import MarkdownIt from 'markdown-it';
import { pageOf, splitFront } from './doc.ts';

/** html:false: embedded HTML is shown as text, so a document cannot run code. */
const md = new MarkdownIt({ html: false, linkify: true });

// A project image opens in a panel beside.
const image = md.renderer.rules.image!;
md.renderer.rules.image = (tokens, i, ...rest) => {
	const html = String(image(tokens, i, ...rest));
	const page = tokens[i].meta?.page as string | undefined;
	return page ? `<a href="${md.utils.escapeHtml(page)}" data-beside title="See it beside">${html}</a>` : html;
};

/** Resolves a relative link from the folder of a document. null if it is external or leaves _projectbook. */
export function resolveLink(fromDoc: string, href: string): string | null {
	if (/^[a-z][a-z0-9+.-]*:|^\/|^#/i.test(href)) return null;
	const parts = fromDoc.split('/').slice(0, -1);
	for (const seg of decodeURIComponent(href.split('#')[0]).split('/')) {
		if (seg === '' || seg === '.') continue;
		if (seg === '..') {
			if (!parts.length) return null;
			parts.pop();
		} else parts.push(seg);
	}
	return parts.join('/');
}

/** A link from one document to another file, relative to the folder of the first. */
export function relativeLink(from: string, to: string): string {
	const [a, b] = [from.split('/').slice(0, -1), to.split('/')];
	let same = 0;
	while (same < a.length && same < b.length && a[same] === b[same]) same++;
	return encodeURI([...a.slice(same).map(() => '..'), ...b.slice(same)].join('/'));
}

export const withoutCode = (text: string) =>
	text.replace(/^\s*(`{3,}|~{3,})[\s\S]*?^\s*\1.*$/gm, '').replace(/`[^`\n]*`/g, '');

/** Links from a document to other _projectbook files, not counting code. */
export function linksIn(from: string, text: string): string[] {
	return [...withoutCode(text).matchAll(/\]\(<?([^)\s>]+)>?[^)]*\)/g)].flatMap((m) => {
		try {
			return resolveLink(from, m[1]) || [];
		} catch {
			return [];
		}
	});
}

/** What the model writes, without external images: one of its URLs could take data out of the project. */
export const renderAnswer = (text: string) => renderMarkdown(text).replace(/<img src="(?!\/api\/raw)[^>]*>/g, '<em>[external image]</em>');

/** Same format as GitHub: «Images and variables» → «images-and-variables». */
function slug(text: string): string {
	return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
}

/** Markdown to safe HTML; relative links and images point to the app. */
export function renderMarkdown(text: string, docPath?: string): string {
	const env = {};
	// The metadata is for the map and the indexes: it is not shown as text.
	const tokens = md.parse(docPath ? splitFront(text.replace(/\r\n?/g, '\n')).body : text, env);
	const seen = new Map<string, number>();
	for (const [i, block] of tokens.entries()) {
		// Only documents carry anchors: in the chat they would repeat ids on the page.
		if (docPath && block.type === 'heading_open') {
			const id = slug(tokens[i + 1].content);
			const n = seen.get(id) ?? 0;
			seen.set(id, n + 1);
			block.attrSet('id', n ? `${id}-${n}` : id);
		}
		let inLink = 0;
		for (const t of block.children ?? []) {
			inLink += t.type === 'link_open' ? 1 : t.type === 'link_close' ? -1 : 0;
			const attr = t.type === 'link_open' ? 'href' : t.type === 'image' ? 'src' : null;
			if (!attr) continue;
			const target = String(t.attrGet(attr) ?? '');
			let path: string | null = null;
			try {
				path = resolveLink(docPath ?? 'project.md', target);
			} catch {
				// Badly encoded link: left as is.
			}
			if (path) {
				t.attrSet(attr, attr === 'src' ? `/api/raw?path=${encodeURIComponent(path)}` : pageOf(path) + (/#.*/.exec(target)?.[0] ?? ''));
				if (attr === 'src' && !inLink) t.meta = { page: pageOf(path) };
			} else if (attr === 'href' && /^https?:/i.test(target)) {
				t.attrSet('target', '_blank');
				t.attrSet('rel', 'noreferrer');
			}
		}
	}
	return md.renderer.render(tokens, md.options, env);
}

/** One-line text without Markdown marks, for cards and lists. */
export function plainText(text: string): string {
	return (md.parseInline(text, {})[0]?.children ?? [])
		.map((t) => (/^(text|code_inline|text_special)$/.test(t.type) ? t.content : /break$/.test(t.type) ? ' ' : ''))
		.join('').replace(/\s+/g, ' ').trim();
}