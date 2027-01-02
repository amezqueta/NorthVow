/** Panes the web is divided into. Each one shows a location: "/questions", "/?open=lighthouse"… */

export interface Leaf {
	id: number;
	at: string;
	/** It was opened from a link: the next link can reuse it. */
	linked?: boolean;
}
export interface Split {
	/** One beside the other, or one on top of the other. */
	dir: 'row' | 'column';
	/** Part the first one takes, from 0 to 1. */
	part: number;
	a: Pane;
	b: Pane;
}
export type Pane = Leaf | Split;

export const MAX_PANES = 6;
const MULTI = '/panes';
const isSplit = (p: Pane): p is Split => 'dir' in p;

export const leaves = (p: Pane): Leaf[] => (isSplit(p) ? [...leaves(p.a), ...leaves(p.b)] : [p]);
/** "/" is the map; "/questions?quote=…" is "/questions". */
export const sectionOf = (at: string) => at.split(/[?#]/)[0];

/** Two locations that show the same thing, even if they point at different spots. */
export function sameContent(a: string, b: string): boolean {
	const clean = (at: string) => {
		const url = new URL(at, 'http://x');
		url.searchParams.delete('quote');
		return url.pathname + url.search;
	};
	return clean(a) === clean(b);
}

/** The location after a file was renamed, if it was the one it showed. */
export function afterRename(at: string, from: string, to: string): string {
	const url = new URL(at, 'http://x');
	const key = ['path', 'open'].find((k) => url.searchParams.get(k) === from);
	if (!key) return at;
	url.searchParams.set(key, to);
	return url.pathname + url.search + url.hash;
}

/** Replaces one pane with something else. null removes it, and its sibling takes the place. */
export function replace(p: Pane, id: number, next: Pane | null): Pane | null {
	if (!isSplit(p)) return p.id === id ? next : p;
	const [a, b] = [replace(p.a, id, next), replace(p.b, id, next)];
	return a && b ? { ...p, a, b } : (a ?? b);
}

export function split(p: Pane, id: number, dir: Split['dir'], at: string, linked = false): { tree: Pane; id: number } {
	const old = leaves(p).find((l) => l.id === id)!;
	const fresh = Math.max(...leaves(p).map((l) => l.id)) + 1;
	const b: Leaf = { id: fresh, at, ...(linked ? { linked } : {}) };
	return { tree: replace(p, id, { dir, part: 0.5, a: old, b })!, id: fresh };
}

// --- Location ---

type Packed = [number, string, 1?] | ['r' | 'c', number, Packed, Packed];
const pack = (p: Pane): Packed => isSplit(p)
	? [p.dir === 'row' ? 'r' : 'c', Math.round(p.part * 1000) / 1000, pack(p.a), pack(p.b)]
	: p.linked ? [p.id, p.at, 1] : [p.id, p.at];

/** With a single pane, the location is its own. */
export const format = (p: Pane): string => (isSplit(p) ? `${MULTI}?d=${encodeURIComponent(JSON.stringify(pack(p)))}` : p.at);

function unpack(x: unknown, ids: Set<number>): Pane {
	if (!Array.isArray(x)) throw new Error('format');
	if (x[0] === 'r' || x[0] === 'c') {
		const part = Number(x[1]);
		return { dir: x[0] === 'r' ? 'row' : 'column', part: part > 0.05 && part < 0.95 ? part : 0.5, a: unpack(x[2], ids), b: unpack(x[3], ids) };
	}
	const [id, at, linked] = x;
	if (!Number.isInteger(id) || ids.has(id) || typeof at !== 'string' || !/^\/(?!\/)/.test(at) || sectionOf(at) === MULTI) throw new Error('format');
	ids.add(id);
	return { id, at, ...(linked ? { linked: true } : {}) };
}

/** before and keep make a pane stay the same, with whatever it has half-done, when it ends up alone. */
export function parse(url: URL, before: Pane, keep: number | null = null): Pane {
	if (url.pathname === MULTI) {
		try {
			return unpack(JSON.parse(url.searchParams.get('d') ?? ''), new Set());
		} catch {
			return { id: leaves(before)[0].id, at: '/' };
		}
	}
	const at = url.pathname + url.search + url.hash;
	const old = leaves(before);
	return { id: (old.find((l) => l.id === keep) ?? old.find((l) => sameContent(l.at, at)) ?? old[0]).id, at };
}

// --- Placement ---

export interface Rect { x: number; y: number; w: number; h: number }
export interface Divider extends Rect { dir: Split['dir']; part: number; of: Rect; path: string }

/** Everything in parts of the total: panes are drawn loose so as not to lose what they have inside when reordered. */
export function place(p: Pane, rect: Rect = { x: 0, y: 0, w: 1, h: 1 }, path = ''): { panes: { leaf: Leaf; rect: Rect }[]; dividers: Divider[] } {
	if (!isSplit(p)) return { panes: [{ leaf: p, rect }], dividers: [] };
	const { x, y, w, h } = rect;
	const [ra, rb, line]: Rect[] = p.dir === 'row'
		? [{ x, y, w: w * p.part, h }, { x: x + w * p.part, y, w: w * (1 - p.part), h }, { x: x + w * p.part, y, w: 0, h }]
		: [{ x, y, w, h: h * p.part }, { x, y: y + h * p.part, w, h: h * (1 - p.part) }, { x, y: y + h * p.part, w, h: 0 }];
	const [a, b] = [place(p.a, ra, `${path}a`), place(p.b, rb, `${path}b`)];
	return { panes: [...a.panes, ...b.panes], dividers: [{ ...line, dir: p.dir, part: p.part, of: rect, path }, ...a.dividers, ...b.dividers] };
}

/** Moves the division that carries path ("" the first one, "b" the one of its second half…). */
export function resize(p: Pane, path: string, part: number): Pane {
	if (!isSplit(p)) return p;
	if (!path) return { ...p, part: Math.min(0.85, Math.max(0.15, part)) };
	const side = path[0] as 'a' | 'b';
	return { ...p, [side]: resize(p[side], path.slice(1), part) };
}

/** Size below which a pane no longer divides by itself. */
const ROOM = { w: 860, h: 560 };

/**
 * Opens a link without losing sight of the pane it is in. Inside the same section it stays there, unless beside.
 * If a pane already shows exactly that, it goes there; if not, the one that shows that section; if not, the one another link opened; if there is none, it divides.
 */
export function openFrom(tree: Pane, from: number, at: string, beside: boolean, size: { w: number; h: number }): { tree: Pane; id: number } {
	const all = place(tree).panes;
	const here = all.find((p) => p.leaf.id === from) ?? all[0];
	const go = (leaf: Leaf) => ({ tree: replace(tree, leaf.id, { ...leaf, at })!, id: leaf.id });
	if (sectionOf(at) === sectionOf(here.leaf.at) && !beside) return go(here.leaf);
	const exact = [here, ...all].find((p) => sameContent(p.leaf.at, at));
	if (exact) return go(exact.leaf);
	const others = all.map((p) => p.leaf).filter((l) => l.id !== here.leaf.id);
	const same = others.filter((l) => sectionOf(l.at) === sectionOf(at));
	const target = same.find((l) => l.linked) ?? same[0] ?? others.findLast((l) => l.linked);
	if (target) return go(target);
	const [w, h] = [here.rect.w * size.w, here.rect.h * size.h];
	if (all.length >= MAX_PANES || (w < ROOM.w && h < ROOM.h)) return go(here.leaf);
	return split(tree, here.leaf.id, w >= ROOM.w ? 'row' : 'column', at, true);
}