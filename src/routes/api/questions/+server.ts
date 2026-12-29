import { readBody, route, text } from '#lib/server/http.ts';
import { addQuestion, listQuestions, removeQuestion, setBlocking } from '#lib/server/questions.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(() => listQuestions());

export const POST: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return addQuestion(text(b.title, 'title'), text(b.body ?? '', 'body'), b.blocking === true);
});

export const PATCH: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return setBlocking(text(b.id, 'id'), b.blocking === true);
});

export const DELETE: RequestHandler = route(async ({ request }) => removeQuestion(text((await readBody(request)).id, 'id')));
