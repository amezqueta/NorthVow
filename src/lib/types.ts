/** Shared contract between server and interface. All paths are relative to _projectbook and use "/". */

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

/** In the order that breaks a tie. */
export type HitKind = 'folder' | 'document' | 'variable' | 'question' | 'content';

export interface SearchHit {
	path: string;
	kind: HitKind;
	title: string;
	line?: number;
	/** Title of the section the line is in. */
	section?: string;
	/** How well it matches: 0 is the best. */
	rank: number;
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

/** One of the answers the AI suggests to a question. */
export interface Suggestion {
	/** What the person reads, in the language the AI talks in. */
	label: string;
	/** What is written in the document. */
	text: string;
	/** Fragment of the document it takes the place of. Empty: it is added. */
	replaces: string;
}

/** A doubt of the AI. */
export interface Question {
	id: string;
	title: string;
	body: string;
	/** person: written by hand, from before the AI wrote them all. */
	from: 'review' | 'chat' | 'design' | 'person';
	/** Document the answer is written in: the AI chooses it. Empty until it does. */
	target: string;
	/** Recommended first. Empty until the AI prepares them. */
	answers: Suggestion[];
	/** Without an answer, the AI that builds should not start. The AI says it and the person can change it. */
	blocks: boolean;
	/** What depends on it, in one sentence. */
	why: string;
	/** Conversation it was left unanswered in. */
	session?: string;
	/** Conversation where the person asks the AI about it. */
	talk?: string;
	/** The design it was asked about, and what had been asked for: answering it redoes it. */
	design?: { path: string; request: string };
	/** Finding of a review it comes from: they are decided together. */
	finding?: string;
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

/** A file that gets another name in its folder. */
export interface Rename {
	from: string;
	to: string;
}

/** Who looks at the project: 'general', 'technical', 'skeptic' or the folder of a persona. */
export interface Reviewer {
	id: string;
	/** As it was when it reviewed: a persona can be renamed or removed later. */
	name: string;
}

/** code: the documents and the code do not say the same. */
export type ProposalKind = 'conflict' | 'code' | 'change' | 'friction' | 'rule';

/** Something the AI proposes. Nothing reaches the documents until the person accepts it. */
export interface Proposal {
	id: string;
	at: string;
	kind: ProposalKind;
	title: string;
	why: string;
	/** Documents it affects, with the literal phrase it leans on. The code goes with "../" in front. */
	quotes: { path: string; text: string }[];
	edits: Edit[];
	/** The file it renames, if it proposes that. It goes alone, without edits. */
	rename?: Rename;
	/** What the rename reaches: the documents whose links are fixed, and the files that name it in another way and stay as they are. */
	reach?: { links: string[]; named: string[] };
	/** Rule fields, if it proposes one. */
	rule?: Record<string, string>;
	/** Title of the rule it replaces. */
	replaces?: string;
	/** The person's change that caused it, or empty if it comes from a full review or the chat. */
	cause: string;
	/** Who raised it in a review. Without it, it comes from a conversation. */
	by?: Reviewer;
	/** The change asks for something the product may not do yet: accepting it does not build it. Unknown if the AI did not say. */
	builds?: boolean;
	/** Chat thread where it is decided. */
	session: string | null;
	/** The person changed it by talking it over in its thread. */
	talked?: boolean;
	/** What was proposed, if the person has retouched it by hand. */
	proposed?: Pick<Proposal, 'title' | 'edits' | 'rule'>;
	/** Left for later: it also waits in Questions. */
	later?: boolean;
	/** The text has changed since then: the change no longer fits, or the quoted phrase is gone. unread: it leans on code the AI no longer reads. */
	stale?: 'change' | 'quote' | 'unread';
}

export interface ReviewStep {
	text: string;
	state: 'done' | 'running' | 'pending';
}

/** What the bottom bar shows. */
export interface ReviewState {
	status: 'idle' | 'thinking' | 'offline' | 'stopped' | 'error';
	/** What is being reviewed or was reviewed last. */
	subject: string;
	/** Name of who reviews the whole project, if it is not the general one. */
	by: string;
	/** What it is doing right now. */
	doing: string;
	steps: ReviewStep[];
	/** Everything the model has reasoned in this review. It stays until the next one starts. */
	thinking: string;
	startedAt: number | null;
	finishedAt: number | null;
	error: string;
	/** There are changes that have not been reviewed yet. */
	waiting: boolean;
	/** Chat thread with what the last review found. */
	thread: string | null;
}

export interface ToolRun {
	id: string;
	name: string;
	args: Record<string, unknown>;
	ok: boolean;
	result: string;
}

/** An image that goes with a message. Its file is in the folder of the conversation, in .cache. */
export interface ChatImage {
	id: string;
	name: string;
	/** In the interface, right after sending it: the image itself. */
	url?: string;
}

/** What the person marked in a document or in a design, to talk about it. */
export interface Passage {
	id: string;
	path: string;
	/** Its words or, in a design, the code of the element. */
	text: string;
	/** Name of the element, in a design. */
	part?: string;
}

export interface ChatMessage {
	id: string;
	role: 'user' | 'assistant';
	content: string;
	/** ISO 8601 */
	at: string;
	images?: ChatImage[];
	passages?: Passage[];
	tools?: ToolRun[];
	/** Answers to choose from, if it ends by asking something. */
	options?: string[];
	/** It speaks of proposing something, but it proposed nothing and nothing waits to be accepted. */
	unproposed?: boolean;
	/** Id of the finding it tells: it is decided inside this message. */
	finding?: string;
	error?: string;
}

export interface ChatSessionMeta {
	id: string;
	title: string;
	/** Id of the personality it runs with. null: nothing chosen, so its reviewer or, without one, the standard one. */
	personality: string | null;
	/** Who reviewed, if the thread comes from a review: it runs with that reviewer until another personality is chosen. */
	by: Reviewer | null;
	/** Reasoning effort chosen for it. null: as the model comes. */
	effort: string | null;
	/** Section it was opened from, apart from the reviews. null: the chat itself. */
	from: 'questions' | null;
	/** A review made it and the person has not opened it yet: it only shows in Review. */
	unopened?: boolean;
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
	/** design: path of the design it drew or changed. */
	| { type: 'proposed'; design?: string }
	/** It said it proposed something without doing it: it is asked to do it. */
	| { type: 'checking' }
	/** The answer is complete; only the answers to choose from are missing. */
	| { type: 'options' }
	| { type: 'done'; message: ChatMessage }
	/** The model does not accept images: the message has been taken out of the conversation. */
	| { type: 'refused'; message: string }
	| { type: 'error'; message: string };

export interface DebugRecord {
	id: string;
	at: string;
	sessionId: string | null;
	purpose: 'chat' | 'review' | 'proposal' | 'question' | 'design';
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
	/** It is decided in the chat, in the thread of this finding. */
	finding?: Pick<Proposal, 'id' | 'session'>;
}

export interface Handoff {
	/** Block Projectbook writes in AGENTS.md. */
	block: string;
	lines: number;
	/** Estimate: each model counts tokens its own way. */
	tokens: number;
	/** AGENTS.md text that is not Projectbook's. */
	otherTokens: number;
	state: 'new' | 'changed' | 'current';
	/** A CLAUDE.md that does not import AGENTS.md makes Claude Code not read it. */
	claude: 'ok' | 'missing';
	/** Documents the AI opens only if it needs them. */
	documents: { path: string; tokens: number }[];
	issues: Issue[];
}