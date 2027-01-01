/** Who talks about a document and which values are written by hand. Everything works with "\n" breaks. */

import { INDEX, sectionAt, splitFront } from './doc.ts';
import { linksIn, relativeLink } from './markdown.ts';
import type { Edit, Variable } from './types.ts';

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

/** Hides what the person does not write as text, without moving anything: the metadata, the index, the code blocks and the citations. described: the description stays, because it also cites. */
function mask(text: string, described = false): string {
	const front = text.length - splitFront(text).body.length;
	const meta = text.slice(0, front).split('\n').map((l) => (described && l.startsWith('description:') ? blank('description:') + l.slice(12) : blank(l))).join('\n');
	const lines = (meta + text.slice(front)).split('\n');
	const index = sectionAt(lines, INDEX);
	if (index) for (let i = index.start; i < index.end; i++) lines[i] = blank(lines[i]);
	return lines.join('\n').replace(FENCES, blank).replace(/<!--[\s\S]*?-->/g, blank).replace(/\{\{[^}\n]+\}\}/g, blank);
}

const lineAt = (text: string, at: number) => text.slice(text.lastIndexOf('\n', at - 1) + 1, (text.indexOf('\n', at) + 1 || text.length + 1) - 1);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** The whole word or value: not a piece of another one, of a path or of a longer number. */
const whole = (pattern: string, flags: string) => new RegExp(`(?<![\\p{L}\\p{N}_./:-])(?<!\\p{N},)${pattern}(?![\\p{L}\\p{N}_]|[./:,-][\\p{L}\\p{N}])`, flags);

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

// --- A value and its key, in every document, when the person asks ---

/** A place where a value is written, or where its key is cited. */
export interface Place {
	path: string;
	/** Where it starts in the text. */
	at: number;
	/** What is around it in its line. */
	before: string;
	match: string;
	after: string;
	/** Inside a prompt, which stays word for word. */
	prompt: boolean;
}

const PROMPTS = /<!--[ \t]*prompt[ \t]*-->[\s\S]*?<!--[ \t]*\/prompt[ \t]*-->/g;
const AROUND = 70;

function placesAt({ path, text }: Text, found: Span[]): Place[] {
	const prompts = [...text.matchAll(PROMPTS)].map((m) => [m.index, m.index + m[0].length]);
	return found.map(({ start, end }) => {
		const from = text.lastIndexOf('\n', start - 1) + 1;
		const to = text.indexOf('\n', end) < 0 ? text.length : text.indexOf('\n', end);
		return {
			path, at: start, match: text.slice(start, end),
			before: (start - from > AROUND ? '…' : '') + text.slice(Math.max(from, start - AROUND), start),
			after: text.slice(end, Math.min(to, end + AROUND)) + (to - end > AROUND ? '…' : ''),
			prompt: prompts.some(([a, b]) => start >= a && end <= b)
		};
	});
}

/** Every place where a value is written as a whole word. Unlike valuesIn, it takes any value: the person looks at each place. */
export function placesOf(t: Text, value: string): Place[] {
	if (!value.trim() || /[\n{}]/.test(value)) return [];
	const clean = mask(t.text, true).replace(/^#\s.*$/gm, blank).replace(/\]\([^)\n]*\)/g, blank);
	return placesAt(t, [...clean.matchAll(whole(escape(value.trim()), 'gu'))].map((m) => ({ start: m.index, end: m.index + m[0].length })));
}

/** Every place that cites a key. */
export const citesOf = (t: Text, key: string): Place[] =>
	placesAt(t, [...t.text.matchAll(new RegExp(escape(`{{${key}}}`), 'g'))].map((m) => ({ start: m.index, end: m.index + m[0].length })));

/** The change that writes something else in those places: the lines from the first one to the last one, with as many around as it takes to find them again. */
export function swapEdit({ path, text }: Text, places: Pick<Place, 'at' | 'match'>[], write: string): Edit {
	const spans = places.map(({ at, match }) => ({ start: at, end: at + match.length })).sort((a, b) => a.start - b.start);
	let from = text.lastIndexOf('\n', spans[0].start - 1) + 1;
	let to = text.indexOf('\n', spans.at(-1)!.end);
	if (to < 0) to = text.length;
	const unique = () => text.indexOf(text.slice(from, to)) === text.lastIndexOf(text.slice(from, to));
	while (!unique() && (from > 0 || to < text.length)) {
		if (from > 0) from = from === 1 ? 0 : text.lastIndexOf('\n', from - 2) + 1;
		if (to < text.length) to = (text.indexOf('\n', to + 1) + 1 || text.length + 1) - 1;
	}
	const before = text.slice(from, to);
	return { path, before, after: swap(before, spans.map((s) => ({ start: s.start - from, end: s.end - from })), () => write) };
}
