import type { AskEvent } from '#lib/types.ts';
import { eventStream, readBody, route, text } from '#lib/server/http.ts';
import { askAbout } from '#lib/server/llm/discuss.ts';
import { messageOf } from '#lib/server/llm/errors.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	const id = text(b.id, 'id');
	const question = text(b.question, 'question');
	return eventStream<AskEvent>(request, async (signal) => async (emit) => {
		try {
			emit({ type: 'done', proposals: await askAbout(id, question, signal, (t) => emit({ type: 'delta', text: t })) });
		} catch (e) {
			emit({ type: 'error', message: messageOf(e) });
		}
	});
});
