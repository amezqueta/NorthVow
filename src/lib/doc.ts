/** Parts of a _projectbook document: metadata, sections and index. Everything works with "\n" breaks. */

import { splitSections } from './entries.ts';

export interface Meta {
	/** One sentence. It is the folder's text in the map and in the index. */
	description: string;
	/** Map image, relative to the folder of the document. */
	cover: string;
}

// Section titles written into _projectbook documents.
export const VIEWS = 'How it will look';
export const INDEX = 'Index';

const KEYS = ['description', 'cover'] as const;
const FRONT = /^---[ \t]*\n((?:(?:[\w-]+:.*|[ \t]+.*|-[ \t].*|#.*|[ \t]*)\n)*?)---[ \t]*(?:\n|$)/;

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

function unquote(s: string): string {
	const value = s.trim();
	if (/^".*"$/.test(value)) {
		try {
			return JSON.parse(value);
		} catch {
			return value.slice(1, -1);
		}
	}
	return /^'.*'$/.test(value) ? value.slice(1, -1).replace(/''/g, "'") : value;
}

/** Quoted only if YAML would read it another way. */
const quote = (s: string) => (/^[\s"'`\-\?:,[\]{}#&*!|>%@]|:\s|:$|\s#/.test(s) ? JSON.stringify(s) : s);

/** Separates the metadata from the text. rest keeps the field lines Projectbook does not know. */
export function splitFront(text: string): { meta: Meta; rest: string[]; body: string } {
	const meta: Meta = { description: '', cover: '' };
	const m = FRONT.exec(text);
	// "---" is also a horizontal line: with no fields it is not metadata.
	if (!m || !/^[\w-]+:/m.test(m[1])) return { meta, rest: [], body: text };
	const rest: string[] = [];
	let key: (typeof KEYS)[number] | undefined;
	for (const line of m[1].split('\n')) {
		const field = /^([\w-]+):\s*(.*)$/.exec(line);
		if (field) {
			key = KEYS.find((k) => k === fold(field[1]));
			if (key) meta[key] = unquote(field[2]);
			else rest.push(line);
		} else if (line.trim()) {
			if (key) meta[key] = oneLine(`${meta[key]} ${line}`);
			else rest.push(line);
		}
	}
	return { meta, rest, body: text.slice(m[0].length).replace(/^\n+/, '') };
}

export function joinFront(meta: Meta, rest: string[], body: string): string {
	const lines = [
		...(meta.description ? [`description: ${quote(oneLine(meta.description))}`] : []),
		...(meta.cover ? [`cover: ${quote(meta.cover)}`] : []),
		...rest
	];
	return lines.length ? `---\n${lines.join('\n')}\n---\n\n${body}` : body;
}

export function withMeta(text: string, patch: Partial<Meta>): string {
	const { meta, rest, body } = splitFront(text);
	return joinFront({ ...meta, ...patch }, rest, body);
}

// --- Sections ---

/** Lines "## title" takes, not counting code blocks. end is the first line that no longer belongs to it. */
export function sectionAt(lines: string[], title: string): { start: number; end: number } | null {
	let fence = '';
	let start = -1;
	for (const [i, line] of lines.entries()) {
		const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
		if (mark && !fence) fence = mark;
		else if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = '';
		const heading = fence ? null : /^(#{1,2})\s+(.+?)\s*$/.exec(line);
		if (!heading) continue;
		if (start >= 0) return { start, end: i };
		if (heading[1] === '##' && fold(heading[2]) === fold(title)) start = i;
	}
	return start < 0 ? null : { start, end: lines.length };
}

export function getSection(text: string, title: string): string {
	const lines = text.split('\n');
	const at = sectionAt(lines, title);
	return at ? lines.slice(at.start + 1, at.end).join('\n').trim() : '';
}

/** Replaces the content of a section. Empty removes it; if it does not exist, it is added at the end or before another. */
export function setSection(text: string, title: string, content: string, before: string[] = []): string {
	const lines = text.split('\n');
	const at = sectionAt(lines, title);
	const block = content.trim() ? [`## ${title}`, '', ...content.trim().split('\n'), ''] : [];
	if (at) {
		if (block.length) block[0] = lines[at.start];
		lines.splice(at.start, at.end - at.start, ...block);
	} else if (block.length) {
		const next = before.map((t) => sectionAt(lines, t)).filter((x) => x !== null).sort((a, b) => a.start - b.start)[0];
		if (next) lines.splice(next.start, 0, ...block);
		else return `${text.trimEnd()}\n\n${block.join('\n')}`;
	}
	return `${lines.join('\n').trimEnd()}\n`;
}

/** The document without some sections: what is left to show when these have their own place. */
export const withoutSections = (text: string, titles: string[]) => titles.reduce((t, title) => setSection(t, title, ''), text);

/** Adds a paragraph to the main text, before the first section. */
export function addParagraph(text: string, paragraph: string): string {
	const lines = text.split('\n');
	const { sections } = splitSections(splitFront(text).body);
	const at = sections.length ? sectionAt(lines, sections[0].title) : null;
	const [before, after] = at ? [lines.slice(0, at.start), lines.slice(at.start)] : [lines, []];
	return `${before.join('\n').trimEnd()}\n\n${paragraph.trim()}\n${after.length ? `\n${after.join('\n')}` : ''}`;
}

// --- Hand editing ---

/** What the person edits: neither the metadata nor the index, which Projectbook writes on its own. */
export function editable(text: string): { description: string; body: string } {
	const { meta, body } = splitFront(text.replace(/\r\n?/g, '\n'));
	return { description: meta.description, body: setSection(body, INDEX, '').trim() };
}

export function withEditable(text: string, { description, body }: { description: string; body: string }): string {
	const { meta, rest, body: old } = splitFront(text.replace(/\r\n?/g, '\n'));
	const index = getSection(old, INDEX);
	const next = `${body.replace(/\r\n?/g, '\n').trim()}\n`;
	return joinFront({ ...meta, description }, rest, index ? setSection(next, INDEX, index) : next);
}

// --- Index ---

export interface IndexEntry {
	title: string;
	/** Relative to the folder of the document that carries the index. */
	href: string;
	description: string;
}

/** Rewrites the index lines. What the person added to the section is kept below. */
export function setIndex(text: string, entries: IndexEntry[]): string {
	const kept = getSection(text, INDEX).split('\n').filter((l) => !/^[-*]\s+\[[^\]]*\]\([^)]*\.md\)/.test(l)).join('\n').trim();
	const lines = entries.map((e) => `- [${e.title}](${encodeURI(e.href)})${e.description ? `: ${e.description}` : ''}`);
	const content = [lines.join('\n'), kept].filter(Boolean).join('\n\n');
	const next = setSection(text, INDEX, content);
	return next.trimEnd() === text.trimEnd() ? text : next;
}

/** Comparable text: without the index, which Projectbook writes, and without trailing-space differences. */
export const comparable = (text: string) =>
	setSection(text.replace(/\r\n?/g, '\n'), INDEX, '').replace(/[ \t]+$/gm, '').trimEnd();

/** The web page where a file is seen. */
export function pageOf(path: string): string {
	if (path === 'variables.json') return '/variables';
	if (/\.html?$/i.test(path)) return `/design?path=${encodeURIComponent(path)}`;
	return /\.md$/i.test(path) ? mapPage(path) : `/document?path=${encodeURIComponent(path)}`;
}

/** A file, right where something is said. quote is a phrase of the document or the key of a variable. */
export const pointTo = (path: string, quote: string) => `${pageOf(path)}${quote ? `${pageOf(path).includes('?') ? '&' : '?'}quote=${encodeURIComponent(quote)}` : ''}`;

/** A design with one of its proposals in view. */
export const proposalPage = (path: string, id: string) => `${pageOf(path)}&proposal=${encodeURIComponent(id)}`;

/** The map with something open: the path of a folder or of a document. */
export const mapPage = (path: string) => `/?open=${encodeURIComponent(path || 'project.md')}`;