import { cleanCss, dropSpot, styleHref, TARGET, type Area, type Look } from '#lib/design.ts';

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

function dress(doc: Document, css: string): Document {
	const style = doc.createElement('style');
	style.setAttribute(SHARED, '');
	style.textContent = cleanCss(css);
	doc.head.prepend(style);
	return doc;
}

/** Draws a design in the frame, without reloading it. */
export function draw(frame: Document, look: Look): void {
	const { doc } = open(look.html);
	const top = frame.scrollingElement?.scrollTop ?? 0;
	frame.replaceChild(frame.adoptNode(dress(doc, look.css).documentElement), frame.documentElement);
	if (frame.scrollingElement) frame.scrollingElement.scrollTop = top;
}

export const read = (frame: Document, path: string) => write(frame.documentElement, path);

/** Whole page for a thumbnail, which nobody touches. */
export function still(look: Look): string {
	const { doc } = open(look.html);
	dress(doc, look.css).head.insertAdjacentHTML('afterbegin', HEAD);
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
	const text = ((el as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim();
	return `${NAMES[el.localName] ?? 'Box'}${text && el.localName !== 'svg' ? ` "${text.length > 28 ? `${text.slice(0, 27)}…` : text}"` : ''}`;
}

/** A piece of the design in its hierarchy. */
export interface Part {
	way: number[];
	name: string;
	depth: number;
	/** Parts right below it. */
	kids: number;
}

/** There is usually one of each: its kind says enough. */
const LANDMARKS = /^(?:header|nav|main|footer)$/;
const ZONES = /^(?:header|nav|main|section|article|aside|footer|form|fieldset|ul|ol|table|figure)$/;
const BLOCKS = /^(?:h[1-6]|p|img|textarea|pre|blockquote|li)$/;
/** What goes inside a line of text or a button: too small for the hierarchy. */
const INLINE = /^(?:a|b|strong|em|i|small|span|code|br|svg|button|input|select|label)$/;

/** The sections and blocks of a design. Boxes that only wrap another one, or that are alone in theirs and read the same, are skipped, and what they hold takes their place. */
export function outlineOf(frame: Document): Part[] {
	const parts: Part[] = [];
	const visit = (parent: Element, depth: number, above: string, over: Part | null) => {
		const alone = [...parent.children].filter((c) => !INLINE.test(c.localName) && c.getClientRects().length).length === 1;
		for (const el of parent.children) {
			if (/^(?:style|script|svg)$/.test(el.localName) || !el.getClientRects().length) continue;
			const inside = [...el.children].filter((c) => c.getClientRects().length);
			const box = !INLINE.test(el.localName) && (inside.length > 1 || (!inside.length && !!el.textContent?.trim()));
			const name = nameOf(el);
			const words = name.slice(name.indexOf('"'));
			const listed = ZONES.test(el.localName) || BLOCKS.test(el.localName) || (box && !(alone && words === above));
			const part: Part | null = listed ? { way: wayTo(el), name: LANDMARKS.test(el.localName) ? NAMES[el.localName] : name, depth, kids: 0 } : null;
			if (part) {
				parts.push(part);
				if (over) over.kids++;
			}
			// A block of text is the last step.
			if (inside.some((c) => !INLINE.test(c.localName))) visit(el, depth + (listed ? 1 : 0), words, part ?? over);
		}
	};
	visit(frame.body, 0, '', null);
	return parts;
}

/** What a proposal changes, in a few lines: the texts it adds and removes and, apart from them, whether the look changes. */
export function changesOf(before: Look, after: Look): string[] {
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
	const say = (verb: string, list: string[]) => [
		...list.slice(0, 3).map((t) => `${verb} "${t.length > 60 ? `${t.slice(0, 59)}…` : t}"`), ...(list.length > 3 ? [`${verb} ${list.length - 3} more texts`] : [])
	];
	const [added, removed] = [without(is, was), without(was, is)];
	return [
		...say('Adds', added), ...say('Removes', removed),
		...(!added.length && !removed.length && was.join('\n') !== is.join('\n') ? ['Changes the order'] : []),
		...(styles(a) !== styles(b) ? ['Changes how it looks'] : []),
		...(before.css !== after.css ? ['Changes the shared look, which all the designs use'] : [])
	];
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

