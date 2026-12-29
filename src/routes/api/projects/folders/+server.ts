import { route } from '#lib/server/http.ts';
import { listFolders } from '#lib/server/projects.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(({ url }) => listFolders(url.searchParams.get('path')));
