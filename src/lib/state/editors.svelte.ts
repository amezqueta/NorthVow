import type { OnScreen } from '#lib/design.ts';

/** What an open editor says of itself to the chat. */
export interface Editor {
	readonly path: string;
	readonly screen: OnScreen;
	/** The proposal in view, in the words it was asked with. */
	readonly proposal: string | null;
}

/** The design editors that are open: the chat talks about what is seen in them, also what is not saved yet. */
class Editors {
	private list = $state.raw<Editor[]>([]);

	/** Returns how to take it out when it closes. */
	add(editor: Editor): () => void {
		this.list = [...this.list, editor];
		return () => { this.list = this.list.filter((e) => e !== editor); };
	}

	of = (path: string | null): Editor | null => (path && this.list.findLast((e) => e.path === path)) || null;
}

export const editors = new Editors();
