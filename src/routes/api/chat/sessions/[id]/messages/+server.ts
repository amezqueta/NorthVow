import type { ChatEvent } from '#lib/types.ts';
import type { RequestHandler } from './$types';
import { AppError, eventStream, readBody, route, text } from '#lib/server/http.ts';
import { startTurn } from '#lib/server/llm/agent.ts';
import { readImages } from '#lib/server/llm/images.ts';

export const POST: RequestHandler = route(async ({ params, request }) => {
	const body = await readBody(request);
	const content = text(body.content, 'content').trim();
	const images = readImages(body.images);
	if (!content && !images.length) throw new AppError('The message is empty');
	const panes = Array.isArray(body.panes) ? body.panes.filter((at) => typeof at === 'string') : [];
	return eventStream<ChatEvent>(request, (signal) => startTurn(params.id, content, signal, panes, images, typeof body.about === 'string' ? body.about : null));
});
