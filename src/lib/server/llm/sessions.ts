import { randomUUID } from 'node:crypto';
import { readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ChatMessage, ChatSession, ChatSessionMeta, Proposal, Reviewer } from '#lib/types.ts';
import { cacheDir } from './cache.ts';
import { AppError } from '#lib/server/http.ts';
import { personalityOf, STANDARD } from '#lib/personalities.ts';
import { endsAsking, questionOf } from '#lib/options.ts';
import { copyFolder, dropFolder } from './images.ts';
import { quotesOf, rehome } from '#lib/server/proposals.ts';
import { addQuestion, listQuestions } from '#lib/server/questions.ts';

/**
 * A subsection stores in `inherited` a copy of the mother conversation (with whatever she had inherited)
 * as it was when it was created. The model receives it before the own messages; what is written afterwards
 * in the mother does not affect it, nor does deleting her.
 */
export interface StoredSession extends ChatSession {
	inherited: ChatMessage[];
	/** Last answer whose question went to Questions, so it does not go twice. */
	left?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const emptyTitle = (parentId: string | null) => (parentId ? 'New subsection' : 'New conversation');

async function fileOf(id: string): Promise<string> {
	if (!UUID.test(id)) throw new AppError('The conversation identifier is not valid.', 400);
	return path.join(await cacheDir('chat'), `${id}.json`);
}

export async function loadSession(id: string): Promise<StoredSession> {
	const file = await fileOf(id);
	let text: string;
	try {
		text = await readFile(file, 'utf8');
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new AppError('That conversation does not exist.', 404);
		throw e;
	}
	try {
		return JSON.parse(text);
	} catch {
		throw new AppError(`The conversation file is damaged: ${file}`, 500);
	}
}

export async function saveSession(session: StoredSession, at = new Date().toISOString()): Promise<void> {
	const file = await fileOf(session.id);
	session.updatedAt = at;
	const tmp = `${file}.${randomUUID()}.tmp`;
	await writeFile(tmp, JSON.stringify(session, null, '\t'));
	for (let attempt = 1; ; attempt++) {
		try {
			return await rename(tmp, file);
		} catch (e) {
			// Windows rejects the rename while another process is reading the file.
			if (attempt === 5) throw e;
			await new Promise((r) => setTimeout(r, 30 * attempt));
		}
	}
}

/** How the message that opens the conversation about a question starts: the ones from before do not say where they come from. */
const ABOUT_QUESTION = /^Help me decide this question: "/;

/** What can be chosen for a thread. */
export const isPersonality = (id: string) => id === STANDARD.id || !!personalityOf(id);

const metaOf = ({ id, title, personality, by, effort, from, unopened, parentId, createdAt, updatedAt, messages }: StoredSession): ChatSessionMeta => ({
	// The ones from before have none.
	id, title, personality: personality && isPersonality(personality) ? personality : null, by: by ?? null, effort: effort ?? null, from: from ?? (ABOUT_QUESTION.test(messages[0]?.content ?? '') ? 'questions' : null), ...(unopened ? { unopened } : {}), parentId, createdAt, updatedAt
});

/** The person opens it. */
export async function openSession(id: string): Promise<StoredSession> {
	const session = await loadSession(id);
	if (session.unopened) {
		delete session.unopened;
		await saveSession(session, session.updatedAt);
	}
	return session;
}

export const publicSession = (s: StoredSession): ChatSession => ({ ...metaOf(s), messages: s.messages });

export async function listSessions(): Promise<ChatSessionMeta[]> {
	await keepWaiting();
	const names = await fileNames();
	const sessions = await Promise.all(names.map((n) => loadSession(n.slice(0, -5)).catch(() => null)));
	return sessions
		.filter((s) => s !== null)
		.map(metaOf)
		.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

const fileNames = async () => (await readdir(await cacheDir('chat'))).filter((n) => n.endsWith('.json'));

/** A thread that opens with what waits to be decided, each thing in its own message. unopened: it is not in the chat until the person opens it. */
export async function createThread(id: string, title: string, by: Reviewer | null, found: Proposal[], unopened = false): Promise<void> {
	const at = new Date().toISOString();
	await saveSession({
		id, title: titleFrom(title), personality: null, by, effort: null, from: null, ...(unopened ? { unopened } : {}), parentId: null, createdAt: at, updatedAt: at, inherited: [],
		messages: found.map((p): ChatMessage => ({ id: randomUUID(), role: 'assistant', at, finding: p.id, content: [`**${p.title}**`, p.why, quotesOf(p)].filter(Boolean).join('\n\n') }))
	});
}

/** What a deleted conversation left waiting is decided in a thread of its own. */
async function keepWaiting(): Promise<void> {
	const id = randomUUID();
	await rehome(async () => (await fileNames()).map((n) => n.slice(0, -5)), id, (lost) => createThread(id, 'What still waits', null, lost));
}

/** A subsection goes on with the personality and the effort of its mother. */
export async function createSession(parentId: string | null, personality: string | null = null, from: StoredSession['from'] = null): Promise<StoredSession> {
	const parent = parentId ? await loadSession(parentId) : null;
	if (personality && !isPersonality(personality)) throw new AppError('That personality does not exist.', 400);
	const now = new Date().toISOString();
	const session: StoredSession = {
		id: randomUUID(), title: emptyTitle(parentId), personality: parent ? (parent.personality ?? null) : personality, by: parent?.by ?? null, effort: parent?.effort ?? null, from, parentId, createdAt: now, updatedAt: now, messages: [],
		inherited: parent ? [...parent.inherited, ...parent.messages] : []
	};
	if (session.inherited.some((m) => m.images)) await copyFolder(parentId!, session.id);
	await saveSession(session);
	return session;
}

export function titleFrom(text: string): string {
	const line = text.trim().replace(/\s+/g, ' ');
	return line.length > 60 ? line.slice(0, 59).trimEnd() + '…' : line;
}

/** Turns in course: only one per conversation. */
const active = new Map<string, { signal: AbortSignal; finished: Promise<void> }>();

export async function lockSession(id: string, signal: AbortSignal): Promise<() => void> {
	// An already stopped turn is saving its partial answer: it is waited for instead of rejected.
	for (let turn = active.get(id); turn; turn = active.get(id)) {
		if (!turn.signal.aborted) throw new AppError('The AI is still answering in this conversation.', 409);
		await turn.finished;
	}
	let finish = () => {};
	const finished = new Promise<void>((resolve) => (finish = resolve));
	active.set(id, { signal, finished });
	return () => {
		active.delete(id);
		finish();
	};
}

/** The person leaves without answering what the AI asked: the doubt goes to Questions, so it does not die with the conversation. */
async function keepQuestion(session: StoredSession): Promise<boolean> {
	const last = session.messages.at(-1);
	if (last?.role !== 'assistant' || last.error || last.finding || last.id === session.left || !endsAsking(last.content)) return false;
	// What is asked while talking about a question is that same question.
	if ((await listQuestions()).some((q) => q.talk === session.id)) return false;
	// The question goes at the end: what comes before is its context.
	const sentence = questionOf(last.content);
	const offered = last.options?.length ? `Answers offered:\n${last.options.map((o) => `- ${o}`).join('\n')}` : '';
	await addQuestion({
		title: sentence, body: [last.content, offered].filter(Boolean).join('\n\n'), from: 'chat', target: '', session: session.id
	}).catch((e) => {
		if (!(e instanceof AppError && e.status === 409)) throw e;
	});
	session.left = last.id;
	return true;
}

export async function leaveSession(id: string): Promise<void> {
	// While it answers, there is no question yet.
	if (active.has(id)) return;
	const release = await lockSession(id, new AbortController().signal);
	try {
		const session = await loadSession(id);
		const { updatedAt } = session;
		// Leaving is not using it: it keeps its place in the list.
		if (await keepQuestion(session)) await saveSession(session, updatedAt);
	} finally {
		release();
	}
}

/** Deletes the whole conversation. What it proposed still waits, in another thread. */
export async function removeSession(id: string): Promise<void> {
	const release = await lockSession(id, new AbortController().signal);
	try {
		await keepQuestion(await loadSession(id));
		// Windows rejects it while another process is reading the file; without recursive it would not try again.
		await rm(await fileOf(id), { recursive: true, maxRetries: 5, retryDelay: 30 });
		await dropFolder(id);
	} finally {
		release();
	}
}