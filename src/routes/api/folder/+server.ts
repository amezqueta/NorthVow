import { createFolder, removePath, updateFolder } from '#lib/server/files.ts';
import { readBody, route, text } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return createFolder(text(b.parent, 'parent'), text(b.title, 'title'), text(b.description ?? '', 'description'));
});

/** Changes name, description or location. */
export const PATCH: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return updateFolder(text(b.path, 'path'), { title: text(b.title, 'title'), description: text(b.description, 'description'), parent: text(b.parent, 'parent') });
});

/** Removes a folder or a file. */
export const DELETE: RequestHandler = route(async ({ request }) => removePath(text((await readBody(request)).path, 'path')));
