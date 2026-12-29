import { resolveModel } from '#lib/server/llm/client.ts';
import { messageOf } from '#lib/server/llm/errors.ts';

export async function GET() {
	try {
		return Response.json({ ok: true, model: (await resolveModel()).id });
	} catch (e) {
		return Response.json({ ok: false, model: null, error: messageOf(e) });
	}
}
