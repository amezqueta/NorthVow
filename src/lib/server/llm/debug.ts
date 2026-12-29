import { appendFile, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DebugRecord } from '#lib/types.ts';
import { cacheDir } from './cache.ts';

const KEEP = 200;
/** Grows a little before trimming, to avoid rewriting the file on every call. */
const TRIM_AT = 250;

const logFile = async () => path.join(await cacheDir('debug'), 'calls.jsonl');
let queue: Promise<unknown> = Promise.resolve();

async function lines(file: string): Promise<string[]> {
	const text = await readFile(file, 'utf8').catch((e) => {
		if (e.code === 'ENOENT') return '';
		throw e;
	});
	return text.split('\n').filter(Boolean);
}

let count: number | null = null;

export function logCall(record: DebugRecord): Promise<void> {
	const line = JSON.stringify(record);
	const write = queue.then(async () => {
		const file = await logFile();
		count ??= (await lines(file)).length;
		await appendFile(file, line + '\n');
		if (++count < TRIM_AT) return;
		const kept = (await lines(file)).slice(-KEEP);
		await writeFile(file + '.tmp', kept.join('\n') + '\n');
		await rename(file + '.tmp', file);
		count = kept.length;
	});
	// A failure while logging must not break the chat.
	queue = write.catch((e) => console.error('Could not save the debug log:', e));
	return queue as Promise<void>;
}

/** The latest calls, from the most recent to the oldest. */
export async function readCalls(): Promise<DebugRecord[]> {
	await queue;
	const out: DebugRecord[] = [];
	for (const line of (await lines(await logFile())).slice(-KEEP).reverse()) {
		try {
			out.push(JSON.parse(line));
		} catch {
			// Half line from an unexpected close.
		}
	}
	return out;
}