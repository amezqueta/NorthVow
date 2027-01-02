import { isCode } from '#lib/code.ts';
import { mapPage } from '#lib/doc.ts';
import { isDesign } from '#lib/design.ts';
import type { Doc, FileEntry, FolderNode, ProjectInfo, Proposal } from '#lib/types.ts';

/** A folder or a loose document, as it appears on the map. */
export interface MapNode {
	/** Folder path, or document path if it is loose. '' is the project. */
	id: string;
	parent: string | null;
	/** 0 the project, 1 the main folders. */
	depth: number;
	title: string;
	description: string;
	image: string | null;
	/** Its first design, shown if there is no image. */
	design: FileEntry | null;
	doc: Doc | null;
	/** null if it is a loose document. */
	folder: FolderNode | null;
	href: string;
	children: MapNode[];
}

/** It is not a document, but it is also part of the project. */
export const VARIABLES = 'variables.json';

export function buildTree(info: ProjectInfo): MapNode {
	const docs = new Map(info.docs.map((d) => [d.path, d]));
	const walk = (f: FolderNode, parent: string | null, depth: number): MapNode => ({
		id: f.path, parent, depth, title: f.title, description: f.description, image: f.image,
		design: (f.path && f.files.find((x) => isDesign(x.path))) || null,
		doc: docs.get(f.mainDoc ?? '') ?? null,
		folder: f,
		href: mapPage(f.path),
		children: [
			...f.children.map((c) => walk(c, f.path, depth + 1)),
			...f.files.filter((x) => x.type === 'markdown' && x.path !== f.mainDoc).map((x): MapNode => {
				const doc = docs.get(x.path) ?? null;
				const image = doc?.links.find((l) => /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(l)) ?? null;
				return { id: x.path, parent: f.path, depth: depth + 1, title: doc?.title ?? x.name, description: x.description, image, design: null, doc, folder: null, href: mapPage(x.path), children: [] };
			})
		]
	});
	const root = walk(info.root, null, 0);
	if (info.paths.includes(VARIABLES)) root.children.push({
		id: VARIABLES, parent: '', depth: 1, title: 'Variables', description: 'Data that repeats, each written only once',
		image: null, design: null, doc: null, folder: null, href: mapPage(VARIABLES), children: []
	});
	return root;
}

export function flatten(root: MapNode): MapNode[] {
	const out = [root];
	for (const n of out) out.push(...n.children);
	return out;
}

/** Documents a proposal relies on. */
export const pathsOf = (p: Proposal) => [...new Set([...[...p.quotes, ...p.edits].map((x) => x.path), ...(p.rename ? [p.rename.from] : [])])].filter((x) => !isCode(x));

/** Node that shows a file or a folder: its own or the folder that contains it. */
export function nodeFor(nodes: MapNode[], path: string): MapNode | null {
	const exact = nodes.find((n) => n.id === path || n.doc?.path === path);
	if (exact) return exact;
	const around = nodes.filter((n) => n.folder && n.id && path.startsWith(`${n.id}/`)).sort((a, b) => b.id.length - a.id.length);
	return around[0] ?? null;
}

/** Ids of the folders that contain a node. */
export function above(nodes: MapNode[], id: string): string[] {
	const byId = new Map(nodes.map((n) => [n.id, n]));
	const out: string[] = [];
	for (let at = byId.get(id)?.parent; at !== null && at !== undefined; at = byId.get(at)?.parent) out.push(at);
	return out;
}

/** Cards with a conflict, their own or of something they contain that is hidden because they are folded. */
export function inConflict(nodes: MapNode[], proposals: Proposal[], closed: ReadonlySet<string>): Set<string> {
	const paths = new Set(proposals.filter((p) => p.kind === 'conflict').flatMap(pathsOf));
	return new Set(nodes.filter((n) => n.doc && paths.has(n.doc.path)).map((n) => above(nodes, n.id).findLast((id) => closed.has(id)) ?? n.id));
}

export interface NodeState {
	kind: 'written' | 'empty' | 'conflict' | 'group';
	label: string;
	/** What a group holds. */
	count?: number;
}

/** The state of each card, to see it without opening it. A folder that only groups others is not empty. */
export function statesOf(nodes: MapNode[], conflicts: ReadonlySet<string>, variables: number): Map<string, NodeState> {
	const of = (n: MapNode): NodeState => {
		if (conflicts.has(n.id)) return { kind: 'conflict', label: 'Conflict' };
		if (n.id === VARIABLES) return variables ? { kind: 'group', label: variables === 1 ? '1 value' : `${variables} values`, count: variables } : { kind: 'empty', label: 'Empty' };
		if (n.doc && !n.doc.empty) return { kind: 'written', label: 'Written' };
		if (n.children.length) return { kind: 'group', label: `${n.children.length} inside`, count: n.children.length };
		return { kind: 'empty', label: 'Empty' };
	};
	return new Map(nodes.filter((n) => n.id).map((n) => [n.id, of(n)]));
}