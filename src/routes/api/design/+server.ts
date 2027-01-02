import type { DesignDraft, DesignNote, DesignPart } from '#lib/design.ts';
import { compareBlocks, keepBlock } from '#lib/server/blocks.ts';
import { dropDraft, listDrafts, readDesign, rememberSize, saveDesign, saveDraft, talkOver } from '#lib/server/design.ts';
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
	await compareBlocks();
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
	const path = text(b.path, 'path');
	await saveDesign(path, { html: text(b.html, 'html'), css: text(b.css, 'css') }, typeof b.accepted === 'string' ? b.accepted : undefined);
	await compareBlocks();
	return readDesign(path);
});

function readNote(n: Fields): DesignNote {
	if (!Array.isArray(n.answers)) throw new AppError('"answers" is not valid');
	return { question: text(n.question, 'question'), answers: n.answers.map((a) => text(a, 'answers')), ...(n.way ? { way: way(n.way) } : {}) };
}
const readPart = (p: Fields): DesignPart => ({ way: way(p.way), name: text(p.name, 'name'), before: text(p.before, 'before'), after: text(p.after, 'after') });

/** Keeps what the AI proposed until it is decided, says in which conversation it is talked over, or the size designs are looked at. */
export const PATCH: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	const [d, seen] = [fields(b.draft), fields(b.seen)];
	if (seen) return rememberSize({ w: Number(seen.w), h: seen.h === null ? null : Number(seen.h) });
	const path = text(b.path, 'path');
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
	const [path, id] = [text(b.path, 'path'), text(b.id, 'id')];
	if ((await readDesign(path)).drafts.some((d) => d.id === id && d.shared)) await keepBlock(id);
	return dropDraft(path, id);
});
