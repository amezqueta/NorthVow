import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { getSection, INDEX, pageOf, setSection, splitFront, VIEWS } from '#lib/doc.ts';
import { belongs, cleanCss, isDesign, HEIGHTS, offLook, STARTER_CSS, STYLE_PATH, usesStyle, type DesignDraft, type DesignFile, type DesignNote, type DesignWaiting, type Look, type Seen, type Style, WIDTHS } from '#lib/design.ts';
import { linksIn } from '#lib/markdown.ts';
import type { Rename } from '#lib/types.ts';
import { assertWritable, change, exclusive, getProject, movedBy, readText, titleFromName, writeNow, writeText } from './files.ts';
import { AppError } from './http.ts';
import { cacheDir } from './llm/cache.ts';
import { resolveInside } from './paths.ts';
import { addQuestion } from './questions.ts';

const MAX = 1_000_000;

/** What is proposed is not part of the project yet: it goes in .cache. */
const draftsFile = async () => path.join(await cacheDir('designs'), 'drafts.json');

export async function readDrafts(): Promise<Record<string, DesignDraft[]>> {
	try {
		const all: Record<string, DesignDraft[] | DesignDraft> = JSON.parse(await readFile(await draftsFile(), 'utf8'));
		// Before, a design had only one.
		return Object.fromEntries(Object.entries(all).map(([rel, d]) => [rel, Array.isArray(d) ? d : [{ ...d, id: d.id ?? 'first', at: d.at ?? '' }]]));
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'ENOENT' || e instanceof SyntaxError) return {};
		throw e;
	}
}

/** Call only inside exclusive(). */
export const writeDrafts = async (drafts: Record<string, DesignDraft[]>) => writeText(await draftsFile(), JSON.stringify(drafts));

/** What waits for a design follows it when it is renamed. Call only inside change(). */
export async function renameDrafts(rename: Rename): Promise<void> {
	const drafts = await readDrafts();
	const moved = movedBy(rename);
	const next = Object.fromEntries(Object.entries(drafts).map(([rel, list]) => [moved(rel), list.map((d) => (d.shared ? { ...d, shared: { ...d.shared, like: moved(d.shared.like) } } : d))]));
	if (JSON.stringify(next) !== JSON.stringify(drafts)) await writeDrafts(next);
}

const sizeFile = async () => path.join(await cacheDir('designs'), 'size.json');

async function readSize(): Promise<Seen | null> {
	try {
		return JSON.parse(await readFile(await sizeFile(), 'utf8'));
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'ENOENT' || e instanceof SyntaxError) return null;
		throw e;
	}
}

/** The size the person leaves the canvas at, for every design. It is how they are looked at, not part of them. */
export async function rememberSize({ w, h }: Seen): Promise<{ ok: true }> {
	const within = (n: number, { min, max }: typeof WIDTHS) => Number.isInteger(n) && n >= min && n <= max;
	if (!within(w, WIDTHS) || (h !== null && !within(h, HEIGHTS))) throw new AppError('That size is out of range');
	await exclusive(async () => writeText(await sizeFile(), JSON.stringify({ w, h })));
	return { ok: true };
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

/** The shared look. It is created if a design links it and it does not exist: without it, that design is seen without style. */
async function styleFor(pages: string[]): Promise<string> {
	const css = await readText(STYLE_PATH);
	if (css || !pages.some(usesStyle)) return css;
	return change(async () => {
		if (!await stat(resolveInside(STYLE_PATH)).catch(() => null)) await writeNow(STYLE_PATH, STARTER_CSS);
		return readText(STYLE_PATH);
	});
}

export async function readDesign(rel: string): Promise<DesignFile> {
	await check(rel);
	const [html, drafts, seen] = await Promise.all([readText(rel), readDrafts(), readSize()]);
	const css = await styleFor([html]);
	return { html: html || null, css, drafts: drafts[rel] ?? [], ...(seen ? { seen } : {}) };
}

/** The proposals that wait. The ones whose folder is gone can no longer be decided. */
export async function listDrafts(): Promise<DesignWaiting[]> {
	const drafts = Object.entries(await readDrafts());
	const there = await Promise.all(drafts.map(([rel]) => check(rel).then(() => true, () => false)));
	return drafts.filter((_, i) => there[i]).flatMap(([path, list]) => list.map(({ id, session, talk, at, shared }) => ({ path, id, session, talk, at, shared })));
}

/** The look shared by all the designs, and the ones that do not follow it, with the reason. */
export async function readStyle(): Promise<Style> {
	const designs = (await getProject()).paths.filter(isDesign);
	const pages = await Promise.all(designs.map(readText));
	const css = await styleFor(pages);
	const off = designs.map((p, i) => [p, offLook(pages[i], css)] as const);
	return { css, off: Object.fromEntries(off.filter((o): o is [string, string] => o[1] !== null)) };
}

/** was: what it said when the person changed it. */
export async function saveStyle(next: string, was: string): Promise<Style> {
	const css = cleanCss(next).trim();
	if (!css) throw new AppError('The look is empty');
	if (css.length > MAX) throw new AppError('The look is too large', 413);
	await change(async () => {
		if ((await readText(STYLE_PATH)) !== was) throw new AppError(`${STYLE_PATH} has changed since then. It is shown again as it is now: repeat the change.`, 409);
		await writeNow(STYLE_PATH, `${css}\n`);
	});
	return readStyle();
}

/** What a conversation has proposed for a design and still waits. */
export const draftOf = async (rel: string, session: string | null) => {
	const { drafts } = await readDesign(rel);
	return session === null ? undefined : drafts.findLast((d) => belongs(d, session));
};

/** A design written by the chat. change receives what it says now: what this conversation proposed or, if nothing waits, the file. */
export async function proposeDesign(rel: string, request: string, session: string | null, change: (now: string) => string): Promise<void> {
	const { html, css } = await readDesign(rel);
	const draft = await draftOf(rel, session);
	const now = draft?.html ?? html ?? '';
	const next = change(now).trim();
	if (next === now.trim()) throw new AppError('The design already says that.');
	if (!/<body[\s>][\s\S]*<\/html>\s*$/i.test(next)) throw new AppError('A design is the whole page, from <!doctype html> to </html>.');
	await saveDraft(rel, {
		id: draft?.id ?? randomUUID(), html: `${next}\n`, css: draft?.css || css || STARTER_CSS, request, at: new Date().toISOString(),
		// One that was made in the editor is still from there.
		...(draft?.talk ? { talk: draft.talk, ...(draft.session ? { session: draft.session } : {}) } : session ? { session } : {})
	});
}

/** Call only inside exclusive(). */
async function putDrafts(rel: string, next: (list: DesignDraft[]) => DesignDraft[]): Promise<void> {
	const drafts = await readDrafts();
	drafts[rel] = next(drafts[rel] ?? []);
	if (!drafts[rel].length) delete drafts[rel];
	await writeDrafts(drafts);
}

/** A proposal with the same id is changed in its place. */
export async function saveDraft(rel: string, draft: DesignDraft): Promise<{ ok: true }> {
	await check(rel);
	checkSize(draft);
	await exclusive(() => putDrafts(rel, (list) => (list.some((d) => d.id === draft.id) ? list.map((d) => (d.id === draft.id ? draft : d)) : [...list, draft])));
	return { ok: true };
}

/** The conversation where the person talks a proposal over. */
export async function talkOver(rel: string, id: string, talk: string): Promise<{ ok: true }> {
	await check(rel);
	await exclusive(() => putDrafts(rel, (list) => list.map((d) => (d.id === id ? { ...d, talk } : d))));
	return { ok: true };
}

export async function dropDraft(rel: string, id: string): Promise<{ ok: true }> {
	await check(rel);
	await exclusive(() => putDrafts(rel, (list) => list.filter((d) => d.id !== id)));
	return { ok: true };
}

/** Saves the design and the shared look, and links the design from its document. accepted: the proposal that is decided with this; what it asked and was not answered goes to Questions. */
export async function saveDesign(rel: string, look: Look, accepted?: string): Promise<DesignFile> {
	const draft = accepted ? (await readDesign(rel)).drafts.find((d) => d.id === accepted) : undefined;
	await check(rel);
	checkSize(look);
	if (!look.html.trim()) throw new AppError('The design is empty');
	await change(async () => {
		const css = cleanCss(look.css).trim();
		if (css && css !== (await readText(STYLE_PATH)).trim()) await writeNow(STYLE_PATH, `${css}\n`);
		await writeNow(rel, `${look.html.trim()}\n`);
		await linkDesign(rel);
		if (draft) await putDrafts(rel, (list) => list.filter((d) => d.id !== draft.id));
	});
	if (draft?.note) await keepNote(rel, draft.note, draft.request);
	return readDesign(rel);
}

async function keepNote(rel: string, note: DesignNote, request: string): Promise<void> {
	const offered = note.answers.length ? `\n\nAnswers offered:\n${note.answers.map((a) => `- ${a}`).join('\n')}` : '';
	await addQuestion({ title: note.question, body: `About the design [${rel}](${pageOf(rel)}).${offered}`, from: 'design', target: docOf(rel), design: { path: rel, request } }).catch((e) => {
		// It was already there.
		if (!(e instanceof AppError && e.status === 409)) throw e;
	});
}

async function linkDesign(rel: string): Promise<void> {
	const doc = docOf(rel);
	const text = (await readText(doc)) || `# ${titleFromName(path.posix.basename(path.posix.dirname(rel)))}\n`;
	if (linksIn(doc, text).includes(rel)) return;
	const title = /^#\s+(.+)$/m.exec(splitFront(text).body)?.[1].replace(/[[\]]/g, '').trim() ?? '';
	const name = path.posix.basename(rel).replace(/\.html?$/i, '');
	const view = name === path.posix.basename(path.posix.dirname(rel)) ? '' : `: ${name.replace(/-/g, ' ')}`;
	const link = `[Design${title ? ` of ${title}` : ''}${view}](${encodeURI(path.posix.basename(rel))})`;
	await writeNow(doc, setSection(text, VIEWS, `${getSection(text, VIEWS)}\n\n${link}`, [INDEX]));
}
