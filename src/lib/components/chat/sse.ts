/** Reads an SSE stream and yields the content of each `data:` event. Chunks can be cut at any byte. */
export async function* readSSE(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	let data: string[] = [];
	try {
		while (true) {
			const { done, value } = await reader.read();
			buffer += done ? decoder.decode() + '\n\n' : decoder.decode(value, { stream: true });
			const lines = buffer.split('\n');
			buffer = lines.pop() ?? '';
			for (const raw of lines) {
				const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
				if (line.startsWith('data:')) data.push(line.slice(line[5] === ' ' ? 6 : 5));
				else if (line === '' && data.length) {
					yield data.join('\n');
					data = [];
				}
				// Comments (": keep-alive") and other fields are ignored.
			}
			if (done) return;
		}
	} finally {
		await reader.cancel().catch(() => {});
	}
}