/** Answers the AI offers with a question, so the person can choose instead of writing. */

const MIN = 2;
const MAX = 5;
/** Longer than this it is not an answer to choose, but another explanation. */
const MAX_CHARS = 200;

// The closing fence may be missing: it is the last thing the model writes.
const BLOCK = /(?:^|\n)[ \t]*```[ \t]*options?\b[^\n]*(?:\n([\s\S]*?))?(?:\n?[ \t]*```(?=\s|$)|$)/gi;
const BULLET = /^(?:[-*•]|\d+[.)]|[a-z]\))\s+/i;

/** Valid answers, one per line or as a JSON list. Empty if there are not at least two to choose from. */
function parse(text: string): string[] {
	let lines = text.split('\n').map((l) => l.trim());
	try {
		const list = JSON.parse(text);
		if (Array.isArray(list)) lines = list.filter((x) => typeof x === 'string').map((x) => x.replace(/\s+/g, ' ').trim());
	} catch {
		// It is not JSON: one per line.
	}
	// With a list, the rest is an introduction.
	if (lines.some((l) => BULLET.test(l))) lines = lines.filter((l) => BULLET.test(l));
	const seen = new Set<string>();
	const options = lines
		.map((l) => l.replace(BULLET, '').replace(/\*\*|__|`/g, '').replace(/^(["«“])(.*)["»”]$/, '$2').trim())
		.filter((l) => {
			const key = l.toLowerCase();
			if (!/[\p{L}\p{N}]/u.test(l) || l.length > MAX_CHARS || l.endsWith(':') || seen.has(key)) return false;
			return !!seen.add(key);
		});
	return options.length < MIN ? [] : options.slice(0, MAX);
}

/** Separates what is read from the answers that accompany it. */
export function splitOptions(content: string): { text: string; options: string[] } {
	const blocks = [...content.replace(/\r\n/g, '\n').matchAll(BLOCK)];
	if (!blocks.length) return { text: content, options: [] };
	return { text: content.replace(/\r\n/g, '\n').replace(BLOCK, '').trim(), options: parse(blocks.at(-1)![1] ?? '') };
}

/** Answers asked for on their own: the block may come with another label or without one. */
export function readOptions(content: string): string[] {
	const text = content.replace(/\r\n/g, '\n').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
	return parse(/```[^\n]*\n([\s\S]*?)(?:```|$)/.exec(text)?.[1] ?? text);
}

/** What is shown while it is being written: the block is not seen, not even when it is just starting. */
export const withoutOptions = (partial: string) =>
	splitOptions(partial).text.replace(/(?:^|\n)[ \t]*`{1,3}[ \t]*(?:o|op|opt|opti|optio)?$/i, '');

/** As the model wrote it: what it asked and what it offered. */
export const joinOptions = (text: string, options: string[] = []) =>
	options.length ? `${text}\n\n\`\`\`options\n${options.join('\n')}\n\`\`\`` : text;

/** The question itself, without what comes before it. */
export const questionOf = (text: string) =>
	(text.replace(/\s+/g, ' ').split(/(?<=[.!?:？])\s+/).findLast((s) => /[?？]/.test(s)) ?? text).replace(/\*\*|__|`/g, '').trim();

/** It ends by asking something. The list of alternatives that may come after the question does not count. */
export function endsAsking(text: string): boolean {
	const lines = text.replace(/```[\s\S]*?(?:```|$)/g, '').trimEnd().split('\n');
	while (lines.length && (!lines.at(-1)!.trim() || BULLET.test(lines.at(-1)!.trim()) || /^\s{2,}/.test(lines.at(-1)!))) lines.pop();
	const last = lines.join('\n').split(/\n\s*\n/).at(-1)!;
	// A "?" inside an address is not a question.
	return /[?？](?=[\s*_)"'»”]|$)/.test(last);
}
