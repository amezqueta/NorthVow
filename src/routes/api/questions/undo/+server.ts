import { readBody, route, text } from '#lib/server/http.ts';
import { undoQuestion } from '#lib/server/questions.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = route(async ({ request }) => undoQuestion(text((await readBody(request)).id, 'id')));
