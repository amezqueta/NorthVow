import MarkdownIt from 'markdown-it';
import { pageOf, pointTo, splitFront } from './doc.ts';
import { resolveRefs, shownValue } from './refs.ts';
import type { Variable } from './types.ts';

/** html:false: embedded HTML is shown as text, so a document cannot run code. */
const md = new MarkdownIt({ html: false, linkify: true });

// A project image opens in a panel beside.
const image = md.renderer.rules.image!;
md.renderer.rules.image = (tokens, i, ...rest) => {
	const html = String(image(tokens, i, ...rest));
	const page = tokens[i].meta?.page as string | undefined;
	return page ? `<a href="${md.utils.escapeHtml(page)}" data-beside title="See it beside">${html}</a>` : html;
};

// --- Tags: they say what a block is to whoever builds, and are not read as text ---

const TAG = /^<!--[ \t]*(\/?)(prompt|default)[ \t]*-->/;
md.block.ruler.before('fence', 'tag', (state, line, _end, silent) => {
	const text = state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]).trimEnd();
	const m = TAG.exec(text);
	if (!m || !(state.env as Env).tags || m[0].length !== text.length || state.sCount[line] - state.blkIndent >= 4) return false;
	if (silent) return true;
	state.push('tag', '', 0).info = m[1] + m[2];
	state.line = line + 1;
	return true;
}, { alt: ['paragraph', 'blockquote', 'list'] });
md.inline.ruler.before('html_inline', 'tag', (state, silent) => {
	const m = state.src[state.pos] === '<' ? TAG.exec(state.src.slice(state.pos, state.pos + 40)) : null;
	if (!m || !(state.env as Env).tags) return false;
	if (!silent) state.push('tag', '', 0).info = m[1] + m[2];
	state.pos += m[0].length;
	return true;
});
// Only a prompt that is closed is folded. meta is set in renderMarkdown.
md.renderer.rules.tag = (tokens, i) => String(tokens[i].meta?.html ?? '');
const FOLD = {
	open: '<div class="fold"><p class="fold-head"><span>Prompt</span><button type="button" aria-expanded="false">Show it whole</button></p><div class="fold-body">\n',
	close: '</div></div>\n'
};

// --- Variables: where they are cited, their value leads to them ---

interface Env {
	[key: PropertyKey]: unknown;
	variables?: Map<string, Variable>;
	/** In the chat the tags are seen: they are what is being talked about. */
	tags?: boolean;
}
const citedIn = (env: unknown, key: string) => (env as Env).variables?.get(key);

function citation(v: Variable, linked: boolean): string {
	const text = md.utils.escapeHtml(shownValue(v) ?? v.key);
	const title = md.utils.escapeHtml(`Variable ${v.key}${v.description ? `: ${v.description}` : ''}${shownValue(v) === null ? ' (no value yet)' : ''}`);
	return linked
		? `<a class="var" href="${md.utils.escapeHtml(pointTo('variables.json', v.key))}" data-beside title="${title}">${text}</a>`
		: `<span class="var" title="${title}">${text}</span>`;
}
md.inline.ruler.before('link', 'variable', (state, silent) => {
	const m = state.src.startsWith('{{', state.pos) ? /^\{\{([^}\n]+)\}\}/.exec(state.src.slice(state.pos)) : null;
	const variable = m && citedIn(state.env, m[1]);
	if (!m || !variable) return false;
	if (!silent) {
		const token = state.push('variable', '', 0);
		token.meta = { variable };
		// For the alternative text of an image.
		token.content = shownValue(variable) ?? variable.key;
	}
	state.pos += m[0].length;
	return true;
});
md.renderer.rules.variable = (tokens, i) => citation(tokens[i].meta!.variable as Variable, !tokens[i].meta!.inLink);
for (const rule of ['code_inline', 'fence', 'code_block'] as const) {
	const plain = md.renderer.rules[rule]!;
	md.renderer.rules[rule] = (tokens, i, options, env, self) =>
		// The key is also escaped in the HTML that has just been made.
		String(plain(tokens, i, options, env, self)).replace(/\{\{([^}\n]+)\}\}/g, (ref, key) => {
			const variable = citedIn(env, md.utils.unescapeAll(key));
			return variable ? citation(variable, !tokens[i].meta?.inLink) : ref;
		});
}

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

/** Tags of a document without their pair. */
export const unclosedTags = (text: string) => ['prompt', 'default'].filter((tag) => {
	let open = false;
	for (const m of withoutCode(text).matchAll(new RegExp(`<!--[ \\t]*(/?)${tag}[ \\t]*-->`, 'g'))) {
		if (!!m[1] !== open) return true;
		open = !open;
	}
	return open;
});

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

/** A page with several documents: its anchors must not clash, and a link to one of them stays on the page. */
export interface Together {
	/** Anchor of a document or of one of its headings. */
	id: (path: string, heading?: string) => string;
	has: (path: string) => boolean;
	/** The text comes with its {{key}}: each one is told apart from the rest and leads to its variable. */
	variables?: Variable[];
	/** Prompts are folded. */
	fold?: boolean;
}

const decoded = (s: string) => {
	try {
		return decodeURIComponent(s);
	} catch {
		return s;
	}
};

/** Markdown to safe HTML; relative links and images point to the app. */
export function renderMarkdown(text: string, docPath?: string, together?: Together): string {
	const variables = together?.variables ?? [];
	const env: Env = { tags: !!docPath, variables: new Map(variables.map((v) => [v.key, v])) };
	// Inside an address or the text of an image there is nothing to tell apart.
	if (variables.length) text = text.replace(/!\[[^\]\n]*\]|\]\([^)\n]*\)/g, (target) => resolveRefs(target, variables));
	// The metadata is for the map and the indexes: it is not shown as text.
	const tokens = md.parse(docPath ? splitFront(text.replace(/\r\n?/g, '\n')).body : text, env);
	const seen = new Map<string, number>();
	if (together?.fold) {
		for (const [i, open] of tokens.entries()) {
			if (open.type !== 'tag' || open.info !== 'prompt') continue;
			const close = tokens.find((t, n) => n > i && t.type === 'tag' && t.level === open.level && /prompt$/.test(t.info));
			if (close?.info !== '/prompt') continue;
			open.meta = { html: FOLD.open };
			close.meta = { html: FOLD.close };
		}
	}
	for (const [i, block] of tokens.entries()) {
		// Only documents carry anchors: in the chat they would repeat ids on the page.
		if (docPath && block.type === 'heading_open') {
			const id = slug(resolveRefs(tokens[i + 1].content, variables));
			const n = seen.get(id) ?? 0;
			seen.set(id, n + 1);
			const anchor = n ? `${id}-${n}` : id;
			block.attrSet('id', together ? together.id(docPath, anchor) : anchor);
		}
		let inLink = 0;
		for (const t of block.children ?? []) {
			inLink += t.type === 'link_open' ? 1 : t.type === 'link_close' ? -1 : 0;
			// A link cannot go inside another.
			if (inLink && (t.type === 'variable' || t.type === 'code_inline')) t.meta = { ...t.meta, inLink: true };
			const attr = t.type === 'link_open' ? 'href' : t.type === 'image' ? 'src' : null;
			if (!attr) continue;
			const target = String(t.attrGet(attr) ?? '');
			let path: string | null = null;
			try {
				path = resolveLink(docPath ?? 'project.md', target);
			} catch {
				// Badly encoded link: left as is.
			}
			const hash = /#.*/.exec(target)?.[0] ?? '';
			const inside = attr === 'href' && docPath && together ? (target.startsWith('#') ? docPath : path) : null;
			if (inside && together!.has(inside)) {
				t.attrSet('href', `#${encodeURIComponent(together!.id(inside, decoded(hash.slice(1))))}`);
				t.attrSet('data-doc', inside);
			} else if (path) {
				t.attrSet(attr, attr === 'src' ? `/api/raw?path=${encodeURIComponent(path)}` : pageOf(path) + hash);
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