import { splitFront, withMeta } from '#lib/doc.ts';
import { ENTRY_DOCS, parseEntries, serializeEntries, splitSections, type Entry, type EntryKind } from '#lib/entries.ts';
import { change, readText, writeNow } from './files.ts';
import { AppError } from './http.ts';

export function entryKind(value: string): EntryKind {
	if (!Object.hasOwn(ENTRY_DOCS, value)) throw new AppError(`The list "${value}" does not exist`, 404);
	return value as EntryKind;
}

export async function readEntries(kind: EntryKind): Promise<Entry[]> {
	return parseEntries(kind, splitFront(await readText(ENTRY_DOCS[kind].path)).body);
}

export function validateEntries(kind: EntryKind, input: unknown): Entry[] {
	if (!Array.isArray(input)) throw new AppError('"entries" must be a list');
	const seen = new Set<string>();
	return input.map((item, i) => {
		const { title, fields, notes } = (item ?? {}) as Partial<Entry>;
		if (typeof title !== 'string' || !title.trim()) throw new AppError(`Entry ${i + 1} has no title`);
		const clean = title.replace(/\s+/g, ' ').trim();
		if (seen.has(clean.toLowerCase())) throw new AppError(`"${clean}" is repeated`);
		seen.add(clean.toLowerCase());
		return {
			title: clean,
			fields: Object.fromEntries(ENTRY_DOCS[kind].fields.map(({ key }) => {
				const value = fields?.[key];
				return [key, typeof value === 'string' ? value.trim() : ''];
			})),
			notes: typeof notes === 'string' ? notes.trim() : ''
		};
	});
}

export async function saveEntries(kind: EntryKind, input: unknown): Promise<Entry[]> {
	const entries = validateEntries(kind, input);
	return change(async () => {
		await write(kind, entries);
		return readEntries(kind);
	});
}

/** The metadata and what was written before the first entry are kept. */
async function write(kind: EntryKind, entries: Entry[]): Promise<void> {
	const { path, description } = ENTRY_DOCS[kind];
	const { meta, body } = splitFront(await readText(path));
	await writeNow(path, withMeta(serializeEntries(kind, entries, splitSections(body).intro), { ...meta, description: meta.description || description }));
}

/** Adds a rule or replaces another. Call only inside change(). */
export async function addRule(title: string, fields: Record<string, string>, replaces = ''): Promise<void> {
	const rules = await readEntries('rules');
	const at = rules.findIndex((r) => r.title.toLowerCase() === replaces.toLowerCase());
	if (replaces && at < 0) throw new AppError(`The rule "${replaces}" is no longer there`, 409);
	// In its same place and with its notes.
	const next = replaces ? rules.with(at, { ...rules[at], title, fields }) : [...rules, { title, fields, notes: '' }];
	await write('rules', validateEntries('rules', next));
}