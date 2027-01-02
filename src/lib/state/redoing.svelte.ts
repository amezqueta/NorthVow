import { api } from '#lib/api.ts';
import type { Question } from '#lib/types.ts';
import { review } from './review.svelte.ts';
import { designing } from './designing.svelte.ts';

interface Redo {
	/** Id of the question. */
	id: string;
	path: string;
	question: string;
	request: string;
	answer: string;
	state: 'waiting' | 'working' | 'failed' | 'done';
	error?: string;
}

/** Designs that are redone because the question they left was answered in Questions. One at a time: the AI does one thing at a time. */
class Redoing {
	list = $state<Redo[]>([]);

	start({ id, title, design }: Question, answer: string) {
		if (!design) return;
		this.list = [...this.list.filter((r) => r.id !== id), { id, path: design.path, question: title, request: design.request, answer, state: 'waiting' }];
		void this.next();
	}

	retry(id: string) {
		const redo = this.list.find((r) => r.id === id);
		if (redo) redo.state = 'waiting';
		void this.next();
	}

	/** The answer was taken back, or the person no longer wants it. */
	drop(id: string) {
		if (this.list.find((r) => r.id === id)?.state === 'working') designing.stop();
		this.list = this.list.filter((r) => r.id !== id);
	}

	/** Called again when the AI finishes what it was drawing. */
	async next() {
		const redo = this.list.find((r) => r.state === 'waiting');
		if (!redo || designing.since) return;
		redo.state = 'working';
		const signal = designing.start(`Redoing ${redo.path.split('/').at(-1)} with your answer`);
		try {
			await api.redoDesign(redo.path, { request: redo.request, question: redo.question, answer: redo.answer }, signal);
			redo.state = 'done';
			void review.load();
		} catch (e) {
			redo.error = signal.aborted ? 'You stopped it.' : e instanceof Error ? e.message : String(e);
			redo.state = 'failed';
		} finally {
			designing.end();
		}
	}
}

export const redoing = new Redoing();
