import { readBody, route } from '#lib/server/http.ts';
import { readSettings, saveSettings } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(() => readSettings());

export const PUT: RequestHandler = route(async ({ request }) => saveSettings((await readBody(request)).language));
