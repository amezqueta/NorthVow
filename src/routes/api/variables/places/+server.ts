import { AppError, readBody, route, text } from '#lib/server/http.ts';
import { placesOfValue, placesOfVariable, proposePlaces } from '#lib/server/variable-places.ts';
import type { RequestHandler } from './$types';

/** id: the places of a variable. value: the ones of a value that is not a variable yet. */
export const GET: RequestHandler = route(async ({ url }) => {
	const id = url.searchParams.get('id');
	return id ? placesOfVariable(id) : { value: await placesOfValue(url.searchParams.get('value') ?? ''), key: [] };
});

export const POST: RequestHandler = route(async ({ request }) => {
	const { id, to, places } = await readBody(request);
	if ((to !== 'key' && to !== 'value') || !Array.isArray(places) || !places.every((p) => typeof p?.path === 'string' && Number.isInteger(p?.at))) throw new AppError('Say what to write and where');
	return { thread: await proposePlaces(text(id, 'id'), to, places) };
});
