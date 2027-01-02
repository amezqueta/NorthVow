import { api } from '#lib/api.ts';
import { pathsOf } from '#lib/components/map/tree.ts';
import type { DesignWaiting } from '#lib/design.ts';
import type { Proposal, ReviewState } from '#lib/types.ts';
import { panes } from './panes.svelte.ts';
import { project } from './project.svelte.ts';

/** What the AI is doing and what it has left to decide. */
class Review {
	state = $state.raw<ReviewState | null>(null);
	proposals = $state.raw<Proposal[]>([]);
	/** Designs drawn and not decided yet: they are accepted in their editor. */
	designs = $state.raw<DesignWaiting[]>([]);
	/** The ones somebody asked for. */
	drawn = $derived(this.designs.filter((d) => !d.shared));
	/** The blocks that differ between designs, by name: each one is a single thing to decide. */
	blocks = $derived([...Map.groupBy(this.designs.filter((d) => d.shared), (d) => d.shared!.name)]);
	error = $state<string | null>(null);

	/** Already written: they are seen in the message that made them, where they can be taken back. */
	accepted = $state.raw<Proposal[]>([]);
	/** What waits is known. Before, a thread with nothing to decide cannot be told from one not read yet. */
	loaded = $state(false);

	/** What has been left for later waits in Questions. */
	waiting = $derived(this.proposals.filter((p) => !p.later));
	conflicts = $derived(this.waiting.filter((p) => p.kind === 'conflict'));

	/**
	 * Listens to the state while the tab is in view. arrived: a review has opened that thread. The browser shares six connections
	 * among all the tabs of a project: if the hidden ones kept theirs, the next tab would stay loading forever.
	 */
	connect(arrived: (thread: string) => void): () => void {
		let source: EventSource | null = null;
		let finished: number | null | undefined;
		let thread: string | null | undefined;
		const onmessage = (e: MessageEvent) => {
			const next: ReviewState = JSON.parse(e.data);
			if (next.finishedAt !== finished) {
				void this.load();
				if (finished !== undefined && next.finishedAt) void project.loadQuestions();
			}
			finished = next.finishedAt;
			// The one from before opening the web is already in the list.
			if (next.thread && thread !== undefined && next.thread !== thread) arrived(next.thread);
			thread = next.thread;
			this.state = next;
		};
		const listen = () => {
			if (document.hidden) {
				source?.close();
				source = null;
			} else if (!source) {
				source = new EventSource('/api/review');
				source.onmessage = onmessage;
				// EventSource reconnects on its own; meanwhile a stale state is not shown.
				source.onerror = () => (this.state = null);
			}
		};
		listen();
		document.addEventListener('visibilitychange', listen);
		void this.load();
		return () => {
			document.removeEventListener('visibilitychange', listen);
			source?.close();
		};
	}

	async load() {
		try {
			[this.proposals, this.designs, this.accepted] = await Promise.all([api.proposals(), api.designsWaiting(), api.acceptedProposals()]);
			this.loaded = true;
			this.error = null;
		} catch (e) {
			this.error = e instanceof Error ? e.message : String(e);
		}
	}

	/** Throws the error so each view can show it next to its proposal. */
	async resolve(proposal: Proposal, accept: boolean) {
		if (accept && proposal.rename) this.free(proposal.rename.from);
		const left = await api.resolveProposal(proposal.id, accept);
		if (accept) this.accepted = [...this.accepted, proposal];
		this.proposals = left;
		if (accept && proposal.rename) await panes.follow(proposal.rename.from, proposal.rename.to);
		if (accept) await project.refresh();
	}

	/** A file with something unsaved keeps its name: saving it later would bring the old one back. */
	private free(path: string) {
		if (panes.editing(path)) throw new Error(`${path} has unsaved changes in a pane. Save or discard them first.`);
	}

	/** was: what that change said when the person started to edit it. */
	async retouch(id: string, edit: number, was: string, after: string) {
		this.proposals = await api.retouchProposal(id, edit, was, after);
	}
	async restore(id: string) {
		this.proposals = await api.restoreProposal(id);
	}

	/** Its documents say again what they said, and it waits to be decided. */
	async undo(id: string) {
		const rename = this.accepted.find((p) => p.id === id)?.rename;
		if (rename) this.free(rename.to);
		const back = await api.undoProposal(id);
		this.accepted = this.accepted.filter((p) => p.id !== id);
		this.proposals = back;
		if (rename) await panes.follow(rename.to, rename.from);
		await project.refresh();
	}

	/** It is true, but it is not yet known what to do: it also waits in Questions. */
	async leave(id: string) {
		this.proposals = await api.leaveAsQuestion(id);
		await project.refresh();
	}

	run(action: 'retry' | 'stop') {
		return api.review(action);
	}

	/** What is pending acceptance that touches a document. */
	about(path: string): Proposal[] {
		return this.proposals.filter((p) => pathsOf(p).includes(path));
	}
}

export const review = new Review();