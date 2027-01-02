import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { addParagraph } from '#lib/doc.ts';
import { ENTRY_DOCS } from '#lib/entries.ts';
import type { Question, Rename } from '#lib/types.ts';
import { applyEdit } from './edits.ts';
import { change, movedBy, readProjectFile, writeNow, writeText } from './files.ts';
import { AppError } from './http.ts';
import { cacheDir } from './llm/cache.ts';

/** A doubt is not part of the project: the documents only say what it is. That is why it goes in .cache. */
const file = async (name = 'questions.json') => path.join(await cacheDir('questions'), name);

const read = async (name?: string) => readFile(await file(name), 'utf8').catch((e) => {
	if (e.code !== 'ENOENT') throw e;
	return null;
});

/** Questions written by hand, from when they were stored in Markdown. */
function parseOld(text: string): Question[] {
	const [, ...blocks] = `\n${text.replace(/\r\n?/g, '\n')}`.split(/^(?=##[ \t]+\S)/m);
	return blocks.map((block, i) => {
		const [heading, ...rest] = block.split('\n');
		const body = rest.join('\n').trim().replace(/^- Blocking: yes[ \t]*(?:\n|$)/i, '').replace(/^( {0,3})\\(\\*#{1,2})(?=\s|$)/gm, '$1$2').trim();
		return { id: `old-${i}`, title: heading.replace(/^##\s+/, '').trim(), body, from: 'person', target: '', answers: [], blocks: true, why: '' };
	});
}

async function load(): Promise<Question[]> {
	const text = await read();
	if (text === null) return parseOld((await read('questions.md')) ?? '');
	try {
		const list = JSON.parse(text);
		// Before, all of them blocked.
		if (Array.isArray(list)) return list.map((q) => ({ blocks: true, why: '', ...q }));
	} catch {
		// Reported below: starting from zero would lose the questions.
	}
	throw new AppError(`The questions file is damaged: ${await file()}`, 500);
}

/** Call only inside change(). */
async function save(list: Question[]): Promise<Question[]> {
	await writeText(await file(), `${JSON.stringify(list, null, '\t')}\n`);
	return list;
}

export const listQuestions = (): Promise<Question[]> => load();

export function addQuestion(q: Pick<Question, 'title' | 'body' | 'from' | 'target' | 'session' | 'design' | 'finding'>): Promise<Question> {
	return change(async () => {
		const title = q.title.replace(/\s+/g, ' ').trim();
		if (!title) throw new AppError('The question is empty');
		const list = await load();
		const added: Question = { ...q, id: randomUUID(), title, body: q.body.replace(/\r\n?/g, '\n').trim(), answers: [], blocks: true, why: '' };
		if (list.some((x) => x.title === added.title && x.body === added.body)) throw new AppError('That question is already in the list', 409);
		await save([...list, added]);
		return added;
	});
}

/** What the AI writes of a question. */
export type Prepared = Pick<Question, 'title' | 'target' | 'answers' | 'blocks' | 'why'>;

/** What the AI prepared. null: it was not a doubt about the project. If the person removed it meanwhile, it does not come back. */
export function prepared(id: string, patch: Partial<Prepared> | null): Promise<Question[]> {
	return change(async () => {
		const list = await load();
		return save(patch ? list.map((q) => (q.id === id ? { ...q, ...patch } : q)) : list.filter((q) => q.id !== id));
	});
}

/** What the person changes of a question: whether it blocks, and the conversation where they ask about it. */
export function changeQuestion(id: string, patch: Partial<Pick<Question, 'blocks' | 'talk'>>): Promise<Question[]> {
	return change(async () => {
		const list = await load();
		if (!list.some((q) => q.id === id)) throw new AppError('That question is no longer in the list', 404);
		return save(list.map((q) => (q.id === id ? { ...q, ...patch } : q)));
	});
}

/** The questions about a file follow it when it is renamed. Call only inside change(). */
export async function renameInQuestions(rename: Rename): Promise<void> {
	const list = await load();
	const moved = movedBy(rename);
	const next = list.map((q) => ({ ...q, target: moved(q.target), ...(q.design ? { design: { ...q.design, path: moved(q.design.path) } } : {}) }));
	if (JSON.stringify(next) !== JSON.stringify(list)) await save(next);
}

/** The last question answered or removed, to take it back. write: what its document said before and says now. */
let last: { question: Question; at: number; write?: { path: string; before: string; after: string } } | null = null;
const lf = (s: string) => s.replace(/\r\n?/g, '\n');

/** Writes the answer into its document and then removes the question: if something fails, nothing is lost. */
export function answerQuestion(id: string, answer: string): Promise<Question[]> {
	return change(async () => {
		if (!answer.trim()) throw new AppError('Type the answer');
		if (/^#{1,2}\s/m.test(answer)) throw new AppError('The answer goes inside a section: it cannot have titles');
		const list = await load();
		const at = list.findIndex((q) => q.id === id);
		if (at < 0) throw new AppError('That question is no longer in the list', 404);
		const question = list[at];
		if (!question.target) throw new AppError('The AI has not said yet where this answer goes');
		const doc = await readProjectFile(question.target);
		if (doc.type !== 'markdown' || doc.path === ENTRY_DOCS.rules.path) throw new AppError(`An answer cannot be written in ${doc.path}`);
		const text = lf(doc.raw);
		// A suggested answer can take the place of what was in doubt; any other one is added.
		const before = question.answers.find((a) => a.text === answer)?.replaces;
		const after = before ? applyEdit(text, { path: doc.path, before, after: answer }) : addParagraph(text, answer);
		await writeNow(doc.path, after);
		const rest = await save(list.filter((q) => q !== question));
		last = { question, at, write: { path: doc.path, before: text, after } };
		return rest;
	});
}

/** Removes a question that no longer needs an answer. */
export function removeQuestion(id: string): Promise<Question[]> {
	return change(async () => {
		const list = await load();
		const at = list.findIndex((q) => q.id === id);
		if (at < 0) return list;
		last = { question: list[at], at };
		return save(list.filter((q) => q.id !== id));
	});
}

/** Takes back the last answer or removal. If the document has changed since, it is not touched. */
export function undoQuestion(id: string): Promise<Question[]> {
	return change(async () => {
		if (last?.question.id !== id) throw new AppError('This can no longer be undone', 409);
		const { question, at, write } = last;
		if (write) {
			if (lf((await readProjectFile(write.path)).raw) !== write.after) throw new AppError(`${write.path} has changed since then: fix it by hand`, 409);
			await writeNow(write.path, write.before);
		}
		const list = await save((await load()).toSpliced(at, 0, question));
		last = null;
		return list;
	});
}

/** The person accepted what the AI proposed in the conversation about a question: it is answered. Returns what it removed. */
export async function settledInChat(session: string): Promise<Question[]> {
	const settled = (await load()).filter((q) => q.talk === session);
	if (settled.length) await change(async () => save((await load()).filter((q) => q.talk !== session)));
	return settled;
}

/** A finding left for later has been decided in its thread, and its question with it. Returns what it removed. */
export async function settledFinding(id: string): Promise<Question[]> {
	const settled = (await load()).filter((q) => q.finding === id);
	if (settled.length) await change(async () => save((await load()).filter((q) => q.finding !== id)));
	return settled;
}

/** What was accepted has been taken back: its questions are open again. */
export async function reopenQuestions(questions: Question[]): Promise<void> {
	if (!questions.length) return;
	await change(async () => {
		const list = await load();
		return save([...questions.filter((q) => !list.some((x) => x.id === q.id)), ...list]);
	});
}

/** The conversation went on: its question is answered there. */
export async function answeredInChat(session: string): Promise<void> {
	if (!(await load()).some((q) => q.session === session)) return;
	await change(async () => save((await load()).filter((q) => q.session !== session)));
}
