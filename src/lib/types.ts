/** Shared contract between server and interface. All paths are relative to .northvow and use "/". */

export type FileType = 'markdown' | 'image' | 'variables' | 'script' | 'other';

export interface FileEntry {
	path: string;
	name: string;
	type: FileType;
	/** From a .md, its "description" or its first paragraph. From an image, the text its document links it with. */
	description: string;
	size: number;
	mtime: number;
}

export interface FolderNode {
	/** '' for the root; e.g. 'lighthouse/energy'. */
	path: string;
	name: string;
	title: string;
	/** The "description" of its document or, if it has none, its first paragraph. */
	description: string;
	/** Main md: same name, or 'project.md' at the root. null if missing. */
	mainDoc: string | null;
	/** The cover or, if there is none, the first image of the folder. */
	image: string | null;
	files: FileEntry[];
	children: FolderNode[];
}

/** What the views need from a .md without reading it again. */
export interface Doc {
	path: string;
	title: string;
	description: string;
	/** Variable keys it cites. */
	variables: string[];
	/** Paths of the files it links to. */
	links: string[];
	/** Only has title and index: missing to write. */
	empty: boolean;
}

export interface ProjectInfo {
	name: string;
	/** Game, web, tool… Empty if not said. */
	type: string;
	/** Does not have project.md yet. */
	missing: boolean;
	root: FolderNode;
	/** All files. */
	paths: string[];
	docs: Doc[];
}

export interface FileContent extends FileEntry {
	/** Text as it is on disk (empty for images). */
	raw: string;
	/** Same as raw, with the {{key}} references already resolved. */
	resolved: string;
}

export interface SearchHit {
	path: string;
	kind: 'folder' | 'document' | 'content';
	title: string;
	line?: number;
	snippet: string;
}

export interface Variable {
	id: string;
	key: string;
	value: unknown;
	type: string;
	unit?: string;
	description: string;
}

export interface Question {
	id: string;
	title: string;
	body: string;
	/** Has to be answered before the other AI starts. */
	blocking: boolean;
}

export interface ValidationCheck {
	name: string;
	ok: boolean;
	detail: string;
}

export interface ValidationResult {
	ok: boolean;
	checks: ValidationCheck[];
}

/** A change in a file. before = null creates the file or replaces it entirely. */
export interface Edit {
	path: string;
	before: string | null;
	after: string;
}

export type ProposalKind = 'conflict' | 'change' | 'friction' | 'rule';

/** Something the AI proposes. Nothing reaches the documents until the person accepts it. */
export interface Proposal {
	id: string;
	at: string;
	kind: ProposalKind;
	title: string;
	why: string;
	/** Documents it affects, with the literal phrase it leans on. */
	quotes: { path: string; text: string }[];
	edits: Edit[];
	/** Rule fields, if it proposes one. */
	rule?: Record<string, string>;
	/** Title of the rule it replaces. */
	replaces?: string;
	/** The person's change that caused it, or empty if it comes from a full review or the chat. */
	cause: string;
	/** Chat conversation where it was proposed. */
	session: string | null;
	/** What the person asked to decide. Goes with the proposal. */
	talk?: ProposalAnswer[];
	/** The text has changed since then: the change no longer fits, or the quoted phrase is gone. */
	stale?: 'change' | 'quote';
}

export interface ProposalAnswer {
	id: string;
	question: string;
	answer: string;
	/** Another solution that can be accepted instead of the initial one. */
	edits: Edit[];
	/** It proposed a change that does not fit the documents. */
	failed?: boolean;
	/** It fit, but the text has changed since then. */
	stale?: boolean;
}

/** SSE events of POST /api/proposals/ask. */
export type AskEvent =
	| { type: 'delta'; text: string }
	| { type: 'done'; proposals: Proposal[] }
	| { type: 'error'; message: string };

export interface ReviewStep {
	text: string;
	state: 'done' | 'running' | 'pending';
}

/** What the bottom bar shows. */
export interface ReviewState {
	status: 'idle' | 'thinking' | 'offline' | 'stopped' | 'error';
	/** What is being reviewed or was reviewed last. */
	subject: string;
	/** What it is doing right now. */
	doing: string;
	steps: ReviewStep[];
	/** End of what the model is reasoning. */
	thinking: string;
	startedAt: number | null;
	finishedAt: number | null;
	error: string;
	/** There are changes that have not been reviewed yet. */
	waiting: boolean;
}

export interface ToolRun {
	id: string;
	name: string;
	args: Record<string, unknown>;
	ok: boolean;
	result: string;
}

export interface ChatMessage {
	id: string;
	role: 'user' | 'assistant';
	content: string;
	/** ISO 8601 */
	at: string;
	tools?: ToolRun[];
	error?: string;
}

export interface ChatSessionMeta {
	id: string;
	title: string;
	/** If it is a subsection, id of the conversation it hangs from. */
	parentId: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface ChatSession extends ChatSessionMeta {
	messages: ChatMessage[];
}

/** SSE events of POST /api/chat/sessions/[id]/messages (each one as `data: <json>`). */
export type ChatEvent =
	| { type: 'delta'; text: string }
	| { type: 'tool-start'; id: string; name: string; args: Record<string, unknown> }
	| { type: 'tool-end'; run: ToolRun }
	| { type: 'proposed' }
	| { type: 'done'; message: ChatMessage }
	| { type: 'error'; message: string };

export interface DebugRecord {
	id: string;
	at: string;
	sessionId: string | null;
	purpose: 'chat' | 'review' | 'proposal' | 'sketch';
	model: string;
	latencyMs: number;
	firstTokenMs: number | null;
	promptTokens: number | null;
	completionTokens: number | null;
	ok: boolean;
	error?: string;
	/** Messages sent to the model. */
	context: unknown[];
	response: string;
	toolCalls: { name: string; args: string }[];
}

export type IssueCheck =
	| 'Project defined' | 'Conflicts resolved' | 'Questions resolved' | 'Variables' | 'Secrets'
	| 'Commands' | 'Rules' | 'Metadata' | 'Links' | 'Format' | 'Size';

/** Something worth fixing before the AI starts. */
export interface Issue {
	check: IssueCheck;
	/** true: the AI should not start like this. false: just a notice. */
	blocking: boolean;
	text: string;
	/** App page where it is fixed. */
	href: string;
}

export interface Handoff {
	/** Block NorthVow writes in AGENTS.md. */
	block: string;
	lines: number;
	/** Estimate: each model counts tokens its own way. */
	tokens: number;
	/** AGENTS.md text that is not NorthVow's. */
	otherTokens: number;
	state: 'new' | 'changed' | 'current';
	/** A CLAUDE.md that does not import AGENTS.md makes Claude Code not read it. */
	claude: 'ok' | 'missing';
	/** Documents the AI opens only if it needs them. */
	documents: { path: string; tokens: number }[];
	issues: Issue[];
}