export interface Part {
	text: string;
	/** It is not on the other side. */
	changed: boolean;
}
export type Row = { kind: 'del' | 'add'; parts: Part[] } | { kind: 'same'; lines: number };

/** Above this, comparing everything with everything would be slow: it is shown as a whole that changes. */
const MAX_CELLS = 4_000_000;

/** What is the same in both, in order: pairs of positions. */
function common(a: string[], b: string[]): [number, number][] {
	let [start, end] = [0, 0];
	while (start < a.length && start < b.length && a[start] === b[start]) start++;
	while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
	const [n, m] = [a.length - start - end, b.length - start - end];
	const pairs: [number, number][] = Array.from({ length: start }, (_, i) => [i, i]);
	if (n * m <= MAX_CELLS) {
		const w = m + 1;
		const size = new Uint32Array((n + 1) * w);
		for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
			size[i * w + j] = a[start + i] === b[start + j] ? size[(i + 1) * w + j + 1] + 1 : Math.max(size[(i + 1) * w + j], size[i * w + j + 1]);
		}
		for (let i = 0, j = 0; i < n && j < m;) {
			if (a[start + i] === b[start + j]) pairs.push([start + i++, start + j++]);
			else if (size[(i + 1) * w + j] >= size[i * w + j + 1]) i++;
			else j++;
		}
	}
	for (let i = end; i > 0; i--) pairs.push([a.length - i, b.length - i]);
	return pairs;
}

const join = (words: string[], kept: Set<number>): Part[] => words.reduce<Part[]>((parts, text, i) => {
	const changed = !kept.has(i);
	const last = parts.at(-1);
	if (last?.changed === changed) last.text += text;
	else parts.push({ text, changed });
	return parts;
}, []);

/** A line and how it was before, with the words that change. With little in common they are two different lines and nothing is marked. */
function words(before: string, after: string): [Part[], Part[]] {
	const split = (s: string) => s.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) ?? [];
	const [a, b] = [split(before), split(after)];
	const pairs = common(a, b);
	const same = pairs.reduce((n, [i]) => n + a[i].trim().length, 0);
	const size = (xs: string[]) => xs.reduce((n, x) => n + x.trim().length, 0);
	if (same * 3 < Math.min(size(a), size(b))) return [[{ text: before, changed: false }], [{ text: after, changed: false }]];
	return [join(a, new Set(pairs.map(([i]) => i))), join(b, new Set(pairs.map(([, j]) => j)))];
}

/** A run of lines that stay, or that change as a whole. */
export interface Block {
	same: boolean;
	before: string[];
	after: string[];
}

/** A text and what it becomes, in the blocks a person decides on. Their lines, put together, are each of the texts. before null: it did not exist. */
export function blocksOf(before: string | null, after: string): Block[] {
	const [a, b] = [before === null ? [] : before.split('\n'), after.split('\n')];
	const out: Block[] = [];
	let [i, j] = [0, 0];
	for (const [x, y] of [...common(a, b), [a.length, b.length]]) {
		if (x > i || y > j) out.push({ same: false, before: a.slice(i, x), after: b.slice(j, y) });
		if (x < a.length) {
			if (!out.at(-1)?.same) out.push({ same: true, before: [], after: [] });
			out.at(-1)!.before.push(a[x]);
			out.at(-1)!.after.push(b[y]);
		}
		[i, j] = [x + 1, y + 1];
	}
	return out;
}

/** What changes from one text to another, line by line. What does not change is only counted. */
export function compare(before: string[], after: string[]): Row[] {
	const rows: Row[] = [];
	let [i, j] = [0, 0];
	for (const [x, y] of [...common(before, after), [before.length, after.length]]) {
		const [del, add] = [before.slice(i, x), after.slice(j, y)];
		const paired = del.map((d, n) => (n < add.length ? words(d, add[n]) : null));
		const whole = (text: string): Part[] => [{ text, changed: false }];
		rows.push(...del.map((d, n): Row => ({ kind: 'del', parts: paired[n]?.[0] ?? whole(d) })), ...add.map((d, n): Row => ({ kind: 'add', parts: paired[n]?.[1] ?? whole(d) })));
		if (x < before.length) {
			const last = rows.at(-1);
			if (last?.kind === 'same') last.lines++;
			else rows.push({ kind: 'same', lines: 1 });
		}
		[i, j] = [x + 1, y + 1];
	}
	return rows;
}
