import { api } from '#lib/api.ts';
import { pathsOf } from '#lib/components/map/tree.ts';
import { targets, type Version } from '#lib/components/pages/proposals.ts';
import { readSSE } from '#lib/components/chat/sse.ts';
import type { DesignWaiting } from '#lib/design.ts';
import type { AskEvent, Proposal, ReviewState } from '#lib/types.ts';
import { project } from './project.svelte.ts';

interface Asking {
	question: string;
	text: string;
	since: number;
	error: string | null;
	controller: AbortController;
}

/** What the AI is doing and what it has left to decide. */
class Review {
	state = $state.raw<ReviewState | null>(null);
	proposals = $state.raw<Proposal[]>([]);
	/** Designs drawn and not decided yet: they are accepted in their editor. */
	designs = $state.raw<DesignWaiting[]>([]);
	error = $state<string | null>(null);
	/** Questions in progress or that have failed, per proposal. They survive changing page. */
	asking = $state<Record<string, Asking>>({});

	/** The last proposal accepted, to see where it was written and take it back. inChat: it was accepted in the chat. */
	accepted = $state.raw<{ proposal: Proposal; paths: string[]; inChat: boolean; error?: string } | null>(null);

	conflicts = $derived(this.proposals.filter((p) => p.kind === 'conflict'));

	/** Listens to the state while the web is open. */
	connect(): () => void {
		const source = new EventSource('/api/review');
		let finished: number | null | undefined;
		source.onmessage = (e) => {
			const next: ReviewState = JSON.parse(e.data);
			if (next.finishedAt !== finished) void this.load();
			finished = next.finishedAt;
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
	async resolve(proposal: Proposal, accept: boolean, version?: Version, inChat = false) {
		this.proposals = await api.resolveProposal(proposal.id, accept, version?.answer);
		this.stopAsking(proposal.id);
		if (accept && version) this.accepted = { proposal, paths: targets(version), inChat };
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

	/** It is true, but it is not yet known what to do: it moves to Questions. */
	async leave(id: string) {
		this.proposals = await api.leaveAsQuestion(id);
		this.stopAsking(id);
		await project.refresh();
	}

	/** Asks something about a proposal. false if it could not be answered. */
	async ask(id: string, question: string): Promise<boolean> {
		this.asking[id] = { question, text: '', since: Date.now(), error: null, controller: new AbortController() };
		const mine = this.asking[id];
		const { signal } = mine.controller;
		try {
			const res = await fetch('/api/proposals/ask', {
				method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, question })
			});
			if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.message ?? `Error ${res.status}`);
			for await (const data of readSSE(res.body)) {
				const event: AskEvent = JSON.parse(data);
				if (event.type === 'delta') mine.text += event.text;
				else if (event.type === 'error') throw new Error(event.message);
				else {
					this.proposals = event.proposals;
					delete this.asking[id];
					return true;
				}
			}
			throw new Error('The connection dropped before finishing.');
		} catch (e) {
			if (!signal.aborted) mine.error = e instanceof Error ? e.message : String(e);
			return false;
		}
	}

	stopAsking(id: string) {
		this.asking[id]?.controller.abort();
		delete this.asking[id];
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