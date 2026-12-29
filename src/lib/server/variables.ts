import { readFile } from 'node:fs/promises';
import type { Edit, Variable } from '#lib/types.ts';
import { AppError } from './http.ts';
import { resolveInside } from './paths.ts';

export { refsIn, resolveRefs } from '#lib/refs.ts';

export const VARIABLES_PATH = 'variables.json';

const TYPES = ['string', 'number', 'boolean', 'array', 'object', 'null', 'env'];

/** An "env" type is an environment variable: the key is its name and it never carries a value. */
function typeOf(value: unknown): string {
	return value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
}

/** Checks the whole list and returns it with only the schema fields. */
export function validateVariables(input: unknown): Variable[] {
	if (!Array.isArray(input)) throw new AppError('"variables" must be a list');
	const ids = new Set<string>();
	const keys = new Set<string>();
	return input.map((item, i) => {
		const { id, key, value, type, unit = '', description = '' } = (item ?? {}) as Partial<Variable>;
		if (typeof key !== 'string' || !key.trim()) throw new AppError(`Variable ${i + 1} has no key`);
		if (key !== key.trim() || /[{}\r\n]/.test(key)) {
			throw new AppError(`The key "${key}" cannot have braces, line breaks, or spaces at the ends`);
		}
		if (keys.has(key)) throw new AppError(`The key "${key}" is repeated`);
		if (typeof id !== 'string' || !id.trim()) throw new AppError(`The variable "${key}" has no id`);
		if (ids.has(id)) throw new AppError(`The id "${id}" is repeated`);
		if (typeof type !== 'string' || !TYPES.includes(type)) {
			throw new AppError(`The type of "${key}" must be one of: ${TYPES.join(', ')}`);
		}
		if (type === 'env') {
			if (value !== null) throw new AppError(`"${key}" is an environment variable: store only its name, without the value`);
			if (!/^[A-Za-z_]\w*$/.test(key)) throw new AppError(`"${key}" is not a valid environment variable name`);
		} else if (typeOf(value) !== type) throw new AppError(`The value of "${key}" is not of type ${type}`);
		if (typeof unit !== 'string') throw new AppError(`The unit of "${key}" must be text`);
		if (typeof description !== 'string') throw new AppError(`The description of "${key}" must be text`);
		ids.add(id);
		keys.add(key);
		return { id, key, value, type, ...(unit ? { unit } : {}), description };
	});
}

export function parseVariables(raw: string): Variable[] {
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch (e) {
		throw new AppError(`${VARIABLES_PATH} is not valid JSON: ${(e as Error).message}`, 422);
	}
	return validateVariables((data as { variables?: unknown } | null)?.variables);
}

/** Without a file there are no variables; if it is broken, it throws an error that explains it. */
export async function readVariables(): Promise<Variable[]> {
	let raw: string;
	try {
		raw = await readFile(resolveInside(VARIABLES_PATH), 'utf8');
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
		throw e;
	}
	return parseVariables(raw);
}

const row = (v: Variable) => `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${JSON.stringify(x)}`).join(', ')}}`;

/** One variable per line, so the changes read well in Git. */
export function serializeVariables(variables: Variable[]): string {
	const rows = variables.map((v) => `    ${row(v)}`);
	return `{\n  "variables": [${rows.length ? `\n${rows.join(',\n')}\n  ` : ''}]}\n`;
}

/** Change in variables.json that sets a value, or creates the variable if it does not exist. null if nothing changes. */
export function variableEdit(text: string, key: string, input: { value?: unknown; unit?: string; description?: string }): Edit | null {
	const list = text.trim() ? parseVariables(text) : [];
	const current = list.find((v) => v.key === key);
	const base: Variable = current ?? { id: `v${Math.max(0, ...list.map((v) => Number(/^v(\d+)$/.exec(v.id)?.[1] ?? 0))) + 1}`, key, value: null, type: 'null', description: '' };
	if (base.type === 'env') throw new AppError(`"${key}" is an environment variable: it has no value`);
	const value = input.value === undefined ? base.value : input.value;
	const [next] = validateVariables([{ ...base, value, type: typeOf(value), unit: input.unit ?? base.unit, description: input.description ?? base.description }]);
	if (current && row(current) === row(next)) return null;
	const before = serializeVariables(list);
	// With one variable per line it is enough to change its own; if the file is written another way, the whole thing is replaced.
	if (current && text.includes(row(current))) return { path: VARIABLES_PATH, before: row(current), after: row(next) };
	const last = list.at(-1);
	if (!current && last && text === before) return { path: VARIABLES_PATH, before: row(last), after: `${row(last)},\n    ${row(next)}` };
	return { path: VARIABLES_PATH, before: text || null, after: serializeVariables(current ? list.map((v) => (v === current ? next : v)) : [...list, next]) };
}