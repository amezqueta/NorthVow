import { MAX_PANES } from './panes.ts';

/** Views that say everything with their name. */
const VIEWS: Record<string, string> = {
	'/read': 'Read everything', '/style': 'Style, with all the designs', '/variables': 'Variables', '/review': 'Review', '/questions': 'Questions', '/search': 'Search',
	'/handoff': 'Hand off to the AI', '/debug': 'Debug', '/settings': 'Settings', '/project': 'The premises, project.md', '/rules': 'The rules, rules.md'
};

const line = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);

/** What a pane shows, for the model. Only names and paths: it reads the content if it needs it. */
export function describePane(at: string): string | null {
	const url = /^\/(?!\/)/.test(at) && URL.canParse(at, 'http://x') ? new URL(at, 'http://x') : null;
	if (!url) return null;
	const param = (name: string) => line(url.searchParams.get(name));
	const path = param('path');
	if (url.pathname === '/design') return path ? `Design editor, with ${path}` : null;
	if (url.pathname === '/document') return path ? `Document ${path}` : null;
	if (url.pathname === '/') {
		const open = param('open');
		return !open ? 'Map' : /\.\w+$/.test(open) ? `Map, with ${open} open` : `Map, with the folder ${open} open`;
	}
	const view = VIEWS[url.pathname];
	const query = url.pathname === '/search' && param('q');
	return view ? `${view}${query ? `, looking for "${query}"` : ''}` : null;
}

/** Where the person is, from the locations of their panes: the one they used last goes first. */
export function describeWhere(panes: string[]): string {
	const lines = panes.slice(0, MAX_PANES).map(describePane).filter((l) => l !== null);
	if (!lines.length) return '';
	return ['[Projectbook log about where the person is now]', ...lines.map((l, i) => `- ${l}${i || lines.length === 1 ? '' : ' (the pane they used last)'}`)].join('\n');
}
