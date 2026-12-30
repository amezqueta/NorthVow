import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { aboutCode, inProject, isCode } from '#lib/code.ts';
import { pointTo } from '#lib/doc.ts';
import { ENTRY_DOCS } from '#lib/entries.ts';
import type { Edit, Proposal, ProposalAnswer, ProposalKind, Question } from '#lib/types.ts';
import { codeInScope, codeText } from './code.ts';
import { addRule, readEntries } from './entries.ts';
import { change, getProject, readText, removeNow, writeNow } from './files.ts';
import { applyEdit } from './edits.ts';
import { AppError } from './http.ts';
import { cacheDir } from './llm/cache.ts';
import { addQuestion, reopenQuestions, settledInChat } from './questions.ts';
import { applyToReviewed, revertReviewed } from './snapshot.ts';

interface Store {
	list: Proposal[];
	/** What was rejected, so the AI does not insist. */
	rejected: Rejected[];
	/** What became of what the chat proposed, so the AI knows it in its conversation. */
	decided?: Decided[];
}

export interface Decided {
	id: string;
	session: string;
	title: string;
	how: 'accepted' | 'rejected' | 'moved to Questions';
}

/** With its quotes it is recognized even if the AI counts it in other words. */
export interface Rejected {
	kind?: ProposalKind;
	title: string;
	quotes: Proposal['quotes'];
}

const KEEP_REJECTED = 60;
const KEEP_DECIDED = 100;
const file = async () => path.join(await cacheDir('review'), 'proposals.json');

let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
	const result = queue.then(fn);
	queue = result.catch(() => {});
	return result;
}

async function load(): Promise<Store> {
	try {
		const data = JSON.parse(await readFile(await file(), 'utf8'));
		if (Array.isArray(data?.list) && Array.isArray(data?.rejected)) {
			// Before only the title was stored.
			return { list: data.list, rejected: data.rejected.map((r: Rejected | string) => (typeof r === 'string' ? { title: r, quotes: [] } : r)), decided: Array.isArray(data.decided) ? data.decided : [] };
		}
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e;
	}
	return { list: [], rejected: [], decided: [] };
}

const save = async (store: Store) => writeFile(await file(), JSON.stringify(store, null, '\t'));

const withDecided = ({ decided = [] }: Store, p: Proposal, how: Decided['how']): Decided[] =>
	p.session ? [...decided, { id: p.id, session: p.session, title: p.title, how }].slice(-KEEP_DECIDED) : decided;

/** What a conversation has proposed: what still waits for the person and what they already decided. */
export const proposedIn = (session: string): Promise<{ waiting: Proposal[]; decided: Decided[] }> => serial(async () => {
	const { list, decided = [] } = await load();
	return { waiting: list.filter((p) => p.session === session), decided: decided.filter((d) => d.session === session) };
});

export const listProposals = (): Promise<Proposal[]> => serial(async () => (await load()).list);

/** Text comparable with a quote: no format marks and no line breaks. */
export const flat = (s: string) => s.replace(/[*`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

const quoted = (x: Pick<Rejected, 'quotes'>) => x.quotes.filter((q) => q.text);
async function stillSays(quotes: Proposal['quotes']): Promise<boolean> {
	for (const q of quotes) {
		// What is out of its reach cannot have changed for the AI.
		if (isCode(q.path) && !(await codeInScope(q.path))) continue;
		const text = isCode(q.path) ? ((await codeText(q.path)) ?? '') : await readText(q.path);
		if (!flat(text).includes(flat(q.text))) return false;
	}
	return true;
}
async function unread(quotes: Proposal['quotes']): Promise<boolean> {
	for (const q of quotes) if (isCode(q.path) && !(await codeInScope(q.path))) return true;
	return false;
}

/** A rejection is valid while the project keeps saying the same thing. */
async function valid(rejected: Rejected[]): Promise<Rejected[]> {
	const keep = await Promise.all(rejected.map((r) => stillSays(quoted(r))));
	return rejected.filter((_, i) => keep[i]);
}
export const listRejected = (): Promise<Rejected[]> => serial(async () => valid((await load()).rejected));

function sameIssue(r: Rejected, p: NewProposal): boolean {
	if (same(r.title, p.title)) return true;
	const [a, b] = [quoted(r), quoted({ quotes: p.quotes ?? [] })];
	// A quote can come a bit longer or shorter.
	const covers = (xs: typeof a, ys: typeof a) => xs.every((x) => ys.some((y) => x.path === y.path && (flat(x.text).includes(flat(y.text)) || flat(y.text).includes(flat(x.text)))));
	return r.kind === p.kind && a.length > 0 && b.length > 0 && covers(a, b) && covers(b, a);
}

async function fits(edits: Edit[]): Promise<boolean> {
	const texts = new Map<string, string>();
	try {
		for (const e of edits) texts.set(e.path, applyEdit(texts.get(e.path) ?? (await readText(e.path)), e));
		return true;
	} catch {
		return false;
	}
}

/** The proposals as they are shown: they say whether the text has changed since they were made. */
const view = (list: Proposal[]): Promise<Proposal[]> => Promise.all(list.map(async (p) => {
	const lost = !!p.replaces && !(await readEntries('rules')).some((e) => same(e.title, p.replaces!));
	const stale = lost || !(await fits(p.edits)) ? 'change' as const : (await unread(p.quotes)) ? 'unread' as const : !(await stillSays(quoted(p))) ? 'quote' as const : null;
	const talk = p.talk && await Promise.all(p.talk.map(async (t) => ((await fits(t.edits)) ? t : { ...t, stale: true })));
	return { ...p, ...(talk ? { talk } : {}), ...(stale ? { stale } : {}) };
}));
export const viewProposals = async (): Promise<Proposal[]> => view(await listProposals());

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export type NewProposal = Pick<Proposal, 'kind' | 'title' | 'why'> & Partial<Pick<Proposal, 'quotes' | 'edits' | 'rule' | 'replaces' | 'cause' | 'session' | 'builds' | 'by'>>;

const create = (p: NewProposal): Proposal => ({
	id: randomUUID(), at: new Date().toISOString(), quotes: [], edits: [], cause: '', session: null, ...p, title: p.title.replace(/\s+/g, ' ').trim()
});

/** What the AI sees in the chat: the file with its own pending proposals already applied. */
export async function draftText(target: string, session: string | null): Promise<string> {
	let text = await readText(target);
	for (const p of await listProposals()) {
		if (p.session !== session) continue;
		for (const edit of p.edits.filter((e) => e.path === target)) {
			try {
				text = applyEdit(text, edit);
			} catch {
				// The person changed that text meanwhile: the proposal no longer fits.
			}
		}
	}
	return text;
}

/** The changes of one conversation in the same file are decided together: some depend on others. */
export function proposeEdit(session: string | null, title: string, why: string, edit: Edit): Promise<Proposal> {
	return serial(async () => {
		const store = await load();
		const open = store.list.find((p) => p.session === session && p.kind === 'change' && p.edits.some((e) => e.path === edit.path));
		if (open) {
			open.edits.push(edit);
			if (why && !open.why.includes(why)) open.why = [open.why, why].filter(Boolean).join(' ');
			await save(store);
			return open;
		}
		const proposal = create({ kind: 'change', title, why, edits: [edit], session, quotes: [] });
		await save({ ...store, list: [...store.list, proposal] });
		return proposal;
	});
}

export function proposeRule(title: string, fields: Record<string, string>, session: string | null = null, replaces = ''): Promise<Proposal> {
	return serial(async () => {
		const store = await load();
		if (!title.trim()) throw new AppError('The rule is empty');
		const twin = store.list.find((p) => p.rule && same(p.title, title));
		// Its own conversation can word it again, such as another reason: the new one takes its place.
		if (twin && (!session || twin.session !== session)) throw new AppError('That rule is already proposed', 409);
		const old = replaces.trim() ? (await readEntries('rules')).find((e) => same(e.title, replaces)) : undefined;
		if (replaces.trim() && !old) throw new AppError(`There is no rule titled "${replaces.trim()}"`, 404);
		const rule = Object.fromEntries(ENTRY_DOCS.rules.fields.map((f) => [f.key, (fields[f.key] ?? '').trim()]));
		const proposal = create({ kind: 'rule', title, why: rule.reason, rule, session, ...(old ? { replaces: old.title } : {}) });
		await save({ ...store, list: twin ? store.list.map((p) => (p === twin ? { ...proposal, id: twin.id } : p)) : [...store.list, proposal] });
		return proposal;
	});
}

/**
 * Stores what a review found. replaced are the earlier notes that this review looked at again.
 * ask: what brings no change for a document goes to Questions, because there would be nothing to accept.
 */
export function addFindings(found: NewProposal[], replaced: string[], ask = false): Promise<void> {
	return serial(async () => {
		const store = await load();
		const list = store.list.filter((p) => !replaced.includes(p.id));
		const rejected = await valid(store.rejected);
		for (const p of found) {
			// About the code it stays a note: it is the code that has to change, not an answer that is missing.
			if (ask && !p.edits?.length && !aboutCode({ quotes: p.quotes ?? [] })) {
				if (rejected.some((r) => sameIssue(r, p))) continue;
				await toQuestions(create(p));
				rejected.push({ kind: p.kind, title: p.title, quotes: p.quotes ?? [] });
				continue;
			}
			// If that note was already being talked about, it is still the same one.
			const before = store.list.find((o) => replaced.includes(o.id) && o.talk?.length && !list.some((x) => x.id === o.id) && (same(o.title, p.title) || o.quotes.some((q) => q.text && p.quotes?.some((r) => same(q.text, r.text)))));
			if (before) {
				list.push({ ...create(p), id: before.id, talk: before.talk });
				continue;
			}
			if (!list.some((x) => same(x.title, p.title)) && !rejected.some((r) => sameIssue(r, p))) list.push(create(p));
		}
		await save({ ...store, list, rejected });
	});
}

/** Stores an answer next to its proposal. */
export function addAnswer(id: string, answer: ProposalAnswer): Promise<Proposal[]> {
	return serial(async () => {
		const store = await load();
		const proposal = store.list.find((p) => p.id === id);
		if (!proposal) throw new AppError('That proposal is no longer in the list', 404);
		(proposal.talk ??= []).push(answer);
		await save(store);
		return view(store.list);
	});
}

/** The last proposal accepted, to take it back. writes: what each document said before and says now. */
let last: { proposal: Proposal; at: number; writes: { path: string; before: string; after: string }[]; questions: Question[] } | null = null;

export function resolveProposal(id: string, accept: boolean, answer?: string): Promise<Proposal[]> {
	return serial(async () => {
		const store = await load();
		const proposal = store.list.find((p) => p.id === id);
		if (!proposal) throw new AppError('That proposal is no longer in the list', 404);
		const other = proposal.talk?.find((t) => t.id === answer);
		if (answer && !other?.edits.length && !other?.rule) throw new AppError('That change is no longer in the list', 404);
		// The documents are saved first: if it fails, the proposal stays here.
		const chosen = !other ? proposal : other.rule ? { ...proposal, title: other.rule.title, rule: other.rule.fields } : { ...proposal, rule: undefined, edits: other.edits };
		const paths = chosen.rule ? [ENTRY_DOCS.rules.path] : [...new Set(chosen.edits.map((e) => e.path))];
		const texts = () => Promise.all(paths.map(readText));
		const before = accept ? await texts() : [];
		if (accept) await apply(chosen);
		const after = accept ? await texts() : [];
		const list = store.list.filter((p) => p !== proposal);
		await save({ list, rejected: accept ? store.rejected : withRejected(store, proposal), decided: withDecided(store, proposal, accept ? 'accepted' : 'rejected') });
		const questions = accept && proposal.session ? await settledInChat(proposal.session) : [];
		if (accept) last = { proposal, at: store.list.indexOf(proposal), writes: paths.map((path, i) => ({ path, before: before[i], after: after[i] })), questions };
		return view(list);
	});
}

/** Takes back the last acceptance. All or nothing: if a document has changed since, none is touched. */
export function undoProposal(id: string): Promise<Proposal[]> {
	return serial(async () => {
		if (last?.proposal.id !== id) throw new AppError('This can no longer be undone', 409);
		const { proposal, at, writes, questions } = last;
		await change(async () => {
			for (const w of writes) if ((await readText(w.path)) !== w.after) throw new AppError(`${w.path} has changed since then: fix it by hand`, 409);
			// Backwards: a folder is removed after what was created inside it.
			for (const w of writes.toReversed()) {
				if (w.before) await writeNow(w.path, w.before);
				else await removeCreated(w.path);
			}
			await revertReviewed(writes);
		});
		last = null;
		const store = await load();
		const list = store.list.toSpliced(at, 0, proposal);
		await save({ ...store, list, decided: store.decided?.filter((d) => d.id !== id) });
		await reopenQuestions(questions);
		return view(list);
	});
}

/** A document that did not exist goes to the trash, with its folder if it was created for it. */
async function removeCreated(target: string): Promise<void> {
	const folder = path.posix.dirname(target);
	const alone = folder !== '.' && !(await getProject()).paths.some((p) => p !== target && p.startsWith(`${folder}/`));
	await removeNow(alone ? folder : target);
}

const withRejected = ({ rejected }: Store, { session, kind, title, quotes }: Proposal): Rejected[] =>
	session ? rejected : [...rejected, { kind, title, quotes }].slice(-KEEP_REJECTED);

async function toQuestions(proposal: Proposal): Promise<void> {
	// The document it talks about: the one it would change or, if it changes none, the first one it quotes.
	const target = [...proposal.edits, ...proposal.quotes].map((x) => x.path).find((p) => /\.md$/i.test(p) && !isCode(p) && p !== ENTRY_DOCS.rules.path) ?? '';
	const says = quoted(proposal).map((q) => isCode(q.path) ? `- \`${inProject(q.path)}\`` : `- [${q.path}](${pointTo(q.path, q.text).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}): "${q.text.replace(/\s+/g, ' ')}"`).join('\n');
	await addQuestion({ title: proposal.title, body: [proposal.why, says].filter(Boolean).join('\n\n'), from: 'review', target }).catch((e) => {
		if (!(e instanceof AppError && e.status === 409)) throw e;
	});
}

/** It is true, but the person does not yet know what to do: it goes to Questions and the AI stops reporting it. */
export function leaveAsQuestion(id: string): Promise<Proposal[]> {
	return serial(async () => {
		const store = await load();
		const proposal = store.list.find((p) => p.id === id);
		if (!proposal) throw new AppError('That proposal is no longer in the list', 404);
		// The question first: if it fails, the proposal stays here.
		await toQuestions(proposal);
		const list = store.list.filter((p) => p !== proposal);
		await save({ list, rejected: withRejected(store, proposal), decided: withDecided(store, proposal, 'moved to Questions') });
		return view(list);
	});
}

function apply({ title, rule, replaces, edits }: Proposal): Promise<void> {
	return change(async () => {
		if (rule) return addRule(title, rule, replaces);
		// All are checked before writing the first one.
		const texts = new Map<string, string>();
		for (const edit of edits) texts.set(edit.path, applyEdit(texts.get(edit.path) ?? (await readText(edit.path)), edit));
		for (const [target, text] of texts) await writeNow(target, text);
		// The AI already took into account what it itself proposed: no need to review it again.
		await applyToReviewed(edits);
	});
}