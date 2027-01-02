import { api } from '#lib/api.ts';
import { editors } from '#lib/state/editors.svelte.ts';
import { pageOf } from '#lib/doc.ts';
import { panes } from '#lib/state/panes.svelte.ts';
import { project } from '#lib/state/project.svelte.ts';
import { review } from '#lib/state/review.svelte.ts';
import { MAX_MARKED, MAX_PASSAGES } from '#lib/passages.ts';
import type { ChatEvent, ChatMessage, ChatSession, ChatSessionMeta, Passage, Proposal, Question } from '#lib/types.ts';
import { belongs, type DesignDraft, type OnScreen } from '#lib/design.ts';
import { describeTool } from './activity.ts';
import { MAX_IMAGES, readImage, type Attached } from './images.ts';
import { readSSE } from './sse.ts';

interface Running {
	sessionId: string;
	tab: Tab;
	message: ChatMessage;
	/** What it is doing right now; null while writing the answer. */
	doing: string | null;
	/** The design it talks about. */
	design: string | null;
	/** It is drawing it. */
	drawing: boolean;
	startedAt: number;
	controller: AbortController;
}

/** A message, with where the person was and what they talked about when they sent it. */
export interface Outgoing {
	id: string;
	tab: Tab;
	text: string;
	images: Attached[];
	passages: Passage[];
	personality: string | null;
	effort: string | null;
	about?: string;
	design?: OnScreen;
	panes: string[];
}

const textOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
const THINKING = 'Thinking';
const CHECKING = 'Proposing what it said';
const OFFERING = 'Preparing answers to choose from';

const OPEN = 'projectbook:chat-tabs';

/** An open thread, with what the person is writing in it. */
export class Tab {
	/** null = new conversation; it is created on disk with the first message. */
	session = $state<ChatSession | null>(null);
	draft = $state('');
	/** Images that go with the next message. */
	attached = $state.raw<Attached[]>([]);
	/** Passages of the documents and designs that go with the next message. */
	marked = $state.raw<Passage[]>([]);
	/** Personality from the next message on. null: the one it starts with. */
	personality = $state<string | null>(null);
	/** Reasoning effort from the next message on. null: as the model comes. */
	effort = $state<string | null>(null);
	/** Finding of its review the next message talks about. undefined: not chosen. */
	about = $state<string | null | undefined>();
	/** Design the messages talk about, while its editor is open. */
	design = $state<string | null>(null);
	/** Message that did not get sent. */
	failed: { message: Outgoing; error: string } | null = null;

	constructor(session: ChatSession | null = null, personality: string | null = null) {
		this.session = session;
		this.personality = session?.personality ?? personality;
		this.effort = session?.effort ?? null;
	}
	get id() {
		return this.session?.id ?? null;
	}
}

export class Chat {
	sessions = $state.raw<ChatSessionMeta[]>([]);
	tabs = $state.raw<Tab[]>([]);
	/** The one seen, and the only one that talks to the model. Without any open, one that is still nowhere. */
	tab = $state.raw(new Tab());
	/** What was being written and chosen in the threads whose tab is closed. */
	private unsent = new Map<string, Pick<Tab, 'draft' | 'attached' | 'marked' | 'personality' | 'effort'>>();
	/** Finding or proposal a link leads to, inside its thread. */
	pointing = $state<{ id: string } | null>(null);
	/** Goes up when the person has to be able to write right away. */
	writing = $state(0);
	/** The local model attends one at a time: there is at most one answer in progress. */
	running = $state<Running | null>(null);
	/** What was sent while it answered, in the order it will be sent. */
	queue = $state.raw<Outgoing[]>([]);
	/** Address of the AI server. */
	url = $state('');
	model = $state<string | null>(null);
	/** Reasoning efforts it admits, from lowest to highest. */
	efforts = $state.raw<string[]>([]);
	error = $state<string | null>(null);
	loading = $state(true);
	/** What the panel shows: the list of threads or the conversation. */
	listing = $state(true);
	/** The panel is visible. */
	visible = $state(false);

	get current() { return this.tab.session; }
	get draft() { return this.tab.draft; }
	set draft(text) { this.tab.draft = text; }
	get attached() { return this.tab.attached; }
	set attached(images) { this.tab.attached = images; }
	get marked() { return this.tab.marked; }
	set marked(passages) { this.tab.marked = passages; }
	private set failed(failed: Tab['failed']) { this.tab.failed = failed; }

	get runningHere() {
		return this.running !== null && this.running.tab === this.tab;
	}

	async init() {
		this.loading = true;
		this.error = null;
		void this.checkServer();
		try {
			this.sessions = await api.chatSessions();
			await this.restore();
		} catch (e) {
			this.error = textOf(e);
		}
		this.loading = false;
		this.next();
	}

	async checkServer(): Promise<boolean> {
		try {
			const status = await api.chatStatus();
			this.url = status.url;
			this.model = status.model;
			this.efforts = status.efforts;
			if (!status.ok) this.error = status.error ?? 'The AI server is not responding.';
			return status.ok;
		} catch (e) {
			this.model = null;
			this.efforts = [];
			this.error = textOf(e);
			return false;
		}
	}

	async retry() {
		const { failed } = this.tab;
		this.error = null;
		if (!failed) return this.init();
		if (!(await this.checkServer())) return;
		// What the person has rewritten or taken out meanwhile is what counts.
		const rewritten = this.draft.trim() || this.attached.length || this.marked.length;
		const message: Outgoing = { ...failed.message, personality: this.tab.personality, effort: this.tab.effort, text: this.draft.trim() || failed.message.text, ...(rewritten ? { images: this.attached, passages: this.marked } : {}) };
		this.draft = '';
		this.attached = [];
		this.marked = [];
		this.tab.failed = null;
		// It goes before what was sent after it.
		this.queue = [message, ...this.queue];
		this.next();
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
	/** Something of a document or a design goes with the next message, in the conversation that is open. */
	mark(passage: Omit<Passage, 'id'>) {
		this.visible = true;
		if (this.listing) {
			if (this.tabs.includes(this.tab)) this.listing = false;
			else this.startNew();
		}
		this.error = null;
		if (this.marked.some((m) => m.path === passage.path && m.text === passage.text)) return;
		if (passage.text.length > MAX_MARKED) this.error = 'That is too long to mark. Choose a smaller part, or name the document in your message.';
		else if (this.marked.length >= MAX_PASSAGES) this.error = `A message carries at most ${MAX_PASSAGES} passages.`;
		else this.marked = [...this.marked, { ...passage, id: crypto.randomUUID() }];
		this.writing++;
	}
	unmark = (id: string) => (this.marked = this.marked.filter((m) => m.id !== id));
	detach = (id: string) => (this.attached = this.attached.filter((i) => i.id !== id));

	// --- Tabs ---

	/** The tabs that were open last time. They are not looked at until the person chooses one. */
	private async restore() {
		let ids: unknown = [];
		try {
			ids = JSON.parse(localStorage.getItem(OPEN) ?? '[]');
		} catch {
			// None then.
		}
		if (this.tabs.length || !Array.isArray(ids)) return;
		const known = ids.filter((id) => this.sessions.some((s) => s.id === id));
		const sessions = await Promise.all(known.map((id: string) => api.chatSession(id).catch(() => null)));
		if (!this.tabs.length) this.tabs = sessions.filter((s) => s !== null).map((s) => new Tab(s));
	}
	private remember() {
		try {
			localStorage.setItem(OPEN, JSON.stringify(this.tabs.map((t) => t.id).filter((id) => id)));
		} catch {
			// It is only a convenience.
		}
	}

	private keep({ id, draft, attached, marked, personality, effort }: Tab) {
		if (id) this.unsent.set(id, { draft, attached, marked, personality, effort });
	}

	private add(tab: Tab) {
		const before = tab.id && this.unsent.get(tab.id);
		if (before) Object.assign(tab, before);
		this.tabs = [...this.tabs, tab];
		this.remember();
	}

	show(tab: Tab) {
		if (!this.tabs.includes(tab)) this.add(tab);
		if (tab !== this.tab) this.error = tab.failed?.error ?? null;
		this.tab = tab;
		this.listing = false;
	}

	/** The thread stays in the list, with what was being written. What the AI asked in it and is left unanswered goes to Questions. */
	close(tab: Tab) {
		const at = this.tabs.indexOf(tab);
		if (at < 0) return;
		this.tabs = this.tabs.filter((t) => t !== tab);
		this.remember();
		if (tab.id) {
			if (tab.draft || tab.attached.length || tab.marked.length || tab.effort !== (tab.session?.effort ?? null) || tab.personality !== (tab.session?.personality ?? null)) this.keep(tab);
			else this.unsent.delete(tab.id);
		}
		this.leave(tab);
		if (tab !== this.tab) return;
		const next = this.tabs[Math.min(at, this.tabs.length - 1)];
		this.error = next?.failed?.error ?? null;
		this.tab = next ?? new Tab();
		if (!next) this.listing = true;
	}

	/** Closes the others, or the ones on one side. The one it is asked from is the one that stays in view. */
	closeRest(tab: Tab, which: 'others' | 'left' | 'right') {
		const at = this.tabs.indexOf(tab);
		const rest = this.tabs.filter((t, i) => (which === 'others' ? t !== tab : which === 'left' ? i < at : i > at));
		if (rest.includes(this.tab)) {
			const { listing } = this;
			this.show(tab);
			this.listing = listing;
		}
		for (const t of rest) this.close(t);
	}

	/** Every finding of the review is decided. */
	resolved = (session: ChatSessionMeta | null | undefined) => !!session?.by && review.loaded && !this.waitsIn(session.id);

	/** A review with everything decided closes its tab, once the person is no longer in it and nothing of theirs is left there. */
	tidy() {
		for (const t of this.tabs) {
			const inView = t === this.tab && !this.listing;
			const left = this.queuedIn(t).length || t.draft || t.attached.length || t.marked.length || t.session?.messages.at(-1)?.options?.length;
			if (!inView && !left && t !== this.running?.tab && this.resolved(t.session)) this.close(t);
		}
	}

	private leave(tab: Tab) {
		if (!tab.id || this.running?.tab === tab || this.queuedIn(tab).length || tab.session?.messages.at(-1)?.role !== 'assistant') return;
		// If it fails, the question is still in its conversation.
		api.leaveChatSession(tab.id).then((list) => project.setQuestions(list), () => {});
	}

	private tabOf = (id: string) => this.tabs.find((t) => t.id === id) ?? (this.running?.sessionId === id ? this.running.tab : this.queue.find((m) => m.tab.id === id)?.tab);

	open = (id: string) => this.guard(async () => {
		this.show(this.tabOf(id) ?? new Tab(await api.chatSession(id)));
		// A review that had not been opened is from now on in the list.
		this.sessions = this.sessions.map((s) => (s.id === id && s.unopened ? { ...s, unopened: false } : s));
	});

	/** What a review just found waits in its list. Its thread is not in the chat until the person opens it from there. */
	refresh = () => this.refreshList();

	/** A thread just made outside the chat, with what waits in it. */
	async bring(id: string) {
		await Promise.all([this.refreshList(), review.load()]);
		this.visible = true;
		await this.open(id);
	}

	/** The thread where something is decided, right at it. */
	async reveal(proposal: Pick<Proposal, 'id' | 'session'>) {
		this.visible = true;
		if (!proposal.session) return;
		await this.open(proposal.session);
		if (!this.error) this.pointing = { id: proposal.id };
	}

	/** The conversation about a question: the one it already had or a new one, where the AI starts by explaining it. */
	discuss = (question: Question) => this.guard(async () => {
		this.visible = true;
		// What a review found is talked over where it was found.
		const finding = review.proposals.find((p) => p.id === question.finding);
		if (finding) {
			await this.reveal(finding);
			this.tab.about = finding.id;
			return;
		}
		const old = question.talk && this.sessions.some((s) => s.id === question.talk) ? question.talk : null;
		if (old) await this.open(old);
		if (old && (this.error || this.current?.messages.length || this.queuedIn(this.tab).length || this.runningHere)) {
			const asked = this.current?.messages.find((m) => m.role === 'user' && m.content.includes(`"${question.title}"`)) ?? this.current?.messages[0];
			if (!this.error && asked) this.pointing = { id: asked.id };
			return;
		}
		if (!old) {
			const session = await api.createChatSession(null, null, 'questions');
			project.setQuestions(await api.changeQuestion(question.id, { talk: session.id }));
			this.show(new Tab(session));
			this.sessions = [session, ...this.sessions];
		}
		const answers = question.answers.map((a) => `- ${a.label}`).join('\n');
		await this.send([
			`Help me decide this question: "${question.title}"`,
			answers && `The answers suggested are:\n${answers}`,
			`${question.target ? `The answer goes in ${question.target}. ` : ''}Explain in a few words what changes with each answer and which one you would choose. Do not propose any change until I choose.`
		].filter(Boolean).join('\n\n'));
	});

	/** Where a change to a design is asked for: the thread that is already about it or a new one. */
	askDesign = (path: string, drafts: DesignDraft[]) => this.guard(async () => {
		this.visible = true;
		const tab = this.tab.design === path && this.tabs.includes(this.tab) ? this.tab : this.tabs.find((t) => t.design === path);
		const old = drafts.map((d) => d.talk ?? d.session).find((id) => id && this.sessions.some((s) => s.id === id));
		if (tab) this.show(tab);
		else if (old) await this.open(old);
		else this.startNew();
		if (this.error) return;
		this.tab.design = path;
		this.writing++;
	});

	/** The conversation about a proposal of the design editor: the one it already had or a new one. What it changes there changes that proposal. */
	discussDesign = (path: string, draft: DesignDraft) => this.guard(async () => {
		this.visible = true;
		const old = [draft.talk, draft.session].find((id) => id && this.sessions.some((s) => s.id === id));
		if (old) {
			await this.open(old);
			if (this.error) return;
			this.tab.design = path;
			this.writing++;
			return;
		}
		const session = await api.createChatSession();
		await api.talkOverDesign(path, draft.id, session.id);
		void review.load();
		this.show(new Tab(session));
		this.sessions = [session, ...this.sessions];
		this.tab.design = path;
		const answers = draft.note?.answers.map((a) => `- ${a}`).join('\n');
		await this.send([
			`Let's talk about the proposal that waits in the design ${path}. I asked for: "${draft.request}"`,
			draft.note && `You asked me: "${draft.note.question}"${answers ? `\n${answers}` : ''}`,
			`Read the design first: you will see the proposal. ${draft.note ? 'Explain in a few words what changes with each answer and which one you would choose' : 'Tell me in a few words what you would improve'}. Do not change it until I choose.`
		].filter(Boolean).join('\n\n'));
	});

	/** A new thread that nobody has written in yet is used again. */
	startNew(personality: string | null = null) {
		const blank = this.tabs.find((t) => !t.session && !t.draft && !t.attached.length && !t.marked.length && t !== this.running?.tab && !this.queuedIn(t).length);
		if (blank) Object.assign(blank, { personality, design: null, effort: null });
		this.show(blank ?? new Tab(null, personality));
	}

	remove = (id: string) =>
		this.guard(async () => {
			project.setQuestions(await api.removeChatSession(id));
			const tab = this.tabOf(id);
			this.queue = this.queue.filter((m) => m.tab !== tab);
			if (tab) {
				// It no longer exists: there is nothing left to leave.
				tab.session = null;
				tab.draft = '';
				tab.attached = [];
				tab.marked = [];
				const { listing } = this;
				this.close(tab);
				this.listing = listing;
			}
			this.unsent.delete(id);
			// What it left waiting may have opened a thread of its own.
			await this.refreshList();
			await review.load();
		});

	stop() {
		this.running?.controller.abort();
	}

	// --- The queue: the model attends one message at a time ---

	queuedIn = (tab: Tab) => this.queue.filter((m) => m.tab === tab);

	/** With the AI busy it waits its turn, with the place it was written from. */
	async send(text: string, images: Attached[] = [], passages: Passage[] = []) {
		text = text.trim();
		if (!text && !images.length && !passages.length) return;
		const { tab } = this;
		this.show(tab);
		this.error = null;
		tab.failed = null;
		const message: Outgoing = {
			id: crypto.randomUUID(), tab, text, images, passages, personality: tab.personality, effort: tab.effort,
			about: this.aboutOf(tab)?.id, design: $state.snapshot(editors.of(tab.design)?.screen) as OnScreen | undefined, panes: [...panes.inView]
		};
		this.queue = [...this.queue, message];
		if (!this.running) return this.next();
		// A new thread is created now, so that closing its tab does not hide it.
		if (tab.session) return;
		try {
			await this.create(tab);
		} catch {
			// It is tried again when its turn comes.
		}
	}

	/** Takes it out before it is sent. What it said goes back to the composer. */
	unqueue(id: string) {
		const message = this.queue.find((m) => m.id === id);
		if (!message) return;
		this.queue = this.queue.filter((m) => m !== message);
		const { tab } = message;
		tab.draft = [message.text, tab.draft].filter((t) => t.trim()).join('\n\n');
		tab.attached = [...message.images, ...tab.attached].slice(0, MAX_IMAGES);
		tab.marked = [...message.passages, ...tab.marked].slice(0, MAX_PASSAGES);
	}

	/** Sends the first one that can go. In a thread where one failed, the ones after it wait for it. */
	private next() {
		const message = !this.running && this.queue.find((m) => !m.tab.failed);
		if (!message) return;
		this.queue = this.queue.filter((m) => m !== message);
		void this.deliver(message).then(async (sent) => {
			// With the server down the rest would fail too: they wait for Retry or for another message.
			if (sent || (this.queue.length && (await api.chatStatus().catch(() => null))?.ok)) this.next();
		});
	}

	private creating = new Map<Tab, Promise<void>>();
	private create(tab: Tab): Promise<void> {
		const now = this.creating.get(tab) ?? (async () => {
			tab.session = await api.createChatSession(null, tab.personality);
			this.sessions = [tab.session, ...this.sessions];
			this.remember();
		})().finally(() => this.creating.delete(tab));
		this.creating.set(tab, now);
		return now;
	}

	/** Whether it got to the server. */
	private async deliver(outgoing: Outgoing): Promise<boolean> {
		const { tab, text, images, passages, personality, effort, about, design } = outgoing;
		if (tab === this.tab) this.error = null;
		const controller = new AbortController();
		const now = () => new Date().toISOString();
		const userMessage: ChatMessage = { id: outgoing.id, role: 'user', content: text, at: now(), ...(images.length ? { images: images.map(({ id, name, url }) => ({ id, name, url })) } : {}), ...(passages.length ? { passages } : {}) };
		// The turn is taken before the first wait, so a double Enter does not send twice.
		this.running = {
			sessionId: tab.id ?? '', tab, doing: THINKING, design: design?.path ?? null, drawing: false, startedAt: Date.now(), controller,
			message: { id: crypto.randomUUID(), role: 'assistant', content: '', at: '', tools: [] }
		};
		const running = this.running;
		let accepted = false;
		try {
			if (!tab.session) {
				await this.create(tab);
				running.sessionId = tab.id!;
			}
			tab.session!.messages.push(userMessage);
			const res = await fetch(`/api/chat/sessions/${running.sessionId}/messages`, {
				method: 'POST', signal: controller.signal,
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ content: text, personality, effort, panes: outgoing.panes, ...(about ? { about } : {}), ...(design ? { design } : {}), passages, images: images.map((i) => ({ name: i.name, data: i.url.slice(i.url.indexOf(',') + 1) })) })
			});
			if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.message ?? `Error ${res.status}`);
			accepted = true;
			Object.assign(tab.session!, { personality, effort });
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
				if (tab.session) tab.session.messages = tab.session.messages.filter((m) => m.id !== userMessage.id);
				tab.draft ||= text;
				if (!tab.attached.length) tab.attached = images;
				if (!tab.marked.length) tab.marked = passages;
				tab.failed = { message: outgoing, error: textOf(e) };
				if (!this.tabs.includes(tab)) this.keep(tab);
				if (tab === this.tab) this.error = textOf(e);
				this.running = null;
				return false;
			}
		}
		running.message.at ||= now();
		if (tab.session && !tab.session.messages.some((m) => m.id === running.message.id)) tab.session.messages.push(running.message);
		this.running = null;
		if (!this.tabs.includes(tab)) this.leave(tab);
		// A tool may have finished just as the answer was stopped.
		if (controller.signal.aborted) void review.load();
		await this.refreshList();
		return true;
	}

	/** How many things a thread has to decide. */
	waitsIn = (id: string) => review.waiting.filter((p) => p.session === id).length + review.designs.filter((d) => belongs(d, id)).length;

	/** The finding the next message talks about. With a single one waiting there is no doubt which. */
	aboutOf(tab = this.tab): Proposal | null {
		const open = tab.id ? review.proposals.filter((p) => p.by && p.session === tab.id) : [];
		return open.find((p) => p.id === tab.about) ?? (tab.about !== null && open.length === 1 ? open[0] : null);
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
				running.drawing = event.name === 'draw_design';
				break;
			case 'tool-end':
				message.tools!.push(event.run);
				if (event.run.name === 'withdraw_finding' && event.run.ok) {
					void review.load();
					void project.loadQuestions();
				}
				running.doing = THINKING;
				running.drawing = false;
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

/** Opens a new conversation with that message. If the AI is answering something else, it waits its turn. */
function ask(text: string, personality: string | null = null) {
	chat.visible = true;
	chat.startNew(personality);
	void chat.send(text);
}

export const critique = (title: string, path: string | null) =>
	ask(`Critique "${title}"${path ? ` (${path})` : ''}. Tell me what does not convince you, what points of friction it will have for whoever uses it, and what you would change.`, 'critic');

/** A design goes back to the look the others share. */
export const bringToLook = (path: string, why: string) =>
	ask(`The design ${path} does not follow the shared look of design.css. ${why}. Read it and bring it to the shared look: its colors and its type come from the variables of design.css, and what it contains stays as it is. Propose the change so I can accept it.`);

export const interview = () => ask('Interview me to complete what is missing from the project.');