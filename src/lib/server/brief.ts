import { mkdir } from 'node:fs/promises';
import { BRIEF_PATH, EMPTY_BRIEF, parseBrief, serializeBrief, type Brief } from '#lib/brief.ts';
import { detectBrief } from './detect.ts';
import { getSection, INDEX } from '#lib/doc.ts';
import { TEMPLATES } from '#lib/templates.ts';
import { change, getProject, newDoc, readText, slug, writeNow } from './files.ts';
import { AppError } from './http.ts';
import { NORTHVOW_DIR } from './paths.ts';

/** If the project does not exist yet, returns a draft with what is deduced from the folder. */
export async function readBrief(): Promise<{ exists: boolean; brief: Brief; sources: string[] }> {
	const text = await readText(BRIEF_PATH);
	if (text.trim()) return { exists: true, brief: parseBrief(text), sources: [] };
	return { exists: false, ...(await detectBrief()) };
}

export async function saveBrief(input: unknown): Promise<Brief> {
	const data = (input ?? {}) as Record<string, unknown>;
	const brief = Object.fromEntries(
		Object.keys(EMPTY_BRIEF).map((k) => [k, typeof data[k] === 'string' ? data[k] : ''])
	) as unknown as Brief;
	if (!brief.name.trim()) throw new AppError('Type the project name');
	return change(async () => {
		await mkdir(NORTHVOW_DIR, { recursive: true });
		const before = await readText(BRIEF_PATH);
		// The index order is the map's and the person chose it: it must not be lost on save.
		const index = getSection(before, INDEX);
		const text = serializeBrief(brief, before);
		await writeNow(BRIEF_PATH, index ? `${text}\n## ${INDEX}\n\n${index}\n` : text);
		return parseBrief(await readText(BRIEF_PATH));
	});
}

/** Creates project.md and the template folders. What already exists in .northvow is not touched. */
export async function createProject(name: string, description: string, type: string): Promise<void> {
	const template = TEMPLATES.find((t) => t.type === type);
	if (!template) throw new AppError('Choose what you are going to create');
	if (!name.trim()) throw new AppError('Type the project name');
	if (!description.trim()) throw new AppError('Say in one sentence what it is');
	const { brief } = await detectBrief();
	await change(async () => {
		if (await readText(BRIEF_PATH)) throw new AppError('This project is already created', 409);
		await mkdir(NORTHVOW_DIR, { recursive: true });
		const taken = new Set((await getProject()).root.children.map((c) => c.name.toLowerCase()));
		// project.md goes last: until it exists, the project can be created again.
		for (const folder of template.folders) {
			const id = slug(folder.title);
			if (!taken.has(id)) await writeNow(`${id}/${id}.md`, newDoc(folder.title, folder.description));
		}
		const order = template.folders.map((f) => `- [${f.title}](${slug(f.title)}/${slug(f.title)}.md)`).join('\n');
		const text = serializeBrief({ ...EMPTY_BRIEF, name, description, type, commands: brief.commands });
		await writeNow(BRIEF_PATH, `${text}\n## ${INDEX}\n\n${order}\n`);
	});
}