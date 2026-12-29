import { createProject } from '#lib/server/brief.ts';
import { readBody, route, text } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	await createProject(text(b.name, 'name'), text(b.description, 'description'), text(b.type, 'type'));
	return { ok: true };
});
