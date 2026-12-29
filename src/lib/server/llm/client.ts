import { randomUUID } from 'node:crypto';
import { readSSE } from '#lib/components/chat/sse.ts';
import type { DebugRecord } from '#lib/types.ts';
import { logCall } from './debug.ts';
import { AppError } from '#lib/server/http.ts';
import { messageOf } from './errors.ts';

export interface ToolCall {
	id: string;
	type: 'function';
	function: { name: string; arguments: string };
}

export type LlmMessage =
	| { role: 'system' | 'user'; content: string }
	| { role: 'assistant'; content: string; tool_calls?: ToolCall[] }
	| { role: 'tool'; tool_call_id: string; content: string };

export interface Model {
	id: string;
	context: number;
}

const DEFAULT_CONTEXT = 131_072;
/** Room reserved for the answer. */
const REPLY_TOKENS = 8_192;

const baseUrl = () => (process.env.PROJECTBOOK_LLM_URL || 'http://127.0.0.1:8080/v1').replace(/\/+$/, '');

const apiKey = () => (process.env.PROJECTBOOK_LLM_KEY ?? '').trim();
/** A server could repeat the key in its error: it must not reach the screen or the log. */
const hideKey = (text: string) => (apiKey() ? text.replaceAll(apiKey(), '…') : text);

const TOO_LONG =
	'The conversation no longer fits in the model context. Restart it or start a new one to continue; no message has been discarded.';

async function request(path: string, init: RequestInit): Promise<Response> {
	const key = apiKey();
	const headers = { ...(init.headers as Record<string, string>), ...(key ? { authorization: `Bearer ${key}` } : {}) };
	let res: Response;
	try {
		res = await fetch(baseUrl() + path, { ...init, headers });
	} catch (e) {
		if (init.signal?.aborted && (init.signal.reason as Error)?.name !== 'TimeoutError') throw e;
		throw new AppError(`Cannot connect to the AI server (${baseUrl()}). Check that it is running.`, 503);
	}
	if (res.ok) return res;
	if (res.status === 401 || res.status === 403) {
		throw new AppError(key
			? 'The AI server rejected the key. Check PROJECTBOOK_LLM_KEY and restart Projectbook.'
			: 'The AI server asks for a key. Set PROJECTBOOK_LLM_KEY in .env and restart Projectbook.', 502);
	}
	const text = hideKey(await res.text().catch(() => '')).slice(0, 500);
	if (/context.{0,20}(size|length|window)|exceed_context/i.test(text)) throw new AppError(TOO_LONG, 413);
	throw new AppError(`The AI server responded with error ${res.status}. ${text}`.trim(), 502);
}

interface ListedModel {
	id: string;
	/** Each server gives the context size in its own field: llama.cpp, vLLM and OpenRouter. */
	meta?: { n_ctx?: number };
	max_model_len?: number;
	context_length?: number;
}

/**
 * The requested model if the server offers it; if not, the first one in its list.
 * With a key each call may cost money: the model has to be chosen and is never replaced by another.
 */
export async function resolveModel(): Promise<Model> {
	const wanted = (process.env.PROJECTBOOK_LLM_MODEL ?? '').trim();
	const paid = !!apiKey();
	if (paid && !wanted) throw new AppError('With PROJECTBOOK_LLM_KEY you also have to say which model to use: set PROJECTBOOK_LLM_MODEL in .env and restart Projectbook.', 502);
	const res = await request('/models', { signal: AbortSignal.timeout(15_000) });
	const body = (await res.json().catch(() => null)) as { data?: ListedModel[] } | null;
	const models = body?.data ?? [];
	const model = models.find((m) => m.id === wanted) ?? (paid ? { id: wanted } as ListedModel : models[0]);
	if (!model) throw new AppError('The AI server has no model loaded.', 503);
	return { id: model.id, context: model.meta?.n_ctx || model.max_model_len || model.context_length || DEFAULT_CONTEXT };
}

/** Careful estimate (3.5 characters per token; prose usually goes above 4): warns before the server cuts on its own. */
export function assertFits(messages: LlmMessage[], model: Model, tools: unknown[] = []) {
	const tokens = (JSON.stringify(messages).length + JSON.stringify(tools).length) / 3.5;
	if (tokens > model.context - REPLY_TOKENS) throw new AppError(TOO_LONG, 413);
}

export interface CallOptions {
	model: Model;
	messages: LlmMessage[];
	tools?: unknown[];
	signal: AbortSignal;
	purpose: DebugRecord['purpose'];
	sessionId?: string;
	onDelta?: (text: string) => void;
	/** What the model reasons before answering. Not stored. */
	onThinking?: (text: string) => void;
}

/** One streaming call to the model. No time limit: with the server busy it can take minutes to start. */
export async function callModel(o: CallOptions): Promise<{ content: string; toolCalls: ToolCall[] }> {
	const started = Date.now();
	const calls: ToolCall[] = [];
	const record: DebugRecord = {
		id: randomUUID(), at: new Date(started).toISOString(), sessionId: o.sessionId ?? null, purpose: o.purpose,
		model: o.model.id, latencyMs: 0, firstTokenMs: null, promptTokens: null, completionTokens: null,
		ok: false, context: [...o.messages], response: '', toolCalls: []
	};
	try {
		assertFits(o.messages, o.model, o.tools);
		const res = await request('/chat/completions', {
			method: 'POST',
			signal: o.signal,
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				model: o.model.id, messages: o.messages, tools: o.tools,
				stream: true, stream_options: { include_usage: true }
			})
		});
		if (!res.body) throw new AppError('The AI server returned an empty response.', 502);
		let finish: string | null = null;
		for await (const data of readSSE(res.body)) {
			if (data === '[DONE]') break;
			let chunk;
			try {
				chunk = JSON.parse(data);
			} catch {
				throw new AppError('The AI server sent data that cannot be understood.', 502);
			}
			if (chunk.error) {
				const text = hideKey(String(chunk.error.message ?? JSON.stringify(chunk.error)));
				throw /context/i.test(text) ? new AppError(TOO_LONG, 413) : new AppError(`The AI server failed: ${text}`, 502);
			}
			if (chunk.usage) {
				record.promptTokens = chunk.usage.prompt_tokens ?? null;
				record.completionTokens = chunk.usage.completion_tokens ?? null;
			}
			const choice = chunk.choices?.[0];
			if (!choice) continue;
			finish = choice.finish_reason ?? finish;
			const delta = choice.delta ?? {};
			// OpenRouter calls it reasoning.
			const thought = delta.reasoning_content ?? delta.reasoning;
			if (delta.content || thought || delta.tool_calls?.length) record.firstTokenMs ??= Date.now() - started;
			if (typeof thought === 'string' && thought) o.onThinking?.(thought);
			if (delta.content) {
				record.response += delta.content;
				o.onDelta?.(delta.content);
			}
			for (const part of delta.tool_calls ?? []) {
				const call = (calls[part.index ?? 0] ??= { id: '', type: 'function', function: { name: '', arguments: '' } });
				call.id ||= part.id ?? '';
				call.function.name ||= part.function?.name ?? '';
				call.function.arguments += part.function?.arguments ?? '';
			}
		}
		// If the connection is cut, readSSE ends without error: only counts as complete with finish_reason.
		o.signal.throwIfAborted();
		if (finish === 'length') throw new AppError('The answer was cut off because the model reached its length limit.', 502);
		if (!finish) throw new AppError('The connection to the AI server was cut off before finishing.', 502);
		record.ok = true;
		const toolCalls = calls.filter(Boolean);
		for (const c of toolCalls) c.id ||= randomUUID();
		return { content: record.response, toolCalls };
	} catch (e) {
		record.error = o.signal.aborted ? 'Stopped before finishing' : messageOf(e);
		if (o.signal.aborted || e instanceof AppError) throw e;
		throw new AppError('The connection to the AI server was cut off before finishing.', 502);
	} finally {
		record.latencyMs = Date.now() - started;
		record.toolCalls = calls.filter(Boolean).map((c) => ({ name: c.function.name, args: c.function.arguments }));
		await logCall(record);
	}
}