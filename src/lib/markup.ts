/** Where each element of a design is in its text, to go from the code to what is seen and back. */
export interface Span {
	/** Way from the body: the place of each element among its brothers. */
	way: number[];
	start: number;
	end: number;
}

export const VOID = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/;
/** What they hold is not markup. */
export const RAW = /^(?:style|script|title|textarea)$/;
export const TAG = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/gi;

/** Every element inside the body, in the order it is written. A drawing counts as one piece. */
export function spansOf(html: string): Span[] {
	const spans: Span[] = [];
	const open: { name: string; span: Span | null; kids: number }[] = [];
	TAG.lastIndex = Math.max(0, html.search(/<body[\s>]/i));
	for (let m = TAG.exec(html); m; m = TAG.exec(html)) {
		if (!m[2]) continue;
		const name = m[2].toLowerCase();
		const end = m.index + m[0].length;
		if (m[1]) {
			const at = open.findLastIndex((o) => o.name === name);
			if (at < 0) continue;
			// What was left without closing ends with the one that holds it.
			for (const o of open.splice(at)) if (o.span) o.span.end = o.name === name ? end : m.index;
			if (!open.length) break;
			continue;
		}
		const parent = open.at(-1);
		if (!parent) {
			open.push({ name, span: { way: [], start: m.index, end: html.length }, kids: 0 });
			continue;
		}
		const inDrawing = open.some((o) => o.name === 'svg');
		const span = inDrawing || !parent.span ? null : { way: [...parent.span.way, parent.kids++], start: m.index, end };
		if (span) spans.push(span);
		if (VOID.test(name) || ((inDrawing || name === 'svg') && /\/\s*$/.test(m[3]))) continue;
		open.push({ name, span, kids: 0 });
		if (RAW.test(name)) {
			const close = html.slice(end).search(new RegExp(`</${name}\\s*>`, 'i'));
			TAG.lastIndex = close < 0 ? html.length : end + close;
		}
	}
	for (const o of open) if (o.span) o.span.end = html.length;
	return spans;
}

const lineAt = (text: string, offset: number) => text.slice(0, offset).split('\n').length - 1;

/** First and last line of an element. */
export function linesOf(html: string, way: number[]): { from: number; to: number } | null {
	const id = way.join();
	const span = way.length ? spansOf(html).find((s) => s.way.join() === id) : undefined;
	return span ? { from: lineAt(html, span.start), to: lineAt(html, span.end - 1) } : null;
}

/** The element a line holds: the first one that starts in it or, if none does, the one the line is inside of. */
export function elementAt(html: string, offset: number): number[] | null {
	const from = html.lastIndexOf('\n', offset - 1) + 1;
	const to = html.indexOf('\n', offset) < 0 ? html.length : html.indexOf('\n', offset);
	const text = from + html.slice(from, to).search(/\S|$/);
	const spans = spansOf(html);
	return (spans.find((s) => s.start >= from && s.start < to) ?? spans.findLast((s) => s.start <= text && s.end > text))?.way ?? null;
}

/** The style of a design, apart from its markup: the content of the first <style> of its head. */
export function splitStyle(html: string): { html: string; css: string } {
	const at = styleIn(html);
	return at ? { html: html.slice(0, at.start) + html.slice(at.end), css: html.slice(at.start, at.end) } : { html, css: '' };
}

/** The opposite. If the markup no longer has where to put it, it gets it. */
export function joinStyle(html: string, css: string): string {
	const clean = css.replace(/<\/style/gi, '');
	const at = styleIn(html);
	if (at) return html.slice(0, at.start) + clean + html.slice(at.end);
	if (!clean.trim()) return html;
	const head = html.search(/<\/head\s*>/i);
	const style = `<style>${clean}</style>\n`;
	return head < 0 ? style + html : html.slice(0, head) + style + html.slice(head);
}

function styleIn(html: string): { start: number; end: number } | null {
	const body = html.search(/<body[\s>]/i);
	const m = /(<style\b[^>]*>)([\s\S]*?)<\/style\s*>/i.exec(body < 0 ? html : html.slice(0, body));
	return m ? { start: m.index + m[1].length, end: m.index + m[1].length + m[2].length } : null;
}

export interface Rule {
	selector: string;
	/** First and last line. */
	from: number;
	to: number;
}

/** The rules of a style sheet, also the ones inside @media and the like, in the order they are written. */
export function rulesOf(css: string): Rule[] {
	// Comments and texts can hold braces: they are hidden without moving anything.
	const clean = css.replace(/\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, (s) => (s.startsWith('/*') ? s.replace(/[^\n]/g, ' ') : s.replace(/[{};]/g, ' ')));
	const rules: Rule[] = [];
	const open: { selector: string | null; start: number }[] = [];
	let from = 0;
	for (const m of clean.matchAll(/[{};]/g)) {
		if (m[0] === '{') {
			const raw = clean.slice(from, m.index);
			const head = raw.trim();
			// What is inside a rule, or inside @keyframes and @font-face, is a part of it.
			const inside = open.some((o) => o.selector !== null);
			const group = /^@(?:media|supports|container|layer|scope)\b/i.test(head);
			open.push({ selector: !inside && group ? null : inside || head.startsWith('@') ? '' : head, start: from + raw.search(/\S|$/) });
		} else if (m[0] === '}') {
			const rule = open.pop();
			if (rule?.selector) rules.push({ selector: rule.selector, from: lineAt(css, rule.start), to: lineAt(css, m.index) });
		}
		from = m.index + 1;
	}
	return rules;
}

/** The selector without what depends on the moment, such as the mouse being over it, and without the pieces that are not elements. */
export const still = (selector: string) => selector
	.replace(/::[\w-]+(?:\([^)]*\))?|:(?:before|after|first-line|first-letter|hover|active|focus-within|focus-visible|focus|visited|target)\b/gi, '')
	.split(',').map((s) => s.trim().replace(/[>+~]$/, (c) => `${c} *`)).filter(Boolean).join(', ');
