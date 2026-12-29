import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { getSection, INDEX, setSection, splitFront, VIEWS } from '#lib/doc.ts';
import { cleanCss, isDesign, STYLE_PATH, type DesignDraft, type DesignFile, type Look } from '#lib/design.ts';
import { linksIn } from '#lib/markdown.ts';
import { assertWritable, change, exclusive, readText, titleFromName, writeNow, writeText } from './files.ts';
import { AppError } from './http.ts';
import { cacheDir } from './llm/cache.ts';
import { resolveInside } from './paths.ts';

const MAX = 1_000_000;

/** What is proposed is not part of the project yet: it goes in .cache. */
const draftsFile = async () => path.join(await cacheDir('designs'), 'drafts.json');

async function readDrafts(): Promise<Record<string, DesignDraft>> {
	try {
		return JSON.parse(await readFile(await draftsFile(), 'utf8'));
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'ENOENT' || e instanceof SyntaxError) return {};
		throw e;
	}
}

/** Document of the folder where a design lives. */
export const docOf = (design: string) => {
	const folder = path.posix.dirname(design);
	return `${folder}/${path.posix.basename(folder)}.md`;
};

async function check(rel: string): Promise<void> {
	if (!isDesign(rel)) throw new AppError('A design is an .html file', 415);
	await assertWritable(rel);
	const folder = path.posix.dirname(rel);
	const inside = folder !== '.' && await stat(resolveInside(folder)).then((i) => i.isDirectory(), () => false);
	if (!inside) throw new AppError('A design has to be inside a folder of the project', 404);
}

const checkSize = (look: Look) => {
	if (look.html.length + look.css.length > MAX) throw new AppError('The design is too large', 413);
};

export async function readDesign(rel: string): Promise<DesignFile> {
	await check(rel);
	const [html, css, drafts] = await Promise.all([readText(rel), readText(STYLE_PATH), readDrafts()]);
	return { html: html || null, css, draft: drafts[rel] ?? null };
}

/** Call only inside exclusive(). */
async function putDraft(rel: string, draft: DesignDraft | null): Promise<void> {
	const drafts = await readDrafts();
	if (!draft && !drafts[rel]) return;
	if (draft) drafts[rel] = draft;
	else delete drafts[rel];
	await writeText(await draftsFile(), JSON.stringify(drafts));
}

export async function saveDraft(rel: string, draft: DesignDraft | null): Promise<{ ok: true }> {
	await check(rel);
	if (draft) checkSize(draft);
	return exclusive(async () => {
		await putDraft(rel, draft);
		return { ok: true };
	});
}

/** Saves the design and the shared look, and links the design from its document. The proposal is decided with this. */
export async function saveDesign(rel: string, look: Look): Promise<DesignFile> {
	await check(rel);
	checkSize(look);
	if (!look.html.trim()) throw new AppError('The design is empty');
	await change(async () => {
		const css = cleanCss(look.css).trim();
		if (css && css !== (await readText(STYLE_PATH)).trim()) await writeNow(STYLE_PATH, `${css}\n`);
		await writeNow(rel, `${look.html.trim()}\n`);
		await linkDesign(rel);
		await putDraft(rel, null);
	});
	return readDesign(rel);
}

async function linkDesign(rel: string): Promise<void> {
	const doc = docOf(rel);
	const text = (await readText(doc)) || `# ${titleFromName(path.posix.basename(path.posix.dirname(rel)))}\n`;
	if (linksIn(doc, text).includes(rel)) return;
	const title = /^#\s+(.+)$/m.exec(splitFront(text).body)?.[1].replace(/[[\]]/g, '').trim() ?? '';
	const link = `[Design${title ? ` of ${title}` : ''}](${encodeURI(path.posix.basename(rel))})`;
	await writeNow(doc, setSection(text, VIEWS, `${getSection(text, VIEWS)}\n\n${link}`, [INDEX]));
}
