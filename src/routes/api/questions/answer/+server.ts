import { readBody, route, text } from '#lib/server/http.ts';
import { answerQuestion } from '#lib/server/questions.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return answerQuestion(text(b.id, 'id'), text(b.answer, 'answer'), text(b.target, 'target'));
});
