import { entryKind, readEntries, saveEntries } from '#lib/server/entries.ts';
import { readBody, route } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(({ params }) => readEntries(entryKind(params.kind)));

export const PUT: RequestHandler = route(async ({ params, request }) =>
	saveEntries(entryKind(params.kind), (await readBody(request)).entries));
