/** Designs: a screen drawn in HTML and CSS next to its document. Shared by the server and the interface; everything here is text. */

import { endsAsking, questionOf, splitOptions } from './options.ts';
import type { FolderNode } from './types.ts';

/** Look shared by all designs: colors, type and common pieces. */
export const STYLE_PATH = 'design.css';

export const isDesign = (path: string) => /\.html?$/i.test(path);

/** Attribute with the name of a section: each one is a view or state of the same screen, and they are seen side by side. */
export const SECTION = 'data-section';

export interface Size {
	id: string;
	label: string;
	w: number;
	h: number;
}
export const SIZES: Size[] = [
	{ id: 'desktop', label: 'Desktop', w: 1280, h: 800 },
	{ id: 'tablet', label: 'Tablet', w: 768, h: 1024 },
	{ id: 'phone', label: 'Phone', w: 375, h: 812 }
];
/** The widths that are chosen from the list. */
export const STANDARD: Pick<Size, 'label' | 'w'>[] = [...SIZES.toReversed(), { label: 'Wide', w: 1920 }];
/** How wide each one starts. From there, the design is seen at any width. */
export const sizeOf = (id: string | null | undefined): Size => SIZES.find((s) => s.id === id) ?? SIZES[0];

export const WIDTHS = { min: 320, max: 2560 };
/** The heights that are chosen from the list. null: as high as the design, which is seen whole. */
export const HEIGHTS = { min: 240, max: 5000 };
export const TALL: { label: string; h: number | null }[] = [{ label: 'Short', h: 640 }, { label: 'Medium', h: 800 }, { label: 'Standard', h: 900 }, { label: 'Full', h: null }];
export const HIGH = 900;
/** The one a new design is kept with. */
export const sizeFor = (width: number): Size => SIZES[width < 600 ? 2 : width < 1024 ? 1 : 0];

/** What a design and the shared look say at a given moment. */
export interface Look {
	html: string;
	css: string;
}

/** Something the AI wants to know about its proposal: one single question. */
export interface DesignNote {
	question: string;
	/** Recommended first. */
	answers: string[];
	/** Way to the part of the design it talks about, if it talks about one. */
	way?: number[];
}

/** The only element a proposal changes, before and after. */
export interface DesignPart {
	way: number[];
	name: string;
	before: string;
	after: string;
	/** Rules it needs that the design does not have. */
	styles?: string;
}

/** A block that repeats in several designs, under one name. */
export interface NamedBlock {
	name: string;
	designs: string[];
}

/** What the AI has proposed and the person has not decided yet. */
export interface DesignDraft extends Look {
	id: string;
	request: string;
	/** Chat conversation where it was proposed. */
	session?: string;
	/** Chat conversation opened from the editor to talk it over: it goes on from it. */
	talk?: string;
	/** When it was made or changed, to tell a new version from one already seen. */
	at: string;
	/** Without it, it changes the whole design. */
	part?: DesignPart;
	note?: DesignNote;
	/** It makes a block like the one of the same name in another design. Nobody asked for it: it is there while they differ. */
	shared?: { name: string; like: string };
}

/** A proposal that waits, without its text. */
export interface DesignWaiting extends Pick<DesignDraft, 'id' | 'session' | 'talk' | 'at' | 'shared'> {
	path: string;
}

/** Whether a conversation can change that proposal. */
export const belongs = (d: Pick<DesignDraft, 'session' | 'talk'>, session: string) => d.session === session || d.talk === session;

/** What the person has in view in the editor when they talk about it in the chat, with what is not saved yet. */
export interface OnScreen extends Look {
	path: string;
	/** Pixels wide it is seen at. */
	width: number;
	/** The proposal in view. Without it, it is the design itself. */
	draft?: string;
	/** The only element that changes. before: how it was in the design the proposal was made from. */
	part?: Pick<DesignPart, 'way' | 'name'> & { before?: string };
}

/** How a design was last looked at. h null: whole. */
export interface Seen {
	w: number;
	h: number | null;
}

export interface DesignFile {
	/** null: it has not been created yet. */
	html: string | null;
	css: string;
	/** The proposals that wait, the newest last. */
	drafts: DesignDraft[];
	/** The size the canvas was last used at, in any design. Without it, the one it was made for. */
	seen?: Seen;
}

/** The shared look. off: the designs that do not follow it, and why. */
export interface Style {
	css: string;
	off: Record<string, string>;
}

/** What the model returns: a whole design, or only the element that was asked about. */
export interface DesignAnswer {
	html: string;
	/** null: the shared look stays the same. */
	css: string | null;
	/** What it asks about it. Its part comes marked in the design with ASKED. */
	note?: DesignNote;
}

/** Attribute that tells the model which element it has to change. */
export const TARGET = 'data-change-this';
/** Attribute with which the model says which element its question is about. */
export const ASKED = 'data-asked-about';

/** From a design to the shared look: "../../design.css". */
/** It links the shared look. */
export const usesStyle = (html: string) => /<link\b[^>]*\bdesign\.css/i.test(html);

export const styleHref = (path: string) => '../'.repeat(path.split('/').length - 1) + STYLE_PATH;

/** After moving a design, its link to the shared look has to follow. */
export const relinkStyle = (html: string, path: string) =>
	html.replace(/(<link\b[^>]*\bhref=["'])(?:\.\.?\/)*design\.css(?=["'])/gi, (_, open) => open + styleHref(path));

/** The designs of a main folder, with the ones of the folders inside. */
export interface DesignSection {
	path: string;
	title: string;
	designs: string[];
}
/** Without the ones that have no design. waiting: the ones proposed, which may not have a file yet. */
export function designSections(root: FolderNode, waiting: string[]): DesignSection[] {
	const all = (f: FolderNode): string[] => {
		const own = waiting.filter((p) => p.slice(0, Math.max(0, p.lastIndexOf('/'))) === f.path);
		return [...[...new Set([...f.files.map((x) => x.path).filter(isDesign), ...own])].sort((a, b) => a.localeCompare(b)), ...f.children.flatMap(all)];
	};
	return root.children.map((f) => ({ path: f.path, title: f.title, designs: all(f) })).filter((f) => f.designs.length);
}

const COLOR = /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b|\b(?:rgb|hsl)a?\([^)]*\)|\b(?:oklch|oklab|lab|lch)\([^)]*\)/gi;
/** Black, white, greys and what lets see through, such as a shadow, are not a look of their own. */
const plain = (color: string) => /^#([\da-f]{1,2})\1\1$/i.test(color) || /[/,]\s*0?\.\d+\s*\)$/.test(color) || /^rgba?\(\s*(\d+)[\s,]+\1[\s,]+\1\b/i.test(color);
/** Why a design does not follow the shared look, or null if it does: it takes nothing from it, has its own type, or more colors of its own than shared ones. */
export function offLook(html: string, css: string): string | null {
	const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n') + [...html.matchAll(/\s(?:style|fill|stroke)="([^"]*)"/gi)].map((m) => m[1]).join('\n');
	if (!usesStyle(html)) return `It does not use ${STYLE_PATH}`;
	const font = [...styles.matchAll(/\bfont-family\s*:\s*([^;}]+)/gi)].map((m) => m[1].trim()).find((f) => !/^(?:var\(|inherit)/i.test(f));
	if (font) return `It has its own type: ${font}`;
	const shared = css.toLowerCase();
	const own = new Set((styles.match(COLOR) ?? []).map((c) => c.toLowerCase()).filter((c) => !plain(c) && !shared.includes(c)));
	const names = new Set(readTokens(css).filter((t) => hexColor(t.value)).map((t) => t.name));
	const taken = new Set([...styles.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]).filter((n) => names.has(n)));
	return own.size > taken.size ? `It has ${own.size} colors of its own: ${[...own].slice(0, 5).join(', ')}` : null;
}

/** Free name for a new design in a folder: map.html, map-2.html… */
export function freeDesign(folder: string, taken: string[]): string {
	const names = new Set(taken.map((n) => n.toLowerCase()));
	const stem = folder.split('/').at(-1) || 'design';
	let name = `${stem}.html`;
	for (let n = 2; names.has(name.toLowerCase()); n++) name = `${stem}-${n}.html`;
	return folder ? `${folder}/${name}` : name;
}

/** Nothing in a style may load something from outside: neither @import nor url() to an address. */
export const cleanCss = (css: string) => css
	.replace(/@import\b[^;]*(?:;|$)/gi, '')
	.replace(/url\(\s*(?!["']?\s*(?:data:|#))(?:"[^"]*"|'[^']*'|[^)]*)\s*\)/gi, 'none');

// --- What the model writes ---

const fence = (text: string, lang: string) => new RegExp('```' + lang + '[^\\n]*\\n([\\s\\S]*?)(?:```|$)', 'i').exec(text)?.[1].trim() ?? null;

/** The question that may come with a design, outside its blocks of code. */
export function readNote(text: string): DesignNote | null {
	const { text: rest, options } = splitOptions(text.replace(/```(?:html|css)\b[\s\S]*?(?:```|$)/gi, ''));
	return /<\/html>/i.test(rest) || !endsAsking(rest) ? null : { question: questionOf(rest), answers: options };
}

/** Takes the design out of the model's answer, with or without code blocks. null if there is none. */
export function readAnswer(text: string, part: boolean): DesignAnswer | null {
	const css = fence(text, 'css');
	const rest = css === null ? text : text.replace(/```css[^\n]*\n[\s\S]*?(?:```|$)/i, '');
	let html = fence(rest, 'html') ?? rest;
	const start = part ? html.search(/<[a-z]/i) : html.search(/<!doctype html|<html\b/i);
	const from = start >= 0 ? start : html.search(/<[a-z]/i);
	if (from < 0) return null;
	html = html.slice(from, html.lastIndexOf('>') + 1);
	return html ? { html, css: css || null } : null;
}

// --- Shared look ---

export interface Token {
	name: string;
	value: string;
}

const TOKEN = /(--[\w-]+)(\s*:\s*)([^;{}]+)(?=[;}])/g;

const rootBlock = (css: string) => {
	const m = /:root\s*\{[^}]*\}/.exec(css);
	return m ? { start: m.index, text: m[0] } : null;
};

/** Values of ":root", which is what is changed by hand. */
export function readTokens(css: string): Token[] {
	return [...(rootBlock(css)?.text ?? '').matchAll(TOKEN)].map((m) => ({ name: m[1], value: m[3].trim() }));
}

export function setToken(css: string, name: string, value: string): string {
	const root = rootBlock(css);
	const clean = value.replace(/[;{}]/g, '').trim();
	if (!root || !clean) return css;
	const next = root.text.replace(TOKEN, (all, key, colon) => (key === name ? `${key}${colon}${clean}` : all));
	return css.slice(0, root.start) + next + css.slice(root.start + root.text.length);
}

/** "accent-text" is read as "Accent text". */
export const tokenLabel = (name: string) => {
	const words = name.replace(/^--/, '').replace(/-/g, ' ');
	return words[0].toUpperCase() + words.slice(1);
};

/** In #rrggbb, which is what the color picker understands. null if it is not that kind of color. */
export function hexColor(value: string): string | null {
	if (/^#[\da-f]{6}$/i.test(value)) return value.toLowerCase();
	const short = /^#([\da-f])([\da-f])([\da-f])$/i.exec(value);
	return short ? `#${short.slice(1).map((c) => c + c).join('')}`.toLowerCase() : null;
}

/** Starting look, if the model does not write one. */
export const STARTER_CSS = `:root {
  --bg: #f6f7f9;
  --surface: #ffffff;
  --text: #1c2230;
  --text-dim: #5b6475;
  --border: #d9dde5;
  --accent: #3b62d8;
  --accent-text: #ffffff;
  --radius: 10px;
  --font: system-ui, sans-serif;
}

*, *::before, *::after { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.5 var(--font); }
.card { padding: 16px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); }
.button { padding: 10px 16px; font: inherit; color: var(--accent-text); background: var(--accent); border: 0; border-radius: var(--radius); }
.input { padding: 10px 12px; font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); }
`;

// --- Dropping ---

export interface Area {
	x: number;
	y: number;
	w: number;
	h: number;
}

const distance = (a: Area, x: number, y: number) =>
	Math.hypot(Math.max(a.x - x, 0, x - a.x - a.w), Math.max(a.y - y, 0, y - a.y - a.h));
/** They share more than half of their height: they are one beside the other. */
const sameRow = (a: Area, b: Area) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > Math.min(a.h, b.h) / 2;

/**
 * Where something lands among the children of a box: before the one in "index", with the line that shows it.
 * row: how a box with one or no children places them.
 */
export function dropSpot(children: Area[], box: Area, x: number, y: number, row: boolean): { index: number; line: Area } {
	if (!children.length) return { index: 0, line: row ? { x: box.x + 2, y: box.y, w: 0, h: box.h } : { x: box.x, y: box.y + 2, w: box.w, h: 0 } };
	let near = 0;
	children.forEach((c, i) => {
		if (distance(c, x, y) < distance(children[near], x, y)) near = i;
	});
	const c = children[near];
	const beside = [children[near - 1], children[near + 1]].filter(Boolean);
	const across = beside.length ? beside.some((b) => sameRow(b, c)) : row;
	const after = across ? x > c.x + c.w / 2 : y > c.y + c.h / 2;
	return {
		index: near + (after ? 1 : 0),
		line: across ? { x: c.x + (after ? c.w : 0), y: c.y, w: 0, h: c.h } : { x: c.x, y: c.y + (after ? c.h : 0), w: c.w, h: 0 }
	};
}

/** Lines of a design with only what is read on screen, to search in it. */
export const visibleLines = (html: string) => html
	.replace(/<(style|script|title)\b[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->/gi, (all) => all.replace(/[^\n]/g, ''))
	.replace(/<[^>]*>/g, (all) => ' ' + all.replace(/[^\n]/g, ''));
