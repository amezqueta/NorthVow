import { api } from '#lib/api.ts';
import { pathsOf } from '#lib/components/map/tree.ts';
import { targets, type Version } from '#lib/components/pages/proposals.ts';
import type { DesignWaiting } from '#lib/design.ts';
import type { Proposal, ReviewState } from '#lib/types.ts';
import { project } from './project.svelte.ts';

/** What the AI is doing and what it has left to decide. */
class Review {
	state = $state.raw<ReviewState | null>(null);
	proposals = $state.raw<Proposal[]>([]);
	/** Designs drawn and not decided yet: they are accepted in their editor. */
	designs = $state.raw<DesignWaiting[]>([]);
	error = $state<string | null>(null);

	/** The last proposal accepted, to see where it was written and take it back. */
	accepted = $state.raw<{ proposal: Proposal; paths: string[]; error?: string } | null>(null);

	/** What has been left for later waits in Questions. */
	waiting = $derived(this.proposals.filter((p) => !p.later));
	conflicts = $derived(this.waiting.filter((p) => p.kind === 'conflict'));

	/** Listens to the state while the web is open. arrived: a review has opened that thread. */
	connect(arrived: (thread: string) => void): () => void {
		const source = new EventSource('/api/review');
		let finished: number | null | undefined;
		let thread: string | null | undefined;
		source.onmessage = (e) => {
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
		// EventSource reconnects on its own; meanwhile a stale state is not shown.
		source.onerror = () => (this.state = null);
		void this.load();
		return () => source.close();
	}

	async load() {
		try {
			[this.proposals, this.designs] = await Promise.all([api.proposals(), api.designsWaiting()]);
			this.error = null;
		} catch (e) {
			this.error = e instanceof Error ? e.message : String(e);
		}
	}

	/** Throws the error so each view can show it next to its proposal. */
	async resolve(proposal: Proposal, accept: boolean, version?: Version) {
		this.proposals = await api.resolveProposal(proposal.id, accept);
		if (accept && version) this.accepted = { proposal, paths: targets(version) };
		if (accept) await project.refresh();
	}

	async undo() {
		if (!this.accepted) return;
		try {
			this.proposals = await api.undoProposal(this.accepted.proposal.id);
			this.accepted = null;
			await project.refresh();
		} catch (e) {
			if (this.accepted) this.accepted = { ...this.accepted, error: e instanceof Error ? e.message : String(e) };
		}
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