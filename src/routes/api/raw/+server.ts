import { readImage } from '#lib/server/files.ts';
import { route, text } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(async ({ url }) => {
	const { data, contentType } = await readImage(text(url.searchParams.get('path'), 'path'));
	return new Response(new Uint8Array(data), {
		headers: {
			'content-type': contentType,
			'cache-control': 'no-cache',
			'x-content-type-options': 'nosniff',
			// An SVG opened directly could carry scripts: here they are not executed.
			'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox"
		}
	});
});
