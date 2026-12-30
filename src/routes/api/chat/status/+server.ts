import { resolveModel } from '#lib/server/llm/client.ts';
import { messageOf } from '#lib/server/llm/errors.ts';
import { baseUrl } from '#lib/server/llm/server.ts';

export async function GET() {
	try {
		return Response.json({ ok: true, url: baseUrl(), model: (await resolveModel()).id });
	} catch (e) {
		return Response.json({ ok: false, url: baseUrl(), model: null, error: messageOf(e) });
	}
}
