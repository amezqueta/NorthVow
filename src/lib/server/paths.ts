import path from 'node:path';

export const PROJECT_ROOT = path.resolve(process.env.NORTHVOW_ROOT || process.cwd());
export const NORTHVOW_DIR = path.join(PROJECT_ROOT, '.northvow');
export const CACHE_DIR = path.join(NORTHVOW_DIR, '.cache');
/** Local folders: neither in the map, nor in the search, nor in the index. */
export const LOCAL_DIRS = ['.cache', 'chat', 'debug'];

export class PathError extends Error {}

/** Absolute path inside .northvow. Throws PathError if it goes outside. */
export function resolveInside(rel: string): string {
	const abs = path.resolve(NORTHVOW_DIR, rel);
	const back = path.relative(NORTHVOW_DIR, abs);
	if (rel.includes('\0') || back.startsWith('..') || path.isAbsolute(back)) {
		throw new PathError(`The path "${rel}" is outside .northvow`);
	}
	return abs;
}