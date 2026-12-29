import { route } from '#lib/server/http.ts';
import { searchAll } from '#lib/server/search.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(({ url }) => searchAll(url.searchParams.get('q') ?? ''));
