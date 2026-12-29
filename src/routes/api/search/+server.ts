import { searchProject } from '#lib/server/files.ts';
import { route } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(({ url }) => searchProject(url.searchParams.get('q') ?? ''));
