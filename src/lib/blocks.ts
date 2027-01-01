/** Blocks that repeat in several designs: each one keeps its own copy, and the name in its HTML says they are the same. */

import { RAW, rulesOf, spansOf, splitStyle, TAG, VOID, type Span } from './markup.ts';

export const SHARED_BLOCK = 'shared-block';

export interface Block extends Span {
	name: string;
}

interface Element {
	tag: string;
	attrs: [string, string | null][];
	/** What it holds, in order: text or another element. */
	inside: (string | Element)[];
	/** As it is written. */
	html: string;
}

const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
const readAttrs = (text: string): Element['attrs'] => [...text.matchAll(ATTR)].map((m) => [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? null]);
const attr = (el: Element, name: string) => el.attrs.find(([n]) => n === name)?.[1] ?? null;

/** The blocks with a name, in the order they are written. */
export function blocksOf(html: string): Block[] {
	if (!html.includes(SHARED_BLOCK)) return [];
	return spansOf(html).flatMap((span) => {
		TAG.lastIndex = span.start;
		const name = readAttrs(TAG.exec(html)?.[3] ?? '').find(([n]) => n === SHARED_BLOCK)?.[1]?.trim();
		return name ? [{ ...span, name }] : [];
	});
}

/** The first element of a piece of HTML, with all it holds. */
function parse(html: string): Element | null {
	const open: { el: Element; start: number }[] = [];
	let root: Element | null = null;
	let from = 0;
	TAG.lastIndex = 0;
	for (let m = TAG.exec(html); m; m = TAG.exec(html)) {
		const end = m.index + m[0].length;
		const words = html.slice(from, m.index);
		if (words) open.at(-1)?.el.inside.push(words);
		from = end;
		if (!m[2]) continue;
		const tag = m[2].toLowerCase();
		if (m[1]) {
			const at = open.findLastIndex((o) => o.el.tag === tag);
			if (at < 0) continue;
			for (const o of open.splice(at)) o.el.html = html.slice(o.start, o.el.tag === tag ? end : m.index);
			if (!open.length) return root;
			continue;
		}
		const closed = VOID.test(tag) || (/\/\s*$/.test(m[3]) && (tag === 'svg' || open.some((o) => o.el.tag === 'svg')));
		const el: Element = { tag, attrs: readAttrs(m[3].replace(/\/\s*$/, '')), inside: [], html: m[0] };
		open.at(-1)?.el.inside.push(el);
		root ??= el;
		if (closed) {
			if (!open.length) return root;
			continue;
		}
		open.push({ el, start: m.index });
		if (RAW.test(tag)) {
			const close = html.slice(end).search(new RegExp(`</${tag}\\s*>`, 'i'));
			TAG.lastIndex = close < 0 ? html.length : end + close;
		}
	}
	for (const o of open) o.el.html = html.slice(o.start);
	return root;
}

/** What says something or says which one is active: each design has its own. */
const OWN = /^(?:title|alt|placeholder|value|href|id|for|checked|open|disabled|aria-(?:label|labelledby|describedby|current|selected|pressed|expanded|checked|disabled|valuenow|valuetext))$/;
const STATE = /^(?:on|active|current|selected|open|is-[\w-]+)$/;
const classes = (el: Element, state: boolean) => (attr(el, 'class') ?? '').split(/\s+/).filter((c) => c && STATE.test(c) === state);

const kids = (el: Element) => el.inside.filter((x) => typeof x !== 'string');
/** What an element is, apart from its texts and from which one is active. A block inside another is compared on its own. */
function structure(el: Element, root = true): string {
	const inner = root ? null : attr(el, SHARED_BLOCK)?.trim();
	if (inner) return `#${inner}`;
	const attrs = el.attrs.filter(([n]) => !OWN.test(n) && n !== 'class' && n !== SHARED_BLOCK).map(([n, v]) => `${n}=${(v ?? '').replace(/\s*([:;,])\s*/g, '$1').replace(/\s+/g, ' ').replace(/;$/, '').trim()}`).sort();
	return `<${[el.tag, classes(el, false).sort().join('.'), ...attrs].join(' ')}>${kids(el).map((k) => structure(k, false)).join('')}</>`;
}
export function structureOf(html: string): string {
	const el = parse(html);
	return el ? structure(el) : '';
}

/** Each child of one with the child of the other it matches: first the ones that are the same and, between them, the ones of the same kind. */
function pair(own: Element[], other: Element[]): Map<Element, Element> {
	const [a, b] = [own.map((k) => structure(k, false)), other.map((k) => structure(k, false))];
	const long = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
	for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) long[i][j] = a[i] === b[j] ? long[i + 1][j + 1] + 1 : Math.max(long[i + 1][j], long[i][j + 1]);
	const pairs = new Map<Element, Element>();
	const between = (i: number, toI: number, j: number, toJ: number) => {
		for (let at = i; j < toJ; j++) {
			const found = own.slice(at, toI).findIndex((k) => k.tag === other[j].tag && attr(k, SHARED_BLOCK) === attr(other[j], SHARED_BLOCK));
			if (found < 0) continue;
			pairs.set(other[j], own[at + found]);
			at += found + 1;
		}
	};
	let [i, j, lastI, lastJ] = [0, 0, 0, 0];
	while (i < a.length && j < b.length) {
		if (a[i] === b[j]) {
			between(lastI, i, lastJ, j);
			pairs.set(other[j++], own[i++]);
			[lastI, lastJ] = [i, j];
		} else if (long[i + 1][j] >= long[i][j + 1]) i++;
		else j++;
	}
	between(lastI, a.length, lastJ, b.length);
	return pairs;
}

const write = ([name, value]: [string, string | null]) => (value === null ? name : `${name}="${value.replace(/"/g, '&quot;')}"`);

/** The other one, with the texts and the active element of this one. */
function graft(own: Element, other: Element, root = true): string {
	if (!root && attr(own, SHARED_BLOCK)) return own.html;
	const mine = own.attrs.filter(([n]) => OWN.test(n));
	const shape = [...classes(other, false), ...classes(own, true)].join(' ');
	const attrs: Element['attrs'] = [
		...(shape ? [['class', shape] as [string, string]] : []),
		...other.attrs.filter(([n]) => n !== 'class' && !OWN.test(n)), ...mine
	];
	const open = `<${[other.tag, ...attrs.map(write)].join(' ')}>`;
	if (VOID.test(other.tag)) return open;
	const pairs = pair(kids(own), kids(other));
	const says = own.inside.filter((x): x is string => typeof x === 'string' && !!x.trim());
	const inside = other.inside.map((x) => {
		if (typeof x !== 'string') return pairs.has(x) ? graft(pairs.get(x)!, x, false) : x.html;
		if (!x.trim()) return x;
		const text = says.shift();
		return text === undefined ? x : x.replace(x.trim(), () => text.trim());
	});
	return `${open}${inside.join('')}</${other.tag}>`;
}

/** A block made like another one. */
export function likeBlock(own: string, other: string): string {
	const [a, b] = [parse(own), parse(other)];
	return a && b ? graft(a, b) : own;
}

const classNames = (html: string) => new Set([...html.matchAll(/\sclass="([^"]*)"/gi)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean));

/** The rules a block needs from the other design and this one does not have. shared: what all the designs already have. */
export function stylesFor(block: string, design: string, other: string, shared: string): string {
	const [css, theirs] = [splitStyle(design).css, splitStyle(other).css];
	const says = (text: string, name: string) => new RegExp(`\\.${name.replace(/[^\w-]/g, '\\$&')}(?![\\w-])`).test(text);
	const missing = [...classNames(block)].filter((c) => says(theirs, c) && !says(css, c) && !says(shared, c));
	const lines = theirs.split('\n');
	return rulesOf(theirs).filter((r) => missing.some((c) => says(r.selector, c))).map((r) => lines.slice(r.from, r.to + 1).join('\n')).filter((t, i, all) => all.indexOf(t) === i).join('\n');
}

/** A design, as it takes part in the comparison. */
export interface Holder {
	path: string;
	html: string;
	/** The size it was made for: only designs that show the same are compared. */
	size: string;
	/** When it was last changed. */
	at: number;
}

export interface Difference {
	path: string;
	name: string;
	way: number[];
	before: string;
	after: string;
	/** The design it would be made like. */
	like: string;
	styles: string;
	/** The two shapes it is about: the same ones mean the same difference. */
	shapes: [own: string, other: string];
}

/** For each block that is not like the others of its name, how it would be made like them: like the version changed last or, if it is that one, like the one most designs have. */
export function differences(holders: Holder[], shared: string): Difference[] {
	const blocks = holders.flatMap((h) => blocksOf(h.html).map((b) => {
		const html = h.html.slice(b.start, b.end);
		return { ...b, html, holder: h, shape: structureOf(html) };
	}));
	return [...Map.groupBy(blocks, (b) => `${b.holder.size} ${b.name}`).values()].flatMap((all) => {
		if (new Set(all.map((b) => b.holder.path)).size < 2) return [];
		const shapes = [...Map.groupBy(all, (b) => b.shape)].map(([shape, list]) => ({ shape, list, at: Math.max(...list.map((b) => b.holder.at)) }))
			.sort((a, b) => b.at - a.at || b.list.length - a.list.length || a.shape.localeCompare(b.shape));
		if (shapes.length < 2) return [];
		const [last, ...rest] = shapes;
		const most = rest.toSorted((a, b) => b.list.length - a.list.length)[0];
		return all.flatMap((b): Difference[] => {
			const to = b.shape === last.shape ? most : last;
			const other = to.list.find((x) => x.holder.path !== b.holder.path);
			if (!other) return [];
			const after = likeBlock(b.html, other.html);
			return [{
				path: b.holder.path, name: b.name, way: b.way, before: b.html, after, like: other.holder.path,
				styles: stylesFor(after, b.holder.html, other.holder.html, shared), shapes: [b.shape, to.shape]
			}];
		});
	});
}
