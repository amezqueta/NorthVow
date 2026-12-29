import type { FolderNode } from '#lib/types.ts';

/** The project tree as text, for the model. */
export function outline(folder: FolderNode): string[] {
	const files = folder.files.map((f) => `- ${f.path} [${f.type}]${f.description ? ` — ${f.description}` : ''}`);
	return [`${folder.path || '(root)'}/`, ...files, ...folder.children.flatMap(outline)];
}