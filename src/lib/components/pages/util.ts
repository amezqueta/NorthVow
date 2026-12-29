import type { FileEntry, FolderNode } from '#lib/types.ts';

export const docUrl = (path: string) => `/document?path=${encodeURIComponent(path)}`;

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const allFiles = (folders: FolderNode[]): FileEntry[] => folders.flatMap((f) => f.files);

/** Folder of a path; '' if it is at the root. */
export const parentOf = (path: string) => path.split('/').slice(0, -1).join('/');

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export interface Segment {
	text: string;
	hit: boolean;
}

/** Splits the text into segments depending on whether they contain any searched word, ignoring accents and case. */
export function highlight(text: string, query: string): Segment[] {
	const terms = fold(query).split(/\s+/).filter(Boolean);
	if (!terms.length || !text) return text ? [{ text, hit: false }] : [];

	// For each unit of the folded text, where its original character starts and ends.
	let folded = '';
	const starts: number[] = [];
	const ends: number[] = [];
	let pos = 0;
	for (const char of text) {
		const f = fold(char);
		if (f === '' && ends.length) ends[ends.length - 1] = pos + char.length;
		for (let i = 0; i < f.length; i++) {
			starts.push(pos);
			ends.push(pos + char.length);
		}
		folded += f;
		pos += char.length;
	}

	const out: Segment[] = [];
	let last = 0;
	for (let i = 0; i < folded.length; ) {
		const length = Math.max(0, ...terms.filter((t) => folded.startsWith(t, i)).map((t) => t.length));
		if (!length) {
			i++;
			continue;
		}
		const start = Math.max(starts[i], last);
		const end = ends[i + length - 1];
		if (start > last) out.push({ text: text.slice(last, start), hit: false });
		if (end > start) out.push({ text: text.slice(start, end), hit: true });
		last = Math.max(last, end);
		i += length;
	}
	if (last < text.length) out.push({ text: text.slice(last), hit: false });
	return out;
}