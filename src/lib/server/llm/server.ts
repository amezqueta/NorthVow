import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { AiServer } from '#lib/settings.ts';
import { CACHE_DIR } from '#lib/server/paths.ts';

export const DEFAULT_URL = 'http://127.0.0.1:8080/v1';
export const settingsFile = () => path.join(CACHE_DIR, 'settings', 'settings.json');

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** What was chosen in Settings. null: nothing, or what is there is not understood. */
export function savedServer(): AiServer | null {
	try {
		const { url, model, key } = JSON.parse(readFileSync(settingsFile(), 'utf8')).server;
		return text(url) ? { url: text(url), model: text(model), key: text(key) } : null;
	} catch {
		return null;
	}
}

const fromEnv = (): AiServer => ({
	url: text(process.env.PROJECTBOOK_LLM_URL) || DEFAULT_URL, model: text(process.env.PROJECTBOOK_LLM_MODEL), key: text(process.env.PROJECTBOOK_LLM_KEY)
});

/** All of it from Settings or all of it from the environment: mixing them could send the key of one server to another. */
export const currentServer = () => savedServer() ?? fromEnv();

export const baseUrl = () => currentServer().url.replace(/\/+$/, '');

/** Where the AI runs. What cannot be understood counts as outside this computer. */
export function aiServer(): { host: string; local: boolean } {
	try {
		const { host, hostname } = new URL(baseUrl());
		return { host, local: /^(localhost|127(\.\d+){3}|\[::1\])$/.test(hostname) };
	} catch {
		return { host: baseUrl(), local: false };
	}
}
