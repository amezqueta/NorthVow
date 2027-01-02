/** Takes to an exact point of a pane and highlights it. */

/** A phrase as it is written in a document, without line marks. */
export function phrases(quote: string, show: (line: string) => string): string[] {
	const lines = quote.split('\n').map((l) => show(l.replace(/^\s*(?:[-*+]|#+|>|\d+\.)\s+|^description:\s*/, '').replace(/^…|…$/g, '')).trim()).filter(Boolean);
	const cells = lines.flatMap((l) => l.split('|')).map((c) => c.trim());
	// Whole; if not, its longest piece: split into cells or after an edit it may not match all.
	const parts = [...new Set([...lines, ...cells])].sort((a, b) => b.length - a.length).slice(0, 2);
	return [...new Set([lines.join(' '), ...parts])].filter((t) => t.length > 1);
}

const flat = (s: string) => s.toLowerCase().replace(/\s/g, ' ');

/** The text may be spread across several tags: it is searched in their whole. */
export function findText(root: Node, phrase: string): Range | null {
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	let text = '';
	const at: [Text, number][] = [];
	for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
		for (let i = 0; i < node.data.length; i++) {
			const c = flat(node.data[i])[0];
			if (c === ' ' && (!text || text.endsWith(' '))) continue;
			text += c;
			at.push([node, i]);
		}
	}
	const wanted = flat(phrase).replace(/ +/g, ' ').trim();
	const start = wanted ? text.indexOf(wanted) : -1;
	if (start < 0) return null;
	const range = document.createRange();
	range.setStart(...at[start]);
	const [last, offset] = at[start + wanted.length - 1];
	range.setEnd(last, offset + 1);
	return range;
}

const ranges = new Map<HTMLElement, Range>();
function paint(root: HTMLElement, range: Range | null) {
	if (range) ranges.set(root, range);
	else ranges.delete(root);
	if (typeof Highlight === 'undefined' || !CSS.highlights) return;
	CSS.highlights.set('quote', new Highlight(...ranges.values()));
}

/** The content arrives after the pane, and images push it: it persists for a moment, until the person touches something. */
export function pointAt(root: HTMLElement, find: () => Element | Range | null): () => void {
	const started = Date.now();
	let found: Element | Range | null = null;
	let until = 0;
	const step = () => {
		const alive = found && (found instanceof Range ? found.startContainer.isConnected && !found.collapsed : found.isConnected);
		if (!alive) {
			mark(false);
			found = find();
			if (found) {
				until ||= Date.now() + 1500;
				mark(true);
			}
		}
		if (found) center(root, found);
		if (Date.now() > (until || started + 6000)) clearInterval(timer);
	};
	const mark = (on: boolean) => {
		if (found instanceof Range) paint(root, on ? found : null);
		else if (found) found.toggleAttribute('data-here', on);
	};
	const timer = setInterval(step, 120);
	const stop = () => clearInterval(timer);
	const signals = ['wheel', 'pointerdown', 'keydown'] as const;
	for (const s of signals) root.addEventListener(s, stop, { passive: true });
	return () => {
		stop();
		mark(false);
		for (const s of signals) root.removeEventListener(s, stop);
	};
}

function center(root: HTMLElement, target: Element | Range) {
	let box = (target instanceof Range ? target.startContainer.parentElement : target.parentElement) as HTMLElement | null;
	const scrolls = (el: HTMLElement) => el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY);
	while (box && box !== root && !scrolls(box)) box = box.parentElement;
	// In the chat the one that scrolls is the root itself.
	if (!box || !scrolls(box)) return;
	const [a, b] = [target.getBoundingClientRect(), box.getBoundingClientRect()];
	// What does not fit is shown from the top.
	const gap = Math.max(16, (b.height - a.height) / 3);
	box.scrollTop += a.top - b.top - gap;
}