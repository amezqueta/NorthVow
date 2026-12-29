import { route } from '#lib/server/http.ts';
import { PROJECT_ROOT } from '#lib/server/paths.ts';
// Also makes a server opened from another one close with it.
import '#lib/server/projects.ts';
import type { RequestHandler } from './$types';

/** So another Projectbook knows which project is open here. */
export const GET: RequestHandler = route(async () => ({ path: PROJECT_ROOT }));
