import { readBody, route, text } from '#lib/server/http.ts';
import { redoDesign } from '#lib/server/llm/design.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return redoDesign(text(b.path, 'path'), { request: text(b.request, 'request'), question: text(b.question, 'question'), answer: text(b.answer, 'answer') }, request.signal);
});
