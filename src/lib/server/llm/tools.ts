import { posix } from 'node:path';
import { assertWritable, getProject, newDoc, readProjectFile, slug } from '#lib/server/files.ts';
import { inProject } from '#lib/code.ts';
import { codeText, listCode, searchCode } from '#lib/server/code.ts';
import { ENTRY_DOCS } from '#lib/entries.ts';
import { isDesign, type OnScreen } from '#lib/design.ts';
import { draftOf, proposeDesign, readDesign } from '#lib/server/design.ts';
import { linesLost, MANY_LINES } from '#lib/lost.ts';
import { applyEdit } from '#lib/server/edits.ts';
import { BOOK_NAME } from '#lib/server/paths.ts';
import { draftText, proposeEdit, proposeRename, proposeRule, withdrawFinding } from '#lib/server/proposals.ts';
import { variableEdit, VARIABLES_PATH } from '#lib/server/variables.ts';
import { parseValue } from '#lib/components/pages/variables.ts';
import { searchAll } from '#lib/server/search.ts';
import { runValidation } from '#lib/server/validation.ts';
import { drawOnScreen } from './design.ts';
import { outline } from './outline.ts';

/** Maximum delivered of a file at once; the rest is asked with from_line. */
const MAX_READ = 60_000;
const MAX_HITS = 60;

const tool = (name: string, description: string, properties: Record<string, { type: string; description: string }>, required: string[]) => ({
	type: 'function',
	function: { name, description, parameters: { type: 'object', properties, required } }
});
const text = (description: string) => ({ type: 'string', description });
const REMOVES = text('Only if the person asked to remove most of the file: what goes away, in their language. Never to shorten what they did not mention.');

export const TOOLS = [
	tool('list_project', `Lists all folders and files of ${BOOK_NAME} with their type and description.`, {}, []),
	tool('read_file', `Reads the text of a ${BOOK_NAME} file.`, {
		path: text(`Path relative to ${BOOK_NAME}, with "/". Example: lighthouse/energy/energy.md`),
		from_line: { type: 'integer', description: 'First line read (starts at 1). Only for long files.' }
	}, ['path']),
	tool('write_file', 'Proposes a new file or replacing one entirely: a document or a design (.html). The person accepts or rejects it.', {
		path: text(`Path relative to ${BOOK_NAME}, with "/". Example: lighthouse/energy/energy.md`),
		content: text('Full content of the file, with its metadata. Of a file that exists, everything that does not change is copied whole.'),
		reason: text('Why it is worth it, in one sentence for the person, in the language you talk to them in.'),
		removes: REMOVES
	}, ['path', 'content', 'reason']),
	tool('edit_file', 'Proposes changing a fragment of a file. The current text must match exactly and appear only once. The person accepts or rejects it.', {
		path: text(`Path relative to ${BOOK_NAME}, with "/". Example: lighthouse/energy/energy.md`),
		current_text: text('Exact fragment that is in the file now.'),
		new_text: text('Text that replaces it. Empty to delete the fragment.'),
		reason: text('Why it is worth it, in one sentence for the person, in the language you talk to them in.'),
		removes: REMOVES
	}, ['path', 'current_text', 'new_text', 'reason']),
	tool('rename_file', 'Proposes another name for a file, in its same folder: a loose document, a design or an image. When the person accepts it, the links of every document are fixed by themselves. Not for folders nor for the document of a folder.', {
		from: text(`Path the file has now, relative to ${BOOK_NAME}, with "/". Example: lighthouse/old-map.html`),
		new_name: text('New name with the same extension, without folders. Example: map.html'),
		reason: text('Why it is worth it, in one sentence for the person, in the language you talk to them in.')
	}, ['from', 'new_name', 'reason']),
	tool('change_variable', 'Proposes a value for a variable or creates a new one.', {
		key: text('Key, like lighthouse.battery.'),
		value: text('New value. A number is written with digits only.'),
		unit: text('Unit, like «seconds». Only if it changes or is new.'),
		purpose: text('What it is for, in English. Only if it changes or is new.'),
		reason: text('Why it is worth it, in one sentence for the person, in the language you talk to them in.')
	}, ['key', 'value', 'reason']),
	tool('create_folder', 'Proposes a folder with the document that gives it context.', {
		parent: text(`Path of the folder where it is created; empty for the root of ${BOOK_NAME}.`),
		name: text('Folder title in English, like «The lighthouse».'),
		description: text('What it contains, in one sentence in English.')
	}, ['name', 'description']),
	tool('propose_rule', 'Proposes a rule for rules.md, new or in place of another. Not applied until the person accepts it.', {
		rule: text('The rule in one short imperative sentence in English, without explanations.'),
		reason: text('Always in English, because it is written in rules.md: what happens to the product if it is not followed, in fewer than fifteen words. Empty if evident.'),
		replaces: text('Exact title of the rule it replaces, if there is already one on the same topic in rules.md or waiting to be accepted.'),
		scope: text('Code paths it is limited to, like src/api/**. Empty if it applies always.'),
		check: text('Command that verifies it, if one exists.')
	}, ['rule']),
	tool('search', 'Searches a text in the names and content of the project.', { query: text('Text searched for.') }, ['query']),
	tool('validate', 'Says what is missing or failing before handing the project to the other AI.', {}, [])
];

/** Only offered when the person lets the AI read outside the project book. */
const CODE_TOOLS = [
	tool('list_code', 'Lists the files of the code that can be read.', {}, []),
	tool('read_code', 'Reads a file of the code. It cannot be changed.', {
		path: text('Path from the root of the project, with "/". Example: src/main.ts'),
		from_line: { type: 'integer', description: 'First line read (starts at 1). Only for long files.' }
	}, ['path']),
	tool('search_code', 'Searches a text in the code.', { query: text('Text searched for.') }, ['query'])
];
/** Only offered when the person talks about the design they have open. */
const DRAW = tool('draw_design', 'Draws or changes the design the person has open in the editor, from how they see it now. It waits there until they accept it.', {
	request: text('What to draw or change, complete and on its own, in the language you talk to the person in. If they sent images, say what has to be taken from them.'),
	path: text('Path of the design it changes: only the one the log says is open. Any other goes with write_file or edit_file.')
}, ['request', 'path']);
/** Only offered in a thread with findings that wait. */
const WITHDRAW = tool('withdraw_finding', 'Takes out a finding of this thread that you now see is not a real problem. It stops waiting, without the person deciding it.', {
	finding: text('Exact title of the finding, as the log gives it.')
}, ['finding']);
export const toolsNow = async (drawing = false, findings = false) => [...TOOLS, ...(drawing ? [DRAW] : []), ...(findings ? [WITHDRAW] : []), ...((await listCode()).length ? CODE_TOOLS : [])];

/** The design the person talks about, with their words and what stops the answer. */
export interface Drawing {
	screen: OnScreen;
	words: string;
	signal: AbortSignal;
}

/** From a line on, up to what fits at once. */
function page(own: string, from: number): string {
	const rest = own.split('\n').slice(from - 1).join('\n');
	if (rest.length <= MAX_READ) return rest || '(empty)';
	const part = rest.slice(0, rest.lastIndexOf('\n', MAX_READ) + 1 || MAX_READ);
	return `${part}\n[The file continues: read it again with from_line=${from + part.split('\n').length - 1}]`;
}

export interface ToolOutput {
	result: string;
	/** Has left something to accept. */
	proposed: boolean;
	/** Path of the design it proposed, which is accepted in its editor. */
	design?: string;
}

type Args = Record<string, unknown>;

function str(args: Args, key: string, optional = false): string {
	const value = args[key];
	if (typeof value === 'string') return value;
	if (optional && value == null) return '';
	throw new Error(`The argument "${key}" is missing or is not text.`);
}

/** Rewriting a document from memory loses what nobody asked to remove: it has to be said on purpose. */
function keepRest(args: Args, own: string, before: string, after: string): void {
	const lost = linesLost(before, after);
	if (lost < MANY_LINES || lost * 2 < own.split('\n').filter((l) => l.trim()).length || str(args, 'removes', true).trim()) return;
	throw new Error(`This removes ${lost} lines that the file has now. Use edit_file with only the fragment that changes, and leave the rest as it is. Only if the person asked to remove them, call it again and say in "removes" what goes away.`);
}

const DRAWS = 'The person has that design open and may have changes in it that are not saved. Use draw_design.';

const clean = (path: string) => posix.normalize(path.replace(/\\/g, '/')).replace(/^\/+/, '');

/** What the file would say with what is already proposed in this conversation. Empty if it does not exist. */
async function currentDraft(path: string, session: string | null, about: string | null): Promise<string> {
	// A wrong rule repeats in all work sessions: it goes through its own tool.
	if (path.replace(/[. ]+$/, '').toLowerCase() === ENTRY_DOCS.rules.path) throw new Error('You cannot write to rules.md. Use propose_rule.');
	if (!/\.(md|json)$/i.test(path)) throw new Error('You can only propose changes in .md files, .html designs and variables.json.');
	await assertWritable(path);
	return draftText(path, session, about);
}

/** about: finding of a review the person talks about. drawing: the design they have open and talk about. */
export async function runTool(name: string, args: Args, session: string | null = null, about: string | null = null, drawing: Drawing | null = null): Promise<ToolOutput> {
	const read = (result: string): ToolOutput => ({ result, proposed: false });
	const drawn = (path: string): ToolOutput => ({ result: `Proposed the design ${path}. It opens in the editor, where the person sees it drawn and accepts it.`, proposed: true, design: path });
	const proposed = (result: string): ToolOutput => ({ result: `${result} The person still has to accept it.`, proposed: true });
	const onScreen = (path: string) => drawing?.screen.path === path;
	switch (name) {
		case 'draw_design': {
			if (!drawing) throw new Error('No design is open in the editor. Use write_file or edit_file.');
			const path = clean(str(args, 'path', true)) || drawing.screen.path;
			// What was asked for another screen would replace the one that is open.
			if (path !== '.' && !onScreen(path)) throw new Error(`The design open is ${drawing.screen.path}, not ${path}. Change ${path} with write_file or edit_file.`);
			await drawOnScreen(drawing.screen, str(args, 'request').trim(), drawing.words, session, drawing.signal);
			return { result: `Proposed in the design ${drawing.screen.path}. The person sees it drawn in the editor and accepts it there.`, proposed: true, design: drawing.screen.path };
		}
		case 'list_project':
			return read(outline((await getProject()).root).join('\n'));
		case 'read_file': {
			const path = clean(str(args, 'path'));
			// What is not saved yet is only on their screen.
			if (onScreen(path) && drawing!.screen.html) return read(page(drawing!.screen.html, Math.max(1, Number(args.from_line) || 1)));
			if (isDesign(path)) {
				const [{ html }, draft] = await Promise.all([readDesign(path), draftOf(path, session)]);
				if (draft || html) return read(page((draft?.html ?? html)!, Math.max(1, Number(args.from_line) || 1)));
			}
			const draft = /\.md$/i.test(path) ? await draftText(path, session, about) : '';
			const file = await readProjectFile(path).catch((e) => {
				// It may be a file it just proposed itself.
				if (draft && e?.code === 'ENOENT') return null;
				throw e;
			});
			if (file?.type === 'image') return read('It is an image: there is no text to read.');
			const from = Math.max(1, Number(args.from_line) || 1);
			const own = draft || (file?.type === 'variables' ? await draftText(path, session, about) : file!.raw);
			return read(page(own, from));
		}
		case 'write_file': {
			const path = clean(str(args, 'path'));
			const after = str(args, 'content');
			if (onScreen(path)) throw new Error(DRAWS);
			if (isDesign(path)) {
				await proposeDesign(path, str(args, 'reason', true) || `Draw ${posix.basename(path)}`, session, () => after);
				return drawn(path);
			}
			const current = await currentDraft(path, session, about);
			if (current === after) throw new Error('The file already says that.');
			keepRest(args, current, current, after);
			await proposeEdit(session, current ? `Rewrite ${path}` : `Create ${path}`, str(args, 'reason', true), { path, before: current || null, after }, about);
			return proposed(`Proposed ${path}.`);
		}
		case 'edit_file': {
			const path = clean(str(args, 'path'));
			const lf = (s: string) => s.replace(/\r\n/g, '\n');
			const before = lf(str(args, 'current_text'));
			const after = lf(str(args, 'new_text'));
			if (onScreen(path)) throw new Error(DRAWS);
			const change = (own: string) => {
				if (!own) throw new Error('That file does not exist. Use list_project to see the paths.');
				if (!before) throw new Error('The argument "current_text" is empty.');
				const count = own.split(before).length - 1;
				if (!count) throw new Error('That text was not found. Read the file and copy the exact fragment.');
				if (count > 1) throw new Error(`That text appears ${count} times. Include more context so it is unique.`);
				return applyEdit(own, { path, before, after });
			};
			if (isDesign(path)) {
				await proposeDesign(path, str(args, 'reason', true) || `Change ${posix.basename(path)}`, session, (now) => change(lf(now)));
				return drawn(path);
			}
			const own = await currentDraft(path, session, about);
			change(own);
			keepRest(args, own, before, after);
			await proposeEdit(session, `Change ${path}`, str(args, 'reason', true), { path, before, after }, about);
			return proposed(`Proposed the change in ${path}.`);
		}
		case 'rename_file': {
			const from = clean(str(args, 'from'));
			const name = str(args, 'new_name').trim();
			// Small models repeat the folder.
			const to = /[\\/]/.test(name) ? clean(name) : posix.join(posix.dirname(from), name);
			const { rename } = await proposeRename(session, str(args, 'reason', true), { from, to });
			return proposed(`Proposed renaming ${rename!.from} to ${rename!.to}. Until then the file keeps its old name. The links to it are fixed when it is accepted: do not propose changing them.`);
		}
		case 'change_variable': {
			const key = str(args, 'key').trim();
			const { type: _, value } = parseValue(typeof args.value === 'string' ? args.value : JSON.stringify(args.value ?? ''));
			const edit = variableEdit(await draftText(VARIABLES_PATH, session, about), key, {
				value, unit: str(args, 'unit', true) || undefined, description: str(args, 'purpose', true) || undefined
			});
			if (!edit) throw new Error('The variable already has that value.');
			await proposeEdit(session, `Change ${key}`, str(args, 'reason', true), edit, about);
			return proposed(`Proposed ${key} = ${JSON.stringify(value)}.`);
		}
		case 'create_folder': {
			const title = str(args, 'name');
			const name = slug(title);
			if (!name) throw new Error('The name needs letters or numbers.');
			const parent = clean(str(args, 'parent', true) || '.').replace(/^\.$/, '');
			if (parent && !(await getProject()).paths.some((p) => p.startsWith(`${parent}/`)) && !(await draftText(`${parent}/${posix.basename(parent)}.md`, session, about))) {
				throw new Error(`The folder ${parent} does not exist.`);
			}
			const path = `${parent ? `${parent}/` : ''}${name}/${name}.md`;
			if (await currentDraft(path, session, about)) throw new Error(`${path} already exists.`);
			const description = str(args, 'description');
			await proposeEdit(session, `Create the folder «${title.trim()}»`, description, { path, before: null, after: newDoc(title, description) });
			return proposed(`Proposed the folder ${path}.`);
		}
		case 'propose_rule': {
			const { title } = await proposeRule(str(args, 'rule'), {
				reason: str(args, 'reason', true), scope: str(args, 'scope', true), check: str(args, 'check', true)
			}, session, str(args, 'replaces', true));
			return proposed(`Proposed the rule «${title}».`);
		}
		case 'withdraw_finding':
			return read(`Withdrawn: "${await withdrawFinding(session, str(args, 'finding', true), about)}". It no longer waits. Say why in your answer.`);
		case 'search': {
			const hits = await searchAll(str(args, 'query'));
			if (!hits.length) return read('No results.');
			const shown = hits.slice(0, MAX_HITS).map((h) => `- ${h.path}${h.line ? `:${h.line}` : ''} (${h.kind}) ${h.snippet || h.title}`);
			if (hits.length > MAX_HITS) shown.push(`[There are ${hits.length - MAX_HITS} more results: refine the search]`);
			return read(shown.join('\n'));
		}
		case 'list_code':
			return read((await listCode()).map(inProject).join('\n').slice(0, MAX_READ) || 'There is no code that can be read.');
		case 'read_code': {
			const own = await codeText(`../${clean(inProject(str(args, 'path')))}`);
			if (own === null) throw new Error('That file cannot be read. Use list_code to see the ones that can.');
			return read(page(own, Math.max(1, Number(args.from_line) || 1)));
		}
		case 'search_code':
			return read((await searchCode(str(args, 'query'), MAX_HITS)).join('\n') || 'No results.');
		case 'validate': {
			const { ok, checks } = await runValidation();
			const list = checks.map((c) => `- ${c.ok ? 'OK' : 'Pending'}: ${c.name}${c.ok || !c.detail ? '' : ` → ${c.detail}`}`);
			return read([ok ? 'Nothing prevents starting.' : 'Something prevents starting.', ...list].join('\n'));
		}
		default:
			throw new Error(`The tool "${name}" does not exist.`);
	}
}