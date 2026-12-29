import { INDEX, joinFront, setSection, splitFront } from './doc.ts';
import { findSection, splitSections } from './entries.ts';

/** project.md: the premises the AI always reads. The rest lives in the folders. */
export const BRIEF_PATH = 'project.md';

export interface Brief {
	name: string;
	/** One sentence: the metadata of project.md. */
	description: string;
	/** Game, web, tool… */
	type: string;
	goal: string;
	outOfScope: string;
	stack: string;
	/** One per line: «Tests: npm test». */
	commands: string;
	done: string;
	/** Sections of the person's own; they are kept as they are. */
	extra: string;
}

export type BriefSection = Exclude<keyof Brief, 'name' | 'description' | 'type' | 'extra'>;

// Titles are the section titles of project.md. question and hint are UI text.
export const BRIEF_SECTIONS: { key: BriefSection; title: string; question: string; hint: string; rows: number }[] = [
	{ key: 'goal', title: 'Goal', question: 'What problem does it solve?', hint: 'Only if the sentence above is not enough.', rows: 3 },
	{ key: 'outOfScope', title: 'Out of scope', question: 'What must it not do?', hint: 'Keeps the AI from adding things on its own.', rows: 3 },
	{ key: 'stack', title: 'Technology', question: 'What is it built with?', hint: 'Only what is decided, with versions if they matter.', rows: 3 },
	{ key: 'commands', title: 'Commands', question: 'How is it started, tested and built?', hint: 'One per line, like «Tests: npm test».', rows: 4 },
	{ key: 'done', title: 'Done means', question: 'How will the AI know it is finished?', hint: 'Something it can check itself.', rows: 3 }
];

export const EMPTY_BRIEF: Brief = {
	name: '', description: '', type: '', goal: '', outOfScope: '', stack: '', commands: '', done: '', extra: ''
};

/** «- Tests: `npm test`» → «Tests: npm test». */
const commandsToText = (body: string) =>
	body.split('\n').map((l) => l.replace(/^\s*[-*]\s+/, '').replace(/`/g, '').trim()).filter(Boolean).join('\n');

export interface Command {
	label: string;
	command: string;
}

export function parseCommands(text: string): Command[] {
	return text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
		// The colon separates the name only if followed by a space: «npm run a:b» is a command.
		const m = /^([^:`]{1,60}):\s+(.+)$/.exec(line);
		return m ? { label: m[1].trim(), command: m[2].trim() } : { label: '', command: line };
	});
}

export const commandLine = ({ label, command }: Command) => `- ${label ? `${label}: ` : ''}\`${command}\``;

export function parseBrief(text: string): Brief {
	const { meta, body } = splitFront(text.replace(/\r\n?/g, '\n'));
	// Projectbook writes the index: it is not text to edit.
	const { title, intro, sections } = splitSections(setSection(body, INDEX, ''));
	const known = new Set(['type', ...BRIEF_SECTIONS.map((s) => s.title.toLowerCase())]);
	const out: Brief = { ...EMPTY_BRIEF, name: title, description: meta.description, type: findSection(sections, 'Type') };
	for (const { key, title } of BRIEF_SECTIONS) out[key] = findSection(sections, title);
	out.commands = commandsToText(out.commands);
	out.extra = [intro, ...sections.filter((s) => !known.has(s.title.toLowerCase())).map((s) => `## ${s.title}\n\n${s.body}`)]
		.filter(Boolean).join('\n\n');
	return out;
}

/** previous keeps the metadata that is not in the form. The index is regenerated on save. */
export function serializeBrief(brief: Brief, previous = ''): string {
	const { meta, rest: front } = splitFront(previous.replace(/\r\n?/g, '\n'));
	const kind = brief.type.replace(/\s+/g, ' ').trim();
	const blocks = kind ? [`## Type\n\n${kind}`] : [];
	blocks.push(...BRIEF_SECTIONS.flatMap(({ key, title }) => {
		let body = brief[key].replace(/\r\n?/g, '\n').trim();
		if (!body) return [];
		body = key === 'commands'
			? parseCommands(body).map(commandLine).join('\n')
			: body.replace(/^#{1,2}(?=\s)/gm, '###');
		return [`## ${title}\n\n${body}`];
	}));
	// Loose text goes before the sections so that on rereading it does not join the last one.
	const [loose, ...rest] = `\n${brief.extra.trim()}`.split(/^(?=## )/m);
	const body = `${[`# ${brief.name.replace(/\s+/g, ' ').trim()}`, loose.trim(), ...blocks, ...rest.map((s) => s.trim())].filter(Boolean).join('\n\n')}\n`;
	return joinFront({ ...meta, description: brief.description }, front, body);
}