import { api } from '#lib/api.ts';
import { review } from '#lib/state/review.svelte.ts';
import type { ChatEvent, ChatMessage, ChatSession, ChatSessionMeta } from '#lib/types.ts';
import { describeTool } from './activity.ts';
import { readSSE } from './sse.ts';

interface Running {
	sessionId: string;
	message: ChatMessage;
	/** What it is doing right now; null while writing the answer. */
	doing: string | null;
	startedAt: number;
	controller: AbortController;
}

const textOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
const THINKING = 'Thinking';

export class Chat {
	sessions = $state.raw<ChatSessionMeta[]>([]);
	/** null = new conversation; it is created on disk with the first message. */
	current = $state<ChatSession | null>(null);
	/** The local model attends one at a time: there is at most one answer in progress. */
	running = $state<Running | null>(null);
	model = $state<string | null>(null);
	error = $state<string | null>(null);
	loading = $state(true);
	draft = $state('');
	/** The panel is visible. */
	visible = $state(false);
	/** Message that did not get sent. */
	private failed: string | null = null;

	get runningHere() {
		return this.running !== null && this.running.sessionId === this.current?.id;
	}

	async init() {
		this.loading = true;
		this.error = null;
		void this.checkServer();
		try {
			this.sessions = await api.chatSessions();
			if (!this.current && this.sessions.length) this.current = await api.chatSession(this.sessions[0].id);
		} catch (e) {
			this.error = textOf(e);
		}
		this.loading = false;
	}

	async checkServer(): Promise<boolean> {
		try {
			const status = await api.chatStatus();
			this.model = status.model;
			if (!status.ok) this.error = status.error ?? 'The AI server is not responding.';
			return status.ok;
		} catch (e) {
			this.model = null;
			this.error = textOf(e);
			return false;
		}
	}

	async retry() {
		const text = this.failed;
		this.error = null;
		if (text === null) return this.init();
		if (!(await this.checkServer())) return;
		if (this.draft === text) this.draft = '';
		await this.send(text);
	}

	/** Conversations in tree order: each subsection under its parent. */
	get tree(): { session: ChatSessionMeta; depth: number }[] {
		const ids = new Set(this.sessions.map((s) => s.id));
		const walk = (parentId: string | null, depth: number): { session: ChatSessionMeta; depth: number }[] =>
			this.sessions
				.filter((s) => (s.parentId && ids.has(s.parentId) ? s.parentId : null) === parentId)
				.flatMap((session) => [{ session, depth }, ...walk(session.id, depth + 1)]);
		return walk(null, 0);
	}

	private async guard(action: () => Promise<void>) {
		this.error = null;
		this.failed = null;
		try {
			await action();
		} catch (e) {
			this.error = textOf(e);
		}
	}

	open = (id: string) => this.guard(async () => { this.current = await api.chatSession(id); });

	startNew() {
		this.current = null;
		this.error = null;
		this.failed = null;
	}

	startSubsection = () =>
		this.guard(async () => {
			if (!this.current) return;
			this.current = await api.createChatSession(this.current.id);
			this.sessions = await api.chatSessions();
		});

	reset = () =>
		this.guard(async () => {
			if (!this.current) return;
			this.current = await api.resetChatSession(this.current.id);
			this.sessions = await api.chatSessions();
		});

	stop() {
		this.running?.controller.abort();
	}

	async send(text: string) {
		text = text.trim();
		if (!text || this.running) return;
		this.error = null;
		this.failed = null;
		const controller = new AbortController();
		const now = () => new Date().toISOString();
		const userMessage: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: text, at: now() };
		// The turn is taken before the first wait, so a double Enter does not send twice.
		this.running = {
			sessionId: this.current?.id ?? '', doing: THINKING, startedAt: Date.now(), controller,
			message: { id: crypto.randomUUID(), role: 'assistant', content: '', at: '', tools: [] }
		};
		const running = this.running;
		let accepted = false;
		try {
			if (!this.current) {
				this.current = await api.createChatSession();
				running.sessionId = this.current.id;
				this.sessions = [this.current, ...this.sessions];
			}
			this.current.messages.push(userMessage);
			const res = await fetch(`/api/chat/sessions/${running.sessionId}/messages`, {
				method: 'POST', signal: controller.signal,
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ content: text })
			});
			if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.message ?? `Error ${res.status}`);
			accepted = true;
			// The server has already set the title from the first message.
			void this.refreshList();
			let done = false;
			for await (const data of readSSE(res.body)) {
				const event: ChatEvent = JSON.parse(data);
				this.apply(running, event);
				done ||= event.type === 'done';
			}
			if (!done) running.message.error ??= 'The connection dropped before it finished.';
		} catch (e) {
			if (controller.signal.aborted) running.message.error = 'Answer stopped.';
			else if (accepted) running.message.error = `The connection dropped: ${textOf(e)}`;
			else {
				// Nothing was saved: the text goes back to the box so it is not lost.
				if (this.current && this.current.id === running.sessionId) {
					this.current.messages = this.current.messages.filter((m) => m.id !== userMessage.id);
				}
				this.draft ||= text;
				this.failed = text;
				this.error = textOf(e);
				this.running = null;
				return;
			}
		}
		running.message.at ||= now();
		if (this.current?.id === running.sessionId && !this.current.messages.some((m) => m.id === running.message.id)) {
			this.current.messages.push(running.message);
		}
		this.running = null;
		// A tool may have finished just as the answer was stopped.
		if (controller.signal.aborted) void review.load();
		await this.refreshList();
	}

	private async refreshList() {
		this.sessions = await api.chatSessions().catch(() => this.sessions);
	}

	private apply(running: Running, event: ChatEvent) {
		const { message } = running;
		switch (event.type) {
			case 'delta':
				message.content += event.text;
				running.doing = null;
				break;
			case 'tool-start':
				running.doing = describeTool(event.name, event.args, 'doing');
				break;
			case 'tool-end':
				message.tools!.push(event.run);
				running.doing = THINKING;
				break;
			case 'proposed':
				void review.load();
				break;
			case 'error':
				message.error = event.message;
				break;
			case 'done':
				running.message = event.message;
				break;
		}
	}
}

export const chat = new Chat();

/** Opens a new conversation with that message. If the AI is answering something else, it leaves it written. */
function ask(text: string) {
	chat.visible = true;
	if (chat.running) {
		chat.draft ||= text;
		return;
	}
	chat.startNew();
	void chat.send(text);
}

export const critique = (title: string, path: string | null) =>
	ask(`Critique "${title}"${path ? ` (${path})` : ''}. Tell me what does not convince you, what points of friction it will have for whoever uses it, and what you would change.`);

export const interview = () => ask('Interview me to complete what is missing from the project.');