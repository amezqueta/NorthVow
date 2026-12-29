/** Who talks about a document and which values are written by hand. Everything works with "\n" breaks. */

import { INDEX, sectionAt, splitFront } from './doc.ts';
import { linksIn, relativeLink } from './markdown.ts';
import type { Variable } from './types.ts';

export interface Text {
	path: string;
	text: string;
}

export interface Mention {
	path: string;
	/** The line that talks about it, as it is written. */
	line: string;
}

/** A value that already exists as a variable, written by hand in a document. */
export interface Loose extends Mention {
	key: string;
	/** What is written, with its unit. */
	written: string;
}

interface Span {
	start: number;
	end: number;
}

const blank = (s: string) => s.replace(/[^\n]/g, '\0');
const FENCES = /^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\1[^\n]*$|$(?![\s\S]))/gm;

/** Hides what the person does not write as text, without moving anything: the metadata, the index, the code blocks and the citations. */
function mask(text: string): string {
	const front = text.length - splitFront(text).body.length;
	const lines = (blank(text.slice(0, front)) + text.slice(front)).split('\n');
	const index = sectionAt(lines, INDEX);
	if (index) for (let i = index.start; i < index.end; i++) lines[i] = blank(lines[i]);
	return lines.join('\n').replace(FENCES, blank).replace(/<!--[\s\S]*?-->/g, blank).replace(/\{\{[^}\n]+\}\}/g, blank);
}

const lineAt = (text: string, at: number) => text.slice(text.lastIndexOf('\n', at - 1) + 1, (text.indexOf('\n', at) + 1 || text.length + 1) - 1);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** The whole word or value: not a piece of another one, of a path or of a longer number. */
const whole = (pattern: string, flags: string) => new RegExp(`(?<![\\p{L}\\p{N}_./:-])${pattern}(?![\\p{L}\\p{N}_]|[./:,-][\\p{L}\\p{N}])`, flags);

/** Where a text names a title without linking it. */
export function namesIn(text: string, title: string): Span[] {
	const name = title.trim();
	if (name.length < 3) return [];
	const clean = mask(text)
		.replace(/^#{1,6}\s.*$/gm, blank)
		.replace(/`[^`\n]*`/g, blank)
		.replace(/!?\[[^\]\n]*\]\([^)\n]*\)/g, blank);
	const words = name.split(/\s+/);
	// A single word is also a common word: it only counts written like the title and in the middle of a sentence.
	const single = words.length === 1;
	return [...clean.matchAll(whole(words.map(escape).join('[ \\t]+'), single ? 'gu' : 'giu'))]
		.filter((m) => !single || !/(?:^|\n|[.!?:|]["'»”)*_]*)[ \t]*(?:[-*+>][ \t]+|\d+\.[ \t]+)?["'«“(*_]*$/.test(clean.slice(0, m.index)))
		.map((m) => ({ start: m.index, end: m.index + m[0].length }));
}

/** Where a text writes the value of a variable by hand. A number needs its unit: alone, it could be any other. */
export function valuesIn(text: string, v: Variable): Span[] {
	let value = '';
	let unit = '';
	if (v.type === 'number') {
		if (!v.unit?.trim()) return [];
		// "1,5" is the same as "1.5".
		value = escape(String(v.value)).replace('\\.', '[.,]');
		unit = `[ \\t]*${escape(v.unit.trim())}`;
	} else if (v.type === 'string') {
		const s = String(v.value).trim();
		// A common word matches anywhere: only names, codes and phrases are looked for.
		if (s.length < 3 || /^\p{Ll}+$/u.test(s) || /[\n{}]/.test(s)) return [];
		value = escape(s);
	} else return [];
	const clean = mask(text).replace(/^#\s.*$/gm, blank).replace(/\]\([^)\n]*\)/g, blank);
	return [...clean.matchAll(whole(`(${value})${unit}`, 'gu'))].map((m) => ({ start: m.index, end: m.index + m[1].length }));
}

export interface Mentions {
	linked: Mention[];
	/** They name it without a link. */
	named: Mention[];
}

/** The other documents that talk about this one. The indexes do not count: they are the hierarchy, already on the map. */
export function mentionsOf(path: string, title: string, texts: Text[]): Mentions {
	const out: Mentions = { linked: [], named: [] };
	for (const t of texts) {
		if (t.path === path) continue;
		const lines = t.text.split('\n');
		const at = mask(t.text).split('\n').findIndex((l) => linksIn(t.path, l).includes(path));
		if (at >= 0) out.linked.push({ path: t.path, line: lines[at] });
		else {
			const [first] = namesIn(t.text, title);
			if (first) out.named.push({ path: t.path, line: lineAt(t.text, first.start) });
		}
	}
	return out;
}

/** The values of a document that should be a citation. */
export function looseValues({ path, text }: Text, variables: Variable[]): Loose[] {
	return variables.flatMap((v) => {
		const [first] = valuesIn(text, v);
		if (!first) return [];
		const written = `${text.slice(first.start, first.end)}${v.type === 'number' ? ` ${v.unit}` : ''}`;
		return [{ path, line: lineAt(text, first.start), key: v.key, written }];
	});
}

const swap = (text: string, spans: Span[], write: (old: string) => string) =>
	spans.toReversed().reduce((t, { start, end }) => t.slice(0, start) + write(t.slice(start, end)) + t.slice(end), text);

/** Turns the first time a title is named into a link. */
export const linkName = (from: string, text: string, to: string, title: string) =>
	swap(text, namesIn(text, title).slice(0, 1), (old) => `[${old}](${relativeLink(from, to)})`);

/** Cites the variable everywhere its value was written by hand. */
export const citeValue = (text: string, v: Variable) => swap(text, valuesIn(text, v), () => `{{${v.key}}}`);
