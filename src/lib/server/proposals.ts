import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { aboutCode, inProject, isCode } from '#lib/code.ts';
import { pointTo } from '#lib/doc.ts';
import { ENTRY_DOCS, readRule, ruleText } from '#lib/entries.ts';
import { linksIn } from '#lib/markdown.ts';
import type { Edit, Proposal, ProposalKind, Question, Rename } from '#lib/types.ts';
import { codeInScope, codeText, searchCode } from './code.ts';
import { renameDrafts } from './design.ts';
import { addRule, readEntries } from './entries.ts';
import { change, checkRename, followLinks, getProject, movedBy, namesFile, readMarkdown, readText, reachOf, removeNow, renameNow, writeNow } from './files.ts';
import { applyEdit } from './edits.ts';
import { AppError } from './http.ts';
import { cacheDir } from './llm/cache.ts';
import { addQuestion, listQuestions, renameInQuestions, reopenQuestions, settledFinding, settledInChat } from './questions.ts';
import { applyToReviewed, renameReviewed, revertReviewed } from './snapshot.ts';
import { VARIABLES_PATH } from './variables.ts';

interface Store {
	list: Proposal[];
	/** What was rejected, so the AI does not insist. */
	rejected: Rejected[];
	/** What became of what the chat proposed, so the AI knows it in its conversation. */
	decided?: Decided[];
	/** The last ones accepted, to see them in their thread and take them back. */
	accepted?: Accepted[];
}

interface Accepted {
	proposal: Proposal;
	/** Its place in the list. */
	at: number;
	/** What each document said before and says now. */
	writes: { path: string; before: string; after: string }[];
	/** The ones that were answered with it. */
	questions: Question[];
	/** The documents that already linked to the new name of a file before it was renamed: those links are not undone with it. */
	already?: string[];
}

export interface Decided {
	id: string;
	session: string;
	title: string;
	/** Before, what was left for later stopped being a proposal. */
	how: 'accepted' | 'rejected' | 'moved to Questions' | 'no longer true, says a later review' | 'replaced by a later proposal' | 'withdrawn by you: it was not a real problem';
	/** Raised by a review. */
	finding?: boolean;
}

/** With its quotes it is recognized even if the AI counts it in other words. */
export interface Rejected {
	kind?: ProposalKind;
	title: string;
	quotes: Proposal['quotes'];
}

const KEEP_REJECTED = 60;
const KEEP_DECIDED = 100;
const KEEP_ACCEPTED = 40;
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
			return { list: data.list, rejected: data.rejected.map((r: Rejected | string) => (typeof r === 'string' ? { title: r, quotes: [] } : r)), decided: Array.isArray(data.decided) ? data.decided : [], accepted: Array.isArray(data.accepted) ? data.accepted : [] };
		}
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e;
	}
	return { list: [], rejected: [], decided: [], accepted: [] };
}

const save = async (store: Store) => writeFile(await file(), JSON.stringify(store, null, '\t'));

const withDecided = ({ decided = [] }: Store, p: Proposal, how: Decided['how']): Decided[] =>
	p.session ? [...decided, { id: p.id, session: p.session, title: p.title, how, ...(p.by ? { finding: true } : {}) }].slice(-KEEP_DECIDED) : decided;

/** What was left for later goes with its question: once that is answered or removed, there is nothing left to decide. */
async function split(list: Proposal[]): Promise<{ open: Proposal[]; settled: Proposal[] }> {
	if (!list.some((p) => p.later)) return { open: list, settled: [] };
	const asked = new Set((await listQuestions()).map((q) => q.finding));
	const settled = list.filter((p) => p.later && !asked.has(p.id));
	return { open: list.filter((p) => !settled.includes(p)), settled };
}
const asRejected = ({ kind, title, quotes }: Proposal): Rejected => ({ kind, title, quotes });

/** What a conversation has proposed: what still waits for the person and what they already decided. */
export const proposedIn = (session: string): Promise<{ waiting: Proposal[]; decided: Decided[] }> => serial(async () => {
	const { list, decided = [] } = await load();
	return { waiting: (await split(list)).open.filter((p) => p.session === session), decided: decided.filter((d) => d.session === session) };
});

export const listProposals = (): Promise<Proposal[]> => serial(async () => (await split((await load()).list)).open);

/** What the person accepted from reviews, so another one does not raise it again. */
export const listAccepted = (): Promise<string[]> => serial(async () => ((await load()).decided ?? []).filter((d) => d.finding && d.how === 'accepted').map((d) => d.title));

/** What waits with nowhere to be decided, because its thread is gone, moves to another one. */
export const rehome = (threads: () => Promise<string[]>, to: string, open: (lost: Proposal[]) => Promise<void>): Promise<void> => serial(async () => {
	const store = await load();
	if (!store.list.length) return;
	const there = await threads();
	const lost = store.list.filter((p) => !p.session || !there.includes(p.session));
	if (!lost.length) return;
	for (const p of lost) p.session = to;
	await open(lost);
	await save(store);
});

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
export const listRejected = (): Promise<Rejected[]> => serial(async () => {
	const store = await load();
	return valid([...store.rejected, ...(await split(store.list)).settled.map(asRejected)]);
});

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

/** The ones whose change no longer finds its words in the documents. A rule has none. */
export const listOutdated = (): Promise<Proposal[]> => serial(async () => {
	const open = (await split((await load()).list)).open.filter((p) => !p.rule && p.edits.length);
	const fit = await Promise.all(open.map((p) => fits(p.edits)));
	return open.filter((_, i) => !fit[i]);
});

/** The same change, on what the documents say now. old: what it was written from, so that what was changed or decided meanwhile stays. */
export function rewriteEdits(id: string, old: Edit[], edits: Edit[]): Promise<void> {
	return serial(async () => {
		const store = await load();
		const p = store.list.find((x) => x.id === id);
		if (!p || JSON.stringify(p.edits) !== JSON.stringify(old) || (await fits(old)) || !(await fits(edits))) return;
		Object.assign(p, { edits, at: new Date().toISOString() });
		// What it proposed at first no longer fits: there is nothing to go back to.
		delete p.proposed;
		await save(store);
	});
}

/** What a rename fixes and what it leaves as it is, also in the code if it can be read. */
async function reach(rename: Rename): Promise<Proposal['reach']> {
	const name = path.posix.basename(rename.from);
	const [{ links, named }, code] = await Promise.all([reachOf(rename), searchCode(name, 50)]);
	// Each one comes as "- path:line text".
	const found = code.flatMap((line) => {
		const m = /^- (.+?):\d+ (.*)$/.exec(line);
		return m && namesFile(m[2], name) ? [m[1]] : [];
	});
	return { links, named: [...new Set([...named, ...found])] };
}

/** The proposals as they are shown: they say whether the text has changed since they were made. */
const view = (list: Proposal[]): Promise<Proposal[]> => Promise.all(list.map(async (p) => {
	const lost = !!p.replaces && !(await readEntries('rules')).some((e) => same(e.title, p.replaces!));
	const stale = lost || !(await fits(p.edits)) ? 'change' as const : (await unread(p.quotes)) ? 'unread' as const : !(await stillSays(quoted(p))) ? 'quote' as const : null;
	if (p.rename) return { ...p, ...((await checkRename(p.rename).then(() => false, () => true)) ? { stale: 'change' as const } : { reach: await reach(p.rename) }) };
	return { ...p, ...(stale ? { stale } : {}) };
}));
export const viewProposals = async (): Promise<Proposal[]> => view(await listProposals());

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export type NewProposal = Pick<Proposal, 'kind' | 'title' | 'why'> & Partial<Pick<Proposal, 'quotes' | 'edits' | 'rename' | 'rule' | 'replaces' | 'cause' | 'session' | 'builds' | 'by'>>;

const create = (p: NewProposal): Proposal => ({
	id: randomUUID(), at: new Date().toISOString(), quotes: [], edits: [], cause: '', session: null, ...p, title: p.title.replace(/\s+/g, ' ').trim()
});

/** What the AI sees in the chat: the file with its own pending proposals already applied. Each finding is decided on its own: only the one talked about counts. */
export async function draftText(target: string, session: string | null, about: string | null = null): Promise<string> {
	let text = await readText(target);
	for (const p of await listProposals()) {
		if (p.session !== session || (p.by && p.id !== about)) continue;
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

/** A change on top of another one of the same words is a single change: that is how it is read. */
function addEdit(edits: Edit[], edit: Edit): Edit[] {
	const at = edits.findLastIndex((e) => e.path === edit.path);
	const under = edits[at];
	if (!under || !edit.before || !under.after.includes(edit.before)) return [...edits, edit];
	const joined = { ...under, after: under.after.replace(edit.before, () => edit.after) };
	return joined.after === joined.before ? edits.toSpliced(at, 1) : edits.toSpliced(at, 1, joined);
}

/** The change is made to the words of the other one, which would no longer find them. */
const overrides = (edit: Edit, old: Edit): boolean => edit.path === old.path && (edit.before === null || old.before === null
	? edit.before === old.before
	: edit.before.includes(old.before) && !edit.after.includes(old.before));

/** Leaves the proposal in the list and takes out the earlier ones it makes unnecessary, from any conversation. A finding is a problem, not only a change: it still has to be decided. */
function withLatest(store: Store, proposal: Proposal): Store {
	const old = store.list.filter((p) => p !== proposal && p.id !== proposal.id && !p.by && (proposal.rule
		? !!p.rule && (same(p.title, proposal.title) || (!!proposal.replaces && !!p.replaces && same(p.replaces, proposal.replaces)))
		: p.edits.length > 0 && p.edits.every((e) => proposal.edits.some((x) => overrides(x, e)))));
	const list = store.list.filter((p) => !old.includes(p));
	return { ...store, list: list.some((p) => p.id === proposal.id) ? list.map((p) => (p.id === proposal.id ? proposal : p)) : [...list, proposal], decided: old.reduce((decided, p) => withDecided({ ...store, decided }, p, 'replaced by a later proposal'), store.decided ?? []) };
}

/**
 * The changes of one conversation in the same file are decided together: some depend on others.
 * about: the finding the person talks about, which is the one that changes.
 */
export function proposeEdit(session: string | null, title: string, why: string, edit: Edit, about: string | null = null): Promise<Proposal> {
	return serial(async () => {
		const store = await load();
		const finding = about ? store.list.find((p) => p.id === about && p.session === session && p.by) : undefined;
		if (finding) {
			Object.assign(finding, { edits: addEdit(finding.edits, edit), talked: true, at: new Date().toISOString() });
			delete finding.proposed;
			await save(store);
			return finding;
		}
		const open = store.list.find((p) => p.session === session && !p.by && p.kind === 'change' && p.edits.some((e) => e.path === edit.path));
		if (open) {
			open.edits = addEdit(open.edits, edit);
			// It is made on top of what the person retouched, which is now part of it.
			delete open.proposed;
			if (why && !open.why.includes(why)) open.why = [open.why, why].filter(Boolean).join(' ');
			await save(withLatest(store, open));
			return open;
		}
		const proposal = create({ kind: 'change', title, why, edits: [edit], session, quotes: [] });
		await save(withLatest(store, proposal));
		return proposal;
	});
}

/** Several changes at once, each one decided on its own in the same thread. open creates it, before anything is left in it. */
export function proposeApart(session: string, changes: { title: string; why: string; edit: Edit }[], open: (made: Proposal[]) => Promise<void>): Promise<void> {
	return serial(async () => {
		const made = changes.map(({ title, why, edit }) => create({ kind: 'change', title, why, edits: [edit], session }));
		await open(made);
		await save(made.reduce(withLatest, await load()));
	});
}

/** A file with another name. It is decided on its own, and the last one proposed for a file takes the place of the earlier ones. */
export function proposeRename(session: string | null, why: string, asked: Rename): Promise<Proposal> {
	return serial(async () => {
		const store = await load();
		const rename = await checkRename(asked);
		const old = store.list.filter((p) => p.rename && (p.rename.from === rename.from || same(p.rename.to, rename.to)));
		const proposal = create({ kind: 'change', title: `Rename ${rename.from} to ${path.posix.basename(rename.to)}`, why, rename, session });
		await save({ ...store, list: [...store.list.filter((p) => !old.includes(p)), proposal], decided: old.reduce((decided, p) => withDecided({ ...store, decided }, p, 'replaced by a later proposal'), store.decided ?? []) });
		return proposal;
	});
}

/** What waits and what can be undone talks about a file by its path: it follows the file to its new name. already: documents whose links were fine before, which stay as they are. */
function follow(store: Store, rename: Rename, already: string[]): Store {
	const moved = movedBy(rename);
	const text = (doc: string, s: string) => (already.includes(doc) || already.includes(moved(doc)) || isCode(doc) ? s : followLinks(s, doc, rename));
	const edit = (e: Edit): Edit => ({ path: moved(e.path), before: e.before === null ? null : text(e.path, e.before), after: text(e.path, e.after) });
	const quotes = <T extends Pick<Proposal, 'quotes'>>(x: T): T => ({ ...x, quotes: x.quotes.map((q) => ({ path: moved(q.path), text: text(q.path, q.text) })) });
	const proposal = (p: Proposal): Proposal => ({ ...quotes(p), edits: p.edits.map(edit), ...(p.proposed ? { proposed: { ...p.proposed, edits: p.proposed.edits.map(edit) } } : {}) });
	let decided = store.decided ?? [];
	const list = store.list.map(proposal).filter((p, i) => {
		// It only changed the links that the rename has just fixed.
		const settled = !p.by && p.edits.length > 0 && p.edits.every(unchanged) && !store.list[i].edits.every(unchanged);
		if (settled) decided = withDecided({ ...store, decided }, p, 'replaced by a later proposal');
		return !settled;
	});
	return {
		...store, list, decided, rejected: store.rejected.map(quotes),
		accepted: store.accepted?.map((a) => ({ ...a, proposal: proposal(a.proposal), writes: a.writes.map((w) => ({ path: moved(w.path), before: text(w.path, w.before), after: text(w.path, w.after) })) }))
	};
}

/** Accepts a rename: the file, the links to it and everything that waits about it. */
async function acceptRename(store: Store, proposal: Proposal): Promise<Proposal[]> {
	const rename = proposal.rename!;
	const already = (await readMarkdown()).filter((d) => linksIn(d.path, d.text).includes(rename.to)).map((d) => d.path);
	const writes = await change(async () => {
		const done = await renameNow(rename);
		await renameReviewed(rename, true);
		await renameDrafts(rename);
		await renameInQuestions(rename);
		return done;
	});
	// With the indexes already up to date.
	for (const w of writes) w.after = await readText(w.path);
	const at = store.list.indexOf(proposal);
	const next = follow({ ...store, list: store.list.filter((p) => p !== proposal), decided: withDecided(store, proposal, 'accepted') }, rename, already);
	const taken: Accepted = { proposal, at, writes, questions: [], already };
	await save({ ...next, accepted: [...(next.accepted ?? []), taken].slice(-KEEP_ACCEPTED) });
	if (proposal.session) {
		taken.questions = await settledInChat(proposal.session);
		if (taken.questions.length) await save({ ...next, accepted: [...(next.accepted ?? []), taken].slice(-KEEP_ACCEPTED) });
	}
	return view((await split(next.list)).open);
}

/** The file has its old name again, and the documents say what they said. In one that has changed since, only its links go back. */
async function undoRename(store: Store, taken: Accepted): Promise<Proposal[]> {
	const { proposal, writes, questions, already = [] } = taken;
	const back: Rename = { from: proposal.rename!.to, to: proposal.rename!.from };
	await change(async () => {
		await renameNow(back, (doc, now) => {
			const write = writes.find((w) => w.path === doc);
			if (write) return now === write.after ? write.before : followLinks(now, doc, back);
			return already.includes(doc) ? now : followLinks(now, doc, back);
		});
		await revertReviewed(writes);
		await renameReviewed(back, false);
		await renameDrafts(back);
		await renameInQuestions(back);
	});
	const next = follow({ ...store, accepted: store.accepted?.filter((a) => a !== taken) }, back, already);
	const list = next.list.toSpliced(taken.at, 0, proposal);
	await save({ ...next, list, decided: next.decided?.filter((d) => d.id !== proposal.id) });
	await reopenQuestions(questions);
	return view((await split(list)).open);
}

export function proposeRule(title: string, fields: Record<string, string>, session: string | null = null, replaces = ''): Promise<Proposal> {
	return serial(async () => {
		const store = await load();
		if (!title.trim()) throw new AppError('The rule is empty');
		const twin = store.list.find((p) => p.rule && same(p.title, title));
		// A conversation can word it again, such as with another reason: the new one takes its place.
		if (twin && !session) throw new AppError('That rule is already proposed', 409);
		/** One that still waits can also be replaced: the new one takes what that one replaced. */
		const waiting = replaces.trim() ? store.list.find((p) => p.rule && same(p.title, replaces)) : undefined;
		const target = waiting ? (waiting.replaces ?? '') : replaces.trim();
		const old = target ? (await readEntries('rules')).find((e) => same(e.title, target)) : undefined;
		if (target && !old && !waiting) throw new AppError(`There is no rule titled "${replaces.trim()}"`, 404);
		const rule = Object.fromEntries(ENTRY_DOCS.rules.fields.map((f) => [f.key, (fields[f.key] ?? '').trim()]));
		const proposal = create({ kind: 'rule', title, why: rule.reason, rule, session, ...(old ? { replaces: old.title } : {}) });
		const again = [twin, waiting].find((p) => p?.session === session);
		if (again) proposal.id = again.id;
		await save(withLatest(waiting && waiting !== again ? { ...store, list: store.list.filter((p) => p !== waiting), decided: withDecided(store, waiting, 'replaced by a later proposal') } : store, proposal));
		return proposal;
	});
}

/**
 * Stores what a review found, to be decided in that thread, and says whether something is new. open creates the thread, before anything is left in it. replaced are the earlier findings that this review
 * looked at again: the ones still true stay in the thread that told them.
 * ask: what brings no change for a document goes to Questions, because there would be nothing to accept.
 */
export function addFindings(found: NewProposal[], replaced: string[], thread: string, open: (fresh: Proposal[]) => Promise<void>, ask = false): Promise<boolean> {
	return serial(async () => {
		const store = await load();
		const { open: now, settled } = await split(store.list);
		const list = now.filter((p) => !replaced.includes(p.id));
		const again = now.filter((p) => replaced.includes(p.id));
		const rejected = await valid([...store.rejected, ...settled.map(asRejected)]);
		const known = (p: NewProposal) => list.some((x) => same(x.title, p.title) || (x.later && sameIssue(x, p))) || rejected.some((r) => sameIssue(r, p));
		const fresh: Proposal[] = [];
		for (const p of found) {
			// About the code it stays a finding: it is the code that has to change, not an answer that is missing.
			if (ask && !p.edits?.length && !aboutCode({ quotes: p.quotes ?? [] })) {
				if (known(p)) continue;
				await toQuestions(create(p));
				rejected.push({ kind: p.kind, title: p.title, quotes: p.quotes ?? [] });
				continue;
			}
			const before = again.find((o) => same(o.title, p.title) || o.quotes.some((q) => q.text && p.quotes?.some((r) => same(q.text, r.text))));
			if (before) {
				again.splice(again.indexOf(before), 1);
				// What the person asked for in its thread is not lost while it still fits.
				list.push(before.edits.length && (before.talked || before.proposed || same(before.title, p.title)) && (await fits(before.edits)) ? before : { ...before, edits: p.edits ?? [] });
				continue;
			}
			if (known(p)) continue;
			fresh.push(create({ ...p, session: thread }));
			list.push(fresh.at(-1)!);
		}
		const decided = again.reduce((decided, p) => withDecided({ ...store, decided }, p, 'no longer true, says a later review'), store.decided ?? []);
		if (fresh.length) await open(fresh);
		await save({ ...store, list, rejected, decided });
		return fresh.length > 0;
	});
}

/** The ones accepted that can still be taken back, the oldest first. */
export const listTaken = (): Promise<Proposal[]> => serial(async () => ((await load()).accepted ?? []).map((a) => a.proposal));

const unchanged = (e: Edit) => e.before === e.after;

/**
 * The person retouches the change by hand before accepting it. edit: its place among the changes. was: what it said when they
 * started, so that what the AI changed meanwhile is not lost.
 */
export function retouchProposal(id: string, edit: number, was: string, after: string): Promise<Proposal[]> {
	return serial(async () => {
		const store = await load();
		const p = store.list.find((x) => x.id === id);
		if (!p) throw new AppError('That proposal is no longer in the list', 404);
		const lf = (s: string) => s.replace(/\r\n?/g, '\n');
		const [now, next] = [p.rule ? ruleText(p.title, p.rule) : p.edits[edit]?.after, lf(after)];
		if (now === undefined || lf(now) !== lf(was)) throw new AppError('This change is no longer the one you were editing. Look at it again', 409);
		const proposed = p.proposed ?? { title: p.title, edits: p.edits, ...(p.rule ? { rule: p.rule } : {}) };
		if (p.rule) {
			const rule = readRule(next);
			if (!rule) throw new AppError('A rule is a title with "## " and its fields, such as "- Reason: …"');
			Object.assign(p, { title: rule.title, rule: rule.fields, proposed });
		} else {
			const { path, before } = p.edits[edit];
			if (before === null && !next.trim()) throw new AppError('The document would be empty. Reject the change if you do not want it');
			// Its text is data: by hand it would be easy to leave it unreadable.
			if (path === VARIABLES_PATH && next !== before) throw new AppError('A variable is changed in Variables');
			Object.assign(p, { edits: p.edits.with(edit, { path, before, after: next }), proposed });
		}
		await save(store);
		return view((await split(store.list)).open);
	});
}

/** The change says again what was proposed. */
export function restoreProposal(id: string): Promise<Proposal[]> {
	return serial(async () => {
		const store = await load();
		const p = store.list.find((x) => x.id === id);
		if (!p) throw new AppError('That proposal is no longer in the list', 404);
		Object.assign(p, p.proposed);
		delete p.proposed;
		await save(store);
		return view((await split(store.list)).open);
	});
}

/** The AI sees that what it found is not a real problem. It counts as rejected, so that no review raises it again. */
export function withdrawFinding(session: string | null, title: string, about: string | null = null): Promise<string> {
	return serial(async () => {
		const store = await load();
		const open = (await split(store.list)).open.filter((p) => p.by && p.session === session);
		const found = title.trim() ? open.find((p) => same(p.title, title)) : open.find((p) => p.id === about);
		if (!found) throw new AppError(`Say in "finding" the exact title of one that waits here: ${open.map((p) => `"${p.title}"`).join(', ') || 'none does'}`, 404);
		await save({ ...store, list: store.list.filter((p) => p.id !== found.id), rejected: withRejected(store, found), decided: withDecided(store, found, 'withdrawn by you: it was not a real problem') });
		if (found.later) await settledFinding(found.id);
		return found.title;
	});
}

export function resolveProposal(id: string, accept: boolean): Promise<Proposal[]> {
	return serial(async () => {
		const store = await load();
		const proposal = store.list.find((p) => p.id === id);
		if (!proposal) throw new AppError('That proposal is no longer in the list', 404);
		if (accept && proposal.rename) return acceptRename(store, proposal);
		// The documents are saved first: if it fails, the proposal stays here.
		const paths = proposal.rule ? [ENTRY_DOCS.rules.path] : [...new Set(proposal.edits.map((e) => e.path))];
		if (accept && (!paths.length || (!proposal.rule && proposal.edits.every(unchanged)))) throw new AppError('There is no change to accept');
		const texts = () => Promise.all(paths.map(readText));
		const before = accept ? await texts() : [];
		if (accept) await apply(proposal);
		const after = accept ? await texts() : [];
		const list = store.list.filter((p) => p !== proposal);
		const next: Store = { ...store, list, rejected: accept ? store.rejected : withRejected(store, proposal), decided: withDecided(store, proposal, accept ? 'accepted' : 'rejected') };
		await save(next);
		const questions = [...(proposal.later ? await settledFinding(id) : []), ...(accept && proposal.session ? await settledInChat(proposal.session) : [])];
		if (accept) await save({ ...next, accepted: [...(store.accepted ?? []), { proposal, at: store.list.indexOf(proposal), writes: paths.map((path, i) => ({ path, before: before[i], after: after[i] })), questions }].slice(-KEEP_ACCEPTED) });
		return view((await split(list)).open);
	});
}

/** What a document says without an accepted change. If it has changed since, only that change is taken out, while its words are still there. */
function without({ proposal, writes }: Accepted, target: string, now: string): string {
	const write = writes.find((w) => w.path === target)!;
	if (now === write.after) return write.before;
	const edits = proposal.rule ? [] : proposal.edits.filter((e) => e.path === target);
	try {
		if (!edits.length || edits.some((e) => !e.before || !e.after)) throw new Error();
		return edits.toReversed().reduce((text, e) => applyEdit(text, { path: target, before: e.after, after: e.before! }), now);
	} catch {
		throw new AppError(`${target} has changed since then: fix it by hand`, 409);
	}
}

/** Takes back an acceptance. All or nothing: if it no longer fits in one document, none is touched. */
export function undoProposal(id: string): Promise<Proposal[]> {
	return serial(async () => {
		const store = await load();
		const taken = store.accepted?.find((a) => a.proposal.id === id);
		if (!taken) throw new AppError('This can no longer be undone', 409);
		if (taken.proposal.rename) return undoRename(store, taken);
		const { proposal, at, questions } = taken;
		await change(async () => {
			const writes = await Promise.all(taken.writes.map(async ({ path }) => {
				const after = await readText(path);
				return { path, before: without(taken, path, after), after };
			}));
			// Backwards: a folder is removed after what was created inside it.
			for (const w of writes.toReversed()) {
				if (w.before) await writeNow(w.path, w.before);
				else await removeCreated(w.path);
			}
			await revertReviewed(writes);
		});
		const list = store.list.toSpliced(at, 0, proposal);
		await save({ ...store, list, decided: store.decided?.filter((d) => d.id !== id), accepted: store.accepted?.filter((a) => a !== taken) });
		await reopenQuestions(questions);
		return view((await split(list)).open);
	});
}

/** A document that did not exist goes to the trash, with its folder if it was created for it. */
async function removeCreated(target: string): Promise<void> {
	const folder = path.posix.dirname(target);
	const alone = folder !== '.' && !(await getProject()).paths.some((p) => p !== target && p.startsWith(`${folder}/`));
	await removeNow(alone ? folder : target);
}

const withRejected = ({ rejected }: Store, p: Proposal): Rejected[] =>
	p.by ? [...rejected, asRejected(p)].slice(-KEEP_REJECTED) : rejected;

/** The phrases it leans on, each one leading to its place. */
export const quotesOf = (proposal: Pick<Proposal, 'quotes'>) => quoted(proposal).map((q) => (isCode(q.path)
	? `- \`${inProject(q.path)}\`` : `- [${q.path}](${pointTo(q.path, q.text).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)})`) + `: "${q.text.replace(/\s+/g, ' ')}"`).join('\n');

async function toQuestions(proposal: Proposal, finding?: string): Promise<void> {
	// The document it talks about: the one it would change or, if it changes none, the first one it quotes.
	const target = [...proposal.edits, ...proposal.quotes].map((x) => x.path).find((p) => /\.md$/i.test(p) && !isCode(p) && p !== ENTRY_DOCS.rules.path) ?? '';
	await addQuestion({ title: proposal.title, body: [proposal.why, quotesOf({ quotes: proposal.quotes.filter((q) => !isCode(q.path)) }), proposal.quotes.filter((q) => isCode(q.path)).map((q) => `- \`${inProject(q.path)}\``).join('\n')].filter(Boolean).join('\n\n'), from: 'review', target, ...(finding ? { finding } : {}) }).catch((e) => {
		if (!(e instanceof AppError && e.status === 409)) throw e;
	});
}

/** It is true, but the person does not yet know what to do: it also waits in Questions. Deciding one of them decides the other. */
export function leaveAsQuestion(id: string): Promise<Proposal[]> {
	return serial(async () => {
		const store = await load();
		const proposal = store.list.find((p) => p.id === id);
		if (!proposal) throw new AppError('That proposal is no longer in the list', 404);
		if (proposal.later || proposal.rule) return view(store.list);
		// The question first: if it fails, the proposal stays as it was.
		await toQuestions(proposal, id);
		proposal.later = true;
		await save(store);
		return view((await split(store.list)).open);
	});
}

/** What was left for later waits again in its thread, without its question. */
export function backToReview(id: string): Promise<void> {
	return serial(async () => {
		const store = await load();
		const proposal = store.list.find((p) => p.id === id);
		if (!proposal?.later) return;
		delete proposal.later;
		await save(store);
	});
}

function apply({ title, rule, replaces, edits: all, proposed }: Proposal): Promise<void> {
	// What the person left as it was writes nothing.
	const edits = all.filter((e) => !unchanged(e));
	return change(async () => {
		if (rule) return addRule(title, rule, replaces);
		// All are checked before writing the first one.
		const texts = new Map<string, string>();
		for (const edit of edits) texts.set(edit.path, applyEdit(texts.get(edit.path) ?? (await readText(edit.path)), edit));
		for (const [target, text] of texts) await writeNow(target, text);
		// The AI already took into account what it itself proposed: no need to review it again. What the person wrote, it has not seen.
		if (!proposed) await applyToReviewed(edits);
	});
}