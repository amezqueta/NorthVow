import { readBody, route, text } from '#lib/server/http.ts';
import { leaveAsQuestion, listTaken, resolveProposal, undoProposal, viewProposals } from '#lib/server/proposals.ts';
import type { RequestHandler } from './$types';

/** accepted: the ones already written that can be taken back. */
export const GET: RequestHandler = route(({ url }) => (url.searchParams.has('accepted') ? listTaken() : viewProposals()));

export const POST: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	if (b.question === true) return leaveAsQuestion(text(b.id, 'id'));
	if (b.undo === true) return undoProposal(text(b.id, 'id'));
	return resolveProposal(text(b.id, 'id'), b.accept === true);
});
