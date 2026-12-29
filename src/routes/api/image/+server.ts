import { addImage } from '#lib/server/files.ts';
import { AppError, route, text } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

const MAX = 15_000_000;

/** The body is the image itself. */
export const POST: RequestHandler = route(async ({ url, request }) => {
	const param = (name: string) => text(url.searchParams.get(name), name);
	const data = new Uint8Array(await request.arrayBuffer());
	if (data.length > MAX)	throw new AppError('The image weighs more than 15 MB', 413);
	return addImage(param('folder'), param('name'), param('description'), data);
});
