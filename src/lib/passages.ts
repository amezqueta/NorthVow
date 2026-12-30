import type { Passage } from './types.ts';

/** What fits in one message. */
export const MAX_PASSAGES = 10;
export const MAX_MARKED = 6000;

/** How the model reads what the person marked. */
export const withPassages = (content: string, passages: Passage[] = []) => [
	...passages.map((p) => `[The person marked this in ${p.path}${p.part ? `, the element ${p.part}` : ''}]\n<marked>\n${p.text}\n</marked>`), content
].filter(Boolean).join('\n\n');
