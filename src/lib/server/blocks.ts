import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { blocksOf, differences, type Difference, type Holder } from '#lib/blocks.ts';
import { isDesign, sizeOf, STYLE_PATH, type DesignDraft, type NamedBlock } from '#lib/design.ts';
import { readDrafts, writeDrafts } from './design.ts';
import { exclusive, getProject, readText, writeText } from './files.ts';
import { cacheDir } from './llm/cache.ts';
import { resolveInside } from './paths.ts';

/** The differences the person wants to keep, until one of the two blocks changes. */
const keptFile = async () => path.join(await cacheDir('designs'), 'blocks.json');
const readKept = async (): Promise<string[]> => readFile(await keptFile(), 'utf8').then(JSON.parse).catch((e) => {
	if (e.code === 'ENOENT' || e instanceof SyntaxError) return [];
	throw e;
});

const keyOf = ({ path: rel, name, way, shapes }: Difference) => createHash('sha1').update(JSON.stringify([rel, name, way, shapes])).digest('hex').slice(0, 20);

async function readHolders(): Promise<Holder[]> {
	const { paths } = await getProject();
	return Promise.all(paths.filter(isDesign).map(async (rel): Promise<Holder> => {
		const [html, at] = await Promise.all([readText(rel), stat(resolveInside(rel)).then((i) => i.mtimeMs, () => 0)]);
		return { path: rel, html, size: sizeOf(/projectbook-size"[^>]*content="([^"]*)"/i.exec(html)?.[1]).id, at };
	}));
}

/** The names in use, with the designs that hold each one. */
export async function listBlocks(): Promise<NamedBlock[]> {
	const used = (await readHolders()).flatMap((h) => [...new Set(blocksOf(h.html).map((b) => b.name))].map((name) => ({ name, path: h.path })));
	return [...Map.groupBy(used, (u) => u.name)].map(([name, list]) => ({ name, designs: list.map((u) => u.path) })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Leaves a proposal in each design whose block differs from the others of its name, and takes out the ones that are no longer true. Without the AI. */
export async function compareBlocks(): Promise<void> {
	const holders = await readHolders();
	const found = differences(holders, await readText(STYLE_PATH));
	await exclusive(async () => {
		const [drafts, kept] = [await readDrafts(), await readKept()];
		const waiting = Object.values(drafts).flat().filter((d) => d.shared);
		if (!found.length && !waiting.length && !kept.length) return;
		const still = new Set(found.map(keyOf));
		const next: Record<string, DesignDraft[]> = {};
		for (const [rel, list] of Object.entries(drafts)) {
			const rest = list.filter((d) => !d.shared);
			if (rest.length) next[rel] = rest;
		}
		for (const d of found) {
			const key = keyOf(d);
			if (kept.includes(key)) continue;
			const html = holders.find((h) => h.path === d.path)!.html;
			const span = blocksOf(html).find((b) => b.way.join() === d.way.join())!;
			(next[d.path] ??= []).push({
				id: key, shared: { name: d.name, like: d.like }, request: `Make the ${d.name} block like the one in ${d.like.split('/').at(-1)}`,
				html: html.slice(0, span.start) + d.after + html.slice(span.end), css: await readText(STYLE_PATH), at: waiting.find((w) => w.id === key)?.at ?? new Date().toISOString(),
				part: { way: d.way, name: `${d.name} block`, before: d.before, after: d.after, ...(d.styles ? { styles: d.styles } : {}) }
			});
		}
		if (JSON.stringify(next) !== JSON.stringify(drafts)) await writeDrafts(next);
		const left = kept.filter((k) => still.has(k));
		if (left.length !== kept.length) await writeText(await keptFile(), JSON.stringify(left));
	});
}

/** The person leaves that block as it is. */
export const keepBlock = (id: string): Promise<void> => exclusive(async () => writeText(await keptFile(), JSON.stringify([...new Set([...(await readKept()), id])])));
