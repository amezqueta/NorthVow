import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { EMPTY_BRIEF, type Brief } from '#lib/brief.ts';
import { PROJECT_ROOT } from './paths.ts';

export const readRoot = (name: string): Promise<string> =>
	readFile(path.join(PROJECT_ROOT, name), 'utf8').catch((e) => {
		if (['ENOENT', 'EISDIR', 'ENOTDIR'].includes(e.code)) return '';
		throw e;
	});

export async function readPackage(): Promise<{ name?: unknown; version?: unknown; description?: unknown; scripts: Record<string, string> } | null> {
	try {
		const data = JSON.parse((await readRoot('package.json')).replace(/^\uFEFF/, ''));
		return data && typeof data === 'object' ? { ...data, scripts: data.scripts && typeof data.scripts === 'object' ? data.scripts : {} } : null;
	} catch {
		return null;
	}
}

// Labels go into the brief, which is stored in _projectbook.
const SCRIPTS: [string, string][] = [
	['dev', 'Start'], ['check', 'Types'], ['typecheck', 'Types'], ['lint', 'Lint'], ['test', 'Tests'], ['build', 'Build']
];

/** Proposal from what is already in the folder. Only what can be deduced: the rest is asked. */
export async function detectBrief(): Promise<{ brief: Brief; sources: string[] }> {
	const [pkg, python, cargo, go, pnpm, yarn, bun] = await Promise.all([
		readPackage(),
		...['pyproject.toml', 'Cargo.toml', 'go.mod', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock'].map(readRoot)
	]);
	const brief: Brief = { ...EMPTY_BRIEF, name: path.basename(PROJECT_ROOT) };
	const sources: string[] = [];
	const commands: string[] = [];
	if (pkg) {
		sources.push('package.json');
		if (typeof pkg.name === 'string' && pkg.name) brief.name = pkg.name;
		if (typeof pkg.description === 'string') brief.description = pkg.description;
		const runner = pnpm ? 'pnpm' : yarn ? 'yarn' : bun ? 'bun run' : 'npm run';
		for (const [script, label] of SCRIPTS) {
			if (pkg.scripts[script]) commands.push(`${label}: ${runner} ${script}`);
		}
	}
	const toml = (text: string, key: string) => new RegExp(`^${key}\\s*=\\s*"([^"]+)"`, 'm').exec(text)?.[1];
	if (python) {
		sources.push('pyproject.toml');
		if (!pkg) brief.name = toml(python, 'name') ?? brief.name;
		brief.description ||= toml(python, 'description') ?? '';
		if (/pytest/.test(python)) commands.push('Tests: pytest');
		if (/\bruff\b/.test(python)) commands.push('Lint: ruff check');
	}
	if (cargo) {
		sources.push('Cargo.toml');
		if (!pkg) brief.name = toml(cargo, 'name') ?? brief.name;
		commands.push('Tests: cargo test', 'Build: cargo build');
	}
	if (go) {
		sources.push('go.mod');
		commands.push('Tests: go test ./...', 'Build: go build ./...');
	}
	brief.commands = commands.join('\n');
	return { brief, sources };
}