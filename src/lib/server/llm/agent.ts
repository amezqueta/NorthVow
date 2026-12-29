import { randomUUID } from 'node:crypto';
import { splitOptions, withoutOptions } from '#lib/options.ts';
import type { ChatEvent, ChatMessage, ToolRun } from '#lib/types.ts';
import { answeredInChat } from '#lib/server/questions.ts';
import { assertFits, callModel, resolveModel, type LlmMessage, type Model, type ToolCall } from './client.ts';
import { messageOf } from './errors.ts';
import { askOptions } from './options.ts';
import { history, systemPrompt } from './prompt.ts';
import { loadSession, lockSession, saveSession, titleFrom, type StoredSession } from './sessions.ts';
import { runTool, TOOLS } from './tools.ts';

const MAX_ROUNDS = 25;

type Emit = (event: ChatEvent) => void;

/**
 * Prepares a turn. Whatever fails here (server down, conversation busy or too long) is returned as
 * an HTTP error and leaves no trace in the conversation. The returned function generates the answer and never throws.
 */
export async function startTurn(id: string, content: string, signal: AbortSignal): Promise<(emit: Emit) => Promise<void>> {
	const release = await lockSession(id, signal);
	try {
		const session = await loadSession(id);
		const model = await resolveModel();
		if (!session.messages.length) session.title = titleFrom(content);
		session.messages.push({ id: randomUUID(), role: 'user', content, at: new Date().toISOString() });
		const messages = [await systemPrompt(), ...history(session)];
		assertFits(messages, model, TOOLS);
		await saveSession(session);
		await answeredInChat(id);
		return async (emit) => {
			try {
				const message = await answer(session, model, messages, signal, emit);
				session.messages.push(message);
				await saveSession(session);
				emit({ type: 'done', message });
			} catch (e) {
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

async function answer(session: StoredSession, model: Model, messages: LlmMessage[], signal: AbortSignal, emit: Emit): Promise<ChatMessage> {
	const message: ChatMessage = { id: randomUUID(), role: 'assistant', content: '', at: '', tools: [] };
	const write = (text: string) => {
		message.content += text;
		emit({ type: 'delta', text });
	};
	try {
		for (let round = 1; ; round++) {
			if (round > MAX_ROUNDS) {
				throw new Error(`The AI reached the limit of ${MAX_ROUNDS} steps in one turn. The changes made are kept; write "continue" to make it go on.`);
			}
			let first = true;
			const reply = await callModel({
				model, messages, tools: TOOLS, signal, purpose: 'chat', sessionId: session.id,
				onDelta: (text) => {
					if (first && message.content) write('\n\n');
					first = false;
					write(text);
				}
			});
			if (!reply.toolCalls.length) {
				// What it asked before using a tool no longer waits for an answer: only the last options count.
				let { options } = splitOptions(reply.content);
				message.content = splitOptions(message.content).text;
				if (!message.content.trim()) throw new Error('The model finished without writing an answer. Try asking it another way.');
				if (!options.length) {
					options = await askOptions({
						model, messages, answer: splitOptions(reply.content).text, tools: TOOLS, signal, purpose: 'chat', sessionId: session.id,
						onStart: () => emit({ type: 'options' })
					});
				}
				if (options.length) message.options = options;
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
				const run = await execute(call, args, session.id, emit);
				message.tools!.push(run);
				messages.push({ role: 'tool', tool_call_id: call.id, content: run.ok ? run.result : `Error: ${run.result}` });
			}
			signal.throwIfAborted();
		}
	} catch (e) {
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

async function execute(call: ToolCall, args: Record<string, unknown> | null, session: string, emit: Emit): Promise<ToolRun> {
	const run: ToolRun = { id: randomUUID(), name: call.function.name, args: args ?? {}, ok: false, result: '' };
	emit({ type: 'tool-start', id: run.id, name: run.name, args: run.args });
	try {
		if (!args) throw new Error('The arguments are not a valid JSON object.');
		const { result, proposed } = await runTool(run.name, args, session);
		run.ok = true;
		run.result = result;
		if (proposed) emit({ type: 'proposed' });
	} catch (e) {
		// The model receives the error as a result and can fix itself.
		const missing = (e as NodeJS.ErrnoException)?.code === 'ENOENT';
		run.result = missing ? 'That file does not exist. Use list_project to see the paths.' : messageOf(e);
	}
	emit({ type: 'tool-end', run });
	return run;
}