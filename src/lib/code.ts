/** What the AI can read besides the project book. It never writes there. */

export type ReadScope = 'book' | 'folders' | 'project';

export interface Reads {
	scope: ReadScope;
	/** Folders of the project, with "/". Only for 'folders'. */
	folders: string[];
}

/** What Settings shows. */
export interface ReadsInfo extends Reads {
	/** Folders that can be chosen, with how many files the AI could read in each one. */
	options: { path: string; files: number }[];
	/** Files it can read right now outside the project book. */
	files: number;
	/** Where the AI runs. Outside this computer, what it reads is sent there. */
	server: { host: string; local: boolean };
	/** The AI server is another one than the one the person agreed to send the code to: nothing is read until they agree again. */
	paused: boolean;
}

/** Paths are relative to _projectbook, so the code hangs from the folder above. */
const UP = '../';
export const isCode = (path: string) => path.startsWith(UP);
export const codePath = (rel: string) => UP + rel;
export const inProject = (path: string) => (isCode(path) ? path.slice(UP.length) : path);
export const aboutCode = (p: { quotes: { path: string }[] }) => p.quotes.some((q) => isCode(q.path));
