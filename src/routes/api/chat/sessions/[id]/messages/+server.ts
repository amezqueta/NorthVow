import type { ChatEvent, Passage } from '#lib/types.ts';
import { randomUUID } from 'node:crypto';
import { MAX_MARKED, MAX_PASSAGES } from '#lib/passages.ts';
import type { RequestHandler } from './$types';
import { isDesign, type OnScreen } from '#lib/design.ts';
import { AppError, eventStream, readBody, route, text } from '#lib/server/http.ts';
import { startTurn } from '#lib/server/llm/agent.ts';
import { readImages } from '#lib/server/llm/images.ts';
import { isPersonality } from '#lib/server/llm/sessions.ts';

/** The design they talk about, as they see it. */
function readScreen(value: unknown): OnScreen | null {
	if (!value || typeof value !== 'object') return null;
	const s = value as Record<string, unknown>;
	const p = s.part && typeof s.part === 'object' ? (s.part as Record<string, unknown>) : null;
	const path = text(s.path, 'path');
	if (!isDesign(path)) throw new AppError('A design is an .html file', 415);
	if (p && !(Array.isArray(p.way) && p.way.length && p.way.every(Number.isInteger))) throw new AppError('"way" is not valid');
	return {
		path, html: text(s.html, 'html'), css: text(s.css, 'css'), width: Number(s.width) || 0, ...(typeof s.draft === 'string' ? { draft: s.draft } : {}),
		...(p ? { part: { way: p.way as number[], name: text(p.name, 'name'), ...(typeof p.before === 'string' ? { before: p.before } : {}) } } : {})
	};
}

function readPassages(value: unknown): Passage[] {
	const list = Array.isArray(value) ? value : [];
	if (list.length > MAX_PASSAGES) throw new AppError(`A message carries at most ${MAX_PASSAGES} passages`, 413);
	return list.map((p) => {
		const marked = text(p?.text, 'text');
		if (marked.length > MAX_MARKED) throw new AppError('A marked passage is too long', 413);
		return { id: randomUUID(), path: text(p.path, 'path'), text: marked, ...(typeof p.part === 'string' ? { part: p.part } : {}) };
	});
}

export const POST: RequestHandler = route(async ({ params, request }) => {
	const body = await readBody(request);
	const content = text(body.content, 'content').trim();
	const images = readImages(body.images);
	const passages = readPassages(body.passages);
	if (!content && !images.length && !passages.length) throw new AppError('The message is empty');
	const { effort, personality } = body;
	if (effort != null && !(typeof effort === 'string' && /^\w{1,20}$/.test(effort))) throw new AppError('"effort" is not valid');
	if (personality != null && !(typeof personality === 'string' && isPersonality(personality))) throw new AppError('That personality does not exist.');
	const panes = Array.isArray(body.panes) ? body.panes.filter((at) => typeof at === 'string') : [];
	return eventStream<ChatEvent>(request, (signal) => startTurn(params.id, content, signal, panes, images, typeof body.about === 'string' ? body.about : null, readScreen(body.design), passages, effort as string | null | undefined, personality as string | null | undefined));
});
