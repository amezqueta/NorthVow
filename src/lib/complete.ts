/** What is offered while writing: "[[" links a document and "{{" cites a variable. */

import { valueText } from './components/pages/variables.ts';
import { relativeLink } from './markdown.ts';
import type { Doc, Variable } from './types.ts';

export interface Typing {
	kind: 'document' | 'variable';
	/** Where the brackets start. */
	start: number;
	query: string;
}

export interface Option {
	id: string;
	label: string;
	hint: string;
	/** What is written in place of the brackets. */
	insert: string;
}

const MAX = 8;
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** What is being written right before the cursor. */
export function typingAt(text: string, caret: number): Typing | null {
	const before = text.slice(text.lastIndexOf('\n', caret - 1) + 1, caret);
	const m = /(\[\[|\{\{)([^[\]{}]{0,60})$/.exec(before);
	return m && { kind: m[1] === '[[' ? 'document' : 'variable', start: caret - m[0].length, query: m[2] };
}

/** The ones that match, first the ones that start the same. */
function best<T>(items: T[], query: string, name: (x: T) => string, rest: (x: T) => string): T[] {
	const q = fold(query).trim();
	const terms = q.split(/\s+/);
	const rank = (x: T) => {
		const n = fold(name(x));
		return n.startsWith(q) ? 0 : n.includes(q) ? 1 : 2;
	};
	return items.filter((x) => terms.every((t) => fold(`${name(x)} ${rest(x)}`).includes(t))).sort((a, b) => rank(a) - rank(b)).slice(0, MAX);
}

/** from: the document being written. null offers only variables, where a link would not work. */
export function optionsFor({ kind, query }: Typing, from: string | null, docs: Doc[], variables: Variable[]): Option[] {
	if (kind === 'variable') {
		return best(variables, query, (v) => v.key, (v) => v.description).map((v) => ({
			id: v.id, label: v.key, insert: `{{${v.key}}}`,
			hint: v.type === 'env' ? 'environment variable' : [valueText(v) || 'no value', v.unit].filter(Boolean).join(' ')
		}));
	}
	if (from === null) return [];
	return best(docs.filter((d) => d.path !== from), query, (d) => d.title, (d) => d.path).map((d) => ({
		id: d.path, label: d.title, hint: d.description || d.path, insert: `[${d.title.replace(/[[\]]/g, '')}](${relativeLink(from, d.path)})`
	}));
}

/** The piece that is replaced: also the closing brackets, if they were already there. */
export function replaced(text: string, caret: number, { kind, start }: Typing): { start: number; end: number } {
	return { start, end: caret + (text.startsWith(kind === 'document' ? ']]' : '}}', caret) ? 2 : 0) };
}
