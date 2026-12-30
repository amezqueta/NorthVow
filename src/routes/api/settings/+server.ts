import { readBody, route } from '#lib/server/http.ts';
import { readSettings, saveAnimations, saveSettings } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(() => readSettings());

/** Only what comes is changed. */
export const PUT: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return 'animations' in b ? saveAnimations(b.animations) : saveSettings(b.language);
});
