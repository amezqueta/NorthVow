import { AppError, readBody, route } from '#lib/server/http.ts';
import { pokeReview, retryReview, reviewAll, stopReview, watchReview } from '#lib/server/llm/review.ts';
import type { RequestHandler } from './$types';

/** The AI state live, as SSE events. */
export const GET: RequestHandler = route(async ({ request }) => {
	let stop = () => {};
	const encoder = new TextEncoder();
	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			stop = watchReview((state) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(state)}\n\n`)));
			request.signal.addEventListener('abort', () => stop());
		},
		cancel: () => stop()
	});
	return new Response(body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
});

const ACTIONS: Record<string, (by: string) => unknown> = { check: pokeReview, retry: retryReview, all: reviewAll, stop: stopReview };

export const POST: RequestHandler = route(async ({ request }) => {
	const { action, by } = await readBody(request);
	const run = typeof action === 'string' && Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : null;
	if (!run) throw new AppError('Unknown action');
	await run(typeof by === 'string' ? by : '');
	return { ok: true };
});
