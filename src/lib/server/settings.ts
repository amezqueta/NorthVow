import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { languageName, type Settings } from '#lib/settings.ts';
import { exclusive, writeText } from './files.ts';
import { AppError } from './http.ts';
import { cacheDir } from './llm/cache.ts';

const file = async () => path.join(await cacheDir('settings'), 'settings.json');

export async function readSettings(): Promise<Settings> {
	try {
		const language = JSON.parse(await readFile(await file(), 'utf8'))?.language;
		return { language: languageName(language) ? language : null };
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'ENOENT' || e instanceof SyntaxError) return { language: null };
		throw e;
	}
}

export async function saveSettings(language: unknown): Promise<Settings> {
	if (language !== null && (typeof language !== 'string' || !languageName(language))) throw new AppError('That language is not in the list');
	const settings: Settings = { language };
	await exclusive(async () => writeText(await file(), `${JSON.stringify(settings, null, '\t')}\n`));
	return settings;
}

/** Name of the chosen language, for the prompts. null: the one the person writes in. */
export const spokenLanguage = async () => languageName((await readSettings()).language);
