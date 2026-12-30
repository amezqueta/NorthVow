import type { FolderNode, ProjectInfo, Proposal, Reviewer } from './types.ts';

/** Who can review the whole project besides its personas. */
export const GENERAL: Reviewer = { id: 'general', name: 'General' };
export const TECHNICAL: Reviewer = { id: 'technical', name: 'Technical' };
export const SKEPTIC: Reviewer = { id: 'skeptic', name: 'Skeptic' };

/** How the ready-made questions that ask for another solution start: theirs replaces the change instead of adding to it. */
export const ANOTHER_WAY = 'Give me another way';

/** The folder where each persona has its own. */
export const personasFolder = (root: FolderNode) => root.children.find((f) => /^personas?$/i.test(f.name)) ?? null;

export interface PersonaReviewer extends Reviewer {
	description: string;
	/** Document that says who they are. */
	doc: string;
	/** Nothing says who they are yet, so nobody can review as them. */
	empty: boolean;
}

/** One per folder inside Personas. The id is the path of the folder. */
export function personasOf({ root, docs }: Pick<ProjectInfo, 'root' | 'docs'>): PersonaReviewer[] {
	return (personasFolder(root)?.children ?? []).map((f) => ({
		id: f.path, name: f.title, description: f.description, doc: f.mainDoc ?? '',
		empty: docs.find((d) => d.path === f.mainDoc)?.empty ?? true
	}));
}

/** Notes from before reviewers existed are general. What comes from a conversation has no reviewer. */
export const raisedBy = (p: Pick<Proposal, 'by' | 'session'>): Reviewer => p.by ?? (p.session ? { id: 'chat', name: 'Chat' } : GENERAL);

/** Who raised something in a list, in order of appearance, and how much. */
export function sources(list: Proposal[]): { by: Reviewer; count: number }[] {
	const out = new Map<string, { by: Reviewer; count: number }>();
	for (const p of list) {
		const by = raisedBy(p);
		const seen = out.get(by.id);
		if (seen) seen.count++;
		else out.set(by.id, { by, count: 1 });
	}
	return [...out.values()];
}
