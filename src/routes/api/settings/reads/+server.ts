import { readBody, route } from '#lib/server/http.ts';
import { readsInfo, saveReads } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(() => readsInfo());

export const PUT: RequestHandler = route(async ({ request }) => {
	const { scope, folders, agreed } = await readBody(request);
	return saveReads(scope, folders, agreed);
});
