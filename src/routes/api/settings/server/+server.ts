import { readBody, route } from '#lib/server/http.ts';
import { saveServer, serverInfo } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(async () => serverInfo());

export const PUT: RequestHandler = route(async ({ request }) => saveServer(await readBody(request)));
