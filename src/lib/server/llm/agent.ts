import { randomUUID } from 'node:crypto';
import { belongs, type OnScreen } from '#lib/design.ts';
import { announces, claimsDone, mayClaim } from '#lib/claims.ts';
import { splitOptions, withoutOptions } from '#lib/options.ts';
import { showsCall, writtenCalls } from '#lib/written.ts';
import type { ChatEvent, ChatMessage, Passage, ToolRun } from '#lib/types.ts';
import { personalityOf, runsAs } from '#lib/personalities.ts';
import { describeWhere } from '#lib/where.ts';
import { listDrafts } from '#lib/server/design.ts';
import { proposedIn } from '#lib/server/proposals.ts';
import { answeredInChat } from '#lib/server/questions.ts';
import { assertFits, callModel, ImagesRefused, named, resolveModel, withEffort, type LlmMessage, type Model, type ToolCall } from './client.ts';
import { messageOf } from './errors.ts';
import { dropImages, saveImages, type NewImage } from './images.ts';
import { askOptions } from './options.ts';
import { describeScreen, history, proposalLog, systemPrompt } from './prompt.ts';
import { asReviewer } from './review.ts';
import { emptyTitle, loadSession, lockSession, saveSession, titleFrom, type StoredSession } from './sessions.ts';
import { runTool, toolsNow, type Drawing } from './tools.ts';

const MAX_ROUNDS = 25;

/** Goes after an answer that speaks of proposing and proposed nothing. */
const NOTHING_PROPOSED = `[Projectbook] In this answer you called no tool that proposes, so nothing has been proposed: the person sees no change to accept. Writing that something is proposed, redone or fixed does not do it.
If your answer says or announces it, call the tool now, reading the file first if you need its exact text. If you only asked, gave your opinion or spoke of what already waits, write only NONE. A change you announce now and did not propose is not one that already waits.`;

type Emit = (event: ChatEvent) => void;

/**
 * Prepares a turn. Whatever fails here (server down, conversation busy or too long) is returned as
 * an HTTP error and leaves no trace in the conversation. The returned function generates the answer and never throws.
 * panes: what the person has in view, the pane used last first. It only counts for this turn, so it is not saved.
 * about: finding of the thread the message talks about: what the AI proposes changes that one.
 * screen: the design it talks about, as the person sees it in the editor.
 * personality: who the AI is in this thread from this message on. null: as it started. undefined: as it was.
 * effort: how much the model reasons in this thread from this message on. null: as it comes. undefined: as it was.
 */
export async function startTurn(id: string, content: string, signal: AbortSignal, panes: string[] = [], sent: NewImage[] = [], about: string | null = null, screen: OnScreen | null = null, passages: Passage[] = [], effort?: string | null, personality?: string | null): Promise<(emit: Emit) => Promise<void>> {
	const release = await lockSession(id, signal);
	try {
		const session = await loadSession(id);
		if (effort !== undefined) session.effort = effort;
		if (personality !== undefined) session.personality = personality;
		const model = await withEffort(await resolveModel(), session.effort);
		const images = await saveImages(id, sent);
		if (!session.messages.length) session.title = titleFrom(content || images[0]?.name || passages[0].text);
		session.messages.push({ id: randomUUID(), role: 'user', content, at: new Date().toISOString(), ...(images.length ? { images } : {}), ...(passages.length ? { passages } : {}) });
		const tools = await toolsNow(!!screen, (await proposedIn(id)).waiting.some((p) => p.by));
		const log = [describeWhere(panes), await proposalLog(session, about), screen && describeScreen(screen)].filter(Boolean).join('\n\n');
		const messages = [await systemPrompt(tools.some((t) => t.function.name === 'read_code'), session.by && runsAs(session) === session.by ? await asReviewer(session.by) : personalityOf(session.personality)), ...await history(session, log)];
		try {
			assertFits(messages, model, tools);
			await saveSession(session);
		} catch (e) {
			await dropImages(id, images);
			throw e;
		}
		await answeredInChat(id);
		return async (emit) => {
			try {
				const message = await answer(session, model, messages, tools, signal, emit, about, screen && { screen, words: content, signal });
				session.messages.push(message);
				await saveSession(session);
				emit({ type: 'done', message });
			} catch (e) {
				if (e instanceof ImagesRefused) {
					await takeBack(session);
					emit({ type: 'refused', message: e.message });
					return;
				}
				console.error(e);
				emit({ type: 'error', message: `Could not save the answer: ${messageOf(e)}` });
			} finally {
				release();
			}
		};
	} catch (e) {
		release();
		throw e;
	}
}

/** The message goes back to the person, and what the AI had asked before it is open again. */
async function takeBack(session: StoredSession): Promise<void> {
	const message = session.messages.pop();
	if (!session.messages.length) session.title = emptyTitle(session.parentId);
	delete session.left;
	await saveSession(session);
	await dropImages(session.id, message?.images);
}

async function answer(session: StoredSession, model: Model, messages: LlmMessage[], tools: unknown[], signal: AbortSignal, emit: Emit, about: string | null, drawing: Drawing | null): Promise<ChatMessage> {
	const message: ChatMessage = { id: randomUUID(), role: 'assistant', content: '', at: '', tools: [] };
	const write = (text: string) => {
		message.content += text;
		emit({ type: 'delta', text });
	};
	let proposed = false;
	let checked = false;
	try {
		for (let round = 1; ; round++) {
			if (round > MAX_ROUNDS) {
				throw new Error(`The AI reached the limit of ${MAX_ROUNDS} steps in one turn. The changes made are kept; write "continue" to make it go on.`);
			}
			let first = true;
			const call = () => callModel({
				model, messages, tools, signal, purpose: 'chat', sessionId: session.id,
				onDelta: (text) => {
					if (first && message.content) write('\n\n');
					first = false;
					write(text);
				}
			});
			let reply = await call().catch((e) => {
				// With images only in earlier messages, sent to another model, the conversation goes on with their names.
				if (!(e instanceof ImagesRefused) || session.messages.at(-1)?.images) throw e;
				messages.splice(0, messages.length, ...named(messages));
				return call();
			});
			if (!reply.toolCalls.length && showsCall(reply.content)) {
				// Written instead of called: it is taken out of the answer and made. What does not fit goes back to the model as any other error.
				const { calls, text } = writtenCalls(reply.content);
				if (calls.length) {
					const made = (args: Record<string, unknown>) => message.tools!.some((t) => t.ok && ['new_text', 'content', 'rule', 'value'].some((k) => k in args && t.args[k] === args[k]));
					message.content = message.content.slice(0, message.content.length - reply.content.length) + text;
					reply = {
						...reply, content: text,
						toolCalls: calls.filter((c) => !made(c.args)).map((c) => ({ id: randomUUID(), type: 'function' as const, function: { name: c.name, arguments: JSON.stringify(c.args) } }))
					};
				}
			}
			if (!reply.toolCalls.length && !checked && (showsCall(reply.content) || (!proposed && mayClaim(splitOptions(reply.content).text)))) {
				checked = true;
				emit({ type: 'checking' });
				const asked: LlmMessage[] = [{ role: 'assistant', content: reply.content }, { role: 'user', content: NOTHING_PROPOSED }];
				const second = await callModel({ model, messages: [...messages, ...asked], tools, signal, purpose: 'chat', sessionId: session.id })
					// The answer already stands: without this check it is only left with its notice.
					.catch(() => null);
				signal.throwIfAborted();
				if (second?.toolCalls.length) {
					messages.push(...asked);
					message.content = splitOptions(message.content).text;
					// What it says next to the tool answers this check, not the person.
					reply = { ...second, content: '' };
				}
			}
			if (!reply.toolCalls.length) {
				// What it asked before using a tool no longer waits for an answer: only the last options count.
				let { options } = splitOptions(reply.content);
				message.content = splitOptions(message.content).text;
				if (!message.content.trim()) throw new Error('The model finished without writing an answer. Try asking it another way.');
				if (!options.length) {
					options = await askOptions({
						model, messages, answer: splitOptions(reply.content).text, tools, signal, purpose: 'chat', sessionId: session.id,
						onStart: () => emit({ type: 'options' })
					});
				}
				if (options.length) message.options = options;
				if (checked && !proposed && showsCall(message.content)) message.unproposed = true;
				// With others waiting from before, the person would look for the new one among them.
				else if (checked && !proposed && announces(message.content)) message.unproposed = true;
				else if (checked && !proposed && claimsDone(message.content) && !(await proposedIn(session.id)).waiting.length && !(await listDrafts()).some((d) => belongs(d, session.id))) message.unproposed = true;
				break;
			}
			const parsed = reply.toolCalls.map((call) => ({ call, args: parseArgs(call) }));
			messages.push({
				role: 'assistant',
				content: reply.content,
				// Malformed arguments would break the server template in the next call.
				tool_calls: parsed.map(({ call, args }) => (args ? call : { ...call, function: { ...call.function, arguments: '{}' } }))
			});
			for (const { call, args } of parsed) {
				signal.throwIfAborted();
				const run = await execute(call, args, session.id, about, drawing, (e) => {
					proposed ||= e.type === 'proposed';
					emit(e);
				});
				message.tools!.push(run);
				messages.push({ role: 'tool', tool_call_id: call.id, content: run.ok ? run.result : `Error: ${run.result}` });
			}
			signal.throwIfAborted();
		}
	} catch (e) {
		if (e instanceof ImagesRefused && !signal.aborted) throw e;
		message.content = withoutOptions(message.content);
		message.error = signal.aborted ? 'Answer stopped.' : messageOf(e);
		if (!signal.aborted) emit({ type: 'error', message: message.error });
	}
	message.at = new Date().toISOString();
	return message;
}

function parseArgs(call: ToolCall): Record<string, unknown> | null {
	try {
		const args = JSON.parse(call.function.arguments || '{}');
		return args && typeof args === 'object' && !Array.isArray(args) ? args : null;
	} catch {
		return null;
	}
}

async function execute(call: ToolCall, args: Record<string, unknown> | null, session: string, about: string | null, drawing: Drawing | null, emit: Emit): Promise<ToolRun> {
	const run: ToolRun = { id: randomUUID(), name: call.function.name, args: args ?? {}, ok: false, result: '' };
	emit({ type: 'tool-start', id: run.id, name: run.name, args: run.args });
	try {
		if (!args) throw new Error('The arguments are not a valid JSON object.');
		const { result, proposed, design } = await runTool(run.name, args, session, about, drawing);
		run.ok = true;
		run.result = result;
		// draw_design does not say which one it is.
		if (design) run.args = { ...run.args, path: design };
		if (proposed) emit({ type: 'proposed', ...(design ? { design } : {}) });
	} catch (e) {
		// The model receives the error as a result and can fix itself.
		const missing = (e as NodeJS.ErrnoException)?.code === 'ENOENT';
		run.result = missing ? 'That file does not exist. Use list_project to see the paths.' : messageOf(e);
	}
	emit({ type: 'tool-end', run });
	return run;
}