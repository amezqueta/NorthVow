import { readStyle, saveStyle } from '#lib/server/design.ts';
import { readBody, route, text } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(() => readStyle());

export const PUT: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return saveStyle(text(b.css, 'css'), text(b.was, 'was'));
});
