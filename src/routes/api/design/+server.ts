import type { DesignDraft, DesignNote, DesignPart } from '#lib/design.ts';
import { dropDraft, listDrafts, readDesign, saveDesign, saveDraft, talkOver } from '#lib/server/design.ts';
import { AppError, readBody, route, text } from '#lib/server/http.ts';
import { askDesign } from '#lib/server/llm/design.ts';
import type { RequestHandler } from './$types';

type Fields = Record<string, unknown>;
const fields = (value: unknown) => (value && typeof value === 'object' ? (value as Fields) : null);
function way(value: unknown): number[] {
	if (!Array.isArray(value) || !value.every(Number.isInteger)) throw new AppError('"way" is not valid');
	return value;
}

/** Without a path, the proposals that wait. */
export const GET: RequestHandler = route(async ({ url }) => {
	const path = url.searchParams.get('path');
	return path === null ? listDrafts() : readDesign(path);
});

/** Asks the AI. Nothing is saved: the answer is a proposal. */
export const POST: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	const f = fields(b.follows);
	return askDesign({
		path: text(b.path, 'path'), request: text(b.request, 'request'), width: Number(b.width) || 0,
		html: text(b.html, 'html'), css: text(b.css, 'css'), part: b.part === true, again: b.again === true,
		...(f ? { follows: { request: text(f.request, 'request'), ...(typeof f.question === 'string' ? { question: f.question } : {}) } } : {})
	}, request.signal);
});

export const PUT: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return saveDesign(text(b.path, 'path'), { html: text(b.html, 'html'), css: text(b.css, 'css') }, typeof b.accepted === 'string' ? b.accepted : undefined);
});

function readNote(n: Fields): DesignNote {
	if (!Array.isArray(n.answers)) throw new AppError('"answers" is not valid');
	return { question: text(n.question, 'question'), answers: n.answers.map((a) => text(a, 'answers')), ...(n.way ? { way: way(n.way) } : {}) };
}
const readPart = (p: Fields): DesignPart => ({ way: way(p.way), name: text(p.name, 'name'), before: text(p.before, 'before'), after: text(p.after, 'after') });

/** Keeps what the AI proposed until it is decided, or says in which conversation it is talked over. */
export const PATCH: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	const path = text(b.path, 'path');
	const d = fields(b.draft);
	if (!d) return talkOver(path, text(b.id, 'id'), text(b.talk, 'talk'));
	const [part, note] = [fields(d.part), fields(d.note)];
	const draft: DesignDraft = {
		id: text(d.id, 'id'), html: text(d.html, 'html'), css: text(d.css, 'css'), request: text(d.request, 'request'), at: text(d.at, 'at'),
		...(typeof d.session === 'string' ? { session: d.session } : {}), ...(typeof d.talk === 'string' ? { talk: d.talk } : {}),
		...(part ? { part: readPart(part) } : {}), ...(note ? { note: readNote(note) } : {})
	};
	return saveDraft(path, draft);
});

/** The proposal is discarded. */
export const DELETE: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return dropDraft(text(b.path, 'path'), text(b.id, 'id'));
});
