import type { DebugRecord } from '#lib/types.ts';
import { endsAsking, readOptions } from '#lib/options.ts';
import { callModel, type LlmMessage, type Model } from './client.ts';

/** The question can already be read and answered by hand: the answers are not worth a longer wait. */
const WAIT = 20_000;

const SHAPE = `\`\`\`options
First answer
Second answer
\`\`\`
Two to five answers, one per line, different from each other and concrete, taken from the project when possible. Each one is what the person would say to you, in a few words and in the language of your question; the one you recommend goes first. Do not add "other" or "I will write it": the person can always write their own.`;

/** Part of the prompt of everything that talks with the person. */
export const OPTIONS = `If you ask the person something, ask one single question, at the end of the text and written out in full, and finish with the answers they can choose, in a block like this one and without mentioning it in the text:
${SHAPE}
This also applies to questions like "Shall I propose it?". If you ask nothing, do not put the block.`;

const MISSING = `[Projectbook] Your last message was left without the answers to choose. Do not call any tool nor repeat the message: write only the block.
${SHAPE}
If that message does not wait for an answer, write only NONE.`;

/**
 * The answers to a question the model left without them. Small local models forget the block: it is asked for once,
 * after the same messages, so the server reuses what it has already read. Empty if they do not arrive: the person writes.
 */
export async function askOptions(o: {
	model: Model; messages: LlmMessage[]; answer: string; tools?: unknown[]; signal: AbortSignal;
	purpose: DebugRecord['purpose']; sessionId?: string; onStart?: () => void;
}): Promise<string[]> {
	if (o.signal.aborted || !endsAsking(o.answer)) return [];
	o.onStart?.();
	try {
		const { content } = await callModel({
			model: o.model, tools: o.tools, purpose: o.purpose, sessionId: o.sessionId,
			signal: AbortSignal.any([o.signal, AbortSignal.timeout(WAIT)]),
			messages: [...o.messages, { role: 'assistant', content: o.answer }, { role: 'user', content: MISSING }]
		});
		return readOptions(content);
	} catch {
		// The answer is already complete, and Debug keeps the failed call.
		return [];
	}
}
