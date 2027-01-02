import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { comparable, splitFront } from '#lib/doc.ts';
import type { Edit, Rename, Variable } from '#lib/types.ts';
import { followLinks, movedBy, readMarkdown, readText } from './files.ts';
import { cacheDir } from './llm/cache.ts';
import { parseVariables, VARIABLES_PATH } from './variables.ts';

/** Each document's text the last time the AI reviewed it. */
export type Snapshot = Record<string, string>;

const file = async () => path.join(await cacheDir('review'), 'reviewed.json');

export async function readReviewed(): Promise<Snapshot | null> {
	try {
		return JSON.parse(await readFile(await file(), 'utf8'));
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'ENOENT' || e instanceof SyntaxError) return null;
		throw e;
	}
}

export const saveReviewed = async (s: Snapshot) => writeFile(await file(), JSON.stringify(s));

export async function currentTexts(): Promise<Snapshot> {
	const [docs, variables] = await Promise.all([readMarkdown(), readText(VARIABLES_PATH)]);
	return Object.fromEntries([...docs.map((d) => [d.path, comparable(d.text)]), ...(variables ? [[VARIABLES_PATH, variables]] : [])]);
}

/** Runs a change the AI proposed through the reviewed text. What the person changed separately is still pending review. */
export async function applyToReviewed(edits: Edit[]): Promise<void> {
	const reviewed = await readReviewed();
	if (!reviewed) return;
	for (const { path, before, after } of edits) {
		const text = reviewed[path];
		if (before === null) reviewed[path] ??= comparable(after);
		else if (text?.split(before).length === 2) reviewed[path] = comparable(text.split(before).join(after));
	}
	await saveReviewed(reviewed);
}

/** An accepted change was taken back: going back to what was already reviewed is nothing new. */
export async function revertReviewed(writes: { path: string; before: string; after: string }[]): Promise<void> {
	const reviewed = await readReviewed();
	if (!reviewed) return;
	const seen = (path: string, text: string) => (path === VARIABLES_PATH ? text : comparable(text));
	for (const { path, before, after } of writes) {
		if (reviewed[path] !== seen(path, after)) continue;
		if (before) reviewed[path] = seen(path, before);
		else delete reviewed[path];
	}
	await saveReviewed(reviewed);
}

/** A file has another name: that is nothing to review. links: its links in the documents have followed it too. */
export async function renameReviewed(rename: Rename, links: boolean): Promise<void> {
	const reviewed = await readReviewed();
	if (!reviewed) return;
	const moved = movedBy(rename);
	await saveReviewed(Object.fromEntries(Object.entries(reviewed).map(([path, text]) => [moved(path), links && path !== VARIABLES_PATH ? comparable(followLinks(text, path, rename)) : text])));
}

export interface Change {
	path: string;
	/** Lines that are no longer there and new lines. */
	removed: string[];
	added: string[];
	/** Variable changes in words: "lighthouse.battery: from 40 to 60". */
	variables: { key: string; text: string }[];
}

const lines = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean);
const show = (v: Variable) => `${v.value === null || v.value === '' ? 'no value' : typeof v.value === 'string' ? v.value : JSON.stringify(v.value)}${v.unit ? ` ${v.unit}` : ''}`;

function variableChanges(before: string, after: string): Change['variables'] {
	const read = (text: string) => {
		try {
			return new Map((text ? parseVariables(text) : []).map((v) => [v.id, v]));
		} catch {
			return new Map<string, Variable>();
		}
	};
	const [a, b] = [read(before), read(after)];
	const out: Change['variables'] = [];
	for (const [id, v] of b) {
		const old = a.get(id);
		if (!old) out.push({ key: v.key, text: `${v.key} is new: ${show(v)}` });
		else if (show(old) !== show(v)) out.push({ key: v.key, text: `${v.key} goes from ${show(old)} to ${show(v)}` });
		else if (old.key !== v.key) out.push({ key: v.key, text: `${old.key} is now called ${v.key}` });
		else if (old.description !== v.description) out.push({ key: v.key, text: `${v.key} changes what it is for: ${v.description}` });
	}
	for (const [id, v] of a) if (!b.has(id)) out.push({ key: v.key, text: `${v.key} has been removed (was ${show(v)})` });
	return out;
}

/** A freshly created folder only has title and description: there is nothing to compare. */
export const hasContent = (text: string) => lines(splitFront(text).body).length > 1;

/** What has changed since the last review. Spaces and freshly created empty folders do not count. */
export function compare(before: Snapshot, after: Snapshot): Change[] {
	const out: Change[] = [];
	for (const path of new Set([...Object.keys(before), ...Object.keys(after)])) {
		const [a, b] = [before[path] ?? '', after[path] ?? ''];
		if (a === b) continue;
		if (path === VARIABLES_PATH) {
			const variables = variableChanges(a, b);
			if (variables.length) out.push({ path, removed: [], added: [], variables });
			continue;
		}
		if (!a && !hasContent(b)) continue;
		const [la, lb] = [lines(a), lines(b)];
		const removed = la.filter((l) => !lb.includes(l));
		const added = lb.filter((l) => !la.includes(l));
		if (removed.length || added.length) out.push({ path, removed, added, variables: [] });
	}
	return out;
}