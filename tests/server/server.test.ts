import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';

// NORTHVOW_ROOT is read at import time: first the temp folder, then the modules.
const root = await mkdtemp(path.join(os.tmpdir(), 'northvow-test-'));
const dir = path.join(root, '.northvow');
process.env.NORTHVOW_ROOT = root;
const files = await import('../../src/lib/server/files.ts');
const { createProject, readBrief, saveBrief } = await import('../../src/lib/server/brief.ts');
const { readEntries, saveEntries } = await import('../../src/lib/server/entries.ts');
const { checkProject, getHandoff, writeHandoff } = await import('../../src/lib/server/handoff.ts');
const { addFindings, draftText, listProposals, proposeEdit, proposeRule, leaveAsQuestion, listRejected, resolveProposal, viewProposals } = await import('../../src/lib/server/proposals.ts');
const { hasSecret } = await import('../../src/lib/server/secrets.ts');
const { addQuestion, answerQuestion, listQuestions, removeQuestion, setBlocking } = await import('../../src/lib/server/questions.ts');
const { readVariables, serializeVariables, validateVariables, variableEdit } = await import('../../src/lib/server/variables.ts');
const { addVariable, editVariable, removeVariable } = await import('../../src/lib/server/variable-edit.ts');
const snapshot = await import('../../src/lib/server/snapshot.ts');
const { runValidation } = await import('../../src/lib/server/validation.ts');

const source = path.resolve(import.meta.dirname, '../fixture/.northvow');
const LOCAL = ['.cache', 'chat', 'debug'].map((d) => path.join(source, d));
const disk = (p: string) => readFile(path.join(dir, p), 'utf8');

beforeEach(async () => {
	for (const name of await readdir(root)) await rm(path.join(root, name), { recursive: true, force: true });
	await cp(source, dir, { recursive: true, filter: (p) => !LOCAL.includes(p) });
});
after(() => rm(root, { recursive: true, force: true }));

async function assertValid() {
	const result = await runValidation();
	assert.deepEqual(result.checks.filter((c) => !c.ok), []);
	assert.equal(result.ok, true);
}

test('a broken variables.json does not stop reading the project', async () => {
	await writeFile(path.join(dir, 'variables.json'), '{');
	const p = await files.getProject();
	assert.equal(p.name, 'NorthVow');
	await assert.rejects(readVariables(), /not valid JSON/);
});

test('rejects paths outside .northvow, also through junctions', async () => {
	const outside = path.join(root, 'outside');
	await mkdir(outside, { recursive: true });
	await writeFile(path.join(outside, 'secret.md'), 'secret');
	await symlink(outside, path.join(dir, 'link'), 'junction');
	for (const p of ['../outside/secret.md', 'functions/../../outside/secret.md', path.join(outside, 'secret.md'), 'link/secret.md', 'link/new.md']) {
		await assert.rejects(files.readProjectFile(p), /outside \.northvow/, p);
		await assert.rejects(files.writeProjectFile(p, 'x'), /outside \.northvow/, p);
	}
	await assert.rejects(files.createFolder('link', 'x', ''), /outside \.northvow/);
	await assert.rejects(files.createFolder('..', 'x', ''), /outside \.northvow/);
	assert.deepEqual(await readdir(outside), ['secret.md']);
	assert.ok(!(await files.getProject()).root.children.some((c) => c.name === 'link'));
	await assert.rejects(files.readProjectFile('.cache/x.json'), /reserved/);
	await assert.rejects(files.writeProjectFile('CHAT/x.md', 'x'), /reserved/);
});

test('images: no text when reading and no writing', async () => {
	const img = 'screens/map/map.svg';
	const f = await files.readProjectFile(img);
	assert.equal(f.raw, '');
	assert.equal(f.type, 'image');
	await assert.rejects(files.writeProjectFile(img, 'x'), /text files/);
	await assert.rejects(files.readImage('project.md'), /images/);
});

test('writing preserves CRLF or LF and leaves no temp files', async () => {
	await writeFile(path.join(dir, 'note.md'), '# Vision\r\n\r\nOne\r\n');
	await files.writeProjectFile('note.md', '# Vision\n\nTwo {{llm.url}}\n');
	assert.equal(await disk('note.md'), '# Vision\r\n\r\nTwo {{llm.url}}\r\n');
	await writeFile(path.join(dir, 'note.md'), '# Vision\n');
	const out = await files.writeProjectFile('note.md', '# Vision\r\nThree {{llm.url}} {{nothing}}\r\n');
	assert.equal(out.raw, '# Vision\nThree {{llm.url}} {{nothing}}\n');
	assert.equal(out.resolved, '# Vision\nThree http://127.0.0.1:8080/v1 {{nothing}}\n');
	assert.deepEqual(await readdir(path.join(dir, '.cache')), []);
});

test('invalid folder names', async () => {
	for (const name of ['a*b', 'CON', 'nul.txt', 'end.', '..', '.git', 'a`b']) {
		await assert.rejects(files.writeProjectFile(`${name}/x.md`, 'x'), name === '..' ? /outside/ : /is not valid/, name);
	}
	await assert.rejects(files.createFolder('', '??', ''), /letters or numbers/);
	await assert.rejects(files.createFolder('', 'Debug', ''), /reserved/);
	await assert.rejects(files.createFolder('', 'functions', ''), /already exists/);
	await assert.rejects(files.createFolder('nothing', 'x', ''), /does not exist/);
	await assertValid();
});

test('variables: round trip and validation', async () => {
	const list = await readVariables();
	const more = [...list, { id: 'v9', key: 'ui.levels', value: ['ñ', { a: null }], type: 'array', description: 'Year' }];
	await files.writeProjectFile('variables.json', serializeVariables(more));
	assert.deepEqual(await readVariables(), more);
	assert.ok((await disk('variables.json')).includes('"value": ["ñ",{"a":null}]'));
	const v = { id: 'a', key: 'k', value: 1, type: 'number', description: '' };
	assert.throws(() => validateVariables([v, { ...v, id: 'b' }]), /key "k" is repeated/);
	assert.throws(() => validateVariables([v, { ...v, key: 'b' }]), /id "a" is repeated/);
	assert.throws(() => validateVariables([{ ...v, key: ' ' }]), /has no key/);
	assert.throws(() => validateVariables([{ ...v, value: '1' }]), /is not of type number/);
	assert.throws(() => validateVariables([{ ...v, value: null, type: 'object' }]), /is not of type object/);
	const env = { id: 'e', key: 'API_KEY', value: null, type: 'env', description: '' };
	assert.deepEqual(validateVariables([env]), [env]);
	assert.throws(() => validateVariables([{ ...env, value: 'x' }]), /only its name/);
	assert.throws(() => validateVariables([{ ...env, key: 'a.b' }]), /is not a valid/);
	assert.throws(() => validateVariables([null]), /has no key/);
	await assert.rejects(files.writeProjectFile('variables.json', '{'), /not valid JSON/);
	await assert.rejects(files.writeProjectFile('variables.json', '{}'), /must be a list/);
	await assert.rejects(files.writeProjectFile('other.json', '{'), /not valid JSON/);
	assert.deepEqual(await readVariables(), more);
});

test('project documents survive reading and saving without changes', async () => {
	for (const kind of ['rules'] as const) {
		const before = await disk(`${kind}.md`);
		await saveEntries(kind, await readEntries(kind));
		const quoted = (s: string) => s.replace(/`/g, '');
		assert.equal(quoted(await disk(`${kind}.md`)), quoted(before));
	}
	const before = await disk('project.md');
	await saveBrief((await readBrief()).brief);
	assert.equal(await disk('project.md'), before);
});

test('entries: notes, code blocks and duplicates', async () => {
	await writeFile(path.join(dir, 'rules.md'), '# Rules\n\n## A\n- reason: x\n\nnote\n\n```md\n## not an entry\n```\n');
	const [a, ...rest] = await readEntries('rules');
	assert.equal(rest.length, 0);
	assert.equal(a.fields.reason, 'x');
	assert.match(a.notes, /^note[\s\S]*## not an entry/);
	await assert.rejects(saveEntries('rules', [a, { ...a, title: 'a' }]), /repeated/);
	await assert.rejects(saveEntries('rules', [{ ...a, title: ' ' }]), /has no title/);
});

test('AGENTS.md: keeps what is foreign, does not change on repeat and respects CRLF', async () => {
	const agents = path.join(root, 'AGENTS.md');
	const read = (p = agents) => readFile(p, 'utf8');
	await writeHandoff(true);
	assert.deepEqual((await readdir(root)).sort(), ['.northvow', 'AGENTS.md'], 'it does not create a CLAUDE.md that did not exist');
	await writeFile(agents, '# Mine\r\n\r\nText\r\n');
	await writeFile(path.join(root, 'CLAUDE.md'), '# Claude\n');
	assert.deepEqual([(await getHandoff()).state, (await getHandoff()).claude], ['new', 'missing']);
	const done = await writeHandoff(true);
	assert.deepEqual([done.state, done.claude], ['current', 'ok']);
	assert.equal(await read(path.join(root, 'CLAUDE.md')), '@AGENTS.md\n\n# Claude\n');
	const first = await read();
	assert.ok(first.startsWith('# Mine\r\n\r\nText\r\n\r\n<!-- northvow:start'));
	assert.equal(first.split('\n').length, first.split('\r\n').length);
	await writeFile(agents, `${first}\r\nAfter\r\n`);
	await writeHandoff(true);
	assert.equal(await read(), `${first}\r\nAfter\r\n`);
	await saveEntries('rules', [{ title: 'New rule', fields: { scope: 'src/**', check: 'npm test' }, notes: '' }]);
	assert.equal((await getHandoff()).state, 'changed');
	await writeHandoff(false);
	const last = await read();
	assert.match(last, /When touching `src\/\*\*`:\r\n\r\n- New rule \(verify with `npm test`\)/);
	assert.ok(last.endsWith('\r\nAfter\r\n'));
	await writeFile(agents, last.replace('<!-- northvow:end -->', ''));
	await assert.rejects(writeHandoff(false), /markers/);
	assert.equal(await read(), last.replace('<!-- northvow:end -->', ''));
});

test('secrets: they block generation and there are no obvious false alarms', async () => {
	assert.ok(hasSecret('key ghp_' + 'a1B2'.repeat(9)));
	assert.ok(hasSecret('postgres://ana:s3cret@host/db'));
	assert.ok(!hasSecret('http://127.0.0.1:8080/v1'));
	const v = { id: 'a', key: 'db.password', value: 'x', type: 'string', description: '' };
	assert.ok(hasSecret(v));
	assert.ok(!hasSecret({ ...v, key: 'max_tokens', value: 200, type: 'number' }));
	await files.writeProjectFile('note.md', '# Note\n\nsk-proj-' + 'abcd1234'.repeat(4));
	await assert.rejects(writeHandoff(false), /note\.md, line 3/);
	assert.ok(!(await readdir(root)).includes('AGENTS.md'));
});

test('tree: titles, descriptions, relations, covers and local folders', async () => {
	await mkdir(path.join(dir, 'debug'));
	await writeFile(path.join(dir, 'mine.local.json'), '{}');
	await writeFile(path.join(dir, 'data/note.md'), '# Note\n\nFirst paragraph.\n');
	const p = await files.getProject();
	assert.deepEqual([p.name, p.type, p.missing], ['NorthVow', 'Tool', false]);
	assert.equal(p.root.mainDoc, 'project.md');
	assert.match(p.root.description, /^Local web/);
	// The order follows the index in project.md, not the alphabetical one.
	assert.deepEqual(p.root.children.map((c) => c.name), ['vision', 'users', 'functions', 'screens', 'data']);
	assert.ok(!p.paths.includes('mine.local.json'));
	const map = p.root.children[3].children[0];
	assert.deepEqual([map.title, map.image], ['Project map', 'screens/map/map.svg']);
	assert.equal(map.files.find((f) => f.type === 'image')!.description, 'Example map');
	const doc = (x: string) => p.docs.find((d) => d.path === x)!;
	assert.deepEqual(doc('functions/chat/chat.md').variables, ['llm.url', 'llm.model']);
	assert.equal(doc('data/note.md').description, 'First paragraph.', 'without metadata the first paragraph is used');
});

test('folders: generated indexes, renaming with its links and trash', async () => {
	assert.deepEqual(await files.createFolder('', 'The lighthouse', 'Style: visual.'), { path: 'the-lighthouse' });
	assert.equal(await disk('the-lighthouse/the-lighthouse.md'), '---\ndescription: "Style: visual."\n---\n\n# The lighthouse\n');
	assert.match(await disk('project.md'), /- \[Data\][^\n]*\n- \[The lighthouse\]\(the-lighthouse\/the-lighthouse\.md\): Style: visual\.\n/);
	await files.createFolder('the-lighthouse', 'Beam', 'How it is aimed');
	assert.match(await disk('the-lighthouse/the-lighthouse.md'), /## Index\n\n- \[Beam\]\(beam\/beam\.md\): How it is aimed\n$/);
	assert.doesNotMatch(await disk('project.md'), /Beam/, 'each index only lists its direct children');
	await files.writeProjectFile('data/note.md', '---\ndescription: Note\n---\n\n# Note\n\n[beam](../the-lighthouse/beam/beam.md#x) [outside](https://e.com)\n');
	await files.writeProjectFile('the-lighthouse/beam/beam.md', '---\ndescription: Beam\n---\n\n# Beam\n\n[note](../../data/note.md)\n');

	assert.deepEqual(await files.updateFolder('the-lighthouse', { title: 'The tower', description: 'Tall', parent: 'screens' }), { path: 'screens/the-tower' });
	assert.match(await disk('screens/the-tower/the-tower.md'), /^---\ndescription: Tall\n---\n\n# The tower\n/);
	const note = await disk('data/note.md');
	assert.match(note, /\]\(\.\.\/screens\/the-tower\/beam\/beam\.md#x\) \[outside\]\(https:\/\/e\.com\)/);
	assert.match(await disk('screens/the-tower/beam/beam.md'), /\]\(\.\.\/\.\.\/\.\.\/data\/note\.md\)/);
	assert.doesNotMatch(await disk('project.md'), /lighthouse/);
	await assertValid();
	await assert.rejects(files.updateFolder('screens', { title: 'Screens', description: '', parent: 'screens/map' }), /inside itself/);
	await assert.rejects(files.updateFolder('data', { title: 'Vision', description: '', parent: '' }), /already exists/);

	const { trash } = await files.removePath('screens/the-tower');
	assert.match(await readFile(path.join(root, trash, 'the-tower.md'), 'utf8'), /# The tower/);
	assert.doesNotMatch(await disk('screens/screens.md'), /tower/);
	await assert.rejects(files.removePath(''), /cannot be removed/);
});

test('images: saved in the folder, linked and removed', async () => {
	const png = new Uint8Array([137, 80, 78, 71, 0]);
	assert.deepEqual(await files.addImage('data', 'My Photo.PNG', 'At [night]', png), { path: 'data/my-photo.png' });
	assert.deepEqual(await files.addImage('data', 'my photo.png', '', png), { path: 'data/my-photo-2.png' });
	const text = await disk('data/data.md');
	assert.match(text, /## How it will look\n\n!\[At night\]\(my-photo\.png\)\n\n!\[My photo\]\(my-photo-2\.png\)\n\n## Acceptance/);
	await assert.rejects(files.addImage('data', 'x.exe', '', png), /image format/);
	await assertValid();
	await files.removePath('data/my-photo.png');
	await files.removePath('data/my-photo-2.png');
	assert.doesNotMatch(await disk('data/data.md'), /my-photo/);
});

test('new project: deduced draft, template and creation from scratch', async () => {
	await rm(dir, { recursive: true });
	await writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'shop', description: 'It sells.', scripts: { test: 'x', build: 'y' } }));
	const project = await files.getProject();
	assert.deepEqual([project.missing, project.paths], [true, []]);
	assert.deepEqual([await listQuestions(), await readEntries('rules')], [[], []]);
	const draft = await readBrief();
	assert.deepEqual([draft.exists, draft.sources, draft.brief.name, draft.brief.description], [false, ['package.json'], 'shop', 'It sells.']);
	await assert.rejects(writeHandoff(false), /Create the project first/);
	await assert.rejects(createProject('X', 'Y', 'Other'), /Choose/);
	await mkdir(path.join(dir, 'look'), { recursive: true });
	await writeFile(path.join(dir, 'look/look.md'), '# Mine\n');
	await createProject('Last Light', 'A game: with a lighthouse', 'Game');
	const p = await files.getProject();
	assert.deepEqual([p.name, p.type, p.root.description], ['Last Light', 'Game', 'A game: with a lighthouse']);
	assert.deepEqual(p.root.children.map((c) => c.title), ['Vision', 'Player', 'Mechanics', 'World', 'Economy', 'Mine', 'Technology']);
	assert.match(await disk('project.md'), /## Commands\n\n- Tests: `npm run test`/);
	await assert.rejects(createProject('X', 'Y', 'Game'), /already created/);
	const { brief } = await readBrief();
	const saved = await saveBrief({ ...brief, outOfScope: '- One\n## Two', extra: 'loose\n\n## Mine\n\ntext' });
	assert.equal(saved.outOfScope, '- One\n### Two');
	assert.equal(saved.extra, 'loose\n\n## Mine\n\ntext');
	const text = await disk('project.md');
	assert.match(text, /## Index\n\n- \[Vision\]/);
	assert.deepEqual(await saveBrief(saved), saved);
	assert.equal(await disk('project.md'), text);
});

test('questions: outside the documents until they are answered', async () => {
	const body = 'Context\n## not a question\n\\# literal\n\n- a';
	const a = await addQuestion('One?', body, true);
	const b = await addQuestion('Two?', '');
	const c = await addQuestion('Three?', '');
	assert.deepEqual(await listQuestions(), [a, b, c]);
	assert.deepEqual([a.body, a.blocking, b.blocking], [body, true, false]);
	assert.ok(!(await files.getProject()).paths.some((p) => p.includes('question') && !p.startsWith('functions/')));
	await setBlocking(a.id, false);
	assert.deepEqual(await listQuestions(), [{ ...a, blocking: false }, b, c]);
	await assert.rejects(addQuestion('Two?', ''), /already/);
	await assert.rejects(addQuestion('a\n## b', ''), /one line/);
	await assert.rejects(answerQuestion(a.id, 'x', 'rules.md'), /folder document/);
	await assert.rejects(answerQuestion(a.id, 'x', 'nothing.md'), { code: 'ENOENT' });
	await assert.rejects(answerQuestion(a.id, '## x', 'data/data.md'), /titles/);
	const crlf = (await disk('data/data.md')).replace(/\n/g, '\r\n');
	await writeFile(path.join(dir, 'data/data.md'), crlf);
	await answerQuestion(a.id, 'It is stored in Git.\nIt travels with the project.', 'data/data.md');
	assert.equal((await disk('data/data.md')).replace('It is stored in Git.\r\nIt travels with the project.\r\n\r\n', ''), crlf, 'it only adds its paragraph');
	await assert.rejects(answerQuestion(a.id, 'x', 'data/data.md'), /no longer/);
	assert.deepEqual(await removeQuestion(b.id), [c]);
	await removeQuestion(c.id);
	await assertValid();
});

test('variables: one cell at a time, and changing the key updates its quotes', async () => {
	const count = (await readVariables()).length;
	await addVariable({ key: 'lighthouse.battery', value: 40, type: 'number', unit: 's', description: 'Light' });
	await assert.rejects(addVariable({ key: 'lighthouse.battery' }), /repeated/);
	const id = (await readVariables()).at(-1)!.id;
	await editVariable(id, { value: 60, type: 'number' });
	await editVariable('v1', { key: 'ai.url' });
	assert.match(await disk('functions/chat/chat.md'), /by default \{\{ai\.url\}\}/);
	assert.deepEqual((await readVariables()).at(-1), { id, key: 'lighthouse.battery', value: 60, type: 'number', unit: 's', description: 'Light' });
	await assert.rejects(editVariable('v1', { key: 'lighthouse.battery' }), /repeated/);
	assert.match(await disk('functions/chat/chat.md'), /\{\{ai\.url\}\}/, 'if it fails, the documents do not change');
	const text = await disk('variables.json');
	const apply = (e: ReturnType<typeof variableEdit>) => JSON.parse(text.replace(e!.before!, () => e!.after)).variables.at(-1);
	assert.equal(apply(variableEdit(text, 'lighthouse.battery', { value: 45 })).value, 45);
	assert.deepEqual([apply(variableEdit(text, 'fresh', { value: 'x' })).key, variableEdit(text, 'lighthouse.battery', { value: 60 })], ['fresh', null]);
	assert.throws(() => variableEdit(text, 'NORTHVOW_ROOT', { value: 'x' }), /has no value/);
	assert.equal((await removeVariable(id)).length, count);
});

test('search ignores accents and case, folders first', async () => {
	const hits = await files.searchProject('FUNCTIONS');
	assert.deepEqual([hits[0].kind, hits[0].path], ['folder', 'functions']);
	const order = hits.map((h) => ['folder', 'document', 'content'].indexOf(h.kind));
	assert.deepEqual(order, order.toSorted());
	const line = (await files.searchProject('the áddress KEEPS')).find((h) => h.kind === 'content')!;
	assert.equal(line.path, 'screens/map/map.md');
	assert.match(line.snippet, /address/);
	assert.deepEqual(await files.searchProject('  '), []);
	assert.ok((await files.searchProject('e')).length <= 100);
});

test('AGENTS.md: folder index, values and environment variables, without the doubts', async () => {
	await addQuestion('What color?', '', false);
	const { block, documents } = await getHandoff();
	assert.match(block, /- Data: What \.northvow stores[^\n]* → `\.northvow\/data\/data\.md`/);
	assert.doesNotMatch(block, /screens\/map|rules\.md|description:/);
	assert.match(block, /- `\{\{llm\.url\}\}` = `http:/);
	assert.match(block, /- `NORTHVOW_ROOT`: /);
	assert.doesNotMatch(block, /color/);
	assert.ok((await checkProject()).some((i) => !i.blocking && i.text === 'Unanswered: What color?'));
	assert.ok(documents.some((d) => d.path === 'functions/chat/chat.md'));
	const many = Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, key: `m.${i}`, value: i, type: 'number', description: '' }));
	await files.writeProjectFile('variables.json', serializeVariables([...(await readVariables()), ...many]));
	await files.writeProjectFile('data/note.md', `# Note\n\n${many.map((v) => `{{${v.key}}}`).join(' ')}\n`);
	assert.match((await getHandoff()).block, /live in `\.northvow\/variables\.json`/);
});

test('proposals: nothing is written until they are accepted, and all or nothing', async () => {
	const before = await disk('rules.md');
	const a = await proposeRule('Rule A', { reason: 'just because', other: 'x' });
	const b = await proposeRule('Rule B', {});
	await assert.rejects(proposeRule('rule a', {}), /already/);
	assert.equal(await disk('rules.md'), before);
	assert.deepEqual(await resolveProposal(b.id, false), [a]);
	assert.deepEqual(await resolveProposal(a.id, true), []);
	assert.equal((await readEntries('rules')).at(-1)!.fields.reason, 'just because');
	assert.match(await disk('rules.md'), /^---\ndescription: /, 'it keeps the metadata');
	await assert.rejects(resolveProposal(a.id, true), /no longer/);

	await proposeEdit('s1', 'Create', '', { path: 'fresh/fresh.md', before: null, after: '# Fresh\n\nOne\n' });
	const p = await proposeEdit('s1', 'Change', '', { path: 'fresh/fresh.md', before: 'One', after: 'Two' });
	assert.equal((await listProposals()).length, 1, 'the changes to one file go together');
	assert.deepEqual([await draftText('fresh/fresh.md', 's1'), await draftText('fresh/fresh.md', null)], ['# Fresh\n\nTwo\n', '']);
	await resolveProposal(p.id, true);
	assert.equal(await disk('fresh/fresh.md'), '# Fresh\n\nTwo\n');

	const text = await disk('data/data.md');
	await addFindings([{ kind: 'conflict', title: 'Clash', why: '', quotes: [{ path: 'data/data.md', text: '' }], edits: [
		{ path: 'data/data.md', before: '# Data', after: '# Others' }, { path: 'fresh/fresh.md', before: 'no longer there', after: 'x' }
	] }], []);
	const [c] = await listProposals();
	assert.ok((await checkProject()).some((i) => i.blocking && i.text.includes('Clash')));
	await assert.rejects(resolveProposal(c.id, true), /no longer fits/);
	assert.equal(await disk('data/data.md'), text);
	assert.equal((await listProposals()).length, 1);
	await resolveProposal(c.id, false);
	assert.deepEqual((await listRejected()).map((r) => r.title), ['Rule B', 'Clash']);
	await addFindings([{ kind: 'conflict', title: 'clash', why: '' }], []);
	assert.deepEqual(await listProposals(), [], 'it does not insist on what was rejected');
});

test('proposals: rejection by the quoted phrase, stale warnings and moving to Questions', async () => {
	await files.writeProjectFile('data/gas.md', '# Gas\n\nLasts **40** seconds.\n\nCosts 5.\n');
	const quotes = [{ path: 'data/gas.md', text: 'Lasts 40 seconds' }];
	const edit = (before: string, after: string) => ({ path: 'data/gas.md', before, after });
	const add = (title: string, more = {}) => addFindings([{ kind: 'friction', title, why: 'Because', quotes, ...more }], []);
	await add('Too short');
	await resolveProposal((await listProposals())[0].id, false);
	await add('The duration is brief', { quotes: [{ path: 'data/gas.md', text: 'Lasts **40** seconds.' }] });
	assert.deepEqual(await listProposals(), [], 'it is the same note in other words');
	await add('Another kind', { kind: 'conflict', edits: [edit('Costs 5', 'Costs 6')] });
	await add('Another phrase', { quotes: [{ path: 'data/gas.md', text: 'Costs 5.' }], edits: [edit('Costs 5', 'Costs 7')] });
	const [a, b] = await viewProposals();
	assert.deepEqual([a.stale, b.stale], [undefined, undefined]);
	assert.deepEqual((await resolveProposal(a.id, true)).map((p) => p.stale), ['change'], 'accepting one warns on the one that no longer fits');
	await resolveProposal(b.id, false);

	await files.writeProjectFile('data/gas.md', '# Gas\n\nLasts 60 seconds.\n');
	assert.ok(!(await listRejected()).some((r) => r.title === 'Too short'), 'if the text changes, the rejection expires');
	await add('Too short');
	assert.equal((await viewProposals())[0].stale, 'quote');

	await add('The gas clashes', { kind: 'conflict', quotes: [{ path: 'data/gas.md', text: 'Lasts 60 seconds.' }] });
	const last = (await listProposals()).at(-1)!;
	assert.equal((await leaveAsQuestion(last.id)).length, 1);
	const q = (await listQuestions()).find((x) => x.title === 'The gas clashes')!;
	assert.deepEqual([q.blocking, q.body], [true, 'Because\n\n- [data/gas.md](/?open=data%2Fgas.md&quote=Lasts%2060%20seconds.): "Lasts 60 seconds."']);
	await add('The gas clashes');
	assert.equal((await listProposals()).length, 1, 'it is already in Questions');
	await assert.rejects(leaveAsQuestion(last.id), { status: 404 });
	await removeQuestion(q.id);
	await resolveProposal((await listProposals())[0].id, false);
});

test('what changed: the index, whitespace and empty folders do not count', async () => {
	const before = await snapshot.currentTexts();
	await files.createFolder('data', 'Empty', 'Nothing yet');
	await writeFile(path.join(dir, 'vision/vision.md'), (await disk('vision/vision.md')).replace(/\n/g, ' \r\n'));
	assert.deepEqual(snapshot.compare(before, await snapshot.currentTexts()), []);
	await editVariable('v2', { value: 'other' });
	await files.writeProjectFile('data/data.md', (await disk('data/data.md')).replace('# Data\n', '# Data\n\nNew.\n'));
	const changes = snapshot.compare(before, await snapshot.currentTexts());
	assert.deepEqual(changes.find((c) => c.path === 'variables.json')!.variables.map((v) => v.text), ['llm.model goes from example-model to other']);
	assert.deepEqual(changes.find((c) => c.path === 'data/data.md')!.added, ['New.']);
	assert.equal(changes.length, 2);
});

test('checks: commands, keys, links and metadata', async () => {
	await assertValid();
	await writeFile(path.join(root, 'package.json'), '{"scripts":{"check":"x"}}');
	await writeFile(path.join(dir, 'orphan.md'), '---\ncover: nothing.png\n---\n[x](broken.md) `[y](example.md)` {{nothing}} `{{example}}`');
	await writeFile(path.join(dir, 'data/unlinked.png'), 'x');
	await mkdir(path.join(dir, 'no-doc'));
	const texts = (await checkProject()).map((i) => i.text).join('\n');
	assert.match(texts, /"npm test" does not exist/);
	assert.match(texts, /"npm run build" does not exist/);
	assert.doesNotMatch(texts, /npm run check|example/);
	assert.match(texts, /\{\{nothing\}\} does not exist and is cited in orphan\.md/);
	assert.match(texts, /orphan\.md links to broken\.md/);
	assert.match(texts, /orphan\.md has no "description"/);
	assert.match(texts, /cover of orphan\.md/);
	assert.match(texts, /No document shows the image data\/unlinked\.png/);
	assert.match(texts, /no-doc does not have its document/);
	assert.equal((await runValidation()).ok, false);
	assert.deepEqual(files.linksIn('a/b.md', '[x](../c.md#d) [w](https://e.com)'), ['c.md']);
});
