import { effortsOf, resolveModel } from '#lib/server/llm/client.ts';
import { messageOf } from '#lib/server/llm/errors.ts';
import { baseUrl } from '#lib/server/llm/server.ts';

export async function GET() {
	try {
		const model = await resolveModel();
		return Response.json({ ok: true, url: baseUrl(), model: model.id, efforts: await effortsOf(model) });
	} catch (e) {
		return Response.json({ ok: false, url: baseUrl(), model: null, efforts: [], error: messageOf(e) });
	}
}
