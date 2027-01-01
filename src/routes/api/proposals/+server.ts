import { readBody, route, text } from '#lib/server/http.ts';
import { leaveAsQuestion, listTaken, resolveProposal, restoreProposal, retouchProposal, undoProposal, viewProposals } from '#lib/server/proposals.ts';
import type { RequestHandler } from './$types';

/** accepted: the ones already written that can be taken back. */
export const GET: RequestHandler = route(({ url }) => (url.searchParams.has('accepted') ? listTaken() : viewProposals()));

export const POST: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	if (b.question === true) return leaveAsQuestion(text(b.id, 'id'));
	if (b.undo === true) return undoProposal(text(b.id, 'id'));
	if (b.restore === true) return restoreProposal(text(b.id, 'id'));
	if (b.edit !== undefined) return retouchProposal(text(b.id, 'id'), Number(b.edit), text(b.was, 'was'), text(b.after, 'after'));
	return resolveProposal(text(b.id, 'id'), b.accept === true);
});
