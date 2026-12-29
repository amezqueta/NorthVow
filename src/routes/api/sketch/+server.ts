import { readBody, route, text } from '#lib/server/http.ts';
import { drawSketch } from '#lib/server/llm/sketch.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return drawSketch(text(b.path, 'path'), text(b.request, 'request'), request.signal);
});
