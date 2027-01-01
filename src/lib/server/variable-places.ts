import { randomUUID } from 'node:crypto';
import { citesOf, placesOf, swapEdit, type Place, type Text } from '#lib/mentions.ts';
import { shownValue } from '#lib/refs.ts';
import type { Variable } from '#lib/types.ts';
import { readMarkdown } from './files.ts';
import { AppError } from './http.ts';
import { createThread } from './llm/sessions.ts';
import { proposeApart } from './proposals.ts';
import { readVariables } from './variables.ts';

export interface Places {
	/** Where the value is written by hand. */
	value: Place[];
	/** Where the key is cited. */
	key: Place[];
}

/** What can be written in place of the key, and looked for. A list or an object is never written like that in a text. */
const wordOf = (v: Variable) => (v.type === 'string' || v.type === 'number' ? (shownValue(v) ?? '').trim() : '');

async function texts(): Promise<Text[]> {
	return (await readMarkdown()).map(({ path, text }) => ({ path, text: text.replace(/\r\n?/g, '\n') }));
}

async function byId(id: string): Promise<Variable> {
	const found = (await readVariables()).find((v) => v.id === id);
	if (!found) throw new AppError('That variable is no longer in the list', 404);
	return found;
}

export async function placesOfVariable(id: string): Promise<Places> {
	const v = await byId(id);
	const all = await texts();
	return { value: all.flatMap((t) => placesOf(t, wordOf(v))), key: all.flatMap((t) => citesOf(t, v.key)) };
}

/** Before the variable exists, to see what it would replace. */
export const placesOfValue = async (value: string): Promise<Place[]> => (await texts()).flatMap((t) => placesOf(t, value));

/**
 * Proposes to write the key where its value is, or the value where its key is cited, only in the places chosen. One proposal for each
 * document, all in a thread of their own. Returns its id.
 */
export async function proposePlaces(id: string, to: 'key' | 'value', chosen: Pick<Place, 'path' | 'at'>[]): Promise<string> {
	const v = await byId(id);
	const word = wordOf(v);
	if (!word) throw new AppError(`"${v.key}" has no value that can be written in a text`);
	if (!chosen.length) throw new AppError('No place is chosen');
	const cite = `{{${v.key}}}`;
	const all = await texts();
	const changes = [...Map.groupBy(chosen, (c) => c.path)].map(([path, picks]) => {
		const text = all.find((t) => t.path === path);
		const there = (text ? (to === 'key' ? placesOf(text, word) : citesOf(text, v.key)) : []).filter((p) => !p.prompt);
		const places = there.filter((p) => picks.some((c) => c.at === p.at));
		if (!text || places.length !== new Set(picks.map((c) => c.at)).size) throw new AppError(`${path} has changed since you looked at it. Look again and choose`, 409);
		const times = places.length === 1 ? 'once' : `${places.length} times`;
		return {
			title: to === 'key' ? `Cite ${v.key} in ${path}` : `Write "${word}" in ${path}`,
			why: to === 'key' ? `It says "${word}" ${times} by hand, and it would come from the variable.` : `It cites ${v.key} ${times}, and it would say "${word}" by hand.`,
			edit: swapEdit(text, places, to === 'key' ? cite : word)
		};
	});
	const thread = randomUUID();
	await proposeApart(thread, changes, (made) => createThread(thread, to === 'key' ? `Replace "${word}" with ${v.key}` : `Put "${word}" back in place of ${v.key}`, null, made));
	return thread;
}
