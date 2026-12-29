import { PathError } from './paths.ts';

/** Error with a message ready to show and the HTTP status that corresponds to it. */
export class AppError extends Error {
	status: number;
	constructor(message: string, status = 400) {
		super(message);
		this.status = status;
	}
}

const FS_ERRORS: Record<string, [number, string]> = {
	ENOENT: [404, 'The file or folder does not exist'],
	EISDIR: [400, 'The path is a folder, not a file'],
	ENOTDIR: [400, 'Part of the path is a file, not a folder'],
	EEXIST: [409, 'A file with that name already exists'],
	EACCES: [403, 'No permission to access the file'],
	EPERM: [403, 'The file is locked or there is no permission to change it'],
	EBUSY: [409, 'Another program is using the file'],
	ENOSPC: [507, 'There is no space left on the disk'],
	ENAMETOOLONG: [400, 'The path is too long']
};

/** Wraps an API route: returns JSON (or the Response as is) and translates the errors. */
export function route<E>(fn: (event: E) => Promise<unknown>): (event: E) => Promise<Response> {
	return async (event) => {
		try {
			const out = await fn(event);
			return out instanceof Response ? out : Response.json(out);
		} catch (e) {
			const [status, message] = describe(e);
			if (status === 500) console.error(e);
			return Response.json({ message }, { status });
		}
	};
}

function describe(e: unknown): [number, string] {
	if (e instanceof AppError) return [e.status, e.message];
	if (e instanceof PathError) return [400, e.message];
	const { code, status } = (e ?? {}) as { code?: string; status?: number };
	if (code && FS_ERRORS[code]) return FS_ERRORS[code];
	if (status === 413) return [413, 'The content is too large'];
	return [500, 'Internal server error'];
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
	const text = await request.text();
	try {
		const data = JSON.parse(text);
		if (data && typeof data === 'object' && !Array.isArray(data)) return data;
	} catch {
		// Reported below.
	}
	throw new AppError('The request body must be a JSON object');
}

export function text(value: unknown, field: string): string {
	if (typeof value !== 'string') throw new AppError(`"${field}" is missing or is not text`);
	return value;
}

/**
 * Responds with SSE events. What fails while preparing arrives as an HTTP error; what prepare returns emits and does not throw.
 * Pressing Stop or closing the page cuts the connection, and with it the call to the model.
 */
export async function eventStream<T>(request: Request, prepare: (signal: AbortSignal) => Promise<(emit: (event: T) => void) => Promise<void>>): Promise<Response> {
	const abort = new AbortController();
	const stop = () => abort.abort();
	request.signal.addEventListener('abort', stop);
	if (request.signal.aborted) stop();
	const run = await prepare(abort.signal);
	const encoder = new TextEncoder();
	const body = new ReadableStream<Uint8Array>({
		async start(controller) {
			await run((event) => {
				if (!abort.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
			});
			if (!abort.signal.aborted) controller.close();
		},
		cancel: stop
	});
	return new Response(body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
}