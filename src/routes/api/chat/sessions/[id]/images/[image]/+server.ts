import type { RequestHandler } from './$types';
import { route } from '#lib/server/http.ts';
import { mimeOf, readChatImage } from '#lib/server/llm/images.ts';

export const GET: RequestHandler = route(async ({ params }) => new Response(new Uint8Array(await readChatImage(params.id, params.image)), {
	headers: { 'content-type': mimeOf(params.image), 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' }
}));
