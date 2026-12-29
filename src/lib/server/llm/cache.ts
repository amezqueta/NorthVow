import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CACHE_DIR } from '#lib/server/paths.ts';

/** Local folder inside .cache. Ignores itself in Git, whatever the project's .gitignore is. */
export async function cacheDir(name: string): Promise<string> {
	const dir = path.join(CACHE_DIR, name);
	await mkdir(dir, { recursive: true });
	await writeFile(path.join(CACHE_DIR, '.gitignore'), '*\n', { flag: 'wx' }).catch((e) => {
		if (e.code !== 'EEXIST') throw e;
	});
	return dir;
}