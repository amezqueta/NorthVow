import type { Brief } from './brief.ts';
import type { Reads, ReadsInfo } from './code.ts';
import type { DesignAnswer, DesignDraft, DesignFile, DesignWaiting, Look, NamedBlock, Seen, Style } from './design.ts';
import type { Place } from './mentions.ts';
import type { FolderList, Projects } from './projects.ts';
import type { Animations, ServerInfo, Settings } from './settings.ts';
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
	/** The ones already written that can be taken back. */
	acceptedProposals: () => request<Proposal[]>('GET', '/api/proposals?accepted'),
	leaveAsQuestion: (id: string) => request<Proposal[]>('POST', '/api/proposals', { id, question: true }),
	/** Takes back an acceptance: its documents say what they said and the proposal is pending again. */
	undoProposal: (id: string) => request<Proposal[]>('POST', '/api/proposals', { id, undo: true }),
	/** The person retouches one of its changes before accepting it. was: what it said when they started. */
	retouchProposal: (id: string, edit: number, was: string, after: string) => request<Proposal[]>('POST', '/api/proposals', { id, edit, was, after }),
	restoreProposal: (id: string) => request<Proposal[]>('POST', '/api/proposals', { id, restore: true }),
	resolveProposal: (id: string, accept: boolean) => request<Proposal[]>('POST', '/api/proposals', { id, accept }),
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
	/** Moves a folder or a file aside into _projectbook/.cache/trash. */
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
	design: (path: string) => request<DesignFile>('GET', `/api/design?path=${q(path)}`),
	style: () => request<Style>('GET', '/api/design/style'),
	/** was: what it said before, so as not to write over another change. */
	saveStyle: (css: string, was: string) => request<Style>('PUT', '/api/design/style', { css, was }),
	blocks: () => request<NamedBlock[]>('GET', '/api/design/blocks'),
	designsWaiting: () => request<DesignWaiting[]>('GET', '/api/design'),
	/** part: the design carries a marked element and only that one is returned. */
	askDesign: (path: string, body: Look & { request: string; width: number; part: boolean; follows?: { request: string; question?: string }; again?: boolean }, signal: AbortSignal) =>
		request<DesignAnswer>('POST', '/api/design', { path, ...body }, signal),
	/** Makes a new proposal from the design as it is, with the answer to what had been left in Questions. */
	redoDesign: (path: string, redo: { request: string; question: string; answer: string }, signal: AbortSignal) => request<{ ok: true }>('POST', '/api/design/redo', { path, ...redo }, signal),
	/** accepted: the proposal that is decided with this. */
	saveDesign: (path: string, look: Look, accepted?: string) => request<DesignFile>('PUT', '/api/design', { path, ...look, accepted }),
	saveDesignDraft: (path: string, draft: DesignDraft) => request<{ ok: true }>('PATCH', '/api/design', { path, draft }),
	/** The proposal is talked over in that conversation, which can change it. */
	talkOverDesign: (path: string, id: string, talk: string) => request<{ ok: true }>('PATCH', '/api/design', { path, id, talk }),
	seeDesign: (path: string, seen: Seen) => request<{ ok: true }>('PATCH', '/api/design', { path, seen }),
	dropDesignDraft: (path: string, id: string) => request<{ ok: true }>('DELETE', '/api/design', { path, id }),
	/** The state arrives through events from GET /api/review. */
	review: (action: 'check' | 'retry' | 'stop') => request<{ ok: true }>('POST', '/api/review', { action }),
	/** by: id of the reviewer. */
	reviewAll: (by: string) => request<{ ok: true }>('POST', '/api/review', { action: 'all', by }),
	rawUrl: (path: string) => `/api/raw?path=${q(path)}`,
	search: (query: string) => request<SearchHit[]>('GET', `/api/search?q=${q(query)}`),
	variables: () => request<Variable[]>('GET', '/api/variables'),
	addVariable: (v: Partial<Variable>) => request<Variable[]>('POST', '/api/variables', v),
	editVariable: (id: string, v: Partial<Variable>) => request<Variable[]>('PATCH', '/api/variables', { ...v, id }),
	removeVariable: (id: string) => request<Variable[]>('DELETE', '/api/variables', { id }),
	/** Where its value is written by hand and where its key is cited. */
	variablePlaces: (id: string) => request<{ value: Place[]; key: Place[] }>('GET', `/api/variables/places?id=${q(id)}`),
	valuePlaces: (value: string) => request<{ value: Place[] }>('GET', `/api/variables/places?value=${q(value)}`),
	/** Proposes to write the key, or the value, in those places. They wait in a thread of their own. */
	replacePlaces: (id: string, to: 'key' | 'value', places: Pick<Place, 'path' | 'at'>[]) => request<{ thread: string }>('POST', '/api/variables/places', { id, to, places: places.map(({ path, at }) => ({ path, at })) }),
	questions: () => request<Question[]>('GET', '/api/questions'),
	/** The AI writes its suggested answers. If it was not a doubt about the project, the question goes away. */
	prepareQuestion: (id: string) => request<Question[]>('POST', '/api/questions', { id }),
	/** Adds the person's own answer to the suggested ones, worded for the document. */
	wordAnswer: (id: string, answer: string) => request<Question[]>('PUT', '/api/questions', { id, answer }),
	removeQuestion: (id: string) => request<Question[]>('DELETE', '/api/questions', { id }),
	changeQuestion: (id: string, patch: { blocks?: boolean; talk?: string }) => request<Question[]>('PATCH', '/api/questions', { id, ...patch }),
	/** Writes the answer in the document of the question and removes it from the list. */
	answerQuestion: (id: string, answer: string) => request<Question[]>('POST', '/api/questions/answer', { id, answer }),
	/** Takes back the last answer or removal. */
	undoQuestion: (id: string) => request<Question[]>('POST', '/api/questions/undo', { id }),
	validate: () => request<ValidationResult>('POST', '/api/validate', {}),
	chatStatus: () => request<{ ok: boolean; url: string; model: string | null; efforts: string[]; error?: string }>('GET', '/api/chat/status'),
	chatSessions: () => request<ChatSessionMeta[]>('GET', '/api/chat/sessions'),
	createChatSession: (parentId: string | null = null, personality: string | null = null, from: ChatSessionMeta['from'] = null) =>
		request<ChatSession>('POST', '/api/chat/sessions', { parentId, personality, from }),
	chatSession: (id: string) => request<ChatSession>('GET', `/api/chat/sessions/${q(id)}`),
	/** Deletes the whole conversation. What the AI asked and was left unanswered goes to Questions. */
	removeChatSession: (id: string) => request<Question[]>('DELETE', `/api/chat/sessions/${q(id)}`, {}),
	chatImageUrl: (id: string, image: string) => `/api/chat/sessions/${q(id)}/images/${q(image)}`,
	/** What the AI asked and was left unanswered goes to Questions. */
	leaveChatSession: (id: string) => request<Question[]>('POST', `/api/chat/sessions/${q(id)}/leave`, {}),
	settings: () => request<Settings>('GET', '/api/settings'),
	saveSettings: (language: string | null) => request<Settings>('PUT', '/api/settings', { language }),
	saveAnimations: (animations: Animations) => request<Settings>('PUT', '/api/settings', { animations }),
	server: () => request<ServerInfo>('GET', '/api/settings/server'),
	/** Without key, the one there is stays; empty, it is removed. Without url, back to the usual server. */
	saveServer: (server: { url: string; model?: string; key?: string }) => request<ServerInfo>('PUT', '/api/settings/server', server),
	reads: () => request<ReadsInfo>('GET', '/api/settings/reads'),
	/** agreed: host outside this computer the person agreed to send the code to. */
	saveReads: (reads: Reads, agreed: string | null) => request<ReadsInfo>('PUT', '/api/settings/reads', { ...reads, agreed }),
	projects: () => request<Projects>('GET', '/api/projects'),
	/** Starts the server of that project, unless it is already running, and returns its address. */
	/** create: a folder for a new project, which is made if it does not exist. */
	openProject: (path: string, create?: string) => request<{ url: string }>('POST', '/api/projects', { path, ...(create === undefined ? {} : { create }) }),
	/** Only removes it from the list: the project stays as it is. */
	forgetProject: (path: string) => request<Projects>('DELETE', '/api/projects', { path }),
	/** Folders of this computer. Without a path, those beside the open project. */
	folders: (path?: string) => request<FolderList>('GET', `/api/projects/folders${path === undefined ? '' : `?path=${q(path)}`}`),
	debug: () => request<DebugRecord[]>('GET', '/api/debug')
};