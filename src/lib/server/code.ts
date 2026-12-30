import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { codePath, inProject, type Reads } from '#lib/code.ts';
import { AppError } from './http.ts';
import { BOOK, OLD_BOOK, PROJECT_ROOT } from './paths.ts';
import { hasPrivateKey, hideSecrets } from './secrets.ts';
import { allowedReads } from './settings.ts';

/**
 * The only door to the files outside _projectbook, and it only reads. What the model asks for is checked here,
 * on the real path of the file: what it is told in the prompt is not a limit.
 */

/** Dependencies, what is generated and the project book itself, which is read on its own. */
const SKIPPED_DIRS = new Set([
	BOOK, OLD_BOOK, 'node_modules', 'bower_components', 'jspm_packages', 'vendor', 'venv', 'env', 'virtualenv', 'site-packages', '__pycache__',
	'pods', 'carthage', 'dist', 'build', 'out', 'target', 'obj', 'coverage', 'secrets', 'credentials', '$recycle.bin', 'system volume information'
]);
const CODE_EXT = new Set([
	'.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.svelte', '.vue', '.astro', '.py', '.rb', '.php', '.java', '.kt', '.swift', '.go', '.rs',
	'.c', '.h', '.cc', '.cpp', '.hpp', '.cs', '.gd', '.gdshader', '.shader', '.glsl', '.hlsl', '.lua', '.dart', '.scala', '.ex', '.exs', '.sh', '.ps1', '.bat',
	'.sql', '.graphql', '.prisma', '.html', '.css', '.scss', '.less', '.json', '.jsonc', '.yml', '.yaml', '.toml', '.xml', '.ini', '.md', '.txt'
]);
/** Here a value goes without quotes. */
const CONFIG_EXT = new Set(['.yml', '.yaml', '.toml', '.ini', '.txt', '.md', '.sh', '.ps1', '.bat', '.xml']);
const SECRET_FILES = [
	/^env(\.|$)(?!d\.ts$|[cm]?[jt]s$)/, /\.env(\.|$)/, /^id_(rsa|dsa|ecdsa|ed25519)/,
	/(^|[-_.])(secrets?|credentials?|passwords?|service[-_]?account[\w-]*|private[-_]?key|api[-_]?keys?)[\w-]*\.(json|jsonc|ya?ml|toml|ini|txt|xml|md)$/, /\.local\.\w+$/
];
/** Generated, or a copy of the documents. */
const NOISE = /^(package-lock\.json|pnpm-lock\.yaml|agents\.md|claude\.md)$|\.min\.(js|css)$/;
const MAX_FILE = 200_000;
const MAX_FILES = 5000;

const WINDOWS = process.platform === 'win32';
const key = (rel: string) => (WINDOWS ? rel.toLowerCase() : rel);
const inside = (rel: string, folder: string) => key(rel) === key(folder) || key(rel).startsWith(`${key(folder)}/`);

/** Anything that starts with a dot belongs to a tool or is private, like .env and .git. */
const skippedDir = (name: string) => name.startsWith('.') || SKIPPED_DIRS.has(name.toLowerCase());
function skippedFile(name: string): boolean {
	const n = name.toLowerCase();
	return n.startsWith('.') || !CODE_EXT.has(path.extname(n)) || NOISE.test(n) || SECRET_FILES.some((r) => r.test(n));
}

/** Real path inside the project, with links resolved and "/". null if it leaves the project or does not exist. */
async function realRel(rel: string): Promise<string | null> {
	if (rel.includes('\0') || rel.includes(':')) return null;
	const root = await realpath(PROJECT_ROOT);
	const abs = await realpath(path.resolve(root, rel)).catch(() => null);
	const back = abs === null ? '..' : path.relative(root, abs);
	return back === '..' || back.startsWith(`..${path.sep}`) || path.isAbsolute(back) ? null : back.split(path.sep).join('/');
}

const inScope = (rel: string, { scope, folders }: Reads) => scope === 'project' || (scope === 'folders' && folders.some((f) => inside(rel, f)));

/** A file the AI may read, by its real path. */
async function allowed(rel: string, reads: Reads): Promise<string | null> {
	const real = await realRel(rel);
	if (!real || !inScope(real, reads)) return null;
	const parts = real.split('/');
	return parts.slice(0, -1).some(skippedDir) || skippedFile(parts.at(-1)!) ? null : real;
}

/** Files under a folder, by their real path. Links are not followed. */
async function walk(folder: string, out: string[]): Promise<void> {
	const entries = await readdir(path.join(PROJECT_ROOT, folder), { withFileTypes: true }).catch(() => []);
	for (const e of entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
		if (out.length >= MAX_FILES) return;
		const rel = folder ? `${folder}/${e.name}` : e.name;
		if (e.isDirectory() && !skippedDir(e.name)) await walk(rel, out);
		else if (e.isFile() && !skippedFile(e.name)) out.push(rel);
	}
}

async function filesOf(reads: Reads): Promise<string[]> {
	const out: string[] = [];
	if (reads.scope === 'project') await walk('', out);
	else if (reads.scope === 'folders') {
		for (const folder of reads.folders) if (await isFolder(folder)) await walk(folder, out);
	}
	return [...new Set(out)];
}

/** A folder that can be chosen: it exists, it is not a link and nothing on its way is out of bounds. */
async function isFolder(folder: string): Promise<boolean> {
	const real = await realRel(folder);
	return !!real && key(real) === key(folder) && !real.split('/').some(skippedDir) && (await stat(path.join(PROJECT_ROOT, real))).isDirectory();
}

/** What the person chose, clean: only folders that can be read and none inside another one. */
export async function cleanFolders(folders: string[]): Promise<string[]> {
	const clean = [...new Set(folders.map((f) => f.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')))];
	for (const f of clean) if (!(await isFolder(f))) throw new AppError(`The folder "${f}" cannot be read`);
	return clean.filter((f) => !clean.some((other) => other !== f && inside(f, other))).sort((a, b) => a.localeCompare(b, 'en'));
}

/** Folders of the first two levels that have something to read. */
export async function folderOptions(): Promise<{ path: string; files: number }[]> {
	const count = new Map<string, number>();
	for (const file of await filesOf({ scope: 'project', folders: [] })) {
		const dirs = file.split('/').slice(0, -1);
		for (let n = 1; n <= Math.min(2, dirs.length); n++) {
			const dir = dirs.slice(0, n).join('/');
			count.set(dir, (count.get(dir) ?? 0) + 1);
		}
	}
	return [...count].map(([path, files]) => ({ path, files })).sort((a, b) => a.path.localeCompare(b.path, 'en'));
}

/** Every file the AI can read now, relative to _projectbook. */
export const listCode = async (): Promise<string[]> => (await filesOf(await allowedReads())).map(codePath);

/** The text the AI sees, with "\n" and without secrets. null: it cannot read it. */
export async function codeText(file: string): Promise<string | null> {
	const real = await allowed(inProject(file), await allowedReads());
	if (!real) return null;
	const abs = path.join(PROJECT_ROOT, real);
	const info = await stat(abs);
	if (!info.isFile() || info.size > MAX_FILE) return null;
	const text = (await readFile(abs, 'utf8')).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
	return text.includes('\0') || hasPrivateKey(text) ? null : hideSecrets(text, CONFIG_EXT.has(path.extname(real).toLowerCase()));
}

/** Whether a file is within what the AI reads, even if it is gone. */
export async function codeInScope(file: string): Promise<boolean> {
	return inScope(inProject(file), await allowedReads());
}

export async function searchCode(query: string, max: number): Promise<string[]> {
	const wanted = query.trim().toLowerCase();
	const out: string[] = [];
	if (!wanted) return out;
	for (const file of await listCode()) {
		const text = await codeText(file);
		for (const [i, line] of (text ?? '').split('\n').entries()) {
			if (!line.toLowerCase().includes(wanted)) continue;
			out.push(`- ${inProject(file)}:${i + 1} ${line.trim().slice(0, 200)}`);
			if (out.length >= max) return [...out, '[There may be more: refine the search]'];
		}
	}
	return out;
}
