import type { DesignDraft } from '#lib/design.ts';
import { listDrafts, readDesign, saveDesign, saveDraft } from '#lib/server/design.ts';
import { readBody, route, text } from '#lib/server/http.ts';
import { askDesign } from '#lib/server/llm/design.ts';
import type { RequestHandler } from './$types';

/** Without a path, the proposals that wait. */
export const GET: RequestHandler = route(async ({ url }) => {
	const path = url.searchParams.get('path');
	return path === null ? listDrafts() : readDesign(path);
});

/** Asks the AI. Nothing is saved: the answer is a proposal. */
export const POST: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return askDesign({
		path: text(b.path, 'path'), request: text(b.request, 'request'), size: text(b.size, 'size'),
		html: text(b.html, 'html'), css: text(b.css, 'css'), part: b.part === true
	}, request.signal);
});

export const PUT: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return saveDesign(text(b.path, 'path'), { html: text(b.html, 'html'), css: text(b.css, 'css') });
});

/** Keeps what the AI proposed until it is decided; draft null forgets it. */
export const PATCH: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	const d = b.draft as Record<string, unknown> | null;
	const draft: DesignDraft | null = d && {
		html: text(d.html, 'html'), css: text(d.css, 'css'), request: text(d.request, 'request'),
		...(typeof d.session === 'string' ? { session: d.session } : {}), at: text(d.at, 'at')
	};
	return saveDraft(text(b.path, 'path'), draft);
});
