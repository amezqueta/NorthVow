import {
	Blocks, BookOpen, Braces, CircleUser, Code, Coins, Database, Folder, Globe, Image, LayoutTemplate, Mountain, Network, PenTool, Puzzle, Rocket, Scale, Users
} from '@lucide/svelte';

const ICONS: [RegExp, typeof Folder][] = [
	[/vision|goal/i, Rocket], [/\bpersonas?\b|audience|customer/i, Users], [/player|character/i, CircleUser], [/mechanic|function|feature/i, Puzzle],
	[/world|\bsea\b|level|place/i, Mountain], [/econom|price|shop|store|payment/i, Coins], [/\blook|\bart\b|design|style/i, Image],
	[/technolog|\bcode\b/i, Code], [/\bpages?\b|web/i, Globe], [/screen|interface/i, LayoutTemplate], [/\bdata\b|format/i, Database],
	[/content|text|story/i, BookOpen], [/\bmap\b/i, Network], [/module|piece/i, Blocks], [/brand|logo/i, PenTool], [/\brules?\b/i, Scale], [/variable/i, Braces]
];
/** One color per main folder, to recognize it without reading. */
const COLORS = ['#7c9cff', '#5cc8e8', '#c08bff', '#4fd0a5', '#e8b45c', '#ff8fb0', '#9ad05c', '#ff9a6b'];

export const iconFor = (title: string) => ICONS.find(([re]) => re.test(title))?.[1] ?? Folder;
export const colorFor = (index: number) => COLORS[index % COLORS.length];