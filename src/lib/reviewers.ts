import type { FolderNode, ProjectInfo, Proposal, Reviewer } from './types.ts';

/** Who can review the whole project besides its personas. */
export const GENERAL: Reviewer = { id: 'general', name: 'General' };
export const TECHNICAL: Reviewer = { id: 'technical', name: 'Technical' };
export const SKEPTIC: Reviewer = { id: 'skeptic', name: 'Skeptic' };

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

/** What comes from a conversation has no reviewer. */
export const raisedBy = (p: Pick<Proposal, 'by'>): Reviewer => p.by ?? { id: 'chat', name: 'Chat' };
