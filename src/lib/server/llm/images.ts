import { randomUUID } from 'node:crypto';
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ChatImage } from '#lib/types.ts';
import { AppError } from '#lib/server/http.ts';
import { cacheDir } from './cache.ts';

export const MAX_IMAGES = 6;
/** Of one message, already decoded. */
const MAX_BYTES = 14_000_000;
const NAME = /^[0-9a-f-]{36}\.(png|jpg)$/;

/** An image as it arrives with a message: in base64. The interface turns any other format into one of these two, which every server reads. */
export interface NewImage {
	name: string;
	data: string;
}

/** Each conversation has its own folder, next to its file. */
const folderOf = (session: string) => cacheDir(path.join('chat', session));

const typeOf = (data: Buffer) =>
	data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? 'png' : data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? 'jpg' : null;

export function readImages(value: unknown): NewImage[] {
	const list = Array.isArray(value) ? value : [];
	if (list.length > MAX_IMAGES) throw new AppError(`A message carries at most ${MAX_IMAGES} images`, 413);
	return list.map((i) => {
		if (typeof i?.name !== 'string' || typeof i.data !== 'string') throw new AppError('An image has no name or no data');
		return { name: i.name, data: i.data };
	});
}

export async function saveImages(session: string, images: NewImage[]): Promise<ChatImage[]> {
	const files = images.map(({ name, data }) => {
		const bytes = Buffer.from(data, 'base64');
		const type = typeOf(bytes);
		if (!type) throw new AppError(`"${name}" is not a PNG or JPEG image`, 415);
		return { bytes, id: `${randomUUID()}.${type}`, name: name.replace(/\s+/g, ' ').trim().slice(0, 120) || 'image' };
	});
	if (files.reduce((n, f) => n + f.bytes.length, 0) > MAX_BYTES) throw new AppError('The images of a message weigh more than 14 MB together', 413);
	if (!files.length) return [];
	const dir = await folderOf(session);
	await Promise.all(files.map((f) => writeFile(path.join(dir, f.id), f.bytes)));
	return files.map(({ id, name }) => ({ id, name }));
}

export const mimeOf = (id: string) => (id.endsWith('.png') ? 'image/png' : 'image/jpeg');

/** Only names this module gave: they never leave the folder of the conversation. */
export async function readChatImage(session: string, id: string): Promise<Buffer> {
	if (!NAME.test(id) || !/^[0-9a-f-]{36}$/.test(session)) throw new AppError('That image does not exist', 404);
	return readFile(path.join(await folderOf(session), id));
}

export async function dropImages(session: string, images: ChatImage[] = []): Promise<void> {
	if (!images.length) return;
	const dir = await folderOf(session);
	await Promise.all(images.filter((i) => NAME.test(i.id)).map((i) => rm(path.join(dir, i.id), { force: true, recursive: true, maxRetries: 5, retryDelay: 30 })));
}

/** With the whole conversation. */
export const dropFolder = async (session: string) => rm(await folderOf(session), { recursive: true, force: true, maxRetries: 5, retryDelay: 30 });

/** A subsection keeps its own copy: its mother can be deleted. */
export const copyFolder = async (from: string, to: string) => cp(await folderOf(from), await folderOf(to), { recursive: true });
