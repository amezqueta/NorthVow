import { BookOpen, CircleQuestionMark, Code, Download, Network, RefreshCw, Search, Table } from '@lucide/svelte';

export const SECTIONS = [
	{ href: '/', label: 'Map', icon: Network },
	{ href: '/read', label: 'Read everything', icon: BookOpen },
	{ href: '/variables', label: 'Variables', icon: Table },
	{ href: '/review', label: 'Review', icon: RefreshCw },
	{ href: '/questions', label: 'Questions', icon: CircleQuestionMark },
	{ href: '/search', label: 'Search', icon: Search }
];
/** For the other AI and for looking inside: not needed day to day. */
export const TOOLS = [
	{ href: '/handoff', label: 'Hand off to the AI', icon: Download },
	{ href: '/debug', label: 'Debug', icon: Code }
];

/** They are reached from the map: they are still part of it. */
export const homeOf = (section: string) => (['/document', '/project', '/rules'].includes(section) ? '/' : section);