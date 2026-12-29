import { createHash } from 'node:crypto';
import type { Question } from '#lib/types.ts';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { addParagraph } from '#lib/doc.ts';
import { ENTRY_DOCS } from '#lib/entries.ts';
import { change, readProjectFile, writeNow, writeText } from './files.ts';
import { AppError } from './http.ts';
import { cacheDir } from './llm/cache.ts';

/** A doubt is not part of the project: the documents only say what it is. That is why it goes in .cache. */
const file = async () => path.join(await cacheDir('questions'), 'questions.md');
const BLOCKING = '- Blocking: yes';
const EMPTY = '(no open questions)';
const INTRO = '# Open questions';

// A "## x" line inside the body would look like another question: it is stored as "\## x".
const escapeBody = (s: string) => s.replace(/^( {0,3})(\\*#{1,2})(?=\s|$)/gm, '$1\\$2');
const unescapeBody = (s: string) => s.replace(/^( {0,3})\\(\\*#{1,2})(?=\s|$)/gm, '$1$2');

function parse(text: string): { intro: string; questions: Question[] } {
	// The leading break separates the intro even if the file starts with a question.
	const [intro, ...blocks] = `\n${text.replace(/\r\n?/g, '\n')}`.split(/^(?=##[ \t]+\S)/m);
	const seen = new Map<string, number>();
	const questions = blocks.map((block) => {
		const [heading, ...rest] = block.split('\n');
		const title = heading.replace(/^##\s+/, '').trim();
		const text = rest.join('\n').trim();
		const blocking = /^- Blocking: yes[ \t]*(?:\n|$)/i.test(text);
		const body = unescapeBody((blocking ? text.replace(/^.*(?:\n|$)/, '') : text).trim());
		const hash = createHash('sha256').update(`${title}\n${body}`).digest('hex').slice(0, 12);
		const n = (seen.get(hash) ?? 0) + 1;
		seen.set(hash, n);
		return { id: n > 1 ? `${hash}-${n}` : hash, title, body, blocking };
	});
	return { intro: intro.replace(EMPTY, '').trim(), questions };
}

function serialize(intro: string, questions: Question[]): string {
	const blocks = questions.map((q) => [`## ${q.title}`, q.blocking ? BLOCKING : '', escapeBody(q.body)].filter(Boolean).join('\n\n'));
	return `${[intro, ...(blocks.length ? blocks : [EMPTY])].join('\n\n')}\n`;
}

async function load() {
	const text = await readFile(await file(), 'utf8').catch((e) => {
		if (e.code !== 'ENOENT') throw e;
		return '';
	});
	return text.trim() ? parse(text) : { intro: INTRO, questions: [] };
}

/** Call only inside change(). */
async function save(text: string): Promise<void> {
	await writeText(await file(), text);
}

export async function listQuestions(): Promise<Question[]> {
	return (await load()).questions;
}

export function addQuestion(title: string, body: string, blocking = false): Promise<Question> {
	return change(async () => {
		const cleanTitle = title.trim();
		if (!cleanTitle) throw new AppError('Type the question');
		if (/[\r\n\u2028\u2029]/.test(cleanTitle)) throw new AppError('The question must fit on one line');
		const { intro, questions } = await load();
		// What was written is read again so the id is the one the next reads will give.
		const text = serialize(intro, [...questions, { id: '', title: cleanTitle, body: body.replace(/\r\n?/g, '\n').trim(), blocking }]);
		const added = parse(text).questions.at(-1)!;
		if (added.id.includes('-')) throw new AppError('That question is already in the list', 409);
		await save(text);
		return added;
	});
}

export function setBlocking(id: string, blocking: boolean): Promise<Question[]> {
	return change(async () => {
		const { intro, questions } = await load();
		if (!questions.some((q) => q.id === id)) throw new AppError('That question is no longer in the list', 404);
		const next = questions.map((q) => (q.id === id ? { ...q, blocking } : q));
		await save(serialize(intro, next));
		return next;
	});
}

/** Writes the answer into its document and then removes the question: if something fails, nothing is lost. */
export function answerQuestion(id: string, answer: string, target: string): Promise<{ ok: true }> {
	return change(async () => {
		if (!answer.trim()) throw new AppError('Type the answer');
		if (/^#{1,2}\s/m.test(answer)) throw new AppError('The answer goes inside a section: it cannot have titles');
		const { intro, questions } = await load();
		const rest = questions.filter((q) => q.id !== id);
		if (rest.length === questions.length) throw new AppError('That question is no longer in the list', 404);
		const doc = await readProjectFile(target);
		if (doc.type !== 'markdown' || doc.path === ENTRY_DOCS.rules.path) {
			throw new AppError('Choose a folder document to save the answer to');
		}
		await writeNow(doc.path, addParagraph(doc.raw.replace(/\r\n?/g, '\n'), answer));
		await save(serialize(intro, rest));
		return { ok: true };
	});
}

/** Removes a question that no longer needs an answer. */
export function removeQuestion(id: string): Promise<Question[]> {
	return change(async () => {
		const { intro, questions } = await load();
		const rest = questions.filter((q) => q.id !== id);
		await save(serialize(intro, rest));
		return rest;
	});
}