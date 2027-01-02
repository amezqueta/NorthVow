import path, { posix } from 'node:path';
import { BRIEF_PATH, commandLine, parseBrief, parseCommands, type Brief } from '#lib/brief.ts';
import { ENTRY_DOCS, type Entry } from '#lib/entries.ts';
import { isDesign, readTokens, SECTION, STYLE_PATH } from '#lib/design.ts';
import { INDEX, mapPage, pageOf, pointTo, setSection, splitFront } from '#lib/doc.ts';
import type { Doc, FileEntry, FolderNode, Handoff, Issue, IssueCheck, Proposal, Question, Variable } from '#lib/types.ts';
import { readPackage, readRoot } from './detect.ts';
import { readEntries } from './entries.ts';
import { exclusive, getProject, readMarkdown, readText, writeText } from './files.ts';
import { linksIn, unclosedTags, withoutCode } from '#lib/markdown.ts';
import { looseValues } from '#lib/mentions.ts';
import { AppError } from './http.ts';
import { BOOK_NAME, PROJECT_ROOT } from './paths.ts';
import { listProposals } from './proposals.ts';
import { listQuestions } from './questions.ts';
import { hasSecret } from './secrets.ts';
import { readVariables, refsIn, resolveRefs } from './variables.ts';

const START = `<!-- projectbook:start · generated from ${BOOK_NAME}; do not edit here -->`;
const END = '<!-- projectbook:end -->';
/** northvow: the old name of the app. */
const START_RE = /<!-- (?:projectbook|northvow):start[^>]*-->/g;
const END_RE = /<!-- (?:projectbook|northvow):end -->/g;
export const MAX_LINES = 150;

/** Measured with an OpenAI tokenizer: these files give between 3.6 and 4.8 characters per token. The worst case is used. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 3.6);

export interface Sources {
	brief: Brief;
	rules: Entry[];
	questions: Question[];
	variables: Variable[];
	proposals: Proposal[];
	root: FolderNode;
	paths: string[];
	docs: (Doc & { text: string })[];
	/** The look shared by the designs. */
	css: string;
}

async function readSources(): Promise<Sources> {
	const [brief, rules, questions, variables, proposals, project, texts, css] = await Promise.all([
		readText(BRIEF_PATH).then(parseBrief), readEntries('rules'),
		listQuestions(), readVariables().catch(() => []), listProposals(), getProject(), readMarkdown(), readText(STYLE_PATH)
	]);
	const docs = project.docs.map((d) => ({ ...d, text: texts.find((t) => t.path === d.path)?.text ?? '' }));
	return { brief, rules, questions, variables, proposals, root: project.root, paths: project.paths, docs, css };
}

/** Copied into AGENTS.md: the AI does not need to open them. */
const COPIED = [BRIEF_PATH, ENTRY_DOCS.rules.path];

/** Documents hanging from the root. Each one carries the index of its own. */
function topDocs(s: Sources): { title: string; path: string; description: string }[] {
	const loose = s.root.files.filter((f: FileEntry) => f.type === 'markdown' && !COPIED.includes(f.path)).map((f) => f.path);
	return [...s.root.children.flatMap((c) => c.mainDoc ?? []), ...loose].flatMap((p) => s.docs.find((d) => d.path === p) ?? []);
}

/** With more, copying the values costs more than opening variables.json. */
const MAX_VALUES = 15;

const DESIGNS = ` The \`.html\` files next to a document are its design: what is built has to look like them, with the values of \`${BOOK_NAME}/${STYLE_PATH}\`. Each \`${SECTION}\` in one is another view or state of the same screen, never a part below the others.`;

/** Goes in every project: without it, what is decided while building stays only in the code. */
const RECORD = [
	`Any change to the code that takes a decision writes it in \`${BOOK_NAME}\` as part of the same change, without waiting to be asked. A decision is whatever the documents do not say yet or no longer say right: how something behaves or looks, a limit, a format, a dependency, or a way out chosen because something was missing.`,
	[
		`- Write it in the document of its folder, by fixing the phrase that is no longer true. If it holds across the whole project, write it in \`${BOOK_NAME}/rules.md\`.`,
		'- Write only how the product is now, with the reason if it is not obvious. No history or list of changes.',
		'- If it goes against what a document says, ask the person before changing either of them.',
		'- If nothing was decided, as in a refactor or a fix that returns to what is written, no document changes.',
		'- The change is not finished until its decisions are written. At the end, say which ones you took and in which document each one is.'
	].join('\n')
].join('\n\n');

/** What the AI always reads: only what it cannot deduce, and where the rest is. */
export function compile(s: Sources): string {
	const { brief } = s;
	const resolve = (text: string) => resolveRefs(text, s.variables);
	const out: string[] = [resolve(`# ${brief.name || 'Project'}`)];
	const add = (title: string, body: string, raw = false) => {
		if (body.trim()) out.push(`## ${title}\n\n${raw ? body.trim() : resolve(body.trim())}`);
	};
	for (const text of [brief.description, brief.goal]) if (text) out.push(resolve(text));
	add('Technology', brief.stack);
	add('Commands', parseCommands(brief.commands).map(commandLine).join('\n'));

	const scopes = new Map<string, string[]>();
	for (const rule of s.rules) {
		const scope = /^always$/i.test(rule.fields.scope) ? '' : rule.fields.scope;
		const check = rule.fields.check;
		const line = `- ${rule.title}${check ? ` (verify with \`${check.replace(/`/g, '')}\`)` : ''}`;
		scopes.set(scope, [...(scopes.get(scope) ?? []), line]);
	}
	const always = scopes.get('') ?? [];
	scopes.delete('');
	add('Rules', [always.join('\n'), ...[...scopes].map(([scope, lines]) => `When touching \`${scope.replace(/`/g, '')}\`:\n\n${lines.join('\n')}`)].filter(Boolean).join('\n\n'));
	add('Out of scope', brief.outOfScope);
	add('Done means', brief.done);

	add(`Every decision goes in \`${BOOK_NAME}\``, RECORD, true);

	const top = topDocs(s).map((d) => `- ${d.title}${d.description ? `: ${d.description}` : ''} → \`${BOOK_NAME}/${d.path}\``);
	add('Where everything is', top.length
		? `Before changing anything, read the document of its folder; its index leads to the ones inside. What they say is what has to be built. If the task clashes with them or something is missing, say so before going on.${s.paths.some(isDesign) ? DESIGNS : ''}\n\n${top.join('\n')}`
		: '', true);

	const used = new Set(s.docs.filter((d) => !COPIED.includes(d.path)).flatMap((d) => d.variables));
	const values = s.variables.filter((v) => used.has(v.key) && v.type !== 'env');
	if (values.length > MAX_VALUES) add('Key values', `The \`{{keys}}\` of the documents live in \`${BOOK_NAME}/variables.json\`.`, true);
	else add('Key values', values.map((v) =>
		`- \`{{${v.key}}}\` = \`${typeof v.value === 'string' ? v.value : JSON.stringify(v.value)}\`${v.unit ? ` ${v.unit}` : ''}`).join('\n'), true);
	const look = readTokens(s.css).map((t) => `${t.name}: ${t.value};`);
	add('Colors and type', look.length ? `The interface uses these values, from \`:root\` in \`${BOOK_NAME}/${STYLE_PATH}\`. Do not invent others.\n\n\`\`\`css\n${look.join('\n')}\n\`\`\`` : '', true);
	add('Environment variables', s.variables.filter((v) => v.type === 'env').map((v) =>
		`- \`${v.key}\`${v.description ? `: ${v.description}` : ''}`).join('\n'));
	return out.join('\n\n');
}

// --- Checks ---

export async function findIssues(s: Sources): Promise<Issue[]> {
	const issues: Issue[] = [];
	const add = (check: IssueCheck, blocking: boolean, text: string, href: string, finding?: Issue['finding']) => issues.push({ check, blocking, text, href, ...(finding ? { finding } : {}) });
	const doc = pageOf;
	const edit = '/project';
	const { brief } = s;

	if (!brief.description && !brief.goal) add('Project defined', true, 'The project is not described in one sentence.', edit);
	if (!brief.outOfScope) add('Project defined', true, 'What is out of scope is missing.', edit);
	if (!brief.done) add('Project defined', false, 'It is not said what "done" means.', edit);

	for (const p of s.proposals) {
		// The ones left for later are among the questions.
		if (p.kind === 'conflict' && !p.later) add('Conflicts resolved', true, `Unresolved: ${p.title}`, '/', { id: p.id, session: p.session });
	}
	for (const q of s.questions) {
		add('Questions resolved', q.blocks, `Unanswered: ${q.title}`, `/questions?quote=${encodeURIComponent(q.title)}`);
	}

	// A broken variables.json leaves the list empty: warn about the failure, not about each key.
	const broken = await readVariables().then(() => '', (e: Error) => e.message);
	if (broken) add('Variables', true, broken, '/variables');
	else {
		const byKey = new Map(s.variables.map((v) => [v.key, v]));
		const where = new Map<string, string[]>();
		for (const d of s.docs) {
			// An unknown key between backticks is an example, not an error.
			const loose = new Set(refsIn(withoutCode(d.text)));
			for (const key of new Set(refsIn(d.text))) {
				if (byKey.has(key) || loose.has(key)) where.set(key, [...(where.get(key) ?? []), d.path]);
			}
		}
		for (const [key, paths] of where) {
			const v = byKey.get(key);
			if (!v) add('Variables', true, `{{${key}}} does not exist and is cited in ${paths.join(', ')}.`, pointTo(paths[0], `{{${key}}}`));
			else if (v.type !== 'env' && (v.value === null || v.value === '')) add('Variables', true, `{{${key}}} has no value and is cited in ${paths.join(', ')}.`, pointTo('variables.json', key));
		}
		for (const d of s.docs) for (const v of looseValues(d, s.variables)) {
			add('Variables', false, `"${v.written}" is written by hand in ${d.path} and is already {{${v.key}}}.`, pointTo(d.path, v.line));
		}
	}

	for (const v of s.variables) {
		if (hasSecret(v)) add('Secrets', true, `"${v.key}" looks like a secret. Store only the name, marking it as an environment variable.`, '/variables');
	}
	for (const d of s.docs) {
		const line = d.text.split('\n').findIndex((l) => hasSecret(l));
		if (line >= 0) add('Secrets', true, `There seems to be a secret in ${d.path}, line ${line + 1}.`, doc(d.path));
	}

	const commands = parseCommands(brief.commands);
	const pkg = await readPackage();
	if (!commands.length) add('Commands', false, 'There are no commands for the AI to check its work.', edit);
	for (const text of [...commands.map((c) => c.command), ...s.rules.map((r) => r.fields.check)]) {
		const script = /^(?:npm|pnpm|yarn|bun) run ([\w:.-]+)/.exec(text)?.[1] ?? (/^npm (?:test|t)\b/.test(text) ? 'test' : '');
		if (script && pkg && !pkg.scripts[script]) add('Commands', true, `"${text}" does not exist in package.json.`, edit);
	}

	if (!s.rules.length) add('Rules', false, 'There is no rule.', '/rules');

	const files = new Set(s.paths);
	const linked = new Set(s.docs.flatMap((d) => d.links));
	for (const d of s.docs) {
		const { meta } = splitFront(d.text);
		for (const tag of unclosedTags(d.text)) add('Format', false, `${d.path} opens or closes <!--${tag}--> without its pair, so nobody knows where the block ends.`, doc(d.path));
		if (!meta.description) add('Metadata', false, `${d.path} has no "description": the map and the index use its first paragraph.`, doc(d.path));
		if (meta.cover && !files.has(posix.normalize(posix.join(posix.dirname(d.path), meta.cover)))) {
			add('Metadata', false, `The cover of ${d.path}, ${meta.cover}, does not exist.`, doc(d.path));
		}
		for (const target of new Set(linksIn(d.path, setSection(d.text, INDEX, '')))) {
			if (!files.has(target)) add('Links', false, `${d.path} links to ${target}, which does not exist.`, doc(d.path));
		}
	}
	const walk = (f: FolderNode): FolderNode[] => [f, ...f.children.flatMap(walk)];
	for (const f of walk(s.root)) {
		if (f.path && !f.mainDoc) add('Format', false, `The folder ${f.path} does not have its document ${f.name}.md.`, mapPage(f.path));
		for (const x of f.files) {
			if (isDesign(x.path) && !linked.has(x.path)) add('Links', false, `No document links to the design ${x.path}.`, mapPage(f.path));
			if (x.type === 'image' && !linked.has(x.path)) add('Links', false, `No document shows the image ${x.path}.`, mapPage(f.path));
		}
	}

	const lines = compile(s).split('\n').length;
	if (lines > MAX_LINES) add('Size', false, `AGENTS.md would have ${lines} lines. Above ${MAX_LINES}, the AI follows the rules worse: remove what it can deduce.`, '/rules');
	return issues.sort((a, b) => +b.blocking - +a.blocking);
}

export const checkProject = async (): Promise<Issue[]> => findIssues(await readSources());

// --- AGENTS.md ---

/** Locates the Projectbook block. If the markers do not match, nothing is touched: it could delete the person's text. */
function split(text: string): { before: string; block: string | null; after: string } {
	const starts = [...text.matchAll(START_RE)];
	const ends = [...text.matchAll(END_RE)];
	if (!starts.length && !ends.length) return { before: text, block: null, after: '' };
	const start = starts[0]?.index ?? -1;
	const end = (ends[0]?.index ?? -1) + (ends[0]?.[0].length ?? 0);
	if (starts.length !== 1 || ends.length !== 1 || end < start) {
		throw new AppError('The Projectbook markers in AGENTS.md are incomplete or repeated. Delete them by hand and generate again.', 409);
	}
	return { before: text.slice(0, start), block: text.slice(start, end), after: text.slice(end) };
}

const wrap = (body: string) => `${START}\n${body}\n${END}`;
const lf = (s: string) => s.replace(/\r\n?/g, '\n');
const importsAgents = (text: string) => /^\s*(?:[-*]\s+)?@(?:\.\/)?AGENTS\.md\s*$/m.test(text);

/** Claude Code does not read AGENTS.md if there is a CLAUDE.md that does not import it. */
const needsImport = (claude: string, dotClaude: string) =>
	!!(claude || dotClaude) && !importsAgents(claude) && !/@(?:\.\.\/)?AGENTS\.md/.test(dotClaude);

export async function getHandoff(): Promise<Handoff> {
	const sources = await readSources();
	const [agents, claude, dotClaude, issues] = await Promise.all([
		readRoot('AGENTS.md').then(lf), readRoot('CLAUDE.md'), readRoot('.claude/CLAUDE.md'), findIssues(sources)
	]);
	const block = wrap(compile(sources));
	const { before, block: current, after } = split(agents);
	return {
		block,
		lines: block.split('\n').length,
		tokens: estimateTokens(block),
		otherTokens: estimateTokens((before + after).trim()),
		state: current === null ? 'new' : current === block ? 'current' : 'changed',
		claude: needsImport(claude, dotClaude) ? 'missing' : 'ok',
		documents: sources.docs.filter((d) => !COPIED.includes(d.path)).map((d) => ({ path: d.path, tokens: estimateTokens(d.text) })),
		issues
	};
}

export async function writeHandoff(importInClaude: boolean): Promise<Handoff> {
	await exclusive(async () => {
		const sources = await readSources();
		if (!sources.brief.name) throw new AppError(`${BRIEF_PATH} is missing. Create the project first.`, 409);
		const secret = (await findIssues(sources)).find((i) => i.check === 'Secrets');
		if (secret) throw new AppError(`Not generated so as not to leak a secret. ${secret.text}`, 409);
		const { before, block, after } = split(lf(await readRoot('AGENTS.md')));
		const next = wrap(compile(sources));
		const text = block === null ? `${before.trim() ? `${before.trimEnd()}\n\n` : ''}${next}\n` : before + next + after;
		await writeText(path.join(PROJECT_ROOT, 'AGENTS.md'), text);
		const claude = await readRoot('CLAUDE.md');
		if (importInClaude && needsImport(claude, await readRoot('.claude/CLAUDE.md'))) {
			await writeText(path.join(PROJECT_ROOT, 'CLAUDE.md'), `@AGENTS.md\n${claude ? `\n${claude}` : ''}`);
		}
	});
	return getHandoff();
}