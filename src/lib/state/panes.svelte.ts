import { getContext, setContext } from 'svelte';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import { afterRename, format, leaves, openFrom, parse, replace, resize, sameContent, sectionOf, split, type Pane, type Split } from '#lib/panes.ts';

/** The panes in view. They live in the URL: reloading keeps them, and back and forward walk through them. */
class Panes {
	private last: Pane = { id: 1, at: '/' };
	private keep: number | null = null;
	tree = $derived.by(() => (this.last = parse(new URL(page.url.href), this.last, this.keep)));
	/** While a split is being dragged, the URL does not change yet. */
	moving = $state.raw<Pane | null>(null);
	shown = $derived(this.moving ?? this.tree);
	/** The one the keyboard goes to: the last one touched. */
	private touched = $state(1);
	active = $derived((leaves(this.tree).find((l) => l.id === this.touched) ?? leaves(this.tree)[0]).id);
	/** What is in view, the pane touched last first. */
	inView = $derived(leaves(this.tree).toSorted((a, b) => Number(b.id === this.active) - Number(a.id === this.active)).map((l) => l.at));
	/** The one that changes the left-hand menu. */
	main = $derived(leaves(this.tree)[0]);
	/** Increases when something is opened in a pane, to point at it again even if it was already there. */
	calls = $state<Record<number, number>>({});
	size = { w: 0, h: 0 };
	private guards = new Map<number, Set<() => boolean>>();

	private commit(tree: Pane, id: number, replaceState = false) {
		const all = leaves(tree);
		this.keep = all.length === 1 ? all[0].id : null;
		this.touched = id;
		this.calls[id] = (this.calls[id] ?? 0) + 1;
		return goto(format(tree), { replace: replaceState, reset: false });
	}

	touch = (id: number) => (this.touched = id);

	/** Changes what a pane shows. */
	go(id: number, at: string, options: { replace?: boolean; linked?: boolean } = {}) {
		const leaf = leaves(this.tree).find((l) => l.id === id);
		// When the section is chosen by hand, the pane belongs to the person: links no longer change it.
		if (leaf) return this.commit(replace(this.tree, id, { id, at, ...(options.linked && leaf.linked ? { linked: true } : {}) })!, id, options.replace);
	}

	/** Opens a link that is in a pane. */
	open(from: number, at: string, beside = false) {
		const next = openFrom(this.tree, from, at, beside, this.size);
		return this.commit(next.tree, next.id);
	}

	split(id: number, dir: Split['dir']) {
		const leaf = leaves(this.tree).find((l) => l.id === id)!;
		const next = split(this.tree, id, dir, leaf.at);
		return this.commit(next.tree, next.id);
	}

	close(id: number) {
		const tree = replace(this.tree, id, null);
		if (tree) return this.commit(tree, leaves(tree)[0].id);
	}

	drag(path: string, part: number) {
		this.moving = resize(this.shown, path, part);
	}
	drop() {
		if (!this.moving) return;
		const tree = this.moving;
		void goto(format(tree), { replace: true, reset: false }).finally(() => (this.moving = null));
	}

	guard(id: number, dirty: () => boolean): () => void {
		const set = this.guards.get(id) ?? new Set();
		this.guards.set(id, set.add(dirty));
		return () => set.delete(dirty);
	}
	private dirty = (id: number) => [...(this.guards.get(id) ?? [])].some((f) => f());

	/** Whether a pane shows that file with something unsaved. */
	editing = (path: string) => leaves(this.tree).some((l) => afterRename(l.at, path, '') !== l.at && this.dirty(l.id));
	/** The panes that showed a file go on with it under its new name. */
	async follow(from: string, to: string) {
		const tree = leaves(this.tree).reduce<Pane>((t, l) => replace(t, l.id, { ...l, at: afterRename(l.at, from, to) })!, this.tree);
		if (format(tree) !== format(this.tree)) await this.commit(tree, this.active, true);
	}

	/** Whether going to that URL would lose something unsaved. null: the page is closed. */
	loses(to: URL | null, back = false): boolean {
		const now = leaves(this.tree);
		if (!to) return now.some((l) => this.dirty(l.id));
		if (back) this.keep = null;
		const next = leaves(parse(to, this.tree, this.keep));
		return now.some((l) => {
			const after = next.find((n) => n.id === l.id);
			return (!after || !sameContent(after.at, l.at)) && this.dirty(l.id);
		});
	}
}

export const panes = new Panes();

/** What a view knows about the pane it is in. */
export class Here {
	id: number;
	private read: () => string;
	constructor(id: number, at: () => string) {
		this.id = id;
		this.read = at;
	}
	get url() {
		return new URL(this.read(), 'http://projectbook');
	}
	get section() {
		return sectionOf(this.read());
	}
	/** Keys and pasting go to only one pane. */
	get active() {
		return panes.active === this.id;
	}
	goto = (at: string, options: { replace?: boolean } = {}) => panes.go(this.id, at, { ...options, linked: true });
}

export const setHere = (here: Here) => setContext('panel', here);
export const getHere = () => getContext<Here>('panel');