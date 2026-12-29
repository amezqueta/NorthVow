import { api } from '#lib/api.ts';
import { buildTree, flatten, type MapNode } from '#lib/components/map/tree.ts';
import { plainText } from '#lib/markdown.ts';
import { resolveRefs } from '#lib/refs.ts';
import type { FolderNode, ProjectInfo, Question, Variable } from '#lib/types.ts';

/** State shared by the map, the pages, the chat and the bar. */
class ProjectState {
	info = $state.raw<ProjectInfo | null>(null);
	variables = $state.raw<Variable[]>([]);
	/** What is unanswered. It is not part of the project until it is answered. */
	questions = $state.raw<Question[]>([]);
	error = $state<string | null>(null);
	/** Increases on every reload: use it in an $effect to re-read content. */
	revision = $state(0);

	tree = $derived<MapNode | null>(this.info && buildTree(this.info));
	nodes = $derived<MapNode[]>(this.tree ? flatten(this.tree) : []);

	/** look: additionally, the AI checks whether there are changes to review. */
	async refresh(look = true) {
		try {
			const [info, variables, questions] = await Promise.all([api.project(), api.variables().catch(() => []), api.questions().catch(() => [])]);
			this.info = info;
			this.variables = variables;
			this.questions = questions;
			this.error = null;
			if (look && !info.missing) void api.review('check').catch(() => {});
		} catch (e) {
			this.error = e instanceof Error ? e.message : String(e);
		}
		this.revision++;
	}

	folders(): FolderNode[] {
		const out: FolderNode[] = [];
		const walk = (f: FolderNode) => {
			out.push(f);
			f.children.forEach(walk);
		};
		if (this.info) walk(this.info.root);
		return out;
	}

	folder(path: string): FolderNode | null {
		return this.folders().find((f) => f.path === path) ?? null;
	}

	/** Map node that a file belongs to. */
	nodeOf(path: string): MapNode | null {
		return this.nodes.find((n) => n.doc?.path === path) ?? null;
	}

	/** Title with which the person knows a file. */
	titleOf(path: string): string {
		return path === 'variables.json' ? 'Variables' : (this.info?.docs.find((d) => d.path === path)?.title ?? path);
	}

	/** Line text with the variables already substituted and without markup. */
	show(text: string): string {
		return plainText(resolveRefs(text, this.variables));
	}
}

export const project = new ProjectState();