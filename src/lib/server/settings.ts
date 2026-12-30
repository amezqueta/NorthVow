import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Reads, ReadScope, ReadsInfo } from '#lib/code.ts';
import { ANIMATIONS, languageName, type AiServer, type Animations, type ServerInfo, type Settings } from '#lib/settings.ts';
import { cleanFolders, folderOptions, listCode } from './code.ts';
import { exclusive, writeText } from './files.ts';
import { AppError } from './http.ts';
import { cacheDir } from './llm/cache.ts';
import { aiServer, currentServer, savedServer } from './llm/server.ts';

const file = async () => path.join(await cacheDir('settings'), 'settings.json');

interface Stored extends Settings {
	server: AiServer | null;
	reads: Reads & {
		/** Host outside this computer the person agreed to send the code to. */
		agreed: string;
	};
}

const SCOPES: ReadScope[] = ['book', 'folders', 'project'];
const isScope = (v: unknown): v is ReadScope => SCOPES.includes(v as ReadScope);

const isAnimations = (v: unknown): v is Animations => ANIMATIONS.includes(v as Animations);

/** Whatever is not understood stays at its narrowest. */
async function readStored(): Promise<Stored> {
	let data;
	try {
		data = JSON.parse(await readFile(await file(), 'utf8'));
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e;
	}
	const reads = data?.reads;
	return {
		server: savedServer(),
		language: languageName(data?.language) ? data.language : null,
		animations: isAnimations(data?.animations) ? data.animations : 'system',
		reads: {
			scope: isScope(reads?.scope) ? reads.scope : 'book',
			folders: Array.isArray(reads?.folders) ? reads.folders.filter((f: unknown) => typeof f === 'string' && f) : [],
			agreed: typeof reads?.agreed === 'string' ? reads.agreed : ''
		}
	};
}

const save = (patch: Partial<Stored>) => exclusive(async () =>
	writeText(await file(), `${JSON.stringify({ ...(await readStored()), ...patch }, null, '\t')}\n`));

export async function readSettings(): Promise<Settings> {
	const { language, animations } = await readStored();
	return { language, animations };
}

export async function saveSettings(language: unknown): Promise<Settings> {
	if (language !== null && (typeof language !== 'string' || !languageName(language))) throw new AppError('That language is not in the list');
	await save({ language });
	return readSettings();
}

export async function saveAnimations(animations: unknown): Promise<Settings> {
	if (!isAnimations(animations)) throw new AppError('Choose whether changes are animated');
	await save({ animations });
	return readSettings();
}

/** Name of the chosen language, for the prompts. null: the one the person writes in. */
export const spokenLanguage = async () => languageName((await readSettings()).language);

const NOTHING: Reads = { scope: 'book', folders: [] };
const agreedWith = (agreed: string) => {
	const { host, local } = aiServer();
	return local || agreed === host;
};

/** What the AI can read right now. If its server is no longer the one the person agreed to, only the project book. */
export async function allowedReads(): Promise<Reads> {
	const { scope, folders, agreed } = (await readStored()).reads;
	return scope !== 'book' && agreedWith(agreed) ? { scope, folders } : NOTHING;
}

export async function readsInfo(): Promise<ReadsInfo> {
	const { scope, folders, agreed } = (await readStored()).reads;
	const [options, files] = await Promise.all([folderOptions(), listCode()]);
	return { scope, folders, options, files: files.length, server: aiServer(), paused: scope !== 'book' && !agreedWith(agreed) };
}

/** agreed: host the person was told the code would be sent to. */
export async function saveReads(scope: unknown, folders: unknown, agreed: unknown): Promise<ReadsInfo> {
	if (!isScope(scope)) throw new AppError('Choose what the AI can read');
	const chosen = scope === 'folders' ? await cleanFolders(Array.isArray(folders) ? folders.filter((f) => typeof f === 'string' && f) : []) : [];
	if (scope === 'folders' && !chosen.length) throw new AppError('Choose at least one folder');
	const { host, local } = aiServer();
	if (scope !== 'book' && !local && agreed !== host) throw new AppError(`What the AI reads would be sent to ${host}. Confirm it first.`, 409);
	await save({ reads: { scope, folders: chosen, agreed: scope === 'book' || local ? '' : host } });
	return readsInfo();
}

export function serverInfo(): ServerInfo {
	const { url, model, key } = currentServer();
	return { url, model, hasKey: !!key, chosen: !!savedServer() };
}

/** url empty: back to the one of the environment or the usual one. key: undefined keeps the one there is, '' removes it. */
export async function saveServer(input: { url?: unknown; model?: unknown; key?: unknown }): Promise<ServerInfo> {
	const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
	const [url, model] = [text(input.url), text(input.model)];
	if (!url) {
		await save({ server: null });
		return serverInfo();
	}
	const read = (address: string) => {
		try {
			return new URL(address);
		} catch {
			return null;
		}
	};
	const next = read(url);
	if (!next || !/^https?:$/.test(next.protocol)) throw new AppError('Write the whole address, like http://127.0.0.1:8080/v1');
	if (next.username || next.password) throw new AppError('The address cannot carry a user or a password. The key goes in its own box.');
	const now = currentServer();
	// A key belongs to its server: it is never sent to another one.
	const kept = read(now.url)?.origin === next.origin ? now.key : '';
	const key = input.key === undefined ? kept : text(input.key);
	if (/[^\x21-\x7e]/.test(key)) throw new AppError('That key has characters a key cannot have. Copy it again.');
	if (key && !model) throw new AppError('With a key you also have to say which model to use, because each call may cost money');
	await save({ server: { url, model, key } });
	return serverInfo();
}
