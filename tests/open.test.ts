import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
// @ts-expect-error: plain JavaScript, because it runs before anything is installed.
import { needsBuild, needsInstall, nodeIsEnough, sourceHash } from '../open.js';

const app = await mkdtemp(path.join(os.tmpdir(), 'projectbook-open-'));
const put = async (file: string, content: string) => {
	await mkdir(path.dirname(path.join(app, file)), { recursive: true });
	await writeFile(path.join(app, file), content);
};
const lock = (packages: object) => JSON.stringify({ packages: { '': {}, ...packages } });

after(() => rm(app, { recursive: true, force: true }));

test('it installs only when something is missing or has another version', async () => {
	await put('package-lock.json', lock({ 'node_modules/a': { version: '2.0.0' }, 'node_modules/mac': { version: '1.0.0', optional: true } }));
	assert.equal(needsInstall(app), true);
	await put('node_modules/.package-lock.json', lock({ 'node_modules/a': { version: '1.0.0' } }));
	assert.equal(needsInstall(app), true);
	await put('node_modules/.package-lock.json', lock({ 'node_modules/a': { version: '2.0.0' } }));
	assert.equal(needsInstall(app), false);
});

test('the Node it gets when there is none can run it', async () => {
	const own = /\$version = 'v([\d.]+)'/.exec(await readFile('get-node.ps1', 'utf8'))![1];
	assert.equal(nodeIsEnough(own, '.'), true);
	assert.deepEqual(['20.19.0', '22.16.0', '22.17.0', '24.0.0'].map((v) => nodeIsEnough(v, '.')), [false, false, true, true]);
});

test('it builds only when the sources are not the ones of the build', async () => {
	await put('src/a.ts', 'one');
	await put('build/index.js', '');
	assert.equal(needsBuild(app), true);
	await put('build/.source', sourceHash(app));
	assert.equal(needsBuild(app), false);
	await put('src/deep/b.ts', 'two');
	assert.equal(needsBuild(app), true);
	await rm(path.join(app, 'src/deep'), { recursive: true });
	assert.equal(needsBuild(app), false);
});
