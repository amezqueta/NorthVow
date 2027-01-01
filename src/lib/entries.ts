/** Documents with a list of entries: «## title», fields «- Field: value» and free notes. */

export type EntryKind = 'rules';

export interface Entry {
	title: string;
	/** By field key; empty if not filled in. */
	fields: Record<string, string>;
	/** The part of the entry that is not a field. */
	notes: string;
}

export interface EntryField {
	key: string;
	label: string;
	hint: string;
}

export interface EntryDoc {
	path: string;
	heading: string;
	/** Metadata the file is born with. */
	description: string;
	fields: EntryField[];
}

// heading, description and labels are written into rules.md. Only hint is UI text.
export const ENTRY_DOCS: Record<EntryKind, EntryDoc> = {
	rules: {
		path: 'rules.md',
		heading: 'Rules',
		description: 'What holds across the whole project',
		fields: [
			{ key: 'reason', label: 'Reason', hint: 'What goes wrong if it is not followed' },
			{ key: 'scope', label: 'Scope', hint: 'Empty if it applies always; otherwise paths like src/api/**' },
			{ key: 'check', label: 'Check', hint: 'Command that verifies it, like npm test' }
		]
	}
};

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Paths and commands are written between backticks in the file, but edited without them. */
const unquote = (s: string) => /^`([^`]*)`$/.exec(s)?.[1] ?? s;
const QUOTED = new Set(['scope', 'check']);

/** A rule as it is shown and retouched in its proposal. */
export const ruleText = (title: string, values: Record<string, string>) =>
	[`## ${title}`, ...ENTRY_DOCS.rules.fields.filter((f) => values[f.key]).map((f) => `- ${f.label}: ${values[f.key]}`)].join('\n');

/** What ruleText wrote, read back. null if it is no longer one rule with its fields. */
export function readRule(text: string): { title: string; fields: Record<string, string> } | null {
	const [rule, ...more] = parseEntries('rules', text);
	return !rule || more.length || rule.notes || splitSections(text).intro ? null : { title: rule.title, fields: rule.fields };
}

export interface Section {
	title: string;
	body: string;
}

/** Splits a document by its «## », not counting the ones inside a code block. */
export function splitSections(text: string): { title: string; intro: string; sections: Section[] } {
	const out = { title: '', intro: '', sections: [] as Section[] };
	const lines: string[][] = [[]];
	let fence = '';
	for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
		const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
		if (mark && !fence) fence = mark;
		else if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = '';
		const heading = fence ? null : /^(#{1,2})\s+(.+?)\s*$/.exec(line);
		if (heading?.[1] === '##') {
			out.sections.push({ title: heading[2], body: '' });
			lines.push([]);
		} else if (heading && !out.title && !out.sections.length) out.title = heading[2];
		else lines.at(-1)!.push(line);
	}
	out.intro = lines[0].join('\n').trim();
	out.sections.forEach((s, i) => (s.body = lines[i + 1].join('\n').trim()));
	return out;
}

export function findSection(sections: Section[], title: string): string {
	return sections.find((s) => fold(s.title) === fold(title))?.body ?? '';
}

export function parseEntries(kind: EntryKind, text: string): Entry[] {
	const { fields } = ENTRY_DOCS[kind];
	return splitSections(text).sections.map(({ title, body }) => {
		const entry: Entry = { title, fields: Object.fromEntries(fields.map((f) => [f.key, ''])), notes: '' };
		const notes: string[] = [];
		for (const line of body.split('\n')) {
			const m = /^\s*[-*]\s+([^:]+):\s*(.*)$/.exec(line);
			const field = m && fields.find((f) => fold(f.label) === fold(m[1]));
			if (field && !entry.fields[field.key]) entry.fields[field.key] = unquote(m[2].trim());
			else notes.push(line);
		}
		entry.notes = notes.join('\n').trim();
		return entry;
	});
}

export function serializeEntries(kind: EntryKind, entries: Entry[], intro = ''): string {
	const doc = ENTRY_DOCS[kind];
	const blocks = entries.map((e) => {
		const lines = doc.fields.flatMap(({ key, label }) => {
			const value = oneLine(e.fields[key] ?? '');
			return value ? [`- ${label}: ${QUOTED.has(key) && !value.includes('`') ? `\`${value}\`` : value}`] : [];
		});
		// A "## " in the notes would be read as another entry.
		const notes = e.notes.trim().replace(/^#{1,2}(?=\s)/gm, '###');
		return [`## ${oneLine(e.title)}`, lines.join('\n'), notes].filter(Boolean).join('\n\n');
	});
	return `${[`# ${doc.heading}`, intro, ...blocks].filter(Boolean).join('\n\n')}\n`;
}