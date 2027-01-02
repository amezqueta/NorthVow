import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import MarkdownIt from 'markdown-it';
import { INDEX, sectionAt, setIndex, setSection, splitFront, VIEWS, withMeta } from '#lib/doc.ts';
import type { Doc, FileContent, FileEntry, FileType, FolderNode, HitKind, ProjectInfo, Rename, SearchHit, Variable } from '#lib/types.ts';
import { AppError } from './http.ts';
import { BRIEF_PATH } from '#lib/brief.ts';
import { findSection, splitSections } from '#lib/entries.ts';
import { isDesign, relinkStyle, STYLE_PATH, visibleLines } from '#lib/design.ts';
import { linksIn, relativeLink } from '#lib/markdown.ts';
import { BOOK_DIR, BOOK_NAME, CACHE_DIR, LOCAL_DIRS, PathError, PROJECT_ROOT, resolveInside } from './paths.ts';
import { parseVariables, readVariables, refsIn, resolveRefs, VARIABLES_PATH } from './variables.ts';

const IMAGE_TYPES: Record<string, string> = {
	'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
	'.webp': 'image/webp', '.avif': 'image/avif', '.bmp': 'image/bmp', '.ico': 'image/x-icon',
	'.svg': 'image/svg+xml'
};
const SCRIPT_EXT = ['.py', '.js', '.mjs', '.cjs', '.ts', '.sh', '.ps1', '.bat', '.cmd', '.rb', '.lua'];
const TEXT_EXT = [
	...SCRIPT_EXT, '.md', '.txt', '.json', '.jsonc', '.csv', '.tsv', '.yml', '.yaml', '.toml', '.ini',
	'.xml', '.html', '.css', '.sql', '.graphql', '.log', '.svelte', '.tsx', '.jsx'
];
const MAX_SEARCH_FILE = 2_000_000;
const MAX_HITS = 100;
const MAX_HITS_PER_FILE = 10;

const md = new MarkdownIt({ html: false });
const ext = (p: string) => path.posix.extname(p).toLowerCase();
const isLocalDir = (name: string) => LOCAL_DIRS.includes(name.toLowerCase());
const isLocalFile = (name: string) => name.endsWith('.local.json');
/** It explains the folder to whoever opens it by hand: it is not part of the project. */
export const GUIDE_PATH = 'README.md';
const isGuide = (rel: string) => rel.toLowerCase() === GUIDE_PATH.toLowerCase();
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'en');
const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);

function errorCode(e: unknown): string | undefined {
	return (e as NodeJS.ErrnoException)?.code;
}

function fileType(p: string): FileType {
	const e = ext(p);
	if (e === '.md') return 'markdown';
	if (IMAGE_TYPES[e]) return 'image';
	if (p === VARIABLES_PATH) return 'variables';
	return SCRIPT_EXT.includes(e) ? 'script' : 'other';
}

// --- Paths ---

interface Located {
	abs: string;
	/** Canonical path (real casing, links resolved). */
	rel: string;
	/** Final segments that do not exist on disk yet. */
	missing: string[];
}

/** Resolves a path and checks its real location, following links and Windows junctions. */
async function locate(rel: string): Promise<Located> {
	let abs = resolveInside(rel);
	if (path.relative(BOOK_DIR, abs).includes(':')) throw new PathError(`The path "${rel}" is not valid`);
	const missing: string[] = [];
	const base = await realpath(BOOK_DIR).catch(() => {
		throw new AppError(`The ${BOOK_NAME} folder does not exist in ${PROJECT_ROOT}`, 404);
	});
	for (;;) {
		try {
			abs = path.join(await realpath(abs), ...missing);
			break;
		} catch (e) {
			if (errorCode(e) !== 'ENOENT' && errorCode(e) !== 'ENOTDIR') throw e;
			missing.unshift(path.basename(abs));
			abs = path.dirname(abs);
		}
	}
	const back = path.relative(base, abs);
	if (back === '..' || back.startsWith(`..${path.sep}`) || path.isAbsolute(back)) {
		throw new PathError(`The path "${rel}" points outside ${BOOK_NAME}`);
	}
	const real = back.split(path.sep).join('/');
	const first = real.split('/')[0];
	if (isLocalDir(first)) throw new AppError(`"${first}" is a reserved local folder`, 403);
	return { abs, rel: real, missing };
}

function checkNewName(name: string, folder: boolean): void {
	const fail = (why: string) => {
		throw new AppError(`The name "${name}" is not valid: ${why}`);
	};
	if (!name.trim()) fail('it is empty');
	if (/[<>:"/\\|?*`\x00-\x1f]/.test(name)) fail('it cannot contain < > : " / \\ | ? * ` or control characters');
	if (/^\s|[\s.]$/.test(name)) fail('it cannot start with a space or end with a space or a dot');
	if (folder && name.startsWith('.')) fail('a folder cannot start with a dot');
	if (/^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])\s*(\.|$)/i.test(name)) fail('Windows reserves it');
	if (name.length > 100) fail('it is too long');
}

// --- Reading ---

/** Text of a _projectbook file with "\n" line breaks; empty if the file or the project does not exist. */
export async function readText(rel: string): Promise<string> {
	try {
		return (await readFile(resolveInside(rel), 'utf8')).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
	} catch (e) {
		if (errorCode(e) === 'ENOENT') return '';
		throw e;
	}
}

// A broken variables.json must not prevent reading the rest of the project.
const variablesOrNone = (): Promise<Variable[]> => readVariables().catch(() => []);

const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, s.lastIndexOf(' ', max))}…`);

/** Data of a .md and the alt text of each image it links to. */
function parseDoc(rel: string, raw: string, variables: Variable[]): Doc & { cover: string | null; alts: Map<string, string> } {
	const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
	const { meta, body } = splitFront(text);
	const { title, paragraph } = summarize(resolveRefs(body, variables));
	const dir = path.posix.dirname(rel);
	const alts = new Map([...body.matchAll(/!\[([^\]]*)\]\(<?([^)\s>]+)/g)].flatMap((m) => {
		const target = linksIn(rel, `[x](${m[2]})`)[0];
		return target ? [[target, m[1]] as const] : [];
	}));
	return {
		path: rel,
		title: title || path.posix.basename(rel, path.posix.extname(rel)),
		description: resolveRefs(meta.description, variables) || clip(paragraph, 160),
		variables: [...new Set(refsIn(body))],
		links: [...new Set(linksIn(rel, body))],
		empty: !setSection(body, INDEX, '').replace(/^\s*#\s.*$/m, '').replace(/<!--[\s\S]*?-->/g, '').replace(/^#+\s.*$/gm, '').trim(),
		cover: meta.cover ? path.posix.normalize(path.posix.join(dir, meta.cover)) : null,
		alts
	};
}

async function toEntry(rel: string, abs: string): Promise<FileEntry> {
	const info = await stat(abs);
	return { path: rel, name: path.posix.basename(rel), type: fileType(rel), description: '', size: info.size, mtime: info.mtimeMs };
}

/** First H1 and first paragraph with text, without Markdown marks. */
function summarize(text: string): { title: string; paragraph: string } {
	const out = { title: '', paragraph: '' };
	const tokens = md.parse(text, {});
	tokens.forEach((token, i) => {
		if (token.type !== 'inline' || token.level !== 1) return;
		const opener = tokens[i - 1];
		const slot = opener.tag === 'h1' ? 'title' : opener.type === 'paragraph_open' ? 'paragraph' : null;
		if (!slot || out[slot]) return;
		out[slot] = (token.children ?? [])
			.map((t) => (/^(text|code_inline|text_special)$/.test(t.type) ? t.content : /break$/.test(t.type) ? ' ' : ''))
			.join('').replace(/\s+/g, ' ').trim();
	});
	return out;
}

interface Tree {
	root: FolderNode;
	folders: FolderNode[];
	docs: ReturnType<typeof parseDoc>[];
	/** Text of each .md, with "\n" line breaks. */
	texts: Map<string, string>;
}

async function readTree(): Promise<Tree> {
	const variables = await variablesOrNone();
	const texts = new Map<string, string>();
	const walk = async (rel: string): Promise<FolderNode> => {
		const dir = resolveInside(rel);
		const files: FileEntry[] = [];
		const children: FolderNode[] = [];
		for (const d of await readdir(dir, { withFileTypes: true })) {
			const childRel = join(rel, d.name);
			if (d.isDirectory()) {
				if (rel || !isLocalDir(d.name)) children.push(await walk(childRel));
			} else if (d.isFile() && !isLocalFile(d.name) && !isGuide(childRel)) {
				const entry = await toEntry(childRel, path.join(dir, d.name));
				if (entry.type === 'markdown') texts.set(childRel, await readText(childRel));
				files.push(entry);
			}
		}
		files.sort(byName);
		children.sort(byName);
		const name = rel ? path.posix.basename(rel) : BOOK_NAME;
		const main = (rel ? `${name}.md` : BRIEF_PATH).toLowerCase();
		const mainDoc = files.find((f) => f.name.toLowerCase() === main)?.path ?? null;
		return { path: rel, name, title: name, description: '', mainDoc, image: null, files, children };
	};
	const root = await walk('');
	const folders = flatten(root);
	const docs = [...texts].map(([rel, text]) => parseDoc(rel, text, variables));
	const byPath = new Map(docs.map((d) => [d.path, d]));
	const alts = new Map(docs.flatMap((d) => [...d.alts]));
	for (const folder of folders) {
		for (const f of folder.files) f.description = byPath.get(f.path)?.description ?? alts.get(f.path) ?? '';
		const doc = folder.mainDoc ? byPath.get(folder.mainDoc) : undefined;
		if (doc) Object.assign(folder, { title: doc.title, description: doc.description });
		const images = folder.files.filter((f) => f.type === 'image').map((f) => f.path);
		folder.image = (doc?.cover && alive(folders, doc.cover)) ?? images[0] ?? null;
	}
	sortByIndex(folders, texts);
	return { root, folders, docs, texts };
}

const alive = (folders: FolderNode[], file: string) => folders.some((f) => f.files.some((x) => x.path === file)) ? file : null;

/** Folder order follows the index of its document, which the person can change. New ones go last. */
function sortByIndex(folders: FolderNode[], texts: Map<string, string>) {
	for (const folder of folders) {
		if (!folder.mainDoc || folder.children.length < 2) continue;
		const { sections } = splitSections(texts.get(folder.mainDoc) ?? '');
		const order = linksIn(folder.mainDoc, findSection(sections, INDEX));
		const place = (f: FolderNode) => (f.mainDoc && order.includes(f.mainDoc) ? order.indexOf(f.mainDoc) : Infinity);
		folder.children.sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b)));
	}
}

/** Top-down by levels: with repeated names, the less deep folder wins. */
function flatten(root: FolderNode): FolderNode[] {
	const all = [root];
	for (const f of all) all.push(...f.children);
	return all;
}

/** All .md files, with their text. Empty if the project does not exist yet. */
export async function readMarkdown(): Promise<{ path: string; text: string }[]> {
	const { paths } = await getProject();
	return Promise.all(paths.filter((p) => ext(p) === '.md').map(async (p) => ({ path: p, text: await readText(p) })));
}

const exists = () => stat(BOOK_DIR).then((i) => i.isDirectory(), (e) => {
	if (errorCode(e) === 'ENOENT') return false;
	throw e;
});

export async function getProject(): Promise<ProjectInfo> {
	const fallback = path.basename(PROJECT_ROOT);
	if (!(await exists())) {
		const root: FolderNode = { path: '', name: BOOK_NAME, title: fallback, description: '', mainDoc: null, image: null, files: [], children: [] };
		return { name: fallback, type: '', missing: true, root, paths: [], docs: [] };
	}
	const { root, folders, docs, texts } = await readTree();
	const { sections } = splitSections(texts.get(root.mainDoc ?? '') ?? '');
	return {
		name: root.mainDoc ? root.title : fallback,
		type: findSection(sections, 'Type').split('\n')[0],
		missing: !root.mainDoc,
		root,
		paths: folders.flatMap((f) => f.files.map((x) => x.path)),
		docs: docs.map(({ cover: _, alts: __, ...doc }) => doc)
	};
}

export async function readProjectFile(rel: string): Promise<FileContent> {
	const loc = await locate(rel);
	const [entry, variables] = await Promise.all([toEntry(loc.rel, loc.abs), variablesOrNone()]);
	let raw = '';
	if (entry.type !== 'image') {
		const data = await readFile(loc.abs);
		if (!data.includes(0)) raw = data.toString('utf8');
	}
	if (entry.type === 'markdown') entry.description = parseDoc(loc.rel, raw, variables).description;
	return { ...entry, raw, resolved: entry.type === 'markdown' ? resolveRefs(raw, variables) : raw };
}

export async function readImage(rel: string): Promise<{ data: Buffer; contentType: string }> {
	const loc = await locate(rel);
	const contentType = IMAGE_TYPES[ext(loc.rel)];
	if (!contentType) throw new AppError('Only images can be shown', 415);
	return { data: await readFile(loc.abs), contentType };
}

// --- Writing ---

let queue: Promise<unknown> = Promise.resolve();

/** Queues changes: two creations at once do not step on each other in the index. Cannot be nested. */
export function exclusive<T>(fn: () => Promise<T>): Promise<T> {
	const result = queue.then(fn);
	queue = result.catch(() => {});
	return result;
}

/** A change in _projectbook. When done, brings the indexes up to date, which depend on titles, descriptions and folders. */
export function change<T>(fn: () => Promise<T>): Promise<T> {
	return exclusive(async () => {
		const result = await fn();
		// The change is already done: a stale index is fixed in the next write.
		await syncIndexes().catch((e) => console.error('Could not update the indexes:', e));
		return result;
	});
}

/** Each main document lists its direct children. Call only inside exclusive(). */
async function syncIndexes(): Promise<void> {
	if (!(await exists())) return;
	const { root, folders, docs, texts } = await readTree();
	// Without project.md it is not a Projectbook project yet: nothing of what is there is touched.
	if (!root.mainDoc) return;
	const byPath = new Map(docs.map((d) => [d.path, d]));
	for (const folder of folders) {
		if (!folder.mainDoc) continue;
		const loose = folder.files.filter((f) => f.type === 'markdown' && f.path !== folder.mainDoc).map((f) => f.path);
		const children = [...folder.children.flatMap((c) => c.mainDoc ?? []), ...loose].flatMap((p) => byPath.get(p) ?? []);
		const text = texts.get(folder.mainDoc)!;
		const next = setIndex(text, children.map((d) => ({
			title: d.title.replace(/[[\]]/g, ''),
			href: folder.path ? d.path.slice(folder.path.length + 1) : d.path,
			description: d.description
		})));
		if (next !== text) await writeText(resolveInside(folder.mainDoc), next);
	}
}

export const refreshIndexes = () => exclusive(syncIndexes);

/** On Windows an antivirus or editor may have the file open for an instant. */
async function renamePatiently(from: string, to: string): Promise<void> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await rename(from, to);
		} catch (e) {
			if (attempt === 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(errorCode(e) ?? '')) throw e;
			await new Promise((r) => setTimeout(r, 40 * attempt));
		}
	}
}

/**
 * Writes to a temp file and renames; keeps the line endings the file already had.
 * tmpDir: a folder on the same disk. By default .cache, so the temp file never shows up in the map or in validation.
 */
export async function writeText(abs: string, content: string, tmpDir = CACHE_DIR): Promise<void> {
	const previous = await readFile(abs, 'utf8').catch((e) => {
		if (errorCode(e) === 'ENOENT') return '';
		throw e;
	});
	const lf = content.replace(/\r\n?/g, '\n');
	const tmp = path.join(tmpDir, `${randomUUID()}.tmp`);
	await mkdir(tmpDir, { recursive: true });
	try {
		await writeFile(tmp, previous.includes('\r\n') ? lf.replace(/\n/g, '\r\n') : lf);
		await renamePatiently(tmp, abs);
	} finally {
		await rm(tmp, { force: true });
	}
}

export function titleFromName(name: string): string {
	const words = name.replace(/[-_]+/g, ' ').trim() || name;
	return (words[0].toUpperCase() + words.slice(1)).replace(/projectbook/gi, 'Projectbook');
}

/** Write without queue: call only inside exclusive(). */
export async function writeNow(rel: string, content: string): Promise<void> {
	const loc = await locate(rel);
	const extension = ext(loc.rel);
	if (!TEXT_EXT.includes(extension)) {
		throw new AppError(`Only text files can be saved; "${extension || loc.rel}" is not allowed`, 415);
	}
	if (loc.rel === VARIABLES_PATH) parseVariables(content);
	else if (extension === '.json') {
		try {
			JSON.parse(content);
		} catch (e) {
			throw new AppError(`The content is not valid JSON: ${(e as Error).message}`, 422);
		}
	}
	if (!loc.missing.length && (await stat(loc.abs)).isDirectory()) throw new AppError('The path is a folder, not a file');

	if (loc.missing.length) {
		loc.missing.forEach((name, i) => checkNewName(name, i < loc.missing.length - 1));
		await mkdir(path.dirname(loc.abs), { recursive: true });
	}
	await writeText(loc.abs, content);
}

/** Fails if the path leaves _projectbook, is reserved, or is not valid on Windows. */
export async function assertWritable(rel: string): Promise<void> {
	const { missing } = await locate(rel);
	missing.forEach((name, i) => checkNewName(name, i < missing.length - 1));
}

export async function writeProjectFile(rel: string, content: string): Promise<FileContent> {
	await change(() => writeNow(rel, content));
	return readProjectFile(rel);
}

/** Folder name from a title: «The lighthouse» → «the-lighthouse». */
export const slug = (title: string) =>
	title.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** The document a folder is born with. */
export const newDoc = (title: string, description: string) =>
	withMeta(`# ${title.replace(/\s+/g, ' ').trim()}\n`, { description: description.replace(/\s+/g, ' ').trim() });

async function freeFolder(parent: string, title: string): Promise<string> {
	const name = slug(title);
	if (!name) throw new AppError('Write a name with letters or numbers');
	checkNewName(name, true);
	const base = await locate(parent);
	if (base.missing.length || !(await stat(base.abs)).isDirectory()) throw new AppError(`The folder "${parent}" does not exist`, 404);
	const folder = await locate(join(base.rel, name));
	if (!folder.missing.length) throw new AppError(`"${folder.rel}" already exists`, 409);
	return folder.rel;
}

export function createFolder(parent: string, title: string, description: string): Promise<{ path: string }> {
	return change(async () => {
		const folder = await freeFolder(parent, title);
		await writeNow(`${folder}/${path.posix.basename(folder)}.md`, newDoc(title, description));
		return { path: folder };
	});
}

/** The text of a document with its links fixed after files changed place. moved: where each one is now. */
function relink(text: string, doc: string, moved: (path: string) => string): string {
	const here = moved(doc);
	return text.replace(/(\]\(<?)([^)\s>]+)/g, (all, open, href) => {
		const target = linksIn(doc, `[x](${href})`)[0];
		if (!target || relativeLink(doc, target) === relativeLink(here, moved(target))) return all;
		return open + relativeLink(here, moved(target)) + (/#.*/.exec(href)?.[0] ?? '');
	});
}

/** Changes a folder name, description or location and fixes the links that pointed to it. */
export function updateFolder(rel: string, input: { title: string; description: string; parent: string }): Promise<{ path: string }> {
	return change(async () => {
		const from = await locate(rel);
		if (!from.rel) throw new AppError('The root cannot be moved');
		const { folders, docs, texts } = await readTree();
		const folder = folders.find((f) => f.path === from.rel);
		if (!folder) throw new AppError(`The folder "${rel}" does not exist`, 404);
		const title = input.title.replace(/\s+/g, ' ').trim();
		if (!title) throw new AppError('Write the name');
		if (`${input.parent}/`.startsWith(`${from.rel}/`)) throw new AppError('A folder cannot be inside itself');
		const samePlace = input.parent === path.posix.dirname(from.rel).replace(/^\.$/, '');
		// The name on disk only changes with the title, to avoid moving files without reason.
		const name = title === folder.title ? folder.name : slug(title);
		const to = samePlace && name === folder.name ? from.rel : await freeFolder(input.parent, name);
		const oldMain = folder.mainDoc;
		const newMain = `${to}/${path.posix.basename(to)}.md`;
		const moved = (p: string) => (p === oldMain ? newMain : p === from.rel || p.startsWith(`${from.rel}/`) ? to + p.slice(from.rel.length) : p);

		if (to !== from.rel) {
			const target = resolveInside(to);
			await rename(from.abs, target);
			try {
				if (oldMain) await rename(path.join(target, path.posix.basename(oldMain)), resolveInside(newMain));
			} catch (e) {
				await rename(target, from.abs);
				throw e;
			}
			for (const f of flatten(folder).flatMap((x) => x.files).filter((x) => isDesign(x.path))) {
				const abs = resolveInside(moved(f.path));
				const html = await readFile(abs, 'utf8');
				const next = relinkStyle(html, moved(f.path));
				if (next !== html) await writeText(abs, next);
			}
			for (const d of docs) {
				const text = texts.get(d.path)!;
				const here = moved(d.path);
				const next = relink(text, d.path, moved);
				if (next !== text) await writeText(resolveInside(here), next);
			}
		}
		const text = await readText(newMain);
		const next = withMeta(text ? text.replace(/^#\s+.*$/m, () => `# ${title}`) : newDoc(title, ''), { description: input.description });
		if (next !== text) await writeNow(newMain, next);
		return { path: to };
	});
}

/** Where a path is after a rename. */
export const movedBy = ({ from, to }: Rename) => (path: string) => (path === from ? to : path);

/** What a document says after a rename: its links and its cover follow the file. doc: its path before. */
export function followLinks(text: string, doc: string, rename: Rename): string {
	const next = relink(text, doc, movedBy(rename));
	const { cover } = splitFront(next).meta;
	return cover && path.posix.join(path.posix.dirname(doc), cover) === rename.from
		? withMeta(next, { cover: path.posix.join(path.posix.dirname(cover), path.posix.basename(rename.to)) }) : next;
}

const FIXED = [BRIEF_PATH, 'rules.md', VARIABLES_PATH, STYLE_PATH, GUIDE_PATH].map((p) => p.toLowerCase());
const isMainDoc = (rel: string) => rel.toLowerCase() === `${path.posix.dirname(rel)}/${path.posix.basename(path.posix.dirname(rel))}.md`.toLowerCase();

/** Fails if the file cannot take that name. Returns the two paths as they are on disk. */
export async function checkRename({ from, to }: Rename): Promise<Rename> {
	const [now, next] = await Promise.all([locate(from), locate(to)]);
	if (now.missing.length) throw new AppError(`"${from}" does not exist`, 404);
	if (!(await stat(now.abs)).isFile()) throw new AppError('Only files are renamed like this. A folder is renamed by the person, from its card on the map');
	const name = path.posix.basename(to);
	const target = join(path.posix.dirname(now.rel).replace(/^\.$/, ''), name);
	for (const p of [now.rel, target]) {
		if (FIXED.includes(p.toLowerCase())) throw new AppError(`"${p}" is a fixed name of Projectbook`);
		if (isMainDoc(p)) throw new AppError(`"${p}" is the document of its folder: its name changes with the folder, which the person renames from its card on the map`);
	}
	checkNewName(name, false);
	if (ext(name) !== ext(now.rel)) throw new AppError(`The new name has to end in "${ext(now.rel)}", like the one it has`);
	if (path.posix.dirname(next.rel) !== path.posix.dirname(now.rel)) throw new AppError('A rename does not move the file to another folder');
	if (target.toLowerCase() === now.rel.toLowerCase()) throw new AppError('The file already has that name');
	if (!next.missing.length) throw new AppError(`"${next.rel}" already exists`, 409);
	return { from: now.rel, to: target };
}

/** A document a rename wrote in, by its path after it. */
export type Written = { path: string; before: string; after: string };

/** Renames a file and writes its documents. All or nothing: if one cannot be written, everything goes back. Call only inside change(). */
export async function renameNow(rename: Rename, textOf: (doc: string, now: string) => string = (doc, now) => followLinks(now, doc, rename)): Promise<Written[]> {
	const { from, to } = await checkRename(rename);
	const { texts } = await readTree();
	const moved = movedBy({ from, to });
	const writes = [...texts].map(([doc, before]) => ({ path: moved(doc), before, after: textOf(doc, before) })).filter((w) => w.after !== w.before);
	const [a, b] = [resolveInside(from), resolveInside(to)];
	await renamePatiently(a, b);
	const done: Written[] = [];
	try {
		for (const w of writes) {
			await writeText(resolveInside(w.path), w.after);
			done.push(w);
		}
	} catch (e) {
		for (const w of done) await writeText(resolveInside(w.path), w.before);
		await renamePatiently(b, a);
		throw e;
	}
	return writes;
}

/** Whether a text names a file, not another one whose name ends or starts the same. */
export const namesFile = (text: string, name: string) => new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'i').test(text);

/** What a rename fixes, and the files that name it without a link: nobody changes those. */
export async function reachOf(rename: Rename): Promise<{ links: string[]; named: string[] }> {
	const { texts, folders } = await readTree();
	const name = path.posix.basename(rename.from);
	const out = { links: [] as string[], named: [] as string[] };
	for (const f of folders.flatMap((x) => x.files)) {
		if (f.type === 'image' || f.size > MAX_SEARCH_FILE || !TEXT_EXT.includes(ext(f.path))) continue;
		const text = texts.get(f.path) ?? (await readText(f.path));
		const next = f.type === 'markdown' ? followLinks(text, f.path, rename) : text;
		if (next !== text) out.links.push(f.path);
		if (f.path !== rename.from && namesFile(next, name)) out.named.push(f.path);
	}
	return out;
}

/** Moves a folder or file to .cache/trash: it can be recovered by hand. */
export const removePath = (rel: string): Promise<{ trash: string }> => change(() => removeNow(rel));

/** Call only inside change(). */
export async function removeNow(rel: string): Promise<{ trash: string }> {
	const loc = await locate(rel);
	if (!loc.rel || loc.rel === BRIEF_PATH) throw new AppError('The project cannot be removed');
	if (loc.missing.length) throw new AppError(`"${rel}" does not exist`, 404);
	const name = `${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}-${path.posix.basename(loc.rel)}`;
	const bin = path.join(CACHE_DIR, 'trash');
	await mkdir(bin, { recursive: true });
	await rename(loc.abs, path.join(bin, name));
	if (IMAGE_TYPES[ext(loc.rel)]) await forgetImage(loc.rel);
	else if (isDesign(loc.rel)) await forgetDesign(loc.rel);
	return { trash: `${BOOK_NAME}/.cache/trash/${name}` };
}

/** Removes an image from the documents that showed it, to avoid gaps. */
async function forgetImage(image: string): Promise<void> {
	const { docs, texts } = await readTree();
	for (const d of docs) {
		const text = texts.get(d.path)!;
		let next = text.replace(/^[ \t]*!\[[^\]]*\]\(<?([^)\s>]+)[^)]*\)[ \t]*\n?/gm, (all, href) => (linksIn(d.path, `[x](${href})`)[0] === image ? '' : all));
		if (d.cover === image) next = withMeta(next, { cover: '' });
		if (next !== text) await writeText(resolveInside(d.path), next.replace(/\n{3,}/g, '\n\n'));
	}
}

/** Removes the lines that only link to a design. A link inside a sentence stays: it is the person's text. */
async function forgetDesign(design: string): Promise<void> {
	const { docs, texts } = await readTree();
	for (const d of docs) {
		const text = texts.get(d.path)!;
		const next = text.replace(/^[ \t]*\[[^\]]*\]\(<?([^)\s>]+)>?\)[ \t]*(?:\n|$)/gm, (all, href) => (linksIn(d.path, `[x](${href})`)[0] === design ? '' : all));
		if (next !== text) await writeText(resolveInside(d.path), next.replace(/\n{3,}/g, '\n\n'));
	}
}

/** Saves an image in the folder and links it in "How it will look" with its description. */
export function addImage(folder: string, fileName: string, description: string, data: Uint8Array): Promise<{ path: string }> {
	return change(async () => {
		const base = await locate(folder);
		if (base.missing.length || !(await stat(base.abs)).isDirectory()) throw new AppError(`The folder "${folder}" does not exist`, 404);
		const extension = ext(fileName);
		if (!IMAGE_TYPES[extension]) throw new AppError(`"${extension || fileName}" is not a supported image format`, 415);
		if (!data.length) throw new AppError('The image is empty');
		const stem = slug(path.posix.basename(fileName, path.posix.extname(fileName))) || 'image';
		const taken = new Set((await readdir(base.abs)).map((n) => n.toLowerCase()));
		let name = stem + extension;
		for (let n = 2; taken.has(name); n++) name = `${stem}-${n}${extension}`;
		const doc = base.rel ? `${base.rel}/${path.posix.basename(base.rel)}.md` : BRIEF_PATH;
		const text = (await readText(doc)) || newDoc(titleFromName(path.posix.basename(base.rel)), '');
		await writeFile(path.join(base.abs, name), data, { flag: 'wx' });
		const alt = (description.replace(/[[\]\r\n]/g, ' ').replace(/\s+/g, ' ').trim()) || titleFromName(stem);
		const { sections } = splitSections(text);
		await writeNow(doc, setSection(text, VIEWS, `${findSection(sections, VIEWS)}\n\n![${alt}](${name})`, sections.map((s) => s.title).filter((t) => t !== VIEWS)));
		return { path: join(base.rel, name) };
	});
}

// --- Search ---

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function snippet(line: string, term: string): string {
	const text = line.normalize('NFC').trim();
	if (text.length <= 180) return text;
	const start = Math.max(0, fold(text).indexOf(term) - 60);
	return `${start ? '…' : ''}${text.slice(start, start + 180).trim()}${start + 180 < text.length ? '…' : ''}`;
}

export interface Query {
	/** Every word is somewhere in the text. */
	matches: (text: string) => boolean;
	/** Lower is better: exact name, starts the same, in the name, the whole phrase in the text, only its words. */
	rank: (names: string[], text?: string) => number;
	first: string;
}

/** null: there is nothing to search for. */
export function readQuery(query: string): Query | null {
	const phrase = fold(query.slice(0, 200)).trim().replace(/\s+/g, ' ');
	if (!phrase) return null;
	const terms = phrase.split(' ');
	return {
		first: terms[0],
		matches: (text) => {
			const folded = fold(text);
			return terms.every((t) => folded.includes(t));
		},
		rank: (names, text = '') => {
			const folded = names.map(fold);
			if (folded.includes(phrase)) return 0;
			if (folded.some((n) => n.startsWith(phrase))) return 1;
			if (folded.some((n) => n.includes(phrase))) return 2;
			return fold(text).includes(phrase) ? 3 : 4;
		}
	};
}

const KINDS: HitKind[] = ['folder', 'document', 'variable', 'question', 'content'];

/** By relevance and, when equal, by type. */
export const byRelevance = (hits: SearchHit[]): SearchHit[] =>
	hits.sort((a, b) => a.rank - b.rank || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind)).slice(0, MAX_HITS);

/** Lines of a document that are read: neither its metadata, already seen in its result, nor the index, which repeats others. */
function* readLines(raw: string): Generator<{ line: string; number: number; section: string }> {
	const lines = raw.split(/\r?\n/);
	const text = lines.join('\n');
	const skipped = text.slice(0, text.length - splitFront(text).body.length).split('\n').length - 1;
	const index = sectionAt(lines, INDEX);
	let section = '';
	let fenced = false;
	for (const [i, line] of lines.entries()) {
		if (i < skipped || (index && i >= index.start && i < index.end)) continue;
		if (/^\s*(`{3,}|~{3,})/.test(line)) fenced = !fenced;
		const heading = fenced ? null : /^(#{1,2})\s+(.+?)\s*$/.exec(line);
		if (heading) section = heading[1] === '##' ? heading[2] : '';
		yield { line, number: i + 1, section };
	}
}

/** The files of the project. searchAll adds the questions, which are not part of it. */
export async function searchProject(query: string): Promise<SearchHit[]> {
	const q = readQuery(query);
	if (!q) return [];
	await locate('');
	const variables = await variablesOrNone();
	const { folders } = await readTree();
	const hits: SearchHit[] = [];

	/** The document of a folder already found: it would be the same result twice. */
	const seen = new Set<string | null>();
	for (const f of folders) {
		if (q.matches(`${f.name} ${f.title}`)) {
			seen.add(f.mainDoc);
			hits.push({ path: f.path, kind: 'folder', title: f.title, snippet: f.description, rank: q.rank([f.name, f.title]) });
		}
	}
	// By name and not by value: a value is found in the phrases that cite it.
	for (const v of variables) {
		if (q.matches(v.key)) hits.push({ path: 'variables.json', kind: 'variable', title: v.key, snippet: v.description, rank: q.rank([v.key]) });
	}
	for (const f of folders.flatMap((f) => f.files)) {
		let raw = '';
		if (f.type !== 'image' && f.type !== 'variables' && f.size <= MAX_SEARCH_FILE) {
			const data = await readFile(resolveInside(f.path));
			if (!data.includes(0)) raw = data.toString('utf8');
		}
		const isMd = f.type === 'markdown';
		// Of a design, what is read on screen: its tags would match almost anything.
		if (isDesign(f.path)) raw = visibleLines(raw);
		const title = (isMd && parseDoc(f.path, raw, variables).title) || f.name;
		if (!seen.has(f.path) && q.matches(`${f.name} ${title} ${f.description}`)) {
			hits.push({ path: f.path, kind: 'document', title, snippet: f.description, rank: q.rank([f.name, path.posix.parse(f.name).name, title], f.description) });
		}
		let count = 0;
		const lines = isMd ? readLines(raw) : raw.split(/\r?\n/).map((line, i) => ({ line, number: i + 1, section: '' }));
		for (const { line, number, section } of lines) {
			if (count === MAX_HITS_PER_FILE) break;
			const shown = isMd ? resolveRefs(line, variables) : line;
			const text = q.matches(shown) ? shown : q.matches(line) ? line : null;
			if (text === null) continue;
			count++;
			hits.push({ path: f.path, kind: 'content', title, line: number, snippet: snippet(text, q.first), rank: q.rank([], text), ...(section ? { section } : {}) });
		}
	}
	return byRelevance(hits);
}
