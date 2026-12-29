import type { RequestHandler } from './$types';
import { route } from '#lib/server/http.ts';
import { readCalls } from '#lib/server/llm/debug.ts';

export const GET: RequestHandler = route(readCalls);
