import type { RequestHandler } from './$types';
import { route } from '#lib/server/http.ts';
import { leaveSession } from '#lib/server/llm/sessions.ts';
import { listQuestions } from '#lib/server/questions.ts';

export const POST: RequestHandler = route(async ({ params }) => {
	await leaveSession(params.id);
	return listQuestions();
});
