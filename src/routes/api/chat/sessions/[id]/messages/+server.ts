import type { ChatEvent } from '#lib/types.ts';
import type { RequestHandler } from './$types';
import { AppError, eventStream, readBody, route, text } from '#lib/server/http.ts';
import { startTurn } from '#lib/server/llm/agent.ts';

export const POST: RequestHandler = route(async ({ params, request }) => {
	const content = text((await readBody(request)).content, 'content').trim();
	if (!content) throw new AppError('The message is empty');
	return eventStream<ChatEvent>(request, (signal) => startTurn(params.id, content, signal));
});
