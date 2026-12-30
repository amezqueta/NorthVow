import { api } from '#lib/api.ts';
import { pageOf } from '#lib/doc.ts';
import { panes } from '#lib/state/panes.svelte.ts';
import { project } from '#lib/state/project.svelte.ts';
import { review } from '#lib/state/review.svelte.ts';
import type { ChatEvent, ChatMessage, ChatSession, ChatSessionMeta, Question } from '#lib/types.ts';
import type { DesignDraft } from '#lib/design.ts';
import { describeTool } from './activity.ts';
import { MAX_IMAGES, readImage, type Attached } from './images.ts';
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
const CHECKING = 'Proposing what it said';
const OFFERING = 'Preparing answers to choose from';

export class Chat {
	sessions = $state.raw<ChatSessionMeta[]>([]);
	/** null = new conversation; it is created on disk with the first message. */
	current = $state<ChatSession | null>(null);
	/** The local model attends one at a time: there is at most one answer in progress. */
	running = $state<Running | null>(null);
	/** Address of the AI server. */
	url = $state('');
	model = $state<string | null>(null);
	error = $state<string | null>(null);
	loading = $state(true);
	draft = $state('');
	/** Images that go with the next message. */
	attached = $state.raw<Attached[]>([]);
	/** Personality the next new conversation is created with. */
	personality = $state<string | null>(null);
	/** What the panel shows: the list of threads or the conversation. */
	listing = $state(true);
	/** The panel is visible. */
	visible = $state(false);
	/** Message that did not get sent. */
	private failed: { text: string; images: Attached[] } | null = null;

	get runningHere() {
		return this.running !== null && this.running.sessionId === this.current?.id;
	}

	async init() {
		this.loading = true;
		this.error = null;
		void this.checkServer();
		try {
			this.sessions = await api.chatSessions();
		} catch (e) {
			this.error = textOf(e);
		}
		this.loading = false;
	}

	async checkServer(): Promise<boolean> {
		try {
			const status = await api.chatStatus();
			this.url = status.url;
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
		const failed = this.failed;
		this.error = null;
		if (!failed) return this.init();
		if (!(await this.checkServer())) return;
		// What the person has rewritten or taken out meanwhile is what counts.
		const text = this.draft.trim() || failed.text;
		const images = this.draft.trim() || this.attached.length ? this.attached : failed.images;
		this.draft = '';
		this.attached = [];
		await this.send(text, images);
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

	/** Images pasted or chosen, for the next message. */
	async attach(files: { name: string; blob: Blob }[]) {
		this.error = null;
		this.failed = null;
		for (const { name, blob } of files) {
			if (this.attached.length >= MAX_IMAGES) {
				this.error = `A message carries at most ${MAX_IMAGES} images.`;
				return;
			}
			const image = await readImage(name, blob).catch(() => null);
			if (image) this.attached = [...this.attached, image];
			else this.error = `"${name}" could not be read as an image.`;
		}
	}
	detach = (id: string) => (this.attached = this.attached.filter((i) => i.id !== id));

	open = (id: string) => this.guard(async () => {
		if (id !== this.current?.id) {
			const next = await api.chatSession(id);
			this.leave();
			this.current = next;
		}
		this.listing = false;
	});

	/** What the AI asked in this conversation and is left unanswered goes to Questions. */
	private leave() {
		const last = this.current?.messages.at(-1);
		if (!this.current || this.runningHere || last?.role !== 'assistant') return;
		// If it fails, the question is still in its conversation.
		api.leaveChatSession(this.current.id).then((list) => project.setQuestions(list), () => {});
	}

	/** The conversation about a question: the one it already had or a new one, where the AI starts by explaining it. */
	discuss = (question: Question) => this.guard(async () => {
		this.visible = true;
		if (this.running) return;
		const old = question.talk && this.sessions.some((s) => s.id === question.talk) ? question.talk : null;
		if (old) await this.open(old);
		if (old && (this.error || this.current?.messages.length)) return;
		if (!old) {
			const session = await api.createChatSession();
			project.setQuestions(await api.changeQuestion(question.id, { talk: session.id }));
			this.leave();
			this.current = session;
			this.sessions = [session, ...this.sessions];
		}
		const answers = question.answers.map((a) => `- ${a.label}`).join('\n');
		await this.send([
			`Help me decide this question: "${question.title}"`,
			answers && `The answers suggested are:\n${answers}`,
			`${question.target ? `The answer goes in ${question.target}. ` : ''}Explain in a few words what changes with each answer and which one you would choose. Do not propose any change until I choose.`
		].filter(Boolean).join('\n\n'));
	});

	/** The conversation about a proposal of the design editor: the one it already had or a new one. What it changes there changes that proposal. */
	discussDesign = (path: string, draft: DesignDraft) => this.guard(async () => {
		this.visible = true;
		if (this.running) return;
		const old = [draft.talk, draft.session].find((id) => id && this.sessions.some((s) => s.id === id));
		if (old) return this.open(old);
		const session = await api.createChatSession();
		await api.talkOverDesign(path, draft.id, session.id);
		void review.load();
		this.leave();
		this.current = session;
		this.sessions = [session, ...this.sessions];
		const answers = draft.note?.answers.map((a) => `- ${a}`).join('\n');
		await this.send([
			`Let's talk about the proposal that waits in the design ${path}. I asked for: "${draft.request}"`,
			draft.note && `You asked me: "${draft.note.question}"${answers ? `\n${answers}` : ''}`,
			`Read the design first: you will see the proposal. ${draft.note ? 'Explain in a few words what changes with each answer and which one you would choose' : 'Tell me in a few words what you would improve'}. Do not change it until I choose.`
		].filter(Boolean).join('\n\n'));
	});

	startNew() {
		this.listing = false;
		this.leave();
		this.personality = null;
		this.current = null;
		this.error = null;
		this.failed = null;
	}

	remove = (id: string) =>
		this.guard(async () => {
			project.setQuestions(await api.removeChatSession(id));
			if (this.current?.id === id) this.current = null;
			this.sessions = this.sessions.filter((s) => s.id !== id);
		});

	stop() {
		this.running?.controller.abort();
	}

	async send(text: string, images: Attached[] = []) {
		text = text.trim();
		if ((!text && !images.length) || this.running) return;
		this.listing = false;
		this.error = null;
		this.failed = null;
		const controller = new AbortController();
		const now = () => new Date().toISOString();
		const userMessage: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: text, at: now(), ...(images.length ? { images: images.map(({ id, name, url }) => ({ id, name, url })) } : {}) };
		// The turn is taken before the first wait, so a double Enter does not send twice.
		this.running = {
			sessionId: this.current?.id ?? '', doing: THINKING, startedAt: Date.now(), controller,
			message: { id: crypto.randomUUID(), role: 'assistant', content: '', at: '', tools: [] }
		};
		const running = this.running;
		let accepted = false;
		try {
			if (!this.current) {
				this.current = await api.createChatSession(null, this.personality);
				running.sessionId = this.current.id;
				this.sessions = [this.current, ...this.sessions];
			}
			this.current.messages.push(userMessage);
			const res = await fetch(`/api/chat/sessions/${running.sessionId}/messages`, {
				method: 'POST', signal: controller.signal,
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ content: text, panes: panes.inView, images: images.map((i) => ({ name: i.name, data: i.url.slice(i.url.indexOf(',') + 1) })) })
			});
			if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.message ?? `Error ${res.status}`);
			accepted = true;
			// The server has already set the title from the first message.
			void this.refreshList();
			if (project.questions.some((q) => q.session === running.sessionId)) void project.loadQuestions();
			let done = false;
			for await (const data of readSSE(res.body)) {
				const event: ChatEvent = JSON.parse(data);
				if (event.type === 'refused') {
					accepted = false;
					throw new Error(event.message);
				}
				this.apply(running, event);
				done ||= event.type === 'done';
			}
			if (!done) running.message.error ??= 'The connection dropped before it finished.';
		} catch (e) {
			// While the options were being prepared, the answer was already complete.
			if (controller.signal.aborted) running.message.error = running.doing === OFFERING ? undefined : 'Answer stopped.';
			else if (accepted) running.message.error = `The connection dropped: ${textOf(e)}`;
			else {
				// Nothing was saved: the text and the images go back to the box so they are not lost.
				if (this.current && this.current.id === running.sessionId) {
					this.current.messages = this.current.messages.filter((m) => m.id !== userMessage.id);
				}
				this.draft ||= text;
				if (!this.attached.length) this.attached = images;
				this.failed = { text, images };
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
			case 'checking':
				running.doing = CHECKING;
				break;
			case 'options':
				running.doing = OFFERING;
				break;
			case 'proposed':
				void review.load();
				// Unsaved work is never asked to give way: the design is still reached from its message.
				if (event.design && !panes.loses(null)) void panes.open(panes.main.id, pageOf(event.design), true);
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