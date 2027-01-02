import { rulesOf, still as withoutState, type Rule } from '#lib/markup.ts';
import { ASKED, cleanCss, dropSpot, SECTION, styleHref, TARGET, type Area, type DesignDraft, type DesignPart, type Look } from '#lib/design.ts';

/** Nothing in a design can run or load anything: neither what the model writes nor a file that came with Git. */
const GUARD = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";
const HEAD = `<meta http-equiv="Content-Security-Policy" content="${GUARD}">`;
/** Empty page where a design is drawn. Its guard stays even if everything inside is replaced. */
export const SHELL = `<!doctype html><html><head>${HEAD}</head><body></body></html>`;

const GONE = 'script, noscript, iframe, frame, object, embed, applet, base, template, link, meta[http-equiv], audio, video, source, animate, set';
const SHARED = 'data-shared-look';
const SIZE = 'projectbook-size';

/** Removes what a picture does not need. Returns whether something the person wrote was lost. */
function strip(root: ParentNode): boolean {
	let lost = false;
	for (const el of root.querySelectorAll(GONE)) {
		const known = el.matches('link[href$="design.css" i], meta[http-equiv="content-type" i], meta[http-equiv="x-ua-compatible" i]');
		if (!known) lost = true;
		el.remove();
	}
	for (const el of root.querySelectorAll('*')) {
		for (const { name, value } of [...el.attributes]) {
			const address = /^(?:src|srcset|href|xlink:href|action|formaction|background|poster|data|ping)$/i.test(name);
			const link = el.localName === 'a' && name === 'href' && !/^\s*(?:javascript|data|vbscript):/i.test(value.replace(/[\x00-\x20]/g, ''));
			if (/^on/i.test(name) || (address && !link && !/^\s*(?:#|data:image\/)/i.test(value))) {
				el.removeAttribute(name);
				lost = true;
			} else if (name === 'style' && cleanCss(value) !== value) {
				el.setAttribute(name, cleanCss(value));
				lost = true;
			}
		}
		if (el.localName === 'style' && cleanCss(el.textContent) !== el.textContent) {
			el.textContent = cleanCss(el.textContent);
			lost = true;
		}
	}
	return lost;
}

function open(html: string): { doc: Document; lost: boolean } {
	const doc = new DOMParser().parseFromString(html, 'text/html');
	return { lost: strip(doc), doc };
}

/** The text of a design, with its link to the shared look and without what only the editor needs. */
function write(root: Element, path: string): string {
	const copy = root.cloneNode(true) as HTMLElement;
	copy.querySelectorAll(`[${SHARED}], meta[http-equiv]`).forEach((el) => el.remove());
	// What is tried and undone leaves empty attributes.
	copy.querySelectorAll('[style=""]').forEach((el) => el.removeAttribute('style'));
	const head = copy.querySelector('head')!;
	const link = head.ownerDocument.createElement('link');
	link.rel = 'stylesheet';
	link.setAttribute('href', styleHref(path));
	head.insertBefore(link, head.querySelector('style'));
	// The spaces are always the same: writing twice gives the same text.
	head.replaceChildren('\n', ...[...head.children].flatMap((c) => [c, '\n']));
	const last = copy.querySelector('body')?.lastChild;
	if (last?.nodeType === 3) last.textContent = `${last.textContent!.trimEnd()}\n`;
	return `<!doctype html>\n${copy.outerHTML}\n`;
}

/** Leaves a design as Projectbook writes it. */
export function tidy(html: string, path: string): { html: string; lost: boolean; size: string | null } {
	const { doc, lost } = open(html);
	return { html: write(doc.documentElement, path), lost, size: doc.querySelector(`meta[name="${SIZE}"]`)?.getAttribute('content') ?? null };
}

export const isBlank = (html: string) => !open(html).doc.body.children.length;

export function withSize(html: string, size: string, path: string): string {
	const { doc } = open(html);
	let meta = doc.querySelector(`meta[name="${SIZE}"]`);
	if (!meta) {
		meta = doc.createElement('meta');
		meta.setAttribute('name', SIZE);
		doc.head.prepend(meta);
	}
	meta.setAttribute('content', size);
	return write(doc.documentElement, path);
}

// --- Sections ---

/** The ones that are not inside another. */
const sectionsIn = (doc: Document) => [...doc.body.querySelectorAll(`[${SECTION}]`)].filter((el) => el.getAttribute(SECTION)!.trim() && !el.parentElement!.closest(`[${SECTION}]`));
const namesIn = (doc: Document) => [...new Set(sectionsIn(doc).map((el) => el.getAttribute(SECTION)!))];
/** The names of its sections, in the order they are written. */
export const sectionNames = (html: string) => (html.includes(SECTION) ? namesIn(new DOMParser().parseFromString(html, 'text/html')) : []);

/** The name of the section an element is in. */
export function sectionOf(el: Element): string | null {
	let name: string | null = null;
	for (let at = el.closest(`[${SECTION}]`); at; at = at.parentElement?.closest(`[${SECTION}]`) ?? null) name = at.getAttribute(SECTION);
	return name;
}
export function sectionAt(html: string, way: number[]): string | null {
	const el = html.includes(SECTION) ? follow(new DOMParser().parseFromString(html, 'text/html'), way) : null;
	return el && sectionOf(el);
}

/** Leaves only one section in view. What is outside all of them stays. */
function showOnly(doc: Document, name: string): void {
	const style = doc.createElement('style');
	style.setAttribute(SHARED, '');
	const text = name.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\a ');
	style.textContent = `[${SECTION}]:not([${SECTION}="${text}"], [${SECTION}=""], [${SECTION}] [${SECTION}]) { display: none !important; }`;
	doc.head.append(style);
}

/** The sections a proposal changes, or null if it also changes something that is not in one. */
export function changedSections(before: string, after: string): string[] | null {
	if (!after.includes(SECTION)) return null;
	const [a, b] = [open(before).doc, open(after).doc];
	const [was, is] = [a, b].map((doc) => Map.groupBy(sectionsIn(doc), (el) => el.getAttribute(SECTION)!));
	if (is.size < 2 || [...was.keys()].some((name) => !is.has(name))) return null;
	const text = (list: Element[] | undefined) => list?.map((el) => el.outerHTML).join('\n');
	const changed = [...is].filter(([name, list]) => text(list) !== text(was.get(name))).map(([name]) => name);
	// New rules are for what is new. A rule that changes can reach any section.
	const rules = (doc: Document) => [...doc.querySelectorAll('style')].flatMap((el) => el.textContent.split('\n')).map((l) => l.trim()).filter(Boolean);
	const kept = new Set(rules(b));
	if (rules(a).some((l) => !kept.has(l))) return null;
	for (const doc of [a, b]) for (const el of [...sectionsIn(doc), ...doc.querySelectorAll('style')]) el.remove();
	const rest = (doc: Document) => doc.body.outerHTML.replace(/\s+/g, ' ').replace(/> </g, '><');
	return changed.length && rest(a) === rest(b) ? changed : null;
}

function dress(doc: Document, css: string): Document {
	const style = doc.createElement('style');
	style.setAttribute(SHARED, '');
	style.textContent = cleanCss(css);
	doc.head.prepend(style);
	return doc;
}

/** Draws a design in the frame, without reloading it. only: the one section that is seen. */
export function draw(frame: Document, look: Look, only: string | null = null): void {
	const { doc } = open(look.html);
	const top = frame.scrollingElement?.scrollTop ?? 0;
	dress(doc, look.css);
	if (only !== null) showOnly(doc, only);
	frame.replaceChild(frame.adoptNode(doc.documentElement), frame.documentElement);
	if (frame.scrollingElement) frame.scrollingElement.scrollTop = top;
}

export const read = (frame: Document, path: string) => write(frame.documentElement, path);

/** Whole page for a thumbnail, which nobody touches. With several sections, the first one. */
export function still(look: Look): string {
	const { doc } = open(look.html);
	const [first, second] = namesIn(doc);
	dress(doc, look.css).head.insertAdjacentHTML('afterbegin', HEAD);
	if (second) showOnly(doc, first);
	return `<!doctype html>${doc.documentElement.outerHTML}`;
}

// --- Elements ---

/** Way to an element from the body, to find it again after drawing. */
export function wayTo(el: Element): number[] {
	const way: number[] = [];
	for (let at = el; at.parentElement && at.localName !== 'body'; at = at.parentElement) way.unshift([...at.parentElement.children].indexOf(at));
	return way;
}

export const follow = (doc: Document, way: number[]): Element | null =>
	way.reduce<Element | null>((at, i) => at?.children[i] ?? null, doc.body);

/** The design with an element marked, so the model knows which one it has to change. */
export function markPart(html: string, way: number[], path: string): string {
	const { doc } = open(html);
	follow(doc, way)?.setAttribute(TARGET, '');
	return write(doc.documentElement, path);
}

/** Puts the model's element in place of the old one. null if it did not write any. */
export function replacePart(html: string, way: number[], part: string, path: string): string | null {
	const { doc } = open(html);
	const old = follow(doc, way);
	if (!old || old === doc.body) return null;
	const range = doc.createRange();
	range.selectNode(old);
	const piece = range.createContextualFragment(part);
	strip(piece);
	const next = piece.querySelector(`[${TARGET}]`) ?? [...piece.children].find((c) => c.localName !== 'style');
	if (!next) return null;
	next.removeAttribute(TARGET);
	old.replaceWith(next);
	return write(doc.documentElement, path);
}

/** Finds the element the model's question is about and leaves the design without its mark. */
export function takeAsked(html: string, path: string): { html: string; way?: number[] } {
	const { doc } = open(html);
	const marked = [...doc.querySelectorAll(`[${ASKED}]`)];
	if (!marked.length) return { html };
	marked.forEach((el) => el.removeAttribute(ASKED));
	const way = wayTo(marked[0]);
	return { html: write(doc.documentElement, path), ...(way.length ? { way } : {}) };
}

/** What a proposal does to one element. */
export function partOf(before: string, after: string, way: number[], name: string): DesignPart | null {
	const [a, b] = [before, after].map((html) => follow(open(html).doc, way)?.outerHTML);
	return a && b ? { way, name, before: a, after: b } : null;
}

/** A piece as the browser writes it: a file changed outside can have it in other words. */
function written(html: string): string {
	const box = document.createElement('template');
	box.innerHTML = html;
	strip(box.content);
	return box.innerHTML;
}

/**
 * How the design would be with a proposal. One that changes a single element is put into the design as it is now, so what was accepted or done by hand since then stays.
 * way: to that element. whole: it is no longer as it was, and the proposal brings the whole design it was made from.
 */
export function applied(now: Look | null, draft: DesignDraft, path: string): Look & { way: number[]; whole: boolean } {
	const { part } = draft;
	if (now && part) {
		const { doc } = open(now.html);
		const there = follow(doc, part.way);
		const before = written(part.before);
		const old = there?.outerHTML === before ? there : [...doc.body.querySelectorAll('*')].find((el) => el.outerHTML === before);
		if (old) {
			const way = wayTo(old);
			old.outerHTML = part.after;
			if (part.styles) {
				const own = doc.head.querySelector('style') ?? doc.head.appendChild(doc.createElement('style'));
				own.textContent = `${own.textContent.trimEnd()}\n${part.styles}\n`;
			}
			strip(doc);
			return { html: write(doc.documentElement, path), css: now.css, way, whole: false };
		}
	}
	return { html: tidy(draft.html, path).html, css: draft.css, way: part?.way ?? [], whole: !!part };
}

const CHANGED = 'data-changed';
const REMOVED = 'data-removed';

/** The design with a proposal, for its miniature: what it adds or changes marked, and what it removes dashed in its place. */
export function previewOf(before: Look | null, after: Look): { page: string; changed: boolean; removed: boolean } {
	const doc = open(after.html).doc;
	let [changed, removed] = [false, false];
	if (before) {
		const own = (el: Element) => (el.localName === 'svg' ? el.outerHTML : [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).filter(Boolean).join(' '));
		const key = (el: Element) => [el.localName, el.getAttribute('class'), el.getAttribute('style'), own(el)].join('|');
		const all = (d: Document) => [...d.body.querySelectorAll('*')].filter((el) => el.localName !== 'style' && !el.parentElement!.closest('svg'));
		const old = open(before.html).doc;
		const left = Map.groupBy(all(old), key);
		/** Each element of before with the one that is the same after. */
		const same = new Map<Element, Element>([[old.body, doc.body]]);
		const fresh = new Set<Element>();
		for (const el of all(doc)) {
			const twin = left.get(key(el))?.shift();
			if (twin) same.set(twin, el);
			else fresh.add(el);
		}
		for (const el of all(old)) {
			const parent = same.get(el.parentElement!);
			// Without its place, or with something of its kind there instead, it is a change and not something removed.
			if (same.has(el) || !parent || [...parent.children].some((c) => fresh.has(c) && c.localName === el.localName)) continue;
			// What it held may still be there, in another place.
			if ([...el.querySelectorAll('*')].some((c) => same.has(c))) continue;
			const ghost = doc.importNode(el, true);
			ghost.setAttribute(REMOVED, '');
			let next = el.nextElementSibling;
			while (next && !same.has(next)) next = next.nextElementSibling;
			const spot = next && same.get(next)!;
			parent.insertBefore(ghost, spot?.parentElement === parent ? spot : null);
			removed = true;
		}
		for (const el of fresh) if (![...fresh].some((o) => o !== el && o.contains(el))) {
			el.setAttribute(CHANGED, '');
			changed = true;
		}
	}
	dress(doc, after.css).head.insertAdjacentHTML('afterbegin', HEAD);
	// In miniature, the section that changes.
	const sections = namesIn(doc);
	const touched = doc.querySelector(`[${CHANGED}], [${REMOVED}]`);
	if (sections.length > 1) showOnly(doc, (touched && sectionOf(touched)) ?? sections[0]);
	const mark = doc.createElement('style');
	mark.textContent = `[${CHANGED}] { outline: 5px solid #8b7cf6 !important; outline-offset: -2px !important; } [${REMOVED}] { outline: 5px dashed #9a97a8 !important; outline-offset: -2px !important; opacity: 0.35 !important; }`;
	doc.head.append(mark);
	return { page: `<!doctype html>${doc.documentElement.outerHTML}`, changed, removed };
}

/** Scrolls the lists and panels of the design that hide an element, and nothing outside it. */
export function bringInside(el: Element): void {
	const view = el.ownerDocument.defaultView!;
	for (let box = el.parentElement; box && box !== el.ownerDocument.body; box = box.parentElement) {
		if (!/auto|scroll|hidden/.test(view.getComputedStyle(box).overflowY) || box.scrollHeight <= box.clientHeight) continue;
		const [a, b] = [el.getBoundingClientRect(), box.getBoundingClientRect()];
		if (a.top < b.top || a.height > b.height) box.scrollTop += a.top - b.top;
		else if (a.bottom > b.bottom) box.scrollTop += a.bottom - b.bottom;
	}
	const page = el.ownerDocument.scrollingElement;
	const a = el.getBoundingClientRect();
	if (page && (a.bottom < 40 || a.top > view.innerHeight - 40)) page.scrollTop += a.top - Math.max(20, (view.innerHeight - a.height) / 2);
}

/** What is taken when touching a point: a drawing counts as one piece, and the page itself is not taken. */
export function pick(frame: Document, x: number, y: number): HTMLElement | null {
	const el = frame.elementFromPoint(x, y);
	const whole = el?.closest('svg') ?? el;
	return !whole || whole === frame.body || whole === frame.documentElement ? null : (whole as HTMLElement);
}

const NAMES: Record<string, string> = {
	a: 'Link', button: 'Button', h1: 'Title', h2: 'Title', h3: 'Title', h4: 'Title', p: 'Text', span: 'Text', b: 'Text', strong: 'Text', small: 'Text', label: 'Label',
	input: 'Field', textarea: 'Field', select: 'List', ul: 'List', ol: 'List', li: 'List item', nav: 'Menu', header: 'Header', footer: 'Footer', main: 'Content',
	section: 'Section', aside: 'Side panel', svg: 'Drawing', img: 'Image', table: 'Table', form: 'Form'
};
export function nameOf(el: Element): string {
	const section = el.getAttribute(SECTION)?.trim();
	if (section) return `Section "${section}"`;
	const text = ((el as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim();
	return `${NAMES[el.localName] ?? 'Box'}${text && el.localName !== 'svg' ? ` "${text.length > 28 ? `${text.slice(0, 27)}…` : text}"` : ''}`;
}

/** What goes inside a line of text or a button. */
const INLINE = /^(?:a|b|strong|em|i|small|span|code|br|svg|button|input|select|label)$/;

/** What a proposal changes, in a few lines: the texts it adds and removes and, apart from them, whether the look changes. */
export function changesOf(before: Look, after: Look): { tag: 'Added' | 'Removed' | 'Look'; text: string }[] {
	const texts = (doc: Document) => [...doc.querySelectorAll('body *')].filter((el) => el.localName !== 'style')
		.flatMap((el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.replace(/\s+/g, ' ').trim())).filter(Boolean);
	const styles = (doc: Document) => JSON.stringify([[...doc.querySelectorAll('style')].map((el) => el.textContent), [...doc.querySelectorAll('body *')].map((el) => [el.getAttribute('style'), el.getAttribute('class')]).filter(([s, c]) => s || c)]);
	const [a, b] = [open(before.html).doc, open(after.html).doc];
	const [was, is] = [texts(a), texts(b)];
	const without = (list: string[], other: string[]) => {
		const left = [...other];
		return list.filter((t) => {
			const at = left.indexOf(t);
			if (at >= 0) left.splice(at, 1);
			return at < 0;
		});
	};
	const say = (list: string[]) => (list.length
		? `${list.slice(0, 3).map((t) => `“${t.length > 60 ? `${t.slice(0, 59)}…` : t}”`).join(', ')}${list.length > 3 ? ` and ${list.length - 3} more` : ''}` : 'Nothing.');
	const [added, removed] = [without(is, was), without(was, is)];
	const look = [
		...(!added.length && !removed.length && was.join('\n') !== is.join('\n') ? ['The same texts, in other places.'] : []),
		...(styles(a) !== styles(b) ? ['Shapes, sizes or colors change.'] : []),
		...(before.css !== after.css ? ['The shared one changes, which all the designs use.'] : [])
	];
	return [{ tag: 'Added', text: say(added) }, { tag: 'Removed', text: say(removed) }, { tag: 'Look', text: look.join(' ') || 'Nothing.' }];
}

/** Its text can be written directly: it has nothing else inside. */
export const plain = (el: Element) => !el.children.length && !/^(?:svg|img|input|textarea|select|hr|br)$/.test(el.localName) && !!el.textContent?.trim();

export const areaOf = (el: Element): Area => {
	const r = el.getBoundingClientRect();
	return { x: r.x, y: r.y, w: r.width, h: r.height };
};

// The frame is another window: its own styles, not those of the app.
const styleOf = (el: Element) => el.ownerDocument.defaultView!.getComputedStyle(el);
export const isFree = (el: Element) => /^(?:absolute|fixed)$/.test(styleOf(el).position);

const BOXES = /^(?:div|section|main|header|footer|nav|aside|article|ul|ol|form|fieldset|figure|td|th|li|body|label)$/;
/** Something can be dropped inside: it holds boxes, or it is an empty box. A line of text does not count. */
function holds(el: Element): boolean {
	if (el.localName === 'body') return true;
	if (!BOXES.test(el.localName)) return false;
	const words = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
	return !words;
}

export interface Landing {
	parent: Element;
	before: Element | null;
	line: Area;
}

/** Where an element that is being dragged would go. */
export function landing(frame: Document, el: Element, x: number, y: number): Landing {
	const under = frame.elementsFromPoint(x, y).find((e) => !el.contains(e)) ?? frame.body;
	let box: Element | null = under.closest('svg') ?? under;
	while (box && box !== frame.body) {
		const a = areaOf(box);
		// Near the border it goes beside the box, not inside. Among neighbors that is wider: they are usually being reordered.
		const near = box.parentElement === el.parentElement ? Infinity : 14;
		const [ex, ey] = [Math.min(near, a.w * 0.3), Math.min(near, a.h * 0.3)];
		const inner = x > a.x + ex && x < a.x + a.w - ex && y > a.y + ey && y < a.y + a.h - ey;
		if (inner && holds(box)) break;
		box = box.parentElement;
	}
	const parent = box && box !== frame.documentElement ? box : frame.body;
	const children = [...parent.children].filter((c) => c !== el && !/^(?:style|script)$/.test(c.localName) && !isFree(c) && c.getClientRects().length);
	const style = styleOf(parent);
	const row = style.display.includes('flex') && !style.flexDirection.startsWith('column');
	const { index, line } = dropSpot(children.map(areaOf), areaOf(parent), x, y, row);
	return { parent, before: children[index] ?? null, line };
}

/** Takes an element out of the flow, right where it is, so that it can go anywhere. */
export function setFree(el: HTMLElement): void {
	const parent = el.parentElement!;
	const at = areaOf(el);
	if (parent.localName !== 'body' && styleOf(parent).position === 'static') parent.style.position = 'relative';
	Object.assign(el.style, { position: 'absolute', margin: '0', boxSizing: 'border-box', width: `${Math.round(at.w)}px`, height: `${Math.round(at.h)}px`, right: 'auto', bottom: 'auto', left: '0px', top: '0px' });
	// Measured instead of calculated: borders, scroll and nested boxes are already counted.
	const now = areaOf(el);
	moveTo(el, Math.round(at.x - now.x), Math.round(at.y - now.y));
}

export function backToFlow(el: HTMLElement): void {
	for (const p of ['position', 'left', 'top', 'right', 'bottom', 'margin', 'width', 'height']) el.style.removeProperty(p);
	// If a class makes it float, it has to be said here.
	if (isFree(el)) el.style.position = 'static';
}

export const moveTo = (el: HTMLElement, left: number, top: number) => Object.assign(el.style, { left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto' });
/** Current place of a free element. */
export const placeOf = (el: Element) => {
	const s = styleOf(el);
	return { left: parseFloat(s.left) || 0, top: parseFloat(s.top) || 0 };
};

// --- Text ---

/** Everything that shows text of its own, from an element down. */
const wordsIn = (el: Element) => [el, ...el.querySelectorAll('*')].filter((e): e is HTMLElement =>
	!e.closest('svg') && (/^(?:input|textarea|select)$/.test(e.localName) || [...e.childNodes].some((n) => n.nodeType === 3 && !!n.textContent!.trim())));

export type Align = 'left' | 'center' | 'right';

export interface TextLook {
	align: Align;
	/** null: there is no text in it. */
	size: number | null;
	bold: boolean;
	italic: boolean;
	/** null: it cannot become a list. */
	list: boolean | null;
}

const listOf = (el: Element) => (/^(?:ul|ol)$/.test(el.localName) ? el : el.localName === 'li' && el.parentElement && /^(?:ul|ol)$/.test(el.parentElement.localName) ? el.parentElement : null);
/** A list cannot go inside a line of text, and what already has another use stays. */
const canList = (el: Element) => /^(?:p|div|section|article)$/.test(el.localName) && !!el.parentElement && !/^(?:ul|ol)$/.test(el.parentElement.localName) && !!el.textContent?.trim();

export function textLook(el: Element): TextLook {
	const s = styleOf(el);
	const across = s.display.includes('flex') ? (s.flexDirection.startsWith('column') ? s.alignItems : s.justifyContent) : s.textAlign;
	const first = wordsIn(el)[0];
	const words = first && styleOf(first);
	return {
		align: /center/.test(across) ? 'center' : /right|end$/.test(across) ? 'right' : 'left',
		size: words ? Math.round(parseFloat(words.fontSize)) : null,
		bold: !!words && Number(words.fontWeight) >= 600,
		italic: !!words && words.fontStyle !== 'normal',
		list: listOf(el) ? true : canList(el) ? false : null
	};
}

export function alignTo(el: HTMLElement, to: Align): void {
	el.style.textAlign = to;
	const s = styleOf(el);
	if (s.display.includes('flex')) el.style[s.flexDirection.startsWith('column') ? 'alignItems' : 'justifyContent'] = { left: 'flex-start', center: 'center', right: 'flex-end' }[to];
}

export function setBold(el: Element, on: boolean): void {
	for (const e of wordsIn(el)) e.style.fontWeight = on ? '700' : '400';
}
export function setItalic(el: Element, on: boolean): void {
	for (const e of wordsIn(el)) e.style.fontStyle = on ? 'italic' : 'normal';
}
/** All its texts grow or shrink together, each from its own size. */
export function growText(el: Element, by: number): void {
	// Measured before touching any: some sizes depend on the one above.
	const sizes = wordsIn(el).map((e) => [e, Math.round(parseFloat(styleOf(e).fontSize))] as const);
	for (const [e, px] of sizes) e.style.fontSize = `${Math.min(200, Math.max(8, px + by))}px`;
}

/** The same element with another tag. */
function retag(el: Element, tag: string): HTMLElement {
	const next = el.ownerDocument.createElement(tag);
	for (const { name, value } of [...el.attributes]) next.setAttribute(name, value);
	next.append(...el.childNodes);
	return next;
}

/** Turns an element into a bullet list, one item per line or per piece it holds, or a list back into its pieces. Returns what takes its place. */
export function toggleList(el: HTMLElement): HTMLElement {
	const old = listOf(el);
	if (old) {
		for (const li of [...old.children]) li.replaceWith(retag(li, [...li.children].some((c) => !INLINE.test(c.localName)) ? 'div' : 'p'));
		const box = retag(old, 'div');
		box.style.removeProperty('list-style');
		box.style.removeProperty('padding-left');
		old.replaceWith(box);
		return box;
	}
	const list = retag(el, 'ul');
	Object.assign(list.style, { listStyle: 'disc', paddingLeft: '20px' });
	const pieces: Node[][] = [[]];
	for (const n of [...list.childNodes]) {
		const block = n.nodeType === 1 && !INLINE.test((n as Element).localName);
		if (block || (n as Element).localName === 'br') pieces.push(...(block && (n as Element).localName !== 'br' ? [[n], []] : [[]]));
		else pieces.at(-1)!.push(n);
	}
	list.replaceChildren(...pieces.filter((p) => p.some((n) => n.nodeType === 1 || n.textContent?.trim())).map((p) => {
		const only = p.length === 1 && /^(?:p|div)$/.test((p[0] as Element).localName) ? (p[0] as Element) : null;
		if (only) return retag(only, 'li');
		const li = list.ownerDocument.createElement('li');
		li.append(...p);
		return li;
	}));
	el.replaceWith(list);
	return list;
}

export function resizeTo(el: HTMLElement, w: number | null, h: number | null): void {
	const s = styleOf(el);
	const line = s.display === 'inline';
	if (line) el.style.display = 'inline-block';
	el.style.boxSizing = 'border-box';
	if (w !== null) {
		el.style.width = `${Math.max(8, Math.round(w))}px`;
		if (s.maxWidth !== 'none') el.style.maxWidth = 'none';
	}
	if (h !== null) {
		el.style.height = `${Math.max(8, Math.round(h))}px`;
		if (s.maxHeight !== 'none') el.style.maxHeight = 'none';
	}
	const parent = el.parentElement;
	// Otherwise the box that places it would stretch or shrink it again.
	if (parent && styleOf(parent).display.includes('flex')) el.style.flex = 'none';
}

/** The rules of a style sheet that style an element. The ones for every element say nothing about it. */
export function rulesFor(el: Element, css: string): Rule[] {
	return rulesOf(css).filter((r) => {
		const selector = withoutState(r.selector).split(',').filter((s) => !/^\s*\*?\s*$/.test(s)).join(',');
		try {
			return !!selector && el.matches(selector);
		} catch {
			return false;
		}
	});
}

/** An element of a design that is not drawn, found by its way. */
export const elementOf = (html: string, way: number[]) => (way.length ? follow(open(html).doc, way) : null);
