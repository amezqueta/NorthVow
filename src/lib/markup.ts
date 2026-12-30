/** Where each element of a design is in its text, to go from the code to what is seen and back. */
export interface Span {
	/** Way from the body: the place of each element among its brothers. */
	way: number[];
	start: number;
	end: number;
}

const VOID = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/;
/** What they hold is not markup. */
const RAW = /^(?:style|script|title|textarea)$/;
const TAG = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/gi;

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
