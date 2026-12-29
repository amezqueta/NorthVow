import type { RequestHandler } from './$types';
import { route } from '#lib/server/http.ts';
import { loadSession, publicSession } from '#lib/server/llm/sessions.ts';

export const GET: RequestHandler = route(async ({ params }) => publicSession(await loadSession(params.id)));
