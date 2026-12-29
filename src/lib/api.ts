import type { Brief } from './brief.ts';
import type { Entry, EntryKind } from './entries.ts';
import type {
	ChatSession, ChatSessionMeta, DebugRecord, FileContent, Handoff, ProjectInfo, Proposal, Question,
	SearchHit, ValidationResult, Variable
} from './types.ts';

async function request<T>(method: string, url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
	const res = await fetch(url, {
		method, signal,
		headers: body === undefined ? undefined : { 'content-type': 'application/json' },
		body: body === undefined ? undefined : JSON.stringify(body)
	});
	const data = await res.json().catch(() => null);
	if (!res.ok) throw new Error(data?.message ?? `Error ${res.status}`);
	return data as T;
}

const q = encodeURIComponent;

/** The only door from the interface to the API. Errors arrive as an Error with a message ready to show. */
export const api = {
	/** Without project.md, returns a draft deduced from the folder. */
	brief: () => request<{ exists: boolean; brief: Brief; sources: string[] }>('GET', '/api/brief'),
	saveBrief: (brief: Brief) => request<Brief>('PUT', '/api/brief', { brief }),
	entries: (kind: EntryKind) => request<Entry[]>('GET', `/api/entries/${kind}`),
	saveEntries: (kind: EntryKind, entries: Entry[]) => request<Entry[]>('PUT', `/api/entries/${kind}`, { entries }),
	proposals: () => request<Proposal[]>('GET', '/api/proposals'),
	/** answer: the answer whose change is accepted, instead of the initial one. */
	leaveAsQuestion: (id: string) => request<Proposal[]>('POST', '/api/proposals', { id, question: true }),
	resolveProposal: (id: string, accept: boolean, answer?: string) => request<Proposal[]>('POST', '/api/proposals', { id, accept, answer }),
	handoff: () => request<Handoff>('GET', '/api/handoff'),
	/** Writes AGENTS.md and, if asked, imports it from CLAUDE.md. */
	writeHandoff: (importInClaude: boolean) => request<Handoff>('POST', '/api/handoff', { importInClaude }),
	project: () => request<ProjectInfo>('GET', '/api/project'),
	file: (path: string) => request<FileContent>('GET', `/api/file?path=${q(path)}`),
	/** All the .md, to read them one after another. */
	texts: () => request<{ path: string; text: string }[]>('GET', '/api/texts'),
	/** Creates or overwrites (the last write wins). */
	saveFile: (path: string, content: string) => request<FileContent>('PUT', '/api/file', { path, content }),
	createFolder: (parent: string, title: string, description: string) =>
		request<{ path: string }>('POST', '/api/folder', { parent, title, description }),
	/** Changes name, description or place; links to the folder are corrected. */
	updateFolder: (path: string, folder: { title: string; description: string; parent: string }) =>
		request<{ path: string }>('PATCH', '/api/folder', { path, ...folder }),
	/** Moves a folder or a file aside into .northvow/.cache/trash. */
	removePath: (path: string) => request<{ trash: string }>('DELETE', '/api/folder', { path }),
	createProject: (name: string, description: string, type: string) => request<{ ok: true }>('POST', '/api/create', { name, description, type }),
	/** Saves the image in the folder and links it in its document. */
	addImage: async (folder: string, name: string, description: string, data: Blob) => {
		const res = await fetch(`/api/image?folder=${q(folder)}&name=${q(name)}&description=${q(description)}`, { method: 'POST', body: data });
		const out = await res.json().catch(() => null);
		if (!res.ok) throw new Error(out?.message ?? `Error ${res.status}`);
		return out as { path: string };
	},
	sketch: (path: string, text: string, signal: AbortSignal) => request<{ svg: string }>('POST', '/api/sketch', { path, request: text }, signal),
	/** The state arrives through events from GET /api/review. */
	review: (action: 'check' | 'retry' | 'all' | 'stop') => request<{ ok: true }>('POST', '/api/review', { action }),
	rawUrl: (path: string) => `/api/raw?path=${q(path)}`,
	search: (query: string) => request<SearchHit[]>('GET', `/api/search?q=${q(query)}`),
	variables: () => request<Variable[]>('GET', '/api/variables'),
	addVariable: (v: Partial<Variable>) => request<Variable[]>('POST', '/api/variables', v),
	editVariable: (id: string, v: Partial<Variable>) => request<Variable[]>('PATCH', '/api/variables', { ...v, id }),
	removeVariable: (id: string) => request<Variable[]>('DELETE', '/api/variables', { id }),
	questions: () => request<Question[]>('GET', '/api/questions'),
	addQuestion: (title: string, body: string, blocking: boolean) =>
		request<Question>('POST', '/api/questions', { title, body, blocking }),
	setBlocking: (id: string, blocking: boolean) => request<Question[]>('PATCH', '/api/questions', { id, blocking }),
	removeQuestion: (id: string) => request<Question[]>('DELETE', '/api/questions', { id }),
	/** Adds the answer to the target document and removes the question from the list. */
	answerQuestion: (id: string, answer: string, target: string) =>
		request<{ ok: true }>('POST', '/api/questions/answer', { id, answer, target }),
	validate: () => request<ValidationResult>('POST', '/api/validate', {}),
	chatStatus: () => request<{ ok: boolean; model: string | null; error?: string }>('GET', '/api/chat/status'),
	chatSessions: () => request<ChatSessionMeta[]>('GET', '/api/chat/sessions'),
	createChatSession: (parentId: string | null = null) =>
		request<ChatSession>('POST', '/api/chat/sessions', { parentId }),
	chatSession: (id: string) => request<ChatSession>('GET', `/api/chat/sessions/${q(id)}`),
	/** Resets: empties the messages of the conversation. */
	resetChatSession: (id: string) => request<ChatSession>('POST', `/api/chat/sessions/${q(id)}/reset`, {}),
	debug: () => request<DebugRecord[]>('GET', '/api/debug')
};