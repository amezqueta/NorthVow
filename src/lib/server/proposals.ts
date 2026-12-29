import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pointTo } from '#lib/doc.ts';
import { ENTRY_DOCS } from '#lib/entries.ts';
import type { Edit, Proposal, ProposalAnswer, ProposalKind } from '#lib/types.ts';
import { addRule, readEntries } from './entries.ts';
import { change, readText, writeNow } from './files.ts';
import { AppError } from './http.ts';
import { cacheDir } from './llm/cache.ts';
import { addQuestion } from './questions.ts';
import { applyToReviewed } from './snapshot.ts';

interface Store {
	list: Proposal[];
	/** What was rejected, so the AI does not insist. */
	rejected: Rejected[];
}

/** With its quotes it is recognized even if the AI counts it in other words. */
export interface Rejected {
	kind?: ProposalKind;
	title: string;
	quotes: Proposal['quotes'];
}

const KEEP_REJECTED = 60;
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
			return { list: data.list, rejected: data.rejected.map((r: Rejected | string) => (typeof r === 'string' ? { title: r, quotes: [] } : r)) };
		}
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e;
	}
	return { list: [], rejected: [] };
}

const save = async (store: Store) => writeFile(await file(), JSON.stringify(store, null, '\t'));

export const listProposals = (): Promise<Proposal[]> => serial(async () => (await load()).list);

/** Text comparable with a quote: no format marks and no line breaks. */
export const flat = (s: string) => s.replace(/[*`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

const quoted = (x: Pick<Rejected, 'quotes'>) => x.quotes.filter((q) => q.text);
async function stillSays(quotes: Proposal['quotes']): Promise<boolean> {
	for (const q of quotes) if (!flat(await readText(q.path)).includes(flat(q.text))) return false;
	return true;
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
	const stale = lost || !(await fits(p.edits)) ? 'change' as const : !(await stillSays(quoted(p))) ? 'quote' as const : null;
	const talk = p.talk && await Promise.all(p.talk.map(async (t) => ((await fits(t.edits)) ? t : { ...t, stale: true })));
	return { ...p, ...(talk ? { talk } : {}), ...(stale ? { stale } : {}) };
}));
export const viewProposals = async (): Promise<Proposal[]> => view(await listProposals());

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Applies a change to a text. The fragment must still be there and be unique: if not, nothing is touched. */
export function applyEdit(text: string | null, edit: Edit): string {
	const lf = (s: string) => s.replace(/\r\n?/g, '\n');
	if (edit.before === null) {
		if (text) throw new AppError(`${edit.path} already exists`, 409);
		return lf(edit.after);
	}
	const parts = (text ?? '').split(lf(edit.before));
	if (parts.length === 1) throw new AppError(`${edit.path} has changed since it was proposed and the change no longer fits`, 409);
	if (parts.length > 2) throw new AppError(`The fragment being changed appears ${parts.length - 1} times in ${edit.path}`, 409);
	return parts.join(lf(edit.after));
}

export type NewProposal = Pick<Proposal, 'kind' | 'title' | 'why'> & Partial<Pick<Proposal, 'quotes' | 'edits' | 'rule' | 'replaces' | 'cause' | 'session'>>;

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
		if (store.list.some((p) => p.rule && same(p.title, title))) throw new AppError('That rule is already proposed', 409);
		const old = replaces.trim() ? (await readEntries('rules')).find((e) => same(e.title, replaces)) : undefined;
		if (replaces.trim() && !old) throw new AppError(`There is no rule titled "${replaces.trim()}"`, 404);
		const rule = Object.fromEntries(ENTRY_DOCS.rules.fields.map((f) => [f.key, (fields[f.key] ?? '').trim()]));
		const proposal = create({ kind: 'rule', title, why: rule.reason, rule, session, ...(old ? { replaces: old.title } : {}) });
		await save({ ...store, list: [...store.list, proposal] });
		return proposal;
	});
}

/** Stores what a review found. replaced are the earlier notes that this review looked at again. */
export function addFindings(found: NewProposal[], replaced: string[]): Promise<void> {
	return serial(async () => {
		const store = await load();
		const list = store.list.filter((p) => !replaced.includes(p.id));
		const rejected = await valid(store.rejected);
		for (const p of found) {
			// If that note was already being talked about, it is still the same one.
			const before = store.list.find((o) => replaced.includes(o.id) && o.talk?.length && !list.some((x) => x.id === o.id) && (same(o.title, p.title) || o.quotes.some((q) => q.text && p.quotes?.some((r) => same(q.text, r.text)))));
			if (before) {
				list.push({ ...create(p), id: before.id, talk: before.talk });
				continue;
			}
			if (!list.some((x) => same(x.title, p.title)) && !rejected.some((r) => sameIssue(r, p))) list.push(create(p));
		}
		await save({ list, rejected });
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

export function resolveProposal(id: string, accept: boolean, answer?: string): Promise<Proposal[]> {
	return serial(async () => {
		const store = await load();
		const proposal = store.list.find((p) => p.id === id);
		if (!proposal) throw new AppError('That proposal is no longer in the list', 404);
		const other = proposal.talk?.find((t) => t.id === answer);
		if (answer && !other?.edits.length) throw new AppError('That change is no longer in the list', 404);
		// The documents are saved first: if it fails, the proposal stays here.
		if (accept) await apply(other ? { ...proposal, rule: undefined, edits: other.edits } : proposal);
		const list = store.list.filter((p) => p !== proposal);
		await save({ list, rejected: accept ? store.rejected : withRejected(store, proposal) });
		return view(list);
	});
}

const withRejected = ({ rejected }: Store, { session, kind, title, quotes }: Proposal): Rejected[] =>
	session ? rejected : [...rejected, { kind, title, quotes }].slice(-KEEP_REJECTED);

/** It is true, but the person does not yet know what to do: it goes to Questions and the AI stops reporting it. */
export function leaveAsQuestion(id: string): Promise<Proposal[]> {
	return serial(async () => {
		const store = await load();
		const proposal = store.list.find((p) => p.id === id);
		if (!proposal) throw new AppError('That proposal is no longer in the list', 404);
		const says = quoted(proposal).map((q) => `- [${q.path}](${pointTo(q.path, q.text).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}): "${q.text.replace(/\s+/g, ' ')}"`).join('\n');
		// The question first: if it fails, the proposal stays here.
		await addQuestion(proposal.title, [proposal.why, says].filter(Boolean).join('\n\n'), proposal.kind === 'conflict').catch((e) => {
			if (!(e instanceof AppError && e.status === 409)) throw e;
		});
		const list = store.list.filter((p) => p !== proposal);
		await save({ list, rejected: withRejected(store, proposal) });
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