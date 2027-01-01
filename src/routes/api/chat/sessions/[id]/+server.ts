import type { RequestHandler } from './$types';
import { route } from '#lib/server/http.ts';
import { openSession, publicSession, removeSession } from '#lib/server/llm/sessions.ts';
import { listQuestions } from '#lib/server/questions.ts';

export const GET: RequestHandler = route(async ({ params }) => publicSession(await openSession(params.id)));

export const DELETE: RequestHandler = route(async ({ params }) => {
	await removeSession(params.id);
	return listQuestions();
});
