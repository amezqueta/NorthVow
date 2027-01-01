import { randomUUID } from 'node:crypto';
import { readSSE } from '#lib/components/chat/sse.ts';
import type { DebugRecord } from '#lib/types.ts';
import { logCall } from './debug.ts';
import { AppError } from '#lib/server/http.ts';
import { messageOf } from './errors.ts';
import { baseUrl, currentServer } from './server.ts';

export interface ToolCall {
	id: string;
	type: 'function';
	function: { name: string; arguments: string };
}

/** An image that travels with a message. Only its name goes to the log. */
export interface SentImage {
	name: string;
	url: string;
}

export type LlmMessage =
	| { role: 'system' | 'user'; content: string; images?: SentImage[] }
	| { role: 'assistant'; content: string; tool_calls?: ToolCall[] }
	| { role: 'tool'; tool_call_id: string; content: string };

export interface Model {
	id: string;
	context: number;
	/** What its server tells of how it reasons. */
	reasoning?: ListedModel['reasoning'];
	/** llama.cpp serves it: what it admits is in /props. */
	llama?: boolean;
	/** Reasoning effort, as its server expects it in each call. */
	effort?: { reasoning_effort: string } | { reasoning: { effort: string } };
}

const DEFAULT_CONTEXT = 131_072;
/** Room reserved for the answer. */
const REPLY_TOKENS = 8_192;

const apiKey = () => currentServer().key;
/** A server could repeat the key in its error: it must not reach the screen or the log. */
const hideKey = (text: string) => (apiKey() ? text.replaceAll(apiKey(), '…') : text);

const REFUSED = 'The chosen model does not accept images. Take them out to send only the text, or choose another model in Settings.';
const TOO_LONG =
	'The conversation no longer fits in the model context. Restart it or start a new one to continue; no message has been discarded.';

/** The server or the model takes only text. */
export class ImagesRefused extends AppError {}
const NO_IMAGES = /image|multi-?modal|vision|mmproj|content.{0,60}string/i;

const imagesOf = (m: LlmMessage) => ('images' in m && m.images) || [];
/** As the server expects it. */
const wire = (messages: LlmMessage[]) => messages.map((m) => {
	const { images, ...rest } = { images: undefined, ...m };
	if (!images?.length) return rest;
	return { ...rest, content: [...(m.content ? [{ type: 'text', text: m.content }] : []), ...images.map((i) => ({ type: 'image_url', image_url: { url: i.url } }))] };
});
/** Without the images themselves: only their names. */
export const named = (messages: LlmMessage[]): LlmMessage[] => messages.map((m) => {
	const images = imagesOf(m);
	return images.length ? { role: 'user', content: [m.content, ...images.map((i) => `[Image: ${i.name}]`)].filter(Boolean).join('\n') } : m;
});

async function request(path: string, init: RequestInit, images = false, base = baseUrl()): Promise<Response> {
	const key = apiKey();
	const headers = { ...(init.headers as Record<string, string>), ...(key ? { authorization: `Bearer ${key}` } : {}) };
	let res: Response;
	try {
		res = await fetch(base + path, { ...init, headers });
	} catch (e) {
		if (init.signal?.aborted && (init.signal.reason as Error)?.name !== 'TimeoutError') throw e;
		throw new AppError(`Cannot connect to the AI server (${baseUrl()}). Check that it is running.`, 503);
	}
	if (res.ok) return res;
	if (res.status === 401 || res.status === 403) {
		throw new AppError(key
			? 'The AI server rejected the key. Check it in Settings.'
			: 'The AI server asks for a key. Write it in Settings.', 502);
	}
	const text = hideKey(await res.text().catch(() => '')).slice(0, 500);
	if (/context.{0,20}(size|length|window)|exceed_context/i.test(text)) throw new AppError(TOO_LONG, 413);
	if (images && NO_IMAGES.test(text)) throw new ImagesRefused(REFUSED, 415);
	throw new AppError(`The AI server responded with error ${res.status}. ${text}`.trim(), 502);
}

interface ListedModel {
	id: string;
	/** Each server gives the context size in its own field: llama.cpp, vLLM and OpenRouter. */
	meta?: { n_ctx?: number };
	max_model_len?: number;
	context_length?: number;
	/** OpenRouter. Without supported_efforts the effort cannot be chosen; null means any. */
	reasoning?: { supported_efforts?: string[] | null; mandatory?: boolean };
}

/**
 * The requested model if the server offers it; if not, the first one in its list.
 * With a key each call may cost money: the model has to be chosen and is never replaced by another.
 */
export async function resolveModel(): Promise<Model> {
	const wanted = currentServer().model;
	const paid = !!apiKey();
	if (paid && !wanted) throw new AppError('With a key you also have to say which model to use. Write it in Settings.', 502);
	const res = await request('/models', { signal: AbortSignal.timeout(15_000) });
	const body = (await res.json().catch(() => null)) as { data?: ListedModel[] } | null;
	const models = body?.data ?? [];
	const model = models.find((m) => m.id === wanted) ?? (paid ? { id: wanted } as ListedModel : models[0]);
	if (!model) throw new AppError('The AI server has no model loaded.', 503);
	return {
		id: model.id, context: model.meta?.n_ctx || model.max_model_len || model.context_length || DEFAULT_CONTEXT,
		...(model.reasoning ? { reasoning: model.reasoning } : {}), ...(model.meta ? { llama: true } : {})
	};
}

/** From lowest to highest. "none": it answers without reasoning. */
const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];

/** The reasoning efforts the model admits, from lowest to highest. None if its server does not say so. */
export async function effortsOf(model: Model): Promise<string[]> {
	if (model.reasoning) {
		const { supported_efforts: listed, mandatory } = model.reasoning;
		const levels = listed === null ? EFFORTS : [...(listed ?? [])].reverse();
		return [...(mandatory ? [] : ['none']), ...levels.filter((l) => l !== 'none')];
	}
	if (!model.llama) return [];
	try {
		// It is asked without waking up or loading a model.
		const res = await request(`/props?autoload=false&model=${encodeURIComponent(model.id)}`, { signal: AbortSignal.timeout(3_000) }, false, baseUrl().replace(/\/v1$/, ''));
		const { chat_template: template, chat_template_caps: caps } = (await res.json()) as {
			chat_template?: string; chat_template_caps?: { supports_reasoning_effort?: boolean; reasoning_effort_levels?: string[]; reasoning_effort_rejected?: string[] };
		};
		// A server from before would ignore the effort.
		if (typeof caps?.supports_reasoning_effort !== 'boolean') return [];
		const levels = caps.supports_reasoning_effort ? (caps.reasoning_effort_levels ?? ['low', 'medium', 'high']) : [];
		const canStop = (levels.length || template?.includes('enable_thinking')) && !caps.reasoning_effort_rejected?.includes('none');
		return [...(canStop ? ['none'] : []), ...levels.filter((l) => l !== 'none')];
	} catch {
		return [];
	}
}

/** With the effort chosen for a thread, if the model that answers now admits it. */
export async function withEffort(model: Model, effort: string | null | undefined): Promise<Model> {
	if (!effort || !(await effortsOf(model)).includes(effort)) return model;
	return { ...model, effort: model.reasoning ? { reasoning: { effort } } : { reasoning_effort: effort } };
}

/** What an image takes, more or less. */
const IMAGE_TOKENS = 1_500;

/** Careful estimate (3.5 characters per token; prose usually goes above 4): warns before the server cuts on its own. */
export function assertFits(messages: LlmMessage[], model: Model, tools: unknown[] = []) {
	const tokens = (JSON.stringify(named(messages)).length + JSON.stringify(tools).length) / 3.5 + messages.flatMap(imagesOf).length * IMAGE_TOKENS;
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
		ok: false, context: named(o.messages), response: '', toolCalls: []
	};
	try {
		assertFits(o.messages, o.model, o.tools);
		const res = await request('/chat/completions', {
			method: 'POST',
			signal: o.signal,
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				model: o.model.id, messages: wire(o.messages), tools: o.tools, ...o.model.effort,
				stream: true, stream_options: { include_usage: true }
			})
		}, o.messages.some((m) => imagesOf(m).length));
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
				if (o.messages.some((m) => imagesOf(m).length) && NO_IMAGES.test(text)) throw new ImagesRefused(REFUSED, 415);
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