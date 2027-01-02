/**
 * Small local models sometimes write the call of a tool in the answer instead of making it: the person reads
 * `current_text` and `new_text` and has nothing to accept. Here those calls are taken out of the text, to make them.
 */

export interface WrittenCall {
	name: string;
	args: Record<string, unknown>;
}

/** The tools that leave something to accept. */
export const PROPOSING = new Set(['write_file', 'edit_file', 'rename_file', 'change_variable', 'create_folder', 'propose_rule', 'draw_design']);

const FILE = /[\w./-]+\.(?:md|html?|json)\b/g;
/** `current_text`: … on its own line, with the marks a model may put around it. */
const LABEL = /^[ \t]*(?:[-*•][ \t]+)?[*_`"']*(path|current_text|new_text|content|reason)[*_`"']*[ \t]*[:=][*_]*[ \t]*/gim;
const PAIRS: Record<string, string> = { '"': '"', "'": "'", '`': '`', '«': '»', '“': '”' };

/** What comes after a label: a block, a quoted text or the rest of the line. */
function valueAt(text: string, from: number, to: number): { value: string; end: number } {
	const rest = text.slice(from, to);
	const block = /^\s*(`{3,})[^\n]*\n([\s\S]*?)\n?[ \t]*\1[ \t]*(?=\n|$)/.exec(rest);
	if (block) return { value: block[2], end: from + block[0].length };
	const close = PAIRS[rest[0]];
	if (close) {
		// The one that closes ends its line: inside there may be others.
		for (let at = rest.indexOf(close, 1); at > 0; at = rest.indexOf(close, at + 1)) {
			const after = /^[ \t]*[,;]?[ \t]*(?=\n|$)/.exec(rest.slice(at + 1));
			if (after) return { value: rest.slice(1, at), end: from + at + 1 + after[0].length };
		}
	}
	const line = rest.split('\n', 1)[0];
	return { value: line.trim(), end: from + line.length };
}

/** The objects in JSON of a text, with where they are. */
function* objects(text: string): Generator<{ value: Record<string, unknown>; start: number; end: number }> {
	for (let start = text.indexOf('{'); start >= 0; start = text.indexOf('{', start + 1)) {
		let depth = 0;
		let quoted = false;
		for (let i = start; i < text.length; i++) {
			const c = text[i];
			if (quoted) {
				if (c === '\\') i++;
				else if (c === '"') quoted = false;
			} else if (c === '"') quoted = true;
			else if (c === '{') depth++;
			else if (c === '}' && !--depth) {
				try {
					yield { value: JSON.parse(text.slice(start, i + 1)), start, end: i + 1 };
					start = i;
				} catch {
					// It is not JSON: it may contain some.
				}
				break;
			}
		}
	}
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function callOf(value: Record<string, unknown>, before: string): WrittenCall | null {
	const inner = value.arguments ?? value.args ?? value.parameters;
	if (typeof value.name === 'string' && PROPOSING.has(value.name) && isObject(inner)) return { name: value.name, args: inner };
	const named = /\b([a-z]+_[a-z]+)[`"'\s:(]*$/.exec(before)?.[1];
	if (named && PROPOSING.has(named)) return { name: named, args: value };
	if (typeof value.path !== 'string') return null;
	if (typeof value.current_text === 'string' && typeof value.new_text === 'string') return { name: 'edit_file', args: value };
	return null;
}

/** The calls written in an answer and what is left of it without them. */
export function writtenCalls(answer: string): { calls: WrittenCall[]; text: string } {
	const source = answer.replace(/\r\n/g, '\n');
	const found: { call: WrittenCall; start: number; end: number }[] = [];
	for (const { value, start, end } of objects(source)) {
		const call = callOf(value, source.slice(0, start));
		if (!call) continue;
		// The name, the tag and the block it came in go with it.
		const lead = /(?:```[^\n]*\n\s*|<tool_call>\s*|\b[a-z]+_[a-z]+[ \t]*\(?\s*|`)+$/.exec(source.slice(0, start))?.[0].length ?? 0;
		const tail = /^\s*(?:\)|<\/tool_call>|```|`)+/.exec(source.slice(end))?.[0].length ?? 0;
		found.push({ call, start: start - lead, end: end + tail });
	}
	if (!found.length) {
		let open: { args: Record<string, string>; start: number; end: number } | null = null;
		const keep = () => {
			if (open && open.args.current_text && open.args.new_text !== undefined) {
				// Without its path, the file is the last one named before.
				const path = open.args.path?.match(FILE)?.[0] ?? source.slice(0, open.start).match(FILE)?.at(-1);
				if (path) found.push({ call: { name: 'edit_file', args: { ...open.args, path } }, start: open.start, end: open.end });
			}
			open = null;
		};
		const labels = [...source.matchAll(LABEL)];
		let done = 0;
		labels.forEach((m, i) => {
			// It is part of the text of the one before.
			if (m.index < done) return;
			const key = m[1].toLowerCase();
			if (open && key in open.args) keep();
			const next = labels.slice(i + 1).find((n) => n[1].toLowerCase() !== key);
			const { value, end } = valueAt(source, m.index + m[0].length, source[m.index + m[0].length] === '\n' || /^\s*`{3}/.test(source.slice(m.index + m[0].length)) ? source.length : (next?.index ?? source.length));
			open ??= { args: {}, start: m.index, end };
			open.args[key] = value;
			open.end = done = end;
		});
		keep();
	}
	let text = source;
	for (const { start, end } of [...found].reverse()) text = `${text.slice(0, start).trimEnd()}\n\n${text.slice(end).trimStart()}`;
	return { calls: found.map((f) => f.call), text: text.trim() };
}

/** It shows what only a tool should receive, whether or not it can be read. */
export const showsCall = (text: string) => {
	const has = (word: string) => new RegExp(`\\b${word}\\b`, 'i').test(text);
	return (has('current_text') && has('new_text')) || /<tool_call>|```diff\b/i.test(text) || new RegExp(`\\b(?:${[...PROPOSING].join('|')})\\b[\`"']*\\s*(?:\\(|:?\\s*\\{)`).test(text);
};
