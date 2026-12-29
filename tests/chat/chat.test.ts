import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { readSSE } from '#lib/components/chat/sse.ts';
import type { ChatEvent, ReviewState } from '#lib/types.ts';

type Reply = (res: ServerResponse, body: { messages: any[]; tools: any[] }) => void | Promise<void>;

/** The fake server's replies, in order. */
let replies: Reply[] = [];
let requests: { messages: any[]; tools: any[] }[] = [];
let closed = 0;
/** If set, the fake server asks for this key. */
let requiredKey = '';

const server = createServer(async (req, res) => {
	if (requiredKey && req.headers.authorization !== `Bearer ${requiredKey}`) {
		res.writeHead(401).end(`Bad key: ${req.headers.authorization}`);
		return;
	}
	if (req.url === '/v1/models') {
		res.end(JSON.stringify({ data: [{ id: 'fake', meta: { n_ctx: 40_000 } }] }));
		return;
	}
	let text = '';
	for await (const chunk of req) text += chunk;
	const body = JSON.parse(text);
	requests.push(body);
	res.on('close', () => { if (!res.writableEnded) closed++; });
	res.writeHead(200, { 'content-type': 'text/event-stream' });
	await replies.shift()!(res, body);
});

const event = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const chunk = (delta: unknown, finish_reason: string | null = null) => event({ choices: [{ delta, finish_reason }] });
const END = event({ choices: [], usage: { prompt_tokens: 7, completion_tokens: 3 } }) + 'data: [DONE]\n\n';
const say = (text: string): Reply => (res) => void res.end(': keep-alive\n\n' + chunk({ reasoning_content: 'secret' }) + chunk({ content: text }) + chunk({}, 'stop') + END);
const use = (name: string, args: unknown): Reply => (res) => {
	const json = typeof args === 'string' ? args : JSON.stringify(args);
	const half = Math.floor(json.length / 2);
	res.write(chunk({ tool_calls: [{ index: 0, id: 'c1', function: { name, arguments: json.slice(0, half) } }] }));
	res.end(chunk({ tool_calls: [{ index: 0, function: { arguments: json.slice(half) } }] }) + chunk({}, 'tool_calls') + END);
};

let root: string;
let agent: typeof import('#lib/server/llm/agent.ts');
let sessions: typeof import('#lib/server/llm/sessions.ts');
let debug: typeof import('#lib/server/llm/debug.ts');
let review: typeof import('#lib/server/llm/review.ts');
let proposals: typeof import('#lib/server/proposals.ts');
let sketch: typeof import('#lib/server/llm/sketch.ts');

before(async () => {
	root = await mkdtemp(path.join(tmpdir(), 'northvow-chat-'));
	await cp('tests/fixture/.northvow', path.join(root, '.northvow'), { recursive: true, filter: (p) => !p.includes('.cache') });
	await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
	process.env.NORTHVOW_ROOT = root;
	process.env.NORTHVOW_REVIEW_WAIT = '20';
	process.env.NORTHVOW_LLM_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
	agent = await import('#lib/server/llm/agent.ts');
	sessions = await import('#lib/server/llm/sessions.ts');
	debug = await import('#lib/server/llm/debug.ts');
	review = await import('#lib/server/llm/review.ts');
	proposals = await import('#lib/server/proposals.ts');
	sketch = await import('#lib/server/llm/sketch.ts');
});
after(async () => {
	server.closeAllConnections();
	server.close();
	await rm(root, { recursive: true, force: true });
});
beforeEach(() => { replies = []; requests = []; closed = 0; });

async function turn(id: string, text: string, signal = new AbortController().signal, onEvent?: (e: ChatEvent) => void) {
	const events: ChatEvent[] = [];
	const run = await agent.startTurn(id, text, signal);
	await run((e) => { events.push(e); onEvent?.(e); });
	return events;
}
const read = (p: string) => readFile(path.join(root, '.northvow', p), 'utf8');

test('SSE: works no matter where the stream cuts, even inside a character', async () => {
	const bytes = new TextEncoder().encode(': keep-alive\r\n\r\ndata: {"a":"naïve 🚀"}\r\n\r\ndata: one\ndata: two\n\ndata:[DONE]');
	for (let size = 1; size <= bytes.length; size++) {
		const stream = new ReadableStream<Uint8Array>({
			start(c) {
				for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size));
				c.close();
			}
		});
		const out: string[] = [];
		for await (const data of readSSE(stream)) out.push(data);
		assert.deepEqual(out, ['{"a":"naïve 🚀"}', 'one\ntwo', '[DONE]'], `chunks of ${size}`);
	}
});

test('a simple reply is streamed, saved and kept in debug without showing the reasoning', async () => {
	const s = await sessions.createSession(null);
	replies = [say('Hello, how are you?')];
	const events = await turn(s.id, '  Greet   the team ');
	assert.deepEqual(events.map((e) => e.type), ['delta', 'done']);
	const saved = await sessions.loadSession(s.id);
	assert.equal(saved.title, 'Greet the team');
	assert.deepEqual(saved.messages.map((m) => [m.role, m.content]), [['user', '  Greet   the team '], ['assistant', 'Hello, how are you?']]);
	assert.match(requests[0].messages[0].content, /functions\/chat\/chat\.md/);
	const [call] = await debug.readCalls();
	assert.equal(call.sessionId, s.id);
	assert.deepEqual([call.promptTokens, call.completionTokens, call.ok], [7, 3, true]);
	const dir = path.join(root, '.northvow/.cache/chat');
	assert.ok((await readdir(dir)).every((n) => n.endsWith('.json')), 'no temp files are left');
	assert.equal(await read('.cache/.gitignore'), '*\n');
});

test('tool loop: it proposes, fixes what it proposed, and errors go back to the model', async () => {
	const s = await sessions.createSession(null);
	const path = 'functions/audience/audience.md';
	const reason = 'Missing';
	replies = [
		use('write_file', { path, content: '# Audience\n\nTeams.\n', reason }),
		use('edit_file', { path, current_text: 'not there', new_text: 'x', reason }),
		use('edit_file', { path, current_text: 'Teams.', new_text: 'Teams by $& and $1.', reason }),
		use('read_file', '{bad'),
		use('read_file', { path: 'not/there.md' }),
		use('read_file', { path }),
		use('change_variable', { key: 'lighthouse.battery', value: '40', unit: 's', reason }),
		use('create_folder', { parent: 'not-there', name: 'X', description: 'x' }),
		use('validate', {}),
		say('Done.')
	];
	const events = await turn(s.id, 'Create the document');
	const { messages } = await sessions.loadSession(s.id);
	const tools = messages[1].tools!;
	assert.deepEqual(tools.map((t) => t.ok), [true, false, true, false, false, true, true, false, true]);
	assert.match(tools[5].result, /Teams by \$& and \$1\./, 'it reads its own draft');
	assert.equal(events.filter((e) => e.type === 'proposed').length, 3);
	assert.equal(requests[4].messages.at(-2).tool_calls[0].function.arguments, '{}');
	await assert.rejects(read(path), { code: 'ENOENT' });
	assert.doesNotMatch(await read('variables.json'), /lighthouse/);

	for (const p of await proposals.listProposals()) await proposals.resolveProposal(p.id, true);
	assert.match(await read(path), /^# Audience\n\nTeams by \$& and \$1\.\n/);
	assert.match(await read('functions/functions.md'), /\[Audience\]\(audience\/audience\.md\)/);
	assert.match(await read('variables.json'), /"lighthouse\.battery"[\s\S]*40/);

	replies = [say('Yes.')];
	await turn(s.id, 'Sure?');
	const last = requests.at(-1)!.messages.at(-1);
	assert.equal(last.role, 'user');
	assert.match(last.content, /audience\.md[\s\S]*Sure\?$/);
});

test('tools never leave .northvow and never write rules', async () => {
	const s = await sessions.createSession(null);
	const paths = ['../outside.md', '.cache/chat/x.json', 'rules.md', './RULES.md', 'functions/../rules.md', 'rules.md. '];
	replies = [...paths.map((path) => use('write_file', { path, content: 'x', reason: '' })), say('I cannot.')];
	await turn(s.id, 'Try to escape');
	const { messages } = await sessions.loadSession(s.id);
	assert.deepEqual(messages[1].tools!.map((t) => t.ok), paths.map(() => false));
	const before = await read('rules.md');
	replies = [use('propose_rule', { rule: 'Use tabs' }), say('Proposed.')];
	await turn(s.id, 'Propose one');
	assert.equal(await read('rules.md'), before);
	const [rule] = await proposals.listProposals();
	assert.deepEqual([rule.kind, rule.title, rule.session], ['rule', 'Use tabs', s.id]);
	await proposals.resolveProposal(rule.id, false);

	const old = /^## (.+)$/m.exec(before)![1];
	replies = [use('propose_rule', { rule: 'Another', replaces: 'Not there' }), use('propose_rule', { rule: 'Better said', reason: 'm', replaces: old }), say('Proposed.')];
	await turn(s.id, 'Change one');
	const [change] = await proposals.listProposals();
	assert.equal(change.replaces, old);
	await proposals.resolveProposal(change.id, true);
	const after = await read('rules.md');
	assert.deepEqual([after.includes(`## ${old}\n`), after.match(/^## /gm)!.length, /^## (.+)$/m.exec(after)![1]], [false, before.match(/^## /gm)!.length, 'Better said'], 'in the same place');
});

test('the loop stops at 25 steps and says so', async () => {
	const s = await sessions.createSession(null);
	replies = Array.from({ length: 30 }, () => use('search', { query: 'zzz' }));
	const events = await turn(s.id, 'Go around');
	assert.equal(requests.length, 25);
	const done = events.at(-1)!;
	assert.ok(done.type === 'done' && /limit of 25 steps/.test(done.message.error!));
});

test('stop cuts the call, keeps what was written and rejects a second concurrent message', async () => {
	const s = await sessions.createSession(null);
	const abort = new AbortController();
	replies = [(res) => void res.write(chunk({ content: 'Halfway' })), say('Another')];
	let concurrent: Promise<unknown> | undefined;
	const running = turn(s.id, 'Write a lot', abort.signal, (e) => {
		if (e.type !== 'delta') return;
		concurrent = assert.rejects(agent.startTurn(s.id, 'other', new AbortController().signal), { status: 409 });
		void concurrent.then(() => abort.abort());
	});
	await running;
	await concurrent;
	const { messages } = await sessions.loadSession(s.id);
	assert.equal(messages.length, 2);
	assert.equal(messages[1].content, 'Halfway');
	assert.equal(messages[1].error, 'Answer stopped.');
	assert.equal((await debug.readCalls())[0].ok, false);
	await new Promise((r) => setTimeout(r, 50));
	assert.equal(closed, 1, 'the AI server sees the disconnection');
	await turn(s.id, 'Go on');
	assert.equal((await sessions.loadSession(s.id)).messages.length, 4);
});

test('a connection cut off mid-way is marked as an error', async () => {
	const s = await sessions.createSession(null);
	replies = [(res) => void res.end(chunk({ content: 'Almost' }))];
	const done = (await turn(s.id, 'Hello')).at(-1)!;
	assert.ok(done.type === 'done' && done.message.content === 'Almost' && /cut off/.test(done.message.error!));
});

test('a subsection inherits the conversation, and reset clears only its own', async () => {
	const parent = await sessions.createSession(null);
	replies = [say('The color is violet.')];
	await turn(parent.id, 'What color?');
	const child = await sessions.createSession(parent.id);
	assert.deepEqual(child.messages, []);
	replies = [say('Later'), say('Violet')];
	await turn(parent.id, 'Later message in the parent');
	await turn(child.id, 'Repeat it');
	const sent = requests.at(-1)!.messages.slice(1).map((m) => m.content);
	assert.deepEqual(sent, ['What color?', 'The color is violet.', 'Repeat it']);
	const grandchild = await sessions.createSession(child.id);
	assert.equal(grandchild.inherited.length, 4);
	const reset = await sessions.resetSession(child.id);
	assert.deepEqual([reset.messages.length, reset.inherited.length, reset.title], [0, 2, 'New subsection']);
	const meta = (await sessions.listSessions()).find((m) => m.id === child.id)!;
	assert.equal(meta.parentId, parent.id);
	assert.equal('inherited' in meta, false);
});

test('if it does not fit in the context it warns and nothing is saved or discarded', async () => {
	const s = await sessions.createSession(null);
	await assert.rejects(agent.startTurn(s.id, 'a'.repeat(200_000), new AbortController().signal), { status: 413, message: /Restart it/ });
	assert.equal((await sessions.loadSession(s.id)).messages.length, 0);
	assert.equal(requests.length, 0);
});

test('invalid or missing identifiers', async () => {
	await assert.rejects(sessions.loadSession('../../variables'), { status: 400 });
	await assert.rejects(sessions.loadSession(crypto.randomUUID()), { status: 404 });
});

test('AI server down: clear error and nothing saved', async () => {
	const s = await sessions.createSession(null);
	const url = process.env.NORTHVOW_LLM_URL;
	process.env.NORTHVOW_LLM_URL = 'http://127.0.0.1:9/v1';
	try {
		await assert.rejects(agent.startTurn(s.id, 'Hello', new AbortController().signal), { status: 503, message: /Cannot connect/ });
	} finally {
		process.env.NORTHVOW_LLM_URL = url;
	}
	assert.equal((await sessions.loadSession(s.id)).messages.length, 0);
	replies = [say('Ready')];
	await turn(s.id, 'Hello');
});

test('key: it is sent, a wrong one is explained without showing it, and the model is never replaced', async () => {
	const { resolveModel } = await import('#lib/server/llm/client.ts');
	assert.equal((await resolveModel()).id, 'fake', 'without a key, the first one the server offers');
	requiredKey = 'right-key';
	try {
		await assert.rejects(resolveModel(), /asks for a key/);
		process.env.NORTHVOW_LLM_KEY = 'wrong-key';
		await assert.rejects(resolveModel(), /which model to use/);
		process.env.NORTHVOW_LLM_MODEL = 'chosen';
		await assert.rejects(resolveModel(), (e: Error) => /rejected the key/.test(e.message) && !e.message.includes('wrong-key'));
		process.env.NORTHVOW_LLM_KEY = 'right-key';
		assert.equal((await resolveModel()).id, 'chosen');
		replies = [say('Hola'), (res) => void res.end(event({ error: { message: 'Failed for right-key' } }))];
		const s = await sessions.createSession(null);
		await turn(s.id, 'Hola');
		assert.equal((requests[0] as unknown as { model: string }).model, 'chosen');
		await turn(s.id, 'Otra vez');
		assert.doesNotMatch(JSON.stringify([await debug.readCalls(), await sessions.loadSession(s.id)]), /right-key/);
	} finally {
		requiredKey = '';
		delete process.env.NORTHVOW_LLM_KEY;
		delete process.env.NORTHVOW_LLM_MODEL;
	}
});

test('review: only warnings with real paths, quotes and real changes pass', async () => {
	const texts = { 'a.md': '# A\n\nLasts **40** s.', 'variables.json': '{"variables":[{"id":"v1","key":"k","value":1,"type":"number","description":""}]}' };
	const parse = (items: unknown[]) => review.parseFindings('```json\n' + JSON.stringify(items) + '\n```', texts, '');
	const [clash, ...rest] = parse([
		{ type: 'conflict', title: 'They clash', reason: 'm', quotes: [{ path: 'a.md', text: 'Lasts 40 s.' }, { path: 'a.md', text: 'made up' }, { path: 'no.md', text: 'x' }],
			changes: [{ path: 'a.md', before: '40', after: '60' }, { path: 'a.md', before: 'not there', after: 'x' }] },
		{ type: 'change', title: 'No valid change', quotes: [{ path: 'a.md', text: 'A' }], changes: [] },
		{ type: 'conflict', title: 'No real paths', quotes: [{ path: 'no.md', text: 'x' }] },
		{ type: 'other', title: 'x' }, { type: 'conflict' }, null
	]);
	assert.equal(rest.length, 0);
	assert.deepEqual(clash.quotes, [{ path: 'a.md', text: 'Lasts 40 s.' }, { path: 'a.md', text: '' }]);
	assert.deepEqual(clash.edits, [], 'if one change does not fit, none is offered');
	const [variable] = parse([{ type: 'change', title: 'Goes up', changes: [{ key: 'k', value: 2 }] }]);
	assert.equal(variable.edits[0].path, 'variables.json');
	assert.throws(() => review.parseFindings('I see nothing', texts, ''), { status: 502 });
	assert.deepEqual(review.parseFindings('[]', texts, ''), []);
});

/** Waits for the review to reach a state. */
const reach = (ok: (s: ReviewState) => boolean) => new Promise<ReviewState>((resolve) => {
	let off: (() => void) | undefined;
	let done = false;
	off = review.watchReview((s) => {
		if (done || !ok(s)) return;
		done = true;
		off?.();
		resolve(s);
	});
	if (done) off();
});

test('review: it starts by itself on each change, says what it does and does not repeat what was reviewed', { timeout: 20_000 }, async () => {
	const { writeProjectFile } = await import('#lib/server/files.ts');
	await rm(path.join(root, '.northvow/.cache/review'), { recursive: true, force: true });
	await review.pokeReview();
	assert.equal(requests.length, 0, 'what was already there is the starting point');

	const target = 'vision/vision.md';
	const original = await read(target);
	await writeProjectFile(target, original.replace('# Vision\n', '# Vision\n\n- **The documents are stored in the cloud.**\n'));
	const finding = { type: 'conflict', title: 'The cloud clashes with the files', reason: 'm', quotes: [{ path: target, text: 'The documents are stored in the cloud.' }], changes: [] };
	let release = () => {};
	replies = [async (res) => {
		res.write(chunk({ reasoning_content: 'Comparing the vision' }));
		await new Promise<void>((r) => { release = r; });
		res.end(chunk({ content: JSON.stringify([finding]) }) + chunk({}, 'stop') + END);
	}];
	await review.pokeReview();
	const busy = await reach((s) => s.status === 'thinking' && !!s.thinking);
	assert.equal(busy.subject, 'Vision');
	assert.match(busy.doing, /^Compare "Vision"/);
	assert.match(busy.thinking, /Comparing the vision/);
	assert.ok(busy.startedAt);
	await assert.rejects(review.reviewAll(), { status: 409 });
	release();
	await review.reviewDone();
	assert.equal(review.reviewState().status, 'idle');
	assert.deepEqual((await proposals.listProposals()).map((p) => p.title), [finding.title]);
	assert.match(requests[0].messages[1].content, /\+ - \*\*The documents are stored in the cloud\.\*\*/);
	assert.match(requests[0].messages[1].content, /path="data\/data\.md"/);
	await review.pokeReview();
	await new Promise((r) => setTimeout(r, 80));
	assert.equal(requests.length, 1);

	// When the change is reverted, the warning is no longer true and disappears.
	await writeProjectFile(target, original);
	replies = [say('[]')];
	await review.retryReview();
	await review.reviewDone();
	assert.deepEqual(await proposals.listProposals(), []);
});

test('review: stop, and server down without losing what is pending', { timeout: 20_000 }, async () => {
	const { writeProjectFile } = await import('#lib/server/files.ts');
	const target = 'vision/vision.md';
	await writeProjectFile(target, (await read(target)).replace('- The AI helps', '- New.\n- The AI helps'));
	replies = [(res) => void res.write(chunk({ reasoning_content: 'a' }))];
	await review.retryReview();
	await reach((s) => !!s.thinking);
	review.stopReview();
	await review.reviewDone();
	assert.equal(review.reviewState().status, 'stopped');
	await review.pokeReview();
	await new Promise((r) => setTimeout(r, 80));
	assert.equal(requests.length, 1, 'what was stopped does not start again by itself');

	const url = process.env.NORTHVOW_LLM_URL;
	process.env.NORTHVOW_LLM_URL = 'http://127.0.0.1:9/v1';
	try {
		await review.retryReview();
		await review.reviewDone();
		assert.deepEqual([review.reviewState().status, review.reviewState().waiting], ['offline', true]);
	} finally {
		process.env.NORTHVOW_LLM_URL = url;
	}
	replies = [say('[]')];
	await review.retryReview();
	await review.reviewDone();
	assert.deepEqual([review.reviewState().status, requests.length], ['idle', 2]);
});

test('asking about a warning: it answers, offers another solution and that one is accepted', async () => {
	const discuss = await import('#lib/server/llm/discuss.ts');
	const target = 'vision/vision.md';
	const original = await read(target);
	const line = original.split('\n').find((l) => l && !l.includes(':') && !/^[-#]/.test(l) && original.split(l).length === 2)!;
	const finding = { kind: 'friction' as const, title: 'Note', why: 'm', quotes: [{ path: target, text: line }], edits: [{ path: target, before: line, after: 'First.' }] };
	await proposals.addFindings([finding], (await proposals.listProposals()).map((p) => p.id));
	const { id } = (await proposals.listProposals())[0];
	const ask = (q: string, onDelta = (_: string) => {}) => discuss.askAbout(id, q, new AbortController().signal, onDelta);
	const block = (before: string, after: string) => '\n\n```json\n' + JSON.stringify([{ path: target, before, after }]) + '\n```';

	replies = [say('I would leave it.'), say('Better this way.' + block(line, 'Second.')), say('Try this.' + block('not there', 'x')), say('Same.' + block(line, 'First.'))];
	let streamed = '';
	await ask(' Why? ', (t) => (streamed += t));
	assert.equal(streamed, 'I would leave it.');
	await ask('Give me another');
	await ask('And another');
	const talk = (await ask('And one more?'))[0].talk!;
	assert.deepEqual(talk.map((t) => [t.question, t.answer, t.edits.map((e) => e.after), !!t.failed]), [
		['Why?', 'I would leave it.', [], false], ['Give me another', 'Better this way.', ['Second.'], false],
		['And another', 'Try this.', [], true], ['And one more?', 'Same.', [], false]
	]);
	assert.match(requests[1].messages[0].content, /Change already proposed: .*First/);
	assert.deepEqual(requests[1].messages.slice(1).map((m) => m.content), ['Why?', 'I would leave it.', 'Give me another']);
	assert.equal(await read(target), original, 'asking changes nothing');

	// Another review that finds it again does not lose the conversation.
	await proposals.addFindings([{ ...finding, title: 'The same note in other words' }], [id]);
	assert.equal((await proposals.listProposals())[0].id, id);

	await assert.rejects(ask('  '), /empty/);
	await assert.rejects(discuss.askAbout('other', 'x', new AbortController().signal, () => {}), { status: 404 });
	await assert.rejects(proposals.resolveProposal(id, true, talk[0].id), { status: 404 });
	await proposals.resolveProposal(id, true, talk[1].id);
	assert.equal(await read(target), original.replace(line, 'Second.'));
	assert.deepEqual(await proposals.listProposals(), []);
});

test('sketch: only an SVG made of shapes comes out', async () => {
	const signal = new AbortController().signal;
	replies = [say('Here it goes:\n<svg viewBox="0 0 640 360"><rect width="1" height="1"/></svg>'), say('I cannot draw')];
	assert.equal((await sketch.drawSketch('screens/map/map.md', 'The map', signal)).svg,
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="1" height="1"/></svg>');
	await assert.rejects(sketch.drawSketch('screens/map/map.md', 'The map', signal), { status: 502 });
	for (const bad of ['<script>x</script>', '<rect onclick="x"/>', '<image href="https://e.com"/>', '<rect fill="url(https://e.com)"/>']) {
		assert.throws(() => sketch.cleanSvg(`<svg>${bad}</svg>`), { status: 502 }, bad);
	}
});

test('debug keeps the last 200 calls', async () => {
	const file = path.join(root, '.northvow/.cache/debug/calls.jsonl');
	const [sample] = await debug.readCalls();
	await writeFile(file, 'broken line\n');
	for (let i = 0; i < 260; i++) await debug.logCall({ ...sample, id: String(i) });
	const calls = await debug.readCalls();
	assert.equal(calls.length, 200);
	assert.equal(calls[0].id, '259');
	assert.ok((await readFile(file, 'utf8')).trim().split('\n').length < 250);
});
