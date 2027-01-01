import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

// The list of projects and the root are temp folders; the server that is started, a small stand-in.
const base = await mkdtemp(path.join(os.tmpdir(), 'projectbook-projects-'));
const here = path.join(base, 'here');
const other = path.join(base, 'Other game');
await mkdir(path.join(here, '_projectbook'), { recursive: true });
await mkdir(path.join(other, '_projectbook'), { recursive: true });
await writeFile(path.join(other, '_projectbook', 'project.md'), '# Second\n');
await mkdir(path.join(base, 'Only cache', '_projectbook', '.cache'), { recursive: true });
await mkdir(path.join(base, 'Old game', '.northvow'), { recursive: true });
await writeFile(path.join(base, 'Old game', '.northvow', 'project.md'), '# Old\n');
await mkdir(path.join(base, '.hidden'));
await writeFile(path.join(base, 'file.txt'), 'x');
await writeFile(path.join(here, '_projectbook', 'project.md'), '---\ndescription: One\n---\n\n# First\n');
process.env.PROJECTBOOK_ROOT = here;
process.env.APPDATA = process.env.XDG_CONFIG_HOME = path.join(base, 'config');
const stand = path.join(base, 'start.js');
await writeFile(
	stand,
	`const { createServer } = require('node:http');
	require('node:fs').appendFileSync(${JSON.stringify(path.join(base, 'starts.txt'))}, process.env.ORIGIN + '\\n');
	process.on('disconnect', () => process.exit());
	if (process.env.PROJECTBOOK_ROOT.endsWith('broken')) process.exit(1);
	createServer((_, res) => res.end(JSON.stringify({ path: process.env.PROJECTBOOK_ROOT }))).listen(+process.env.PORT, '127.0.0.1');`
);
process.argv[1] = stand;
const { forgetProject, listFolders, listProjects, newFolder, openProject } = await import('../../src/lib/server/projects.ts');
const starts = async () => (await readFile(path.join(base, 'starts.txt'), 'utf8')).trim().split('\n');

after(() => rm(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

test('each project opens on its own server, only once, and stays among the recent ones', async () => {
	assert.deepEqual(await listProjects(5273), { current: { path: here, name: 'First' }, recent: [] });
	assert.equal(await openProject(here, 5273), 5273);

	// A double click, and the path as Windows copies it.
	const [port, again] = await Promise.all([openProject(other, 5273), openProject(` "${other}" `, 5273)]);
	assert.equal(port, again);
	assert.ok(port > 5273);
	assert.equal(await openProject(path.join(other, '_projectbook'), 5273), port);
	assert.deepEqual(await starts(), [`http://localhost:${port}`]);
	assert.deepEqual((await listProjects(5273)).recent, [{ path: other, name: 'Other game' }]);

	await forgetProject(other);
	assert.deepEqual((await listProjects(5273)).recent, []);
});

test('a folder that cannot be opened says why and does not enter the list', async () => {
	await mkdir(path.join(base, 'broken'));
	await assert.rejects(openProject('some/folder', 5273), /full path/);
	await assert.rejects(openProject(path.join(base, 'nothing'), 5273), /does not exist/);
	await assert.rejects(openProject(path.join(base, 'file.txt'), 5273), /is a file/);
	await assert.rejects(openProject(path.join(base, 'broken'), 5273), /did not start/);
	assert.deepEqual((await listProjects(5273)).recent, []);
});

test('a new project gets its folder, and one that already has a project is not touched', async () => {
	const made = path.join(base, 'Brand new');
	assert.equal(await newFolder(base, ' Brand new '), made);
	assert.equal(await newFolder(made, ''), made, 'an empty folder that exists also counts');
	assert.deepEqual((await listFolders(made)).folders, []);
	await assert.rejects(newFolder(base, 'Other game'), /already has a project/);
	for (const bad of ['a/b', '..', 'a:b', 'dot.']) await assert.rejects(newFolder(base, bad), /cannot be the name/, bad);
	await assert.rejects(newFolder(path.join(base, 'nowhere'), 'x'), /does not exist/);
	await assert.rejects(newFolder('relative', 'x'), /full path/);
	await rm(made, { recursive: true });
});

test('the list from when the app had its old name is kept', async () => {
	const dir = (app: string) => path.join(base, 'config', process.platform === 'win32' ? app : app.toLowerCase());
	await rm(dir('Projectbook'), { recursive: true });
	await mkdir(dir('NorthVow'), { recursive: true });
	await writeFile(path.join(dir('NorthVow'), 'projects.json'), JSON.stringify([{ path: other, name: 'Kept', port: 5290 }]));
	assert.deepEqual((await listProjects(5273)).recent, [{ path: other, name: 'Kept' }]);
	await rm(dir('NorthVow'), { recursive: true });
	assert.deepEqual((await listProjects(5273)).recent, [{ path: other, name: 'Kept' }], 'already in the new place');
	await forgetProject(other);
});

test('a damaged list of projects is treated as empty', async () => {
	const file = path.join(base, 'config', process.platform === 'win32' ? 'Projectbook' : 'projectbook', 'projects.json');
	await writeFile(file, '{ broken');
	assert.deepEqual((await listProjects(5273)).recent, []);
});

test('the folders to choose from start beside the open project and mark those that already have a project', async () => {
	const list = await listFolders(null);
	assert.equal(list.path, base);
	assert.equal(list.parent, path.dirname(base));
	assert.deepEqual(list.folders.filter((f) => f.hasProject).map((f) => f.name), ['here', 'Old game', 'Other game']);
	assert.ok(!(await listFolders(other)).folders.length, 'the folder of the project is not one to choose');
	assert.ok(!list.folders.some((f) => f.name === '.hidden' || f.name === 'file.txt'));
	const top = await listFolders(path.parse(base).root);
	assert.equal(top.parent, process.platform === 'win32' ? '' : null);
	assert.ok((await listFolders('')).folders.length);
});

test('a project with the old folder name keeps it, unless it already has the new one', async () => {
	const old = path.join(base, 'Old game');
	const nameIn = async (root: string, run: string) => {
		process.env.PROJECTBOOK_ROOT = root;
		try {
			return (await import(`../../src/lib/server/paths.ts?${run}`)).BOOK_NAME;
		} finally {
			process.env.PROJECTBOOK_ROOT = here;
		}
	};
	assert.equal(await nameIn(old, 'old'), '.northvow');
	assert.equal(await nameIn(path.join(base, 'config'), 'none'), '_projectbook');
	await mkdir(path.join(old, '_projectbook'));
	assert.equal(await nameIn(old, 'both'), '_projectbook');
});
