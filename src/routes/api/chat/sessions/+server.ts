import type { RequestHandler } from './$types';
import { AppError, readBody, route } from '#lib/server/http.ts';
import { createSession, listSessions, publicSession } from '#lib/server/llm/sessions.ts';

export const GET: RequestHandler = route(listSessions);

export const POST: RequestHandler = route(async ({ request }) => {
	const { parentId = null } = await readBody(request);
	if (parentId !== null && typeof parentId !== 'string') throw new AppError('parentId must be text or null');
	return publicSession(await createSession(parentId));
});
