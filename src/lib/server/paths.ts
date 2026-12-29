import { existsSync } from 'node:fs';
import path from 'node:path';

export const PROJECT_ROOT = path.resolve(process.env.PROJECTBOOK_ROOT || process.cwd());
/** Folder of the project inside its root. */
export const BOOK = '_projectbook';
/** Its name in older projects. They keep it: the person renames it when they want to. */
export const OLD_BOOK = '.northvow';
const has = (name: string) => existsSync(path.join(PROJECT_ROOT, name));
export const BOOK_NAME = !has(BOOK) && has(OLD_BOOK) ? OLD_BOOK : BOOK;
export const BOOK_DIR = path.join(PROJECT_ROOT, BOOK_NAME);
export const CACHE_DIR = path.join(BOOK_DIR, '.cache');
/** Local folders: neither in the map, nor in the search, nor in the index. */
export const LOCAL_DIRS = ['.cache', 'chat', 'debug'];

export class PathError extends Error {}

/** Absolute path inside _projectbook. Throws PathError if it goes outside. */
export function resolveInside(rel: string): string {
	const abs = path.resolve(BOOK_DIR, rel);
	const back = path.relative(BOOK_DIR, abs);
	if (rel.includes('\0') || back.startsWith('..') || path.isAbsolute(back)) {
		throw new PathError(`The path "${rel}" is outside ${BOOK_NAME}`);
	}
	return abs;
}