import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';

// PROJECTBOOK_ROOT is read at import time: first the temp folder, then the modules.
const root = await mkdtemp(path.join(os.tmpdir(), 'projectbook-test-'));
const dir = path.join(root, '_projectbook');
process.env.PROJECTBOOK_ROOT = root;
const files = await import('../../src/lib/server/files.ts');
const { createProject, readBrief, saveBrief } = await import('../../src/lib/server/brief.ts');
const { dropDraft, listDrafts, proposeDesign, readDesign, saveDesign, saveDraft, talkOver } = await import('../../src/lib/server/design.ts');
const { readEntries, saveEntries } = await import('../../src/lib/server/entries.ts');
const { checkProject, getHandoff, writeHandoff } = await import('../../src/lib/server/handoff.ts');
const { addFindings: store, draftText, listProposals, listTaken, proposeEdit, proposeRename, proposeRule, leaveAsQuestion, listRejected, resolveProposal, undoProposal, viewProposals } = await import('../../src/lib/server/proposals.ts');
const { hasSecret } = await import('../../src/lib/server/secrets.ts');
const { addQuestion, answerQuestion, listQuestions, changeQuestion, prepared, removeQuestion, settledInChat, undoQuestion } = await import('../../src/lib/server/questions.ts');
const { searchAll } = await import('../../src/lib/server/search.ts');
const { readVariables, serializeVariables, validateVariables, variableEdit } = await import('../../src/lib/server/variables.ts');
const { addVariable, editVariable, removeVariable } = await import('../../src/lib/server/variable-edit.ts');
const { placesOfVariable, proposePlaces } = await import('../../src/lib/server/variable-places.ts');
const { STARTER_CSS } = await import('../../src/lib/design.ts');
const { linksIn } = await import('../../src/lib/markdown.ts');
const snapshot = await import('../../src/lib/server/snapshot.ts');
const { runValidation } = await import('../../src/lib/server/validation.ts');

const source = path.resolve(import.meta.dirname, '../fixture/_projectbook');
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
	assert.equal(p.name, 'Projectbook');
	await assert.rejects(readVariables(), /not valid JSON/);
});

test('rejects paths outside _projectbook, also through junctions', async () => {
	const outside = path.join(root, 'outside');
	await mkdir(outside, { recursive: true });
	await writeFile(path.join(outside, 'secret.md'), 'secret');
	await symlink(outside, path.join(dir, 'link'), 'junction');
	for (const p of ['../outside/secret.md', 'functions/../../outside/secret.md', path.join(outside, 'secret.md'), 'link/secret.md', 'link/new.md']) {
		await assert.rejects(files.readProjectFile(p), /outside _projectbook/, p);
		await assert.rejects(files.writeProjectFile(p, 'x'), /outside _projectbook/, p);
	}
	await assert.rejects(files.createFolder('link', 'x', ''), /outside _projectbook/);
	await assert.rejects(files.createFolder('..', 'x', ''), /outside _projectbook/);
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

test('a value written by hand that is already a variable only warns', async () => {
	await files.writeProjectFile('note.md', '---\ndescription: x\n---\n\n# Note\n\nIt calls http://127.0.0.1:8080/v1 first.\n');
	const found = (await checkProject()).filter((i) => i.check === 'Variables');
	assert.deepEqual(found.map((i) => [i.blocking, i.text]), [[false, '"http://127.0.0.1:8080/v1" is written by hand in note.md and is already {{llm.url}}.']]);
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
	assert.deepEqual((await readdir(root)).sort(), ['AGENTS.md', '_projectbook'], 'it does not create a CLAUDE.md that did not exist');
	await writeFile(agents, '# Mine\r\n\r\nText\r\n');
	await writeFile(path.join(root, 'CLAUDE.md'), '# Claude\n');
	assert.deepEqual([(await getHandoff()).state, (await getHandoff()).claude], ['new', 'missing']);
	const done = await writeHandoff(true);
	assert.deepEqual([done.state, done.claude], ['current', 'ok']);
	assert.equal(await read(path.join(root, 'CLAUDE.md')), '@AGENTS.md\n\n# Claude\n');
	const first = await read();
	assert.ok(first.startsWith('# Mine\r\n\r\nText\r\n\r\n<!-- projectbook:start'));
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
	await writeFile(agents, last.replace('projectbook:start', 'northvow:start').replace('projectbook:end', 'northvow:end'));
	await writeHandoff(false);
	assert.equal(await read(), last, 'the block with the old name of the app is replaced');
	await writeFile(agents, last.replace('<!-- projectbook:end -->', ''));
	await assert.rejects(writeHandoff(false), /markers/);
	assert.equal(await read(), last.replace('<!-- projectbook:end -->', ''));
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
	assert.deepEqual([p.name, p.type, p.missing], ['Projectbook', 'Tool', false]);
	assert.equal(p.root.mainDoc, 'project.md');
	assert.match(p.root.description, /^Local web/);
	// The order follows the index in project.md, not the alphabetical one.
	assert.deepEqual(p.root.children.map((c) => c.name), ['vision', 'personas', 'functions', 'screens', 'data']);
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
	assert.deepEqual(p.root.children.map((c) => c.title), ['Vision', 'Personas', 'Player', 'Mechanics', 'World', 'Economy', 'Mine', 'Technology']);
	assert.match(await disk('README.md'), /^# What is this folder\?/);
	assert.ok(!p.paths.includes('README.md'), 'it explains the folder, it is not part of the project');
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

const doubt = (title: string, body = '', target = '') => ({ title, body, target, from: 'review' as const });

test('questions: outside the documents until they are answered', async () => {
	const body = 'Context\n## not a question\n\n- a';
	const a = await addQuestion(doubt('One?', body, 'data/data.md'));
	const b = await addQuestion(doubt('Two?'));
	assert.deepEqual(await listQuestions(), [a, b]);
	assert.deepEqual([a.body, a.answers], [body, []]);
	assert.ok(!(await files.getProject()).paths.some((p) => p.includes('question') && !p.startsWith('functions/')));
	await assert.rejects(addQuestion(doubt('Two?')), /already/);
	await assert.rejects(answerQuestion(b.id, 'x'), /where this answer goes/);
	await assert.rejects(answerQuestion(a.id, '## x'), /titles/);
	const blocking = async () => (await checkProject()).filter((i) => i.check === 'Questions resolved').map((i) => i.blocking);
	assert.deepEqual(await blocking(), [true, true]);
	assert.equal((await changeQuestion(b.id, { blocks: false }))[1].blocks, false);
	assert.deepEqual(await blocking(), [true, false], 'one that can wait only warns');
	const crlf = (await disk('data/data.md')).replace(/\n/g, '\r\n');
	await writeFile(path.join(dir, 'data/data.md'), crlf);
	await answerQuestion(a.id, 'It is stored in Git.\nIt travels with the project.');
	assert.equal((await disk('data/data.md')).replace('It is stored in Git.\r\nIt travels with the project.\r\n\r\n', ''), crlf, 'it only adds its paragraph');
	await assert.rejects(answerQuestion(a.id, 'x'), /no longer/);
	assert.deepEqual(await removeQuestion(b.id), []);
	assert.deepEqual(await prepared(b.id, { answers: [] }), [], 'preparing it does not bring it back');
	await assertValid();
});

test('questions: a suggested answer takes the place of what was in doubt', async () => {
	await files.writeProjectFile('data/gas.md', '# Gas\n\nLasts 40 seconds.\n');
	const answers = [{ label: '60', text: 'Lasts 60 seconds.', replaces: 'Lasts 40 seconds.' }, { label: 'No limit', text: 'It never ends.', replaces: '' }];
	const q = await addQuestion(doubt('How long?', '', 'data/gas.md'));
	await prepared(q.id, { title: 'How long does it last?', target: 'data/gas.md', answers });
	await files.writeProjectFile('data/gas.md', '# Gas\n\nLasts 50 seconds.\n');
	await assert.rejects(answerQuestion(q.id, answers[0].text), { status: 409 });
	assert.equal((await listQuestions()).length, 1, 'if writing fails, the question stays');
	await files.writeProjectFile('data/gas.md', '# Gas\n\nLasts 40 seconds.\n');
	await answerQuestion(q.id, answers[0].text);
	assert.equal(await disk('data/gas.md'), '# Gas\n\nLasts 60 seconds.\n');
	assert.deepEqual(await listQuestions(), []);

	// Taking it back, only while the document stays the same.
	assert.equal((await undoQuestion(q.id))[0].id, q.id);
	assert.equal(await disk('data/gas.md'), '# Gas\n\nLasts 40 seconds.\n');
	await assert.rejects(undoQuestion(q.id), { status: 409 });
	await answerQuestion(q.id, answers[0].text);
	await files.writeProjectFile('data/gas.md', '# Gas\n\nSomething else.\n');
	await assert.rejects(undoQuestion(q.id), /has changed/);
	assert.equal(await disk('data/gas.md'), '# Gas\n\nSomething else.\n');
	const [x, y] = [await addQuestion(doubt('X?')), await addQuestion(doubt('Y?'))];
	await removeQuestion(x.id);
	assert.deepEqual((await undoQuestion(x.id)).map((q) => q.title), ['X?', 'Y?'], 'it goes back to its place');

	// Accepting what was proposed while talking about it answers it.
	await changeQuestion(y.id, { talk: 'session' });
	await proposeEdit('session', 'Change', 'w', { path: 'data/gas.md', before: 'Something else.', after: 'Done.' });
	await resolveProposal((await listProposals()).find((p) => p.session === 'session')!.id, true);
	assert.deepEqual((await listQuestions()).map((q) => q.title), ['X?']);
	await settledInChat('other');
	assert.equal((await listQuestions()).length, 1);
});

test('questions written by hand in the old file are not lost', async () => {
	await mkdir(path.join(dir, '.cache/questions'), { recursive: true });
	await writeFile(path.join(dir, '.cache/questions/questions.md'), '# Open questions\n\n## One?\n\n- Blocking: yes\n\nWhy\n\\## x\n\n## Two?\n');
	assert.deepEqual((await listQuestions()).map((q) => [q.title, q.body, q.from]), [['One?', 'Why\n## x', 'person'], ['Two?', '', 'person']]);
	assert.deepEqual((await removeQuestion('old-0')).map((q) => q.title), ['Two?']);
	assert.deepEqual((await listQuestions()).map((q) => q.title), ['Two?']);
	await writeFile(path.join(dir, '.cache/questions/questions.json'), '[');
	await assert.rejects(addQuestion(doubt('New?')), /damaged/);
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
	assert.throws(() => variableEdit(text, 'PROJECTBOOK_ROOT', { value: 'x' }), /has no value/);
	assert.equal((await removeVariable(id)).length, count);
});

test('variables: a value becomes its key where the person chooses, and back', async () => {
	await files.writeProjectFile('data/hero.md', '# Hero\n\nMira lives alone.\n\n<!--prompt-->\nMira speaks.\n<!--/prompt-->\n\nAt night Mira sleeps.\n');
	await files.writeProjectFile('data/boat.md', '# Boat\n\nMira rows.\n');
	const id = (await addVariable({ key: 'story.hero', value: 'Mira', type: 'string', description: 'Name' })).at(-1)!.id;
	const { value, key } = await placesOfVariable(id);
	assert.deepEqual([value.map((p) => [p.path, p.prompt]), key], [[['data/boat.md', false], ['data/hero.md', false], ['data/hero.md', true], ['data/hero.md', false]], []]);
	await assert.rejects(proposePlaces(id, 'key', [value[2]]), /has changed/, 'a prompt is not touched');
	await assert.rejects(proposePlaces(id, 'key', [{ path: 'data/hero.md', at: 1 }]), /has changed/);
	await assert.rejects(proposePlaces(id, 'key', []), /No place/);

	const thread = await proposePlaces(id, 'key', [value[0], value[3]]);
	const made = (await listProposals()).filter((p) => p.session === thread);
	assert.deepEqual(made.map((p) => p.edits.map((e) => e.path)), [['data/boat.md'], ['data/hero.md']]);
	assert.equal(await disk('data/boat.md'), '# Boat\n\nMira rows.\n', 'nothing is written until it is accepted');
	for (const p of made) await resolveProposal(p.id, true);
	assert.match(await disk('data/hero.md'), /Mira lives alone[\s\S]*Mira speaks[\s\S]*At night \{\{story\.hero\}\} sleeps/);

	const back = await placesOfVariable(id);
	assert.deepEqual([back.value.length, back.key.length], [2, 2]);
	const other = await proposePlaces(id, 'value', back.key);
	for (const p of (await listProposals()).filter((x) => x.session === other)) await resolveProposal(p.id, true);
	assert.match(await disk('data/boat.md'), /^Mira rows\.$/m);
	await assert.rejects(proposePlaces('v1', 'value', []), /No place|no value/);
});

test('search: by relevance and then by type, ignoring accents and case', async () => {
	const hits = await files.searchProject('FUNCTIONS');
	assert.deepEqual([hits[0].kind, hits[0].path], ['folder', 'functions']);
	assert.ok(!hits.some((h) => h.kind === 'document' && h.path === 'functions/functions.md'), 'its document is the same result');
	const kinds = ['folder', 'document', 'variable', 'question', 'content'];
	const order = hits.map((h) => h.rank * 10 + kinds.indexOf(h.kind));
	assert.deepEqual(order, order.toSorted((a, b) => a - b));
	const line = (await files.searchProject('the áddress KEEPS')).find((h) => h.kind === 'content')!;
	assert.equal(line.path, 'screens/map/map.md');
	assert.match(line.snippet, /address/);
	assert.deepEqual(await files.searchProject('  '), []);
	assert.ok((await files.searchProject('e')).length <= 100);
});

test('search: variables by name, their values where they are cited, sections and open questions', async () => {
	const kinds = async (q: string) => [...new Set((await searchAll(q)).map((h) => h.kind))];
	assert.deepEqual((await searchAll('llm.url')).filter((h) => h.kind === 'variable').map((h) => h.title), ['llm.url']);
	assert.deepEqual(await kinds('127.0.0.1:8080'), ['content'], 'the value is only found in the phrases that cite it');
	await files.writeProjectFile('data/gas.md', '---\ndescription: About zeppelins\n---\n\n# Gas\n\n## Limits\n\n```\n## Not a section\n```\n\nA zeppelin.\n');
	const found = (await searchAll('zeppelin')).filter((h) => h.path === 'data/gas.md');
	assert.deepEqual(found.map((h) => [h.kind, h.section, h.line]), [['document', undefined, undefined], ['content', 'Limits', 13]]);
	await addQuestion(doubt('How many airships?', 'Maybe two'));
	assert.deepEqual((await searchAll('airships')).map((h) => [h.kind, h.title]), [['question', 'How many airships?']]);
});

test('AGENTS.md: folder index, values and environment variables, without the doubts', async () => {
	await addQuestion(doubt('What color?'));
	const { block, documents } = await getHandoff();
	assert.match(block, /- Data: What _projectbook stores[^\n]* → `_projectbook\/data\/data\.md`/);
	assert.doesNotMatch(block, /screens\/map|→ `_projectbook\/rules\.md|description:/);
	assert.match(block, /takes a decision writes it in `_projectbook` as part of the same change/, 'in every project');
	assert.match(block, /- `\{\{llm\.url\}\}` = `http:/);
	assert.match(block, /- `PROJECTBOOK_ROOT`: /);
	assert.doesNotMatch(block, /color/);
	assert.ok((await checkProject()).some((i) => i.blocking && i.text === 'Unanswered: What color?'));
	assert.ok(documents.some((d) => d.path === 'functions/chat/chat.md'));
	const many = Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, key: `m.${i}`, value: i, type: 'number', description: '' }));
	await files.writeProjectFile('variables.json', serializeVariables([...(await readVariables()), ...many]));
	await files.writeProjectFile('data/note.md', `# Note\n\n${many.map((v) => `{{${v.key}}}`).join(' ')}\n`);
	assert.match((await getHandoff()).block, /live in `_projectbook\/variables\.json`/);
});

const by = { id: 'general', name: 'General' };
const addFindings = (found: Parameters<typeof store>[0], replaced: string[]) => store(found.map((p) => ({ ...p, by })), replaced, 'thread', async () => {});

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

	// A rewrite of the same words from another conversation leaves only the latest one; two additions at the same place both stay.
	await proposeEdit('s3', 'One', '', { path: 'fresh/fresh.md', before: 'Two', after: 'Three' });
	const latest = await proposeEdit('s4', 'Two', '', { path: 'fresh/fresh.md', before: '# Fresh\n\nTwo', after: '# Fresh\n\nFour' });
	assert.deepEqual((await listProposals()).map((x) => x.id), [latest.id]);
	await resolveProposal(latest.id, false);
	const more = [await proposeEdit('s3', 'One', '', { path: 'fresh/fresh.md', before: 'Two', after: 'Two\nA' }), await proposeEdit('s4', 'Two', '', { path: 'fresh/fresh.md', before: 'Two', after: 'Two\nB' })];
	assert.equal((await listProposals()).length, 2);
	for (const x of more) await resolveProposal(x.id, false);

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
	assert.deepEqual((await listRejected()).map((r) => r.title), ['Clash']);
	await addFindings([{ kind: 'conflict', title: 'clash', why: '' }], []);
	assert.deepEqual(await listProposals(), [], 'it does not insist on what was rejected');
});

test('proposals: the person retouches a change by hand, block by block, before accepting it', async () => {
	const { blocksOf } = await import('#lib/diff.ts');
	const { retouchProposal, restoreProposal } = await import('#lib/server/proposals.ts');
	const { ruleText } = await import('#lib/entries.ts');
	const [before, after] = ['One\n\nTwo\n\nThree', 'Uno\n\nTwo\n\nTres'];
	const blocks = blocksOf(before, after);
	assert.deepEqual(blocks.map((b) => [b.same, b.after.join('|')]), [[false, 'Uno'], [true, '|Two|'], [false, 'Tres']]);
	for (const [x, y] of [[before, after], ['a', ''], ['', 'a'], ['a\nb', 'b\nc\n'], [null, 'new\n']] as const) {
		const all = blocksOf(x, y);
		assert.deepEqual([all.flatMap((b) => b.before).join('\n'), all.flatMap((b) => b.after).join('\n')], [x ?? '', y]);
	}

	await files.writeProjectFile('data/touch.md', `# Touch\n\n${before}\n`);
	const p = await proposeEdit('t1', 'Change', '', { path: 'data/touch.md', before, after });
	await retouchProposal(p.id, 0, after, 'One\n\nTwo\n\nDrei');
	await assert.rejects(retouchProposal(p.id, 0, after, 'x'), { status: 409 }, 'it is no longer what was being edited');
	assert.match(await draftText('data/touch.md', 't1'), /One\n\nTwo\n\nDrei/, 'the AI reads what the person wrote');
	assert.equal((await restoreProposal(p.id)).find((x) => x.id === p.id)!.edits[0].after, after);
	await retouchProposal(p.id, 0, after, before);
	await assert.rejects(resolveProposal(p.id, true), /no change to accept/);
	await retouchProposal(p.id, 0, before, 'One\n\nTwo\n\nDrei');
	await resolveProposal(p.id, true);
	assert.equal(await disk('data/touch.md'), '# Touch\n\nOne\n\nTwo\n\nDrei\n');
	await undoProposal(p.id);
	assert.equal(await disk('data/touch.md'), `# Touch\n\n${before}\n`);
	await resolveProposal(p.id, false);

	const rule = await proposeRule('Touch nothing', { reason: 'it breaks' }, 't1');
	const was = ruleText(rule.title, rule.rule!);
	for (const bad of ['', 'no title', `${was}\n\n## Another`]) await assert.rejects(retouchProposal(rule.id, 0, was, bad), { status: 400 });
	const [kept] = (await retouchProposal(rule.id, 0, was, was.replace('nothing', 'little'))).filter((x) => x.id === rule.id);
	assert.deepEqual([kept.title, kept.rule!.reason], ['Touch little', 'it breaks']);
	await resolveProposal(rule.id, false);
	await files.writeProjectFile('data/touch.md', '# Touch\n');
});

test('proposals: any acceptance is undone, also with another change after it', async () => {
	const data = await disk('data/data.md');
	const add = async (title: string, before: string, after: string) => {
		await addFindings([{ kind: 'change', title, why: '', quotes: [], edits: [{ path: 'data/data.md', before, after }] }], []);
		const p = (await listProposals()).find((x) => x.title === title)!;
		await resolveProposal(p.id, true);
		return p.id;
	};
	const first = await add('First one', '# Data', '# Facts');
	await files.writeProjectFile('data/data.md', `${(await disk('data/data.md')).trimEnd()}\n\nMine.\n`);
	const second = await add('Second one', 'Mine.', 'Ours.');
	assert.deepEqual((await listTaken()).slice(-2).map((p) => p.id), [first, second]);
	await undoProposal(first);
	assert.equal(await disk('data/data.md'), `${data.trimEnd()}\n\nOurs.\n`, 'what came later stays');
	await undoProposal(second);
	assert.match(await disk('data/data.md'), /Mine\.\n$/);
	assert.ok(!(await listTaken()).some((p) => [first, second].includes(p.id)));
	for (const id of [first, second]) await resolveProposal(id, false);
	await files.writeProjectFile('data/data.md', data);
});

test('proposals: an acceptance is undone, unless its words have changed since', async () => {
	const [data, rules] = [await disk('data/data.md'), await disk('rules.md')];
	await addFindings([{ kind: 'change', title: 'Undo me', why: '', quotes: [], edits: [{ path: 'data/data.md', before: '# Data', after: '# Facts' }] }], []);
	const [a] = await listProposals();
	await resolveProposal(a.id, true);
	assert.notEqual(await disk('data/data.md'), data);
	assert.deepEqual((await undoProposal(a.id)).map((p) => p.id), [a.id]);
	assert.equal(await disk('data/data.md'), data);
	await assert.rejects(undoProposal(a.id), { status: 409 });

	await resolveProposal(a.id, true);
	await files.writeProjectFile('data/data.md', '# Mine\n');
	await assert.rejects(undoProposal(a.id), /has changed since/);
	assert.equal(await disk('data/data.md'), '# Mine\n', 'the text of the person stays');
	await files.writeProjectFile('data/data.md', data);

	const rule = await proposeRule('Undone rule', {});
	await resolveProposal(rule.id, true);
	await undoProposal(rule.id);
	assert.equal(await disk('rules.md'), rules);
	await resolveProposal(rule.id, false);

	const folder = await proposeEdit('s2', 'Create', '', { path: 'data/brief/brief.md', before: null, after: '# Brief\n' });
	await resolveProposal(folder.id, true);
	await undoProposal(folder.id);
	assert.ok(!(await files.getProject()).paths.some((p) => p.startsWith('data/brief')));
	assert.equal(await disk('data/data.md'), data, 'and its index forgets it');
	await resolveProposal(folder.id, false);
});

test('proposals: a rename takes its links with it, and is undone whole', async () => {
	const session = crypto.randomUUID();
	const html = '<!doctype html><html><body>Old</body></html>\n';
	const [from, to] = ['data/old-look.html', 'data/look.html'];
	await files.writeProjectFile(from, html);
	await files.writeProjectFile('data/twin.html', '<a href="old-look.html">x</a>');
	const data = `${(await disk('data/data.md')).trimEnd()}\n\nSee [it](old-look.html#top) and [other](very-old-look.html).\n`;
	await files.writeProjectFile('data/data.md', data);
	const brief = `${(await disk('project.md')).trimEnd()}\n\n[Look](data/old-look.html)\n`;
	await files.writeProjectFile('project.md', brief);
	const before = { data: await disk('data/data.md'), brief: await disk('project.md') };
	await snapshot.saveReviewed(await snapshot.currentTexts());
	await saveDraft(from, { id: 'd', html, css: '', request: 'r', at: '' });

	for (const [a, b, why] of [
		['data/no.html', 'data/x.html', /does not exist/], ['data', 'info', /Only files/], ['data/data.md', 'data/facts.md', /document of its folder/],
		['rules.md', 'laws.md', /fixed name/], ['design.css', 'x.css', /./], [from, 'data/look.md', /end in/], [from, 'look.html', /another folder/],
		[from, 'data/twin.html', /already exists/], [from, 'data/a?.html', /not valid/], [from, '../look.html', /outside/], ['.cache/x.json', '.cache/y.json', /reserved/]
	] as const) await assert.rejects(proposeRename(session, '', { from: a, to: b }), why, `${a} → ${b}`);

	// A change that waits on the same document follows the file, and one that only fixed the links is no longer needed.
	const waits = await proposeEdit(session, 'More', '', { path: 'data/data.md', before: 'See [it](old-look.html#top)', after: 'Look at [it](old-look.html#top)' });
	const only = await proposeEdit('links', 'Link', '', { path: 'project.md', before: '[Look](data/old-look.html)', after: '[Look](data/look.html)' });
	await proposeRename(session, '', { from, to: 'data/other.html' });
	const p = await proposeRename(session, 'Shorter', { from, to });
	assert.equal(await disk(from), html, 'nothing changes until it is accepted');
	const shown = (await viewProposals()).filter((x) => x.rename);
	assert.deepEqual(shown.map((x) => [x.id, x.stale, x.reach]), [[p.id, undefined, { links: ['project.md', 'data/data.md'], named: ['data/twin.html'] }]], 'the last one takes the place of the other');

	await resolveProposal(p.id, true);
	assert.equal(await disk(to), html);
	await assert.rejects(disk(from));
	assert.match(await disk('data/data.md'), /See \[it\]\(look\.html#top\) and \[other\]\(very-old-look\.html\)/);
	assert.match(await disk('project.md'), /\(data\/look\.html\)/);
	assert.deepEqual((await listDrafts()).map((d) => d.path), [to]);
	const left = await listProposals();
	assert.ok(!left.some((x) => x.id === only.id));
	assert.equal(left.find((x) => x.id === waits.id)!.edits[0].after, 'Look at [it](look.html#top)');
	assert.deepEqual(snapshot.compare((await snapshot.readReviewed())!, await snapshot.currentTexts()), [], 'there is nothing to review');

	await undoProposal(p.id);
	assert.equal(await disk(from), html);
	assert.deepEqual({ data: await disk('data/data.md'), brief: await disk('project.md') }, before);
	assert.deepEqual((await listDrafts()).map((d) => d.path), [from]);
	assert.deepEqual(snapshot.compare((await snapshot.readReviewed())!, await snapshot.currentTexts()), []);

	// In a document that has changed since, only its links go back.
	await resolveProposal(p.id, true);
	await files.writeProjectFile('data/data.md', `${await disk('data/data.md')}\nMine.\n`);
	await undoProposal(p.id);
	assert.match(await disk('data/data.md'), /\(old-look\.html#top\)[\s\S]*Mine\./);
	await files.writeProjectFile(to, html);
	assert.equal((await viewProposals()).find((x) => x.id === p.id)!.stale, 'change', 'the name is taken');
	await assert.rejects(resolveProposal(p.id, true), /already exists/);
	for (const x of await listProposals()) await resolveProposal(x.id, false);
});

test('proposals: a rename leaves the links that already had the new name', async () => {
	const session = crypto.randomUUID();
	await files.writeProjectFile('data/old.html', 'x');
	await files.writeProjectFile('data/data.md', `${(await disk('data/data.md')).trimEnd()}\n\n[It](old.html)\n`);
	const edit = await proposeEdit(session, 'Link', '', { path: 'data/data.md', before: '[It](old.html)', after: '[It](new.html)' });
	await resolveProposal(edit.id, true);
	const text = await disk('data/data.md');
	const p = await proposeRename(session, '', { from: 'data/old.html', to: 'data/new.html' });
	await resolveProposal(p.id, true);
	assert.equal(await disk('data/data.md'), text);
	await undoProposal(p.id);
	assert.equal(await disk('data/data.md'), text);
	await undoProposal(edit.id);
	assert.match(await disk('data/data.md'), /\(old\.html\)/);
	for (const x of await listProposals()) await resolveProposal(x.id, false);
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
	assert.deepEqual((await leaveAsQuestion(last.id)).map((p) => !!p.later), [false, true], 'it stays in its thread too');
	const q = (await listQuestions()).find((x) => x.title === 'The gas clashes')!;
	assert.deepEqual([q.from, q.target, q.body], ['review', 'data/gas.md', 'Because\n\n- [data/gas.md](/?open=data%2Fgas.md&quote=Lasts%2060%20seconds.): "Lasts 60 seconds."']);
	await add('The gas clashes');
	assert.equal((await listProposals()).length, 2, 'it is already in Questions');
	await removeQuestion(q.id);
	assert.equal((await listProposals()).length, 1, 'the finding goes with its question');
	await undoQuestion(q.id);
	assert.equal((await listProposals()).length, 2, 'and comes back with it');
	await resolveProposal(last.id, false);
	assert.ok(!(await listQuestions()).some((x) => x.finding === last.id), 'rejecting it removes its question');
	await add('The gas clashes');
	assert.equal((await listProposals()).length, 1);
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
	assert.deepEqual(linksIn('a/b.md', '[x](../c.md#d) [w](https://e.com)'), ['c.md']);
});

test('design: a proposal stays outside the project; saving links it, moving fixes its style and removing unlinks it', async () => {
	const at = 'screens/map/map.html';
	const html = '<!doctype html>\n<html><head><link rel="stylesheet" href="../../design.css"></head><body><p>Lighthouse keeper</p></body></html>\n';
	const look = { html, css: ':root { --bg: #000; }' };
	const doc = await disk('screens/map/map.md');
	const draft = { ...look, id: 'd1', request: 'The map', at: '1', note: { question: 'One color or two?', answers: ['One', 'Two'] } };
	const other = { ...look, id: 'd2', request: 'Another', at: '2' };
	await saveDraft(at, draft);
	await saveDraft(at, other);
	await saveDraft(at, { ...other, request: 'Another way' });
	assert.deepEqual(await readDesign(at), { html: null, css: '', drafts: [draft, { ...other, request: 'Another way' }] });
	assert.ok(!(await files.getProject()).paths.includes(at));

	assert.deepEqual((await saveDesign(at, look)).drafts.length, 2, 'saving by hand decides nothing');
	assert.deepEqual(await saveDesign(at, look, 'd1'), { html, css: `${look.css}\n`, drafts: [{ ...other, request: 'Another way' }] });
	const asked = (await listQuestions()).find((x) => x.title === draft.note.question)!;
	assert.deepEqual([asked.from, asked.target, /- One\n- Two$/.test(asked.body)], ['design', 'screens/map/map.md', true], 'what was not answered goes to Questions');
	assert.deepEqual(asked.design, { path: at, request: 'The map' }, 'answering it there redoes the design');
	await removeQuestion(asked.id);
	await dropDraft(at, 'd2');
	assert.match(await disk('screens/map/map.md'), /## How it will look\n[\s\S]*\n\[Design of [^\]]+\]\(map\.html\)\n/);
	const linked = await disk('screens/map/map.md');
	await saveDesign(at, look);
	assert.equal(await disk('screens/map/map.md'), linked);
	await assertValid();
	assert.match((await getHandoff()).block, /design\.css/);
	assert.ok((await files.searchProject('lighthouse keeper')).some((h) => h.path === at));
	assert.ok(!(await files.searchProject('stylesheet')).some((h) => h.path === at));

	const { path: moved } = await files.updateFolder('screens/map', { title: 'Project map', description: 'x', parent: '' });
	assert.match(await disk(`${moved}/map.html`), /href="\.\.\/design\.css"/);
	await files.removePath(`${moved}/map.html`);
	assert.doesNotMatch(await disk(`${moved}/${moved}.md`), /map\.html/);
	assert.match(doc, /map\.svg/);

	// A second view of the same folder, drawn by the chat.
	const view = `${moved}/empty-state.html`;
	const page = '<!doctype html><html><body><p>Nothing yet</p></body></html>';
	await assert.rejects(proposeDesign(view, 'x', 's1', () => '<p>Only a piece</p>'), /whole page/);
	await proposeDesign(view, 'Empty state', 's1', () => page);
	await proposeDesign(view, 'Shorter', 's1', (now) => now.replace('Nothing yet', 'Nothing'));
	await assert.rejects(proposeDesign(view, 'x', 's1', (now) => now), /already says/);
	assert.deepEqual((await listDrafts()).map((d) => [d.path, d.session]), [[view, 's1']]);
	const [drawn] = (await readDesign(view)).drafts;
	assert.deepEqual([drawn.request, /Nothing</.test(drawn.html)], ['Shorter', true]);

	// One made in the editor and talked over in a conversation: what it changes there stays in the same proposal.
	await saveDraft(view, { ...look, id: 'e1', request: 'Mine', at: '1', note: draft.note });
	await talkOver(view, 'e1', 's2');
	await proposeDesign(view, 'Redone', 's2', (now) => now.replace('Lighthouse keeper', 'Keeper'));
	const { drafts } = await readDesign(view);
	assert.deepEqual(drafts.map((d) => [d.id === 'e1' ? 'e1' : 'chat', d.request, d.session, d.talk, !!d.note]), [['chat', 'Shorter', 's1', undefined, false], ['e1', 'Redone', undefined, 's2', false]]);
	await dropDraft(view, 'e1');
	await saveDesign(view, drawn, drawn.id);
	assert.deepEqual(await listDrafts(), []);
	assert.match(await disk(`${moved}/${moved}.md`), /\[Design of [^\]]+: empty state\]\(empty-state\.html\)/);

	// A design that links a shared look that does not exist brings it back.
	await saveDesign(view, { ...look, html: look.html.replace('<head>', '<head><link rel="stylesheet" href="../../design.css">') });
	await rm(path.join(dir, 'design.css'));
	assert.equal((await readDesign(view)).css, STARTER_CSS);
	assert.equal(await disk('design.css'), STARTER_CSS);

	for (const bad of ['map.html', 'nothing/x.html', 'screens/map.md', '../x/y.html', '.cache/x.html']) await assert.rejects(saveDesign(bad, look), undefined, bad);
});

test('shared blocks: a difference waits in each design until it is gone or kept', async () => {
	const { compareBlocks, keepBlock, listBlocks } = await import('../../src/lib/server/blocks.ts');
	const { rememberSize } = await import('../../src/lib/server/design.ts');
	const page = (body: string) => `<!doctype html>\n<html><head></head><body>${body}</body></html>\n`;
	const card = (more: string) => page(`<div class="card" shared-block="card"><h3>A</h3>${more}</div>`);
	const [a, b] = ['screens/map/one.html', 'screens/map/two.html'];
	await saveDesign(a, { html: card(''), css: '' });
	await saveDesign(b, { html: card(''), css: '' });
	await compareBlocks();
	assert.deepEqual(await listDrafts(), []);
	assert.deepEqual(await listBlocks(), [{ name: 'card', designs: [a, b] }]);

	await new Promise((r) => setTimeout(r, 15));
	await saveDesign(b, { html: card('<p>New</p>'), css: '' });
	await compareBlocks();
	const [forA, forB] = [(await readDesign(a)).drafts[0], (await readDesign(b)).drafts[0]];
	assert.deepEqual([forA.shared, forA.html], [{ name: 'card', like: b }, card('<p>New</p>')]);
	assert.deepEqual([forB.shared, forB.html], [{ name: 'card', like: a }, card('')]);
	await compareBlocks();
	assert.deepEqual((await readDesign(a)).drafts, [forA], 'the same difference is the same proposal');

	// Kept as it is, it does not come back until one of them changes.
	await keepBlock(forA.id);
	await dropDraft(a, forA.id);
	await compareBlocks();
	assert.deepEqual((await readDesign(a)).drafts, []);
	await saveDesign(b, { html: card('<p>New</p><p>More</p>'), css: '' });
	await compareBlocks();
	const [again] = (await readDesign(a)).drafts;
	await saveDesign(a, again, again.id);
	await compareBlocks();
	assert.deepEqual(await listDrafts(), []);

	await rememberSize({ w: 375, h: null });
	assert.deepEqual([(await readDesign(a)).seen, (await readDesign(b)).seen], [{ w: 375, h: null }, { w: 375, h: null }]);
	await assert.rejects(rememberSize({ w: 10, h: 900 }), { status: 400 });
});
