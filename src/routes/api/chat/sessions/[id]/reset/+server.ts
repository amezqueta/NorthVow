import type { RequestHandler } from './$types';
import { route } from '#lib/server/http.ts';
import { publicSession, resetSession } from '#lib/server/llm/sessions.ts';

export const POST: RequestHandler = route(async ({ params }) => publicSession(await resetSession(params.id)));
