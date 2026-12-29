import { readBody, route, text } from '#lib/server/http.ts';
import { addVariable, editVariable, removeVariable } from '#lib/server/variable-edit.ts';
import { readVariables } from '#lib/server/variables.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(() => readVariables());

export const POST: RequestHandler = route(async ({ request }) => addVariable(await readBody(request)));

export const PATCH: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return editVariable(text(b.id, 'id'), b);
});

export const DELETE: RequestHandler = route(async ({ request }) => removeVariable(text((await readBody(request)).id, 'id')));
