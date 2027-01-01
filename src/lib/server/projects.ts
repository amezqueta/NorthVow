import { spawn } from 'node:child_process';
import { access, mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import type { FolderList, Projects } from '#lib/projects.ts';
import { exclusive, getProject, writeText } from './files.ts';
import { AppError } from './http.ts';
import { BOOK, OLD_BOOK, PROJECT_ROOT } from './paths.ts';

/**
 * Each project has its own server, on its own port, started by the one it is opened from.
 * The list of recent ones belongs to the person, not to a project, so it is the only file outside _projectbook.
 */

const WINDOWS = process.platform === 'win32';
const MAX_RECENT = 12;
/** 5273 is left free for the server the person starts. */
const FIRST_PORT = 5274;
const PORTS = 200;
const START_TIMEOUT = 60_000;

interface Known {
	path: string;
	name: string;
	/** The last one it had: reusing it keeps what the browser remembers about the project. */
	port: number;
}

// A server opened from another one closes with it. If not, it would stay running with no window to close it from.
if (process.channel && !process.listenerCount('disconnect')) process.on('disconnect', () => process.exit());

const listDir = (app = 'Projectbook') =>
	WINDOWS
		? path.join(process.env.APPDATA || path.join(homedir(), 'AppData', 'Roaming'), app)
		: path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), '.config'), app.toLowerCase());
const listFile = (app?: string) => path.join(listDir(app), 'projects.json');
/** The list from when the app had its old name is read until there is a new one. */
const readList = () => readFile(listFile(), 'utf8').catch((e) => {
	if (e.code === 'ENOENT') return readFile(listFile('NorthVow'), 'utf8');
	throw e;
});

const key = (abs: string) => (WINDOWS ? abs.toLowerCase() : abs);
const same = (a: string, b: string) => key(a) === key(b);

async function readKnown(): Promise<Known[]> {
	try {
		const list = JSON.parse(await readList());
		if (!Array.isArray(list)) return [];
		return list.filter((p) => typeof p?.path === 'string' && typeof p.name === 'string' && Number.isInteger(p.port));
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'ENOENT' || e instanceof SyntaxError) return [];
		throw e;
	}
}

const saveKnown = (list: Known[]) => writeText(listFile(), `${JSON.stringify(list, null, '\t')}\n`, listDir());

/** Puts it first in the list. */
const remember = (project: Known) =>
	exclusive(async () => {
		const list = await readKnown();
		const next = [project, ...list.filter((p) => !same(p.path, project.path))].slice(0, MAX_RECENT + 1);
		if (JSON.stringify(next) !== JSON.stringify(list)) await saveKnown(next);
	});

/** port: the one this server is answering on. */
export async function listProjects(port: number): Promise<Projects> {
	const { name } = await getProject();
	const current = { path: PROJECT_ROOT, name };
	// Without the list the project itself still works.
	await remember({ ...current, port }).catch((e) => console.error('The list of projects could not be saved:', e));
	const recent = (await readKnown()).filter((p) => !same(p.path, PROJECT_ROOT)).slice(0, MAX_RECENT);
	return { current, recent: recent.map(({ path, name }) => ({ path, name })) };
}

export const forgetProject = (folder: string) =>
	exclusive(async () => saveKnown((await readKnown()).filter((p) => !same(p.path, folder))));

/** Absolute path of a folder written or pasted by the person. */
function absolute(written: string): string {
	// Windows copies paths with quotes around them.
	const clean = written.trim().replace(/^"(.*)"$/, '$1');
	if (!path.isAbsolute(clean) || clean.includes('\0')) {
		throw new AppError(`Write the full path of the folder, such as ${WINDOWS ? 'C:\\Projects\\My game' : '/home/me/my-game'}`);
	}
	return path.resolve(clean);
}

const isBook = (name: string) => [BOOK, OLD_BOOK].includes(name.toLowerCase());

async function projectFolder(written: string): Promise<string> {
	const abs = absolute(written);
	const info = await stat(abs).catch((e) => {
		if (e.code === 'ENOENT') throw new AppError(`The folder "${abs}" does not exist`, 404);
		throw e;
	});
	if (!info.isDirectory()) throw new AppError(`"${abs}" is a file, not a folder`);
	return isBook(path.basename(abs)) ? path.dirname(abs) : abs;
}

/** The project open on that port of this machine, if it is a Projectbook. */
async function servedAt(port: number, timeout: number): Promise<string | null> {
	try {
		const res = await fetch(`http://127.0.0.1:${port}/api/projects/current`, { signal: AbortSignal.timeout(timeout) });
		const data = res.ok ? await res.json() : null;
		return typeof data?.path === 'string' ? data.path : null;
	} catch {
		return null;
	}
}

const isFree = (port: number) =>
	new Promise<boolean>((done) => {
		const probe = createServer();
		probe.once('error', () => done(false));
		probe.listen(port, '127.0.0.1', () => probe.close(() => done(true)));
	});

async function choosePort(last: number | undefined, taken: Set<number>): Promise<number> {
	if (last && last >= FIRST_PORT && (await isFree(last))) return last;
	for (let port = FIRST_PORT; port < FIRST_PORT + PORTS; port++) {
		if (!taken.has(port) && (await isFree(port))) return port;
	}
	throw new AppError('There is no free port to open the project on', 503);
}

/** Another server like this one: `vite dev` or the compiled version. */
async function start(folder: string, port: number): Promise<void> {
	const script = process.argv[1];
	const args = path.basename(script) === 'start.js' ? [script] : [script, 'dev'];
	const child = spawn(process.execPath, args, {
		env: { ...process.env, PROJECTBOOK_ROOT: folder, PORT: String(port), ORIGIN: `http://localhost:${port}` },
		// The channel tells it when this server closes; its errors come out in this same terminal.
		stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
		windowsHide: true
	});
	let failed = false;
	child.once('error', () => (failed = true));
	child.once('exit', () => (failed = true));
	// So this server can close without waiting for the other one.
	child.unref();
	child.channel?.unref();

	const limit = Date.now() + START_TIMEOUT;
	while (!failed && Date.now() < limit) {
		const served = await servedAt(port, 10_000);
		if (served && same(served, folder)) return;
		await new Promise((r) => setTimeout(r, 150));
	}
	child.kill();
	throw new AppError('The project could not be opened: its server did not start. The reason is in the terminal of Projectbook', 500);
}

const opening = new Map<string, Promise<number>>();

async function serve(folder: string): Promise<number> {
	const known = await readKnown();
	const last = known.find((p) => same(p.path, folder));
	if (last) {
		const served = await servedAt(last.port, 10_000);
		if (served && same(served, folder)) return last.port;
	}
	const port = await choosePort(last?.port, new Set(known.map((p) => p.port)));
	await start(folder, port);
	await remember({ path: folder, name: last?.name ?? (path.basename(folder) || folder), port });
	return port;
}

/** The folder of a new project, made if it does not exist. name: a new folder inside it; empty for that same one. */
export async function newFolder(written: string, name: string): Promise<string> {
	const inside = name.trim();
	if (/[\\/:*?"<>|\0]/.test(inside) || /^\.+$|[. ]$/.test(inside)) throw new AppError(`"${inside}" cannot be the name of a folder`);
	const folder = path.join(absolute(written), inside);
	if (isBook(path.basename(folder)) || (await hasProject(folder))) throw new AppError('That folder already has a project. Open it with "Open folder…"', 409);
	await mkdir(folder).catch((e) => {
		if (e.code === 'ENOENT') throw new AppError(`The folder "${path.dirname(folder)}" does not exist`, 404);
		// Already there is fine: if it is a file, opening it says so. Windows denies creating a drive.
		if (e.code !== 'EEXIST' && !(e.code === 'EPERM' && folder === path.parse(folder).root)) throw e;
	});
	return folder;
}

/** Port where that project is open. here: the port of this server. */
export async function openProject(written: string, here: number): Promise<number> {
	const folder = await projectFolder(written);
	if (same(folder, PROJECT_ROOT)) return here;
	const id = key(folder);
	// A double click must not start two servers.
	const running = opening.get(id) ?? serve(folder).finally(() => opening.delete(id));
	opening.set(id, running);
	return running;
}

const exists = (abs: string) => access(abs).then(() => true, () => false);
/** A disconnected network drive can take a long time to answer. */
const existsSoon = (abs: string) => Promise.race([exists(abs), new Promise<boolean>((r) => setTimeout(() => r(false), 1500))]);

const hasProject = async (folder: string) =>
	(await Promise.all([BOOK, OLD_BOOK].map((name) => exists(path.join(folder, name, 'project.md'))))).includes(true);

/** Folders to choose a project from. null: those beside the open one. '': the drives, on Windows. */
export async function listFolders(written: string | null): Promise<FolderList> {
	if (written === '' && WINDOWS) {
		const drives = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((letter) => `${letter}:\\`);
		const found = await Promise.all(drives.map(existsSoon));
		return { path: '', parent: null, folders: drives.filter((_, i) => found[i]).map((d) => ({ name: d, path: d, hasProject: false })) };
	}
	const abs = written === null ? path.dirname(PROJECT_ROOT) : absolute(written || '/');
	const entries = await readdir(abs, { withFileTypes: true });
	const found = await Promise.all(
		entries.map(async (entry) => {
			if (/^[.$]/.test(entry.name) || isBook(entry.name) || entry.name === 'System Volume Information') return null;
			const child = path.join(abs, entry.name);
			const folder = entry.isDirectory() || (entry.isSymbolicLink() && (await stat(child).then((s) => s.isDirectory(), () => false)));
			return folder ? { name: entry.name, path: child, hasProject: await hasProject(child) } : null;
		})
	);
	const up = path.dirname(abs);
	return {
		path: abs,
		parent: up !== abs ? up : WINDOWS ? '' : null,
		folders: found.filter((f) => f !== null).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
	};
}
