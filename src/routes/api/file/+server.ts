import { readProjectFile, writeProjectFile } from '#lib/server/files.ts';
import { readBody, route, text } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(({ url }) => readProjectFile(text(url.searchParams.get('path'), 'path')));

export const PUT: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return writeProjectFile(text(b.path, 'path'), text(b.content, 'content'));
});
