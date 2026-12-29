import type { Variable } from '#lib/types.ts';
import { change, readMarkdown, readText, writeNow } from './files.ts';
import { AppError } from './http.ts';
import { parseVariables, serializeVariables, VARIABLES_PATH } from './variables.ts';

type Fields = Partial<Omit<Variable, 'id'>>;

const FIELDS = ['key', 'value', 'type', 'unit', 'description'] as const;
const pick = (input: Fields): Fields => Object.fromEntries(FIELDS.filter((f) => input[f] !== undefined).map((f) => [f, input[f]]));

/** Changes the list read at that moment from the disk: two tabs do not step on each other. */
function update(fn: (list: Variable[]) => Promise<Variable[]> | Variable[]): Promise<Variable[]> {
	return change(async () => {
		const text = await readText(VARIABLES_PATH);
		const next = await fn(text.trim() ? parseVariables(text) : []);
		await writeNow(VARIABLES_PATH, serializeVariables(next));
		return next;
	});
}

export function addVariable(input: Fields): Promise<Variable[]> {
	return update((list) => {
		const id = `v${Math.max(0, ...list.map((v) => Number(/^v(\d+)$/.exec(v.id)?.[1] ?? 0))) + 1}`;
		return [...list, { key: '', value: null, type: 'null', description: '', ...pick(input), id }];
	});
}

/** Changing the key also changes its quotes in the documents. */
export function editVariable(id: string, input: Fields): Promise<Variable[]> {
	return update(async (list) => {
		const current = list.find((v) => v.id === id);
		if (!current) throw new AppError('That variable is no longer in the list', 404);
		const next = { ...current, ...pick(input) };
		const result = parseVariables(serializeVariables(list.map((v) => (v === current ? next : v))));
		if (next.key !== current.key) {
			for (const { path, text } of await readMarkdown()) {
				const renamed = text.replaceAll(`{{${current.key}}}`, () => `{{${next.key}}}`);
				if (renamed !== text) await writeNow(path, renamed);
			}
		}
		return result;
	});
}

export const removeVariable = (id: string): Promise<Variable[]> => update((list) => list.filter((v) => v.id !== id));