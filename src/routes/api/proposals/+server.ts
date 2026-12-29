import { readBody, route, text } from '#lib/server/http.ts';
import { leaveAsQuestion, resolveProposal, viewProposals } from '#lib/server/proposals.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(() => viewProposals());

export const POST: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	if (b.question === true) return leaveAsQuestion(text(b.id, 'id'));
	return resolveProposal(text(b.id, 'id'), b.accept === true, b.answer === undefined ? undefined : text(b.answer, 'answer'));
});
