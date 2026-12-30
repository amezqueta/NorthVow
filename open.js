// What Projectbook.bat runs: leaves Projectbook ready, starts it and opens the browser.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { connect, createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = path.dirname(fileURLToPath(import.meta.url));
/** The usual port and, if another program has it, the ones below: those above are for the projects opened from the header. */
const FIRST_PORT = Number(process.env.PORT) || 5273;
const PORTS = Array.from({ length: 10 }, (_, i) => FIRST_PORT - i);
const START_TIMEOUT = 60_000;
/** What the compiled version is made from. */
const SOURCES = ['src', 'static', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts'];

/** An expected failure: its message is all the person needs to read. */
class Problem extends Error {}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** Whether that version of Node can run Projectbook. */
export function nodeIsEnough(version, app) {
	const wanted = readJson(path.join(app, 'package.json')).engines.node.match(/(\d+)\.(\d+)/).slice(1).map(Number);
	const [major, minor] = version.split('.').map(Number);
	return major > wanted[0] || (major === wanted[0] && minor >= wanted[1]);
}

/** true if what is installed is not what package-lock.json asks for. */
export function needsInstall(app) {
	const lock = path.join(app, 'node_modules', '.package-lock.json');
	if (!existsSync(lock)) return true;
	const installed = readJson(lock).packages;
	return Object.entries(readJson(path.join(app, 'package-lock.json')).packages).some(([name, wanted]) => {
		if (!name) return false;
		// The optional ones are for other systems.
		if (!installed[name]) return !wanted.optional;
		return installed[name].version !== wanted.version;
	});
}

/** Changes when any file of the sources changes, appears or goes away. */
export function sourceHash(app) {
	const hash = createHash('sha256');
	const add = (rel) => {
		const abs = path.join(app, rel);
		if (!existsSync(abs)) return;
		if (statSync(abs).isDirectory()) return readdirSync(abs).sort().forEach((name) => add(`${rel}/${name}`));
		const content = readFileSync(abs);
		hash.update(`${rel}\0${content.length}\0`).update(content);
	};
	SOURCES.forEach(add);
	return hash.digest('hex');
}

const stamp = (app) => path.join(app, 'build', '.source');
/** The build empties its folder first, so one left halfway has no stamp. */
export const needsBuild = (app) =>
	!existsSync(path.join(app, 'build', 'index.js')) || !existsSync(stamp(app)) || readFileSync(stamp(app), 'utf8') !== sourceHash(app);

/** The output of the command is only shown if it fails. */
async function run(command, problem) {
	// npm is a .cmd on Windows, which needs a shell.
	const child = spawn(command, { cwd: APP, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
	const output = [];
	child.stdout.on('data', (chunk) => output.push(chunk));
	child.stderr.on('data', (chunk) => output.push(chunk));
	const ok = await new Promise((done) => {
		child.once('error', () => done(false));
		child.once('close', (code) => done(code === 0));
	});
	if (ok) return;
	console.error(`\n${Buffer.concat(output)}`);
	throw new Problem(problem);
}

async function prepare(port) {
	const install = needsInstall(APP);
	if (!install && !needsBuild(APP)) return;
	console.log('Getting Projectbook ready. This happens the first time and after an update, and can take a few minutes...');
	// Meanwhile it answers on the port, so opening it again does not prepare it twice at once.
	const waiting = createHttpServer((_, res) => res.end('{"preparing":true}'));
	await new Promise((done, fail) => waiting.once('error', fail).listen(port, '127.0.0.1', done));
	try {
		if (install) await run('npm install --no-audit --no-fund', 'What Projectbook needs could not be downloaded. Check your internet connection and open it again.');
		const source = sourceHash(APP);
		await run('npm run build', 'Projectbook could not be prepared. The text above says why.');
		writeFileSync(stamp(APP), source);
	} finally {
		waiting.closeAllConnections();
		await new Promise((done) => waiting.close(done));
	}
}

/** Someone answers on that address. */
const answers = (port, host) =>
	new Promise((done) => {
		const socket = connect({ port, host, timeout: 1000 });
		const end = (result) => {
			socket.destroy();
			done(result);
		};
		socket.once('connect', () => end(true));
		socket.once('timeout', () => end(true));
		socket.once('error', () => end(false));
	});

const canListen = (port) =>
	new Promise((done) => {
		const probe = createServer();
		probe.once('error', () => done(false));
		probe.listen(port, '127.0.0.1', () => probe.close(() => done(true)));
	});

/** 'running', 'preparing' or null if it is another program. */
async function projectbookAt(port) {
	try {
		const res = await fetch(`http://127.0.0.1:${port}/api/projects/current`, { signal: AbortSignal.timeout(5000) });
		const data = res.ok ? await res.json() : null;
		return typeof data?.path === 'string' ? 'running' : data?.preparing === true ? 'preparing' : null;
	} catch {
		return null;
	}
}
const isRunning = async (port) => (await projectbookAt(port)) === 'running';

async function lookAt(port, retry = true) {
	// The browser may try either address for localhost, so both have to be free.
	const taken = (await Promise.all([answers(port, '127.0.0.1'), answers(port, '::1')])).includes(true);
	const state = taken ? await projectbookAt(port) : null;
	if (state || (!taken && (await canListen(port)))) return { port, state, free: !taken };
	if (!retry) return { port, state, free: false };
	// It may be another double click, which is trying the port for an instant.
	await new Promise((r) => setTimeout(r, 500));
	return lookAt(port, false);
}

/** The port where Projectbook is already running, or a free one. */
async function findPort() {
	const ports = await Promise.all(PORTS.map((port) => lookAt(port)));
	const found = ports.find((p) => p.state) ?? ports.find((p) => p.free);
	if (!found) throw new Problem('Other programs are using all the ports Projectbook can use. Close some of them, or restart the computer, and open it again.');
	return found;
}

function openBrowser(port) {
	const url = `http://localhost:${port}`;
	console.log(`Projectbook is at ${url}`);
	if (process.env.BROWSER === 'none') return;
	spawn('rundll32', ['url.dll,FileProtocolHandler', url], { stdio: 'ignore', detached: true })
		.once('error', () => console.log('Open that address in your browser.'))
		.unref();
}

async function start(port) {
	const child = spawn(process.execPath, [...(existsSync(path.join(APP, '.env')) ? ['--env-file=.env'] : []), 'start.js'], {
		cwd: APP,
		env: { ...process.env, PORT: String(port), ORIGIN: `http://localhost:${port}` },
		// Through the channel it notices that this window has closed, and closes too.
		stdio: ['ignore', 'ignore', 'pipe', 'ipc']
	});
	// Its errors wait until it is known whether they matter.
	const errors = [];
	child.stderr.on('data', (chunk) => errors.push(chunk));
	let closed = false;
	const exit = new Promise((done) => {
		child.once('error', done);
		child.once('close', done);
	}).then(() => (closed = true));

	const limit = Date.now() + START_TIMEOUT;
	while (!closed && !(await isRunning(port))) {
		if (Date.now() > limit) {
			child.kill();
			break;
		}
		await new Promise((r) => setTimeout(r, 150));
	}
	// Two double clicks in a row: the other window got there first.
	if (closed && (await isRunning(port))) return openBrowser(port);
	child.stderr.removeAllListeners('data').pipe(process.stderr);
	process.stderr.write(Buffer.concat(errors));
	if (closed || Date.now() > limit) throw new Problem('Projectbook did not start. If there is any text above, it says why.');

	openBrowser(port);
	console.log('\nKeep this window open while you use Projectbook. To stop it, close this window.');
	await exit;
	if (await isRunning(port)) return;
	throw new Problem('Projectbook has stopped. Open it again to go on.');
}

async function main() {
	if (!nodeIsEnough(process.versions.node, APP)) {
		throw new Problem(`Node ${process.versions.node} is too old for Projectbook. Open it with Projectbook.bat, which gets its own copy.`);
	}
	const { port, state } = await findPort();
	if (state === 'preparing') {
		console.log('Projectbook is already getting ready in another window. It will open by itself.');
		return new Promise((done) => setTimeout(done, 5000));
	}
	if (state) {
		console.log('Projectbook was already open.');
		return openBrowser(port);
	}
	if (port !== FIRST_PORT) console.log(`Another program is using port ${FIRST_PORT}, so Projectbook uses ${port}.`);
	await prepare(port);
	await start(port);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	// Projectbook.bat asks this first, to know whether it needs its own copy.
	if (process.argv[2] === '--node-ok') process.exit(nodeIsEnough(process.versions.node, APP) ? 0 : 1);
	main().catch((e) => {
		console.error(`\n${e instanceof Problem ? e.message : e.stack}`);
		process.exitCode = 1;
	});
}
