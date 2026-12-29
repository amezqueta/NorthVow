import { readBody, route, text } from '#lib/server/http.ts';
import { prepareQuestion, wordAnswer } from '#lib/server/llm/questions.ts';
import { changeQuestion, listQuestions, removeQuestion } from '#lib/server/questions.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = route(() => listQuestions());

/** The AI writes the question and its suggested answers. */
export const POST: RequestHandler = route(async ({ request }) => prepareQuestion(text((await readBody(request)).id, 'id')));

/** The AI words the person's own answer as it would be written. */
export const PUT: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return wordAnswer(text(b.id, 'id'), text(b.answer, 'answer'));
});

export const PATCH: RequestHandler = route(async ({ request }) => {
	const b = await readBody(request);
	return changeQuestion(text(b.id, 'id'), { ...(typeof b.blocks === 'boolean' ? { blocks: b.blocks } : {}), ...(b.talk === undefined ? {} : { talk: text(b.talk, 'talk') }) });
});

export const DELETE: RequestHandler = route(async ({ request }) => removeQuestion(text((await readBody(request)).id, 'id')));
