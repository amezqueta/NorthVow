import { getHandoff, writeHandoff } from '#lib/server/handoff.ts';
import { readBody, route } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(() => getHandoff());

/** Writes the block in AGENTS.md, at the project root. */
export const POST: RequestHandler = route(async ({ request }) => writeHandoff((await readBody(request)).importInClaude === true));
