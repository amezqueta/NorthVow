import type { RequestHandler } from './$types';
import { AppError, readBody, route } from '#lib/server/http.ts';
import { createSession, listSessions, publicSession } from '#lib/server/llm/sessions.ts';

export const GET: RequestHandler = route(listSessions);

export const POST: RequestHandler = route(async ({ request }) => {
	const { parentId = null, personality = null, from = null } = await readBody(request);
	if (parentId !== null && typeof parentId !== 'string') throw new AppError('parentId must be text or null');
	if (personality !== null && typeof personality !== 'string') throw new AppError('personality must be text or null');
	return publicSession(await createSession(parentId, personality, from === 'questions' ? from : null));
});
