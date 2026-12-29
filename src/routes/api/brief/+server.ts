import { readBrief, saveBrief } from '#lib/server/brief.ts';
import { readBody, route } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(() => readBrief());

export const PUT: RequestHandler = route(async ({ request }) => saveBrief((await readBody(request)).brief));
