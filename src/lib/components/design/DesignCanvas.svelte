<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { Maximize, ZoomIn, ZoomOut } from '@lucide/svelte';
	import { SHARED_BLOCK } from '#lib/blocks.ts';
	import { HEIGHTS, SECTION, sizeFor, WIDTHS, type Area, type Look } from '#lib/design.ts';
	import {
		alignTo, areaOf, backToFlow, bringInside, draw, follow, growText, isFree, landing, moveTo, nameOf, pick, placeOf, plain, read, resizeTo, sectionNames, sectionOf, setBold, setFree, setItalic, SHELL, textLook, toggleList, wayTo, type Align, type Landing, type TextLook
	} from './dom.ts';

	export interface Picked {
		way: number[];
		name: string;
		/** Its text, if it has nothing else inside. */
		text: string | null;
		free: boolean;
		/** It is inside something that can also be taken. */
		nested: boolean;
		look: TextLook;
		/** Its shared-block name, or empty. */
		block: string;
	}

	let { look, path, wide = $bindable(), high = $bindable(), tall = $bindable(800), editable, picked = $bindable(null), marked = null, onchange }: {
		look: Look;
		path: string;
		/** Pixels wide it is seen at. */
		wide: number;
		/** Pixels high it is seen at, with its own scroll. null: whole. */
		high: number | null;
		/** The ones it is seen at now, also when it is whole. */
		tall?: number;
		/** false: it is only looked at. */
		editable: boolean;
		picked?: Picked | null;
		/** Way to the part the AI asks about: it stays marked. */
		marked?: number[] | null;
		onchange: (html: string) => void;
	} = $props();

	// --- Sections: each one is its own screen, and every frame holds the whole design with the others hidden ---

	/** Pixels of the design between one section and the next. */
	const GAP = 80;
	const names = $derived(sectionNames(look.html));
	const split = $derived(names.length > 1);
	const count = $derived(split ? names.length : 1);
	/** The only section a frame shows. null: all there is. */
	const only = (i: number) => (split ? names[i] : null);
	const total = $derived(wide * count + GAP * (count - 1));
	const offset = (i: number) => i * (wide + GAP);
	/** Room for the name above each one. */
	const head = $derived(split ? 30 : 0);

	const frames = $state<HTMLIFrameElement[]>([]);
	const glasses = $state<HTMLElement[]>([]);
	const loaded = $state<boolean[]>([]);
	const ready = $derived(Array.from({ length: count }, (_, i) => loaded[i]).every(Boolean));
	let working = $state(0);
	/** The section of what is chosen. */
	const active = $derived(working < count ? working : 0);
	/** The section under the pointer. */
	let over = $state(0);

	let width = $state(0);
	let height = $state(0);
	/** How high each one is seen, and how far down it is if it does not fit. */
	let talls = $state.raw<number[]>([]);
	let scrolls = $state.raw<{ top: number; all: number }[]>([]);
	const tallOf = (i: number) => talls[i] ?? tall;
	const longer = (i: number) => (scrolls[i]?.all ?? 0) > tallOf(i) + 1;
	/** What is chosen is being dragged. */
	let dragging = $state(false);

	// --- View: like a map, it is dragged and zoomed ---

	const ZOOM = { min: 0.1, max: 4 };
	const STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4];
	let stage: HTMLElement;
	/** Where the person has taken it. null: as wide as it fits, in the middle. */
	let taken = $state.raw<{ x: number; y: number; scale: number } | null>(null);
	/** The scale stays while the size is dragged: it has to follow the pointer. */
	let held = $state<number | null>(null);
	let sizing = $state<'w' | 'h' | null>(null);
	const at = $derived.by(() => {
		if (taken) return taken;
		const scale = held ?? Math.max(ZOOM.min, Math.min(1, (width - 56) / total));
		return { scale, x: (width - total * scale) / 2, y: Math.max(16 + head, (height - tall * scale + head) / 2) };
	});
	const scale = $derived(at.scale);

	/** Something of the design always stays in view. */
	function take(x: number, y: number, to = scale) {
		const [w, h] = [total * to, tall * to];
		taken = { scale: to, x: Math.min(width - 60, Math.max(60 - w, x)), y: Math.min(height - 60, Math.max(60 - h, y)) };
	}
	/** The point under the pointer stays where it is. */
	function zoom(to: number, px = width / 2, py = height / 2) {
		const next = Math.min(ZOOM.max, Math.max(ZOOM.min, to));
		take(px - ((px - at.x) * next) / scale, py - ((py - at.y) * next) / scale, next);
	}
	const stepZoom = (by: 1 | -1) => zoom((by > 0 ? STEPS.find((s) => s > scale + 0.005) : STEPS.findLast((s) => s < scale - 0.005)) ?? scale);
	/** The whole design in view. */
	function fit() {
		const to = Math.max(ZOOM.min, Math.min(1, (width - 56) / total, (height - 32 - head) / tall));
		taken = { scale: to, x: (width - total * to) / 2, y: (height - tall * to + head) / 2 };
	}
	/** One section as wide as it fits. */
	function focus(i: number) {
		const to = Math.max(ZOOM.min, Math.min(1, (width - 56) / wide));
		taken = { scale: to, x: (width - wide * to) / 2 - offset(i) * to, y: Math.max(16 + head, (height - tallOf(i) * to + head) / 2) };
	}
	/** Another design starts as wide as it fits. */
	export function recenter() {
		taken = null;
		working = 0;
		if (ready) for (let i = 0; i < count; i++) page(i).scrollTop = 0;
	}

	let panning = $state(false);
	function onpan(e: PointerEvent) {
		if (e.button > 1) return;
		// Without the middle button starting its own scroll.
		e.preventDefault();
		(document.activeElement as HTMLElement | null)?.blur();
		const [from, start] = [{ x: e.clientX, y: e.clientY }, at];
		stage.setPointerCapture(e.pointerId);
		const move = (m: PointerEvent) => {
			const [dx, dy] = [m.clientX - from.x, m.clientY - from.y];
			if (!panning && Math.hypot(dx, dy) < 4) return;
			panning = true;
			hover = shared = null;
			take(start.x + dx, start.y + dy);
		};
		const end = () => {
			stage.removeEventListener('pointermove', move);
			stage.removeEventListener('lostpointercapture', end);
			if (!panning && editable) select(null);
			panning = false;
		};
		stage.addEventListener('pointermove', move);
		stage.addEventListener('lostpointercapture', end);
	}

	/** Moves the view only if the element is out of it. */
	function reveal(el: Element) {
		bringInside(el);
		const a = areaOf(el);
		const [x, y, w, h] = [at.x + (offset(active) + a.x) * scale, at.y + a.y * scale, a.w * scale, a.h * scale];
		const hidden = (from: number, long: number, room: number) => from + Math.min(long, 40) > room || from + long < 40;
		if (hidden(x, w, width) || hidden(y, h, height)) take(at.x + (hidden(x, w, width) ? (width - w) / 2 - x : 0), at.y + (hidden(y, h, height) ? Math.max(20, (height - h) / 2) - y : 0));
	}

	/** Whole, it is measured from the height of its screen: what is as tall as the screen would grow with each measure. */
	function spread() {
		if (!ready) return;
		talls = Array.from({ length: count }, (_, i) => {
			if (high === null) frames[i].style.height = `${sizeFor(wide).h}px`;
			const to = high ?? Math.min(20_000, Math.max(sizeFor(wide).h, frame(i).documentElement.scrollHeight));
			frames[i].style.height = `${to}px`;
			return to;
		});
		tall = Math.max(...talls);
		scrolled();
	}
	const page = (i = active) => frame(i).scrollingElement as HTMLElement;
	const scrolled = () => (scrolls = Array.from({ length: count }, (_, i) => ({ top: page(i).scrollTop, all: page(i).scrollHeight })));
	/** Goes through a section inside its height. Returns whether it moved. */
	function roll(by: number, i = active): boolean {
		const from = page(i).scrollTop;
		page(i).scrollTop += by;
		scrolled();
		hover = shared = null;
		if (el || asked) measure();
		return page(i).scrollTop !== from;
	}

	const frame = (i = active) => frames[i].contentDocument!;
	/** Goes to the section that holds a part: in the others it is not seen. */
	function enter(way: number[]) {
		const part = follow(frame(), way);
		const i = part ? names.indexOf(sectionOf(part) ?? '') : -1;
		if (split && i >= 0) working = i;
	}
	let el: HTMLElement | null = null;
	let box = $state<Area | null>(null);
	let hover = $state<Area | null>(null);
	let line = $state<Area | null>(null);
	let asked = $state<Area | null>(null);
	/** The shared block under the pointer. */
	let shared = $state<(Area & { name: string }) | null>(null);
	/** The text being written over the design. */
	let writing = $state<string | null>(null);

	// --- Drawing ---

	/** What is already in each frame: what is changed by hand does not have to be drawn again there. */
	const drawn: (Look & { only: string | null } | null)[] = [];
	$effect(() => {
		const next = look;
		const shows = Array.from({ length: count }, (_, i) => only(i));
		if (!ready) return;
		untrack(() => {
			const old = shows.flatMap((name, i) => (next.html === drawn[i]?.html && next.css === drawn[i].css && name === drawn[i].only ? [] : [i]));
			if (!old.length) return;
			const way = el && wayTo(el);
			for (const i of old) {
				draw(frame(i), next, shows[i]);
				drawn[i] = { ...next, only: shows[i] };
			}
			hover = line = shared = null;
			if (!el || old.includes(active) || el.ownerDocument !== frame()) select(way && editable ? (follow(frame(), way) as HTMLElement | null) : null);
			spread();
		});
	});
	$effect(() => {
		void [wide, high];
		if (ready) untrack(spread);
	});
	$effect(() => {
		void look;
		const way = marked;
		if (!ready) return;
		untrack(() => {
			if (way) enter(way);
			const part = way && follow(frame(), way);
			if (part) reveal(part);
			measure();
		});
	});
	$effect(() => {
		if (!editable) untrack(() => select(null));
	});
	$effect(() => {
		void [wide, tall];
		if (ready) void tick().then(measure);
	});

	function select(next: HTMLElement | null) {
		if (next !== el) writing = null;
		el = next && next !== frame().body ? next : null;
		measure();
	}

	function measure() {
		box = el ? areaOf(el) : null;
		const part = marked && follow(frame(), marked);
		asked = part ? areaOf(part) : null;
		picked = el && {
			way: wayTo(el), name: nameOf(el), text: plain(el) ? el.textContent : null,
			free: isFree(el), nested: !!el.parentElement && el.parentElement !== frame().body, look: textLook(el), block: el.getAttribute(SHARED_BLOCK) ?? ''
		};
	}

	function done() {
		spread();
		measure();
		const html = read(frame(), path);
		if (html === look.html) return;
		drawn[active] = { css: look.css, html, only: only(active) };
		onchange(html);
	}

	// --- Tools ---

	export const clear = () => select(null);
	/** Highlights a part and brings it into view. When it is only looked at, it is marked but not chosen. */
	export function show(way: number[]) {
		if (!ready) return;
		enter(way);
		const part = follow(frame(), way) as HTMLElement | null;
		if (!part) return;
		reveal(part);
		over = active;
		hover = editable ? null : areaOf(part);
		if (editable) select(part);
	}
	export const outer = () => select(el?.parentElement ?? null);
	export function remove() {
		if (!el) return;
		const gone = el;
		select(null);
		gone.remove();
		done();
	}
	export function duplicate() {
		if (!el) return;
		const copy = el.cloneNode(true) as HTMLElement;
		copy.removeAttribute('id');
		el.after(copy);
		const section = el.getAttribute(SECTION);
		if (section) {
			// Another view to start from: it appears beside this one.
			let n = 2;
			while (names.includes(`${section} ${n}`)) n++;
			copy.setAttribute(SECTION, `${section} ${n}`);
			done();
			return;
		}
		if (isFree(copy)) moveTo(copy, placeOf(el).left + 16, placeOf(el).top + 16);
		select(copy);
		done();
	}
	export function toggleFree() {
		if (!el) return;
		if (isFree(el)) backToFlow(el);
		else setFree(el);
		done();
	}
	/** Changes something of what is chosen and keeps it. */
	const tool = <T,>(change: (el: HTMLElement, value: T) => void) => (value: T) => {
		if (!el) return;
		change(el, value);
		done();
	};
	export const align = tool<Align>(alignTo);
	export const bold = tool<boolean>(setBold);
	export const italic = tool<boolean>(setItalic);
	export const grow = tool<number>(growText);
	/** Names it as a block that repeats in several designs. Empty: it has no name. */
	export const nameBlock = tool<string>((el, name) => (name ? el.setAttribute(SHARED_BLOCK, name) : el.removeAttribute(SHARED_BLOCK)));
	export function list() {
		if (!el) return;
		select(toggleList(el));
		done();
	}
	/** Writes the text of what is chosen in its own place. */
	export function edit() {
		if (editable && el && plain(el)) writing = el.textContent!.replace(/\s+/g, ' ').trim();
	}
	function written(keep: boolean) {
		const text = writing;
		writing = null;
		if (!keep || text === null || !el || !text.trim() || text === el.textContent!.replace(/\s+/g, ' ').trim()) return;
		el.textContent = text;
		done();
	}
	/** Arrows: a free element moves; one in the flow changes place with its neighbor. */
	export function nudge(dx: number, dy: number, far: boolean) {
		if (!el) return;
		if (isFree(el)) {
			const at = placeOf(el);
			moveTo(el, at.left + dx * (far ? 10 : 1), at.top + dy * (far ? 10 : 1));
		} else if (dx + dy < 0) el.previousElementSibling?.before(el);
		else el.nextElementSibling?.after(el);
		done();
	}

	// --- Width and height ---

	export const setWidth = (to: number) => (wide = Math.round(Math.min(WIDTHS.max, Math.max(WIDTHS.min, to))));
	export const setHeight = (to: number | null) => (high = to === null ? null : Math.round(Math.min(HEIGHTS.max, Math.max(HEIGHTS.min, to))));
	export const dragWidth = (e: PointerEvent, ended?: (moved: boolean) => void) => drag(e, false, ended);
	export const dragHeight = (e: PointerEvent, ended?: (moved: boolean) => void) => drag(e, true, ended);
	/** Drags a size, from the edge or from its control. While it is centered, the other edge moves as much. */
	function drag(e: PointerEvent, down: boolean, ended?: (moved: boolean) => void) {
		if (e.button) return;
		e.stopPropagation();
		const grip = e.currentTarget as HTMLElement;
		const along = (m: PointerEvent) => (down ? m.clientY : m.clientX);
		// A design that does not fit starts at the top: only its lower edge moves. Every section gets wider at once.
		const [from, start, by] = [along(e), down ? tall : wide, (taken || (down && tall * scale > height - 32) ? 1 : 2) / scale / (down ? 1 : count)];
		let moved = false;
		const move = (m: PointerEvent) => {
			if (!moved && Math.abs(along(m) - from) < 3) return;
			if (!moved) {
				moved = true;
				held = scale;
				sizing = down ? 'h' : 'w';
				grip.setPointerCapture(e.pointerId);
			}
			const to = start + (along(m) - from) * by;
			if (down) setHeight(to);
			else setWidth(to);
		};
		const end = () => {
			held = sizing = null;
			for (const type of ['pointerup', 'pointercancel']) window.removeEventListener(type, end);
			window.removeEventListener('pointermove', move);
			ended?.(moved);
		};
		window.addEventListener('pointermove', move);
		for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, end);
	}

	function onrail(e: PointerEvent, i: number) {
		if (e.button) return;
		e.stopPropagation();
		e.preventDefault();
		const rail = e.currentTarget as HTMLElement;
		rail.setPointerCapture(e.pointerId);
		const box = rail.getBoundingClientRect();
		// The point pressed goes to the middle of what is seen.
		const go = (m: PointerEvent) => roll(((m.clientY - box.top) / box.height) * scrolls[i].all - tallOf(i) / 2 - scrolls[i].top, i);
		if (!(e.target as Element).closest('i')) go(e);
		const [from, start] = [e.clientY, scrolls[i].top];
		const move = (m: PointerEvent) => void roll(start + ((m.clientY - from) / box.height) * scrolls[i].all - scrolls[i].top, i);
		rail.addEventListener('pointermove', move);
		rail.addEventListener('lostpointercapture', () => rail.removeEventListener('pointermove', move), { once: true });
	}

	// --- Mouse ---

	// The glass on top receives everything: the design is a picture, and nothing in it reacts.
	const point = (e: MouseEvent, i: number) => {
		const r = frames[i].getBoundingClientRect();
		return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
	};
	const within = (a: Area, x: number, y: number) => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h;

	const SIDES = ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'] as const;
	type Side = (typeof SIDES)[number];
	let grab: { x: number; y: number; target: HTMLElement | null; box: Area | null; left: number; top: number; side: Side | null; free: boolean } | null = null;
	let spot: Landing | null = null;
	let dressed: string | null = null;

	function onpointerdown(e: PointerEvent, i: number, side: Side | null = null) {
		// What is not for the design moves the view.
		if (!editable || e.button || !ready) return;
		const { x, y } = point(e, i);
		// What is already chosen is dragged whole, even if the pointer is on something inside it.
		const target = side || (i === active && el && box && within(box, x, y)) ? el : pick(frame(i), x, y);
		if (!target) return;
		e.stopPropagation();
		if (i !== active) {
			select(null);
			working = i;
		}
		glasses[i].setPointerCapture(e.pointerId);
		grab = { x, y, target, side, box: target && areaOf(target), free: !!target && isFree(target), ...(target ? placeOf(target) : { left: 0, top: 0 }) };
	}

	function onpointermove(e: PointerEvent, i: number) {
		if (panning || !ready) return;
		const { x, y } = point(e, i);
		if (!grab) {
			over = i;
			const block = pick(frame(i), x, y)?.closest(`[${SHARED_BLOCK}]:not([${SHARED_BLOCK}=""])`);
			shared = block ? { ...areaOf(block), name: block.getAttribute(SHARED_BLOCK)! } : null;
		}
		if (!editable) return;
		if (!grab) {
			const under = pick(frame(i), x, y);
			hover = under && under !== el ? areaOf(under) : null;
			return;
		}
		const { target } = grab;
		const [dx, dy] = [x - grab.x, y - grab.y];
		if (!target || (!dragging && Math.hypot(dx, dy) * scale < 4)) return;
		if (!dragging) {
			dragging = true;
			hover = shared = null;
			select(target);
			if (!grab.side && !grab.free) {
				dressed = target.getAttribute('style');
				target.style.opacity = '0.4';
			}
		}
		if (grab.side) {
			const { side, box: from } = grab;
			const w = side.includes('e') ? from!.w + dx : side.includes('w') ? from!.w - dx : null;
			const h = side.includes('s') ? from!.h + dy : side.startsWith('n') ? from!.h - dy : null;
			resizeTo(target, w, h);
			// The opposite edge stays where it was. In the flow, its box places it.
			if (grab.free) {
				const now = areaOf(target);
				moveTo(target, Math.round(grab.left + (side.includes('w') ? from!.w - now.w : 0)), Math.round(grab.top + (side.startsWith('n') ? from!.h - now.h : 0)));
			}
		}
		else if (grab.free) moveTo(target, Math.round(grab.left + dx), Math.round(grab.top + dy));
		else {
			const r = stage.getBoundingClientRect();
			const f = frames[i].getBoundingClientRect();
			// Near the edge of what is seen, the design goes on inside its height and, at its end, the canvas.
			const near = e.clientY < Math.max(r.top, f.top) + 30 ? 12 : e.clientY > Math.min(r.bottom, f.bottom) - 30 ? -12 : 0;
			if (near && !roll(-near) && (e.clientY < r.top + 30 || e.clientY > r.bottom - 30)) take(at.x, at.y + near);
			spot = landing(frame(), target, x, y);
			line = spot.line;
		}
		box = areaOf(target);
	}

	/** Leaves the element as it was before showing it half transparent. */
	function undress(target: HTMLElement) {
		if (dressed === null) target.removeAttribute('style');
		else target.setAttribute('style', dressed);
	}

	function onpointerup(e: PointerEvent, i: number) {
		if (!grab) return;
		const { target, side, free } = grab;
		const moved = dragging;
		const to = spot;
		grab = spot = line = null;
		dragging = false;
		if (!moved) {
			// A click inside what is chosen goes to what is under the pointer.
			if (!side) select(pick(frame(i), point(e, i).x, point(e, i).y));
			return;
		}
		if (!target) return;
		if (!side && !free) {
			undress(target);
			const same = to?.parent === target.parentElement && to?.before === target.nextElementSibling;
			if (e.type !== 'pointercancel' && to && !same) to.parent.insertBefore(target, to.before);
		}
		done();
	}

	function ondblclick() {
		edit();
	}

	onMount(() => {
		const onwheel = (e: WheelEvent) => {
			e.preventDefault();
			if (!ready) return;
			const by = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 33 : 1);
			const inside = frames.slice(0, count).findIndex((f) => {
				const r = f.getBoundingClientRect();
				return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
			});
			if (!e.shiftKey && !e.ctrlKey && !e.metaKey && inside >= 0 && longer(inside)) {
				roll(by / scale, inside);
				return;
			}
			if (!e.shiftKey) {
				const r = stage.getBoundingClientRect();
				zoom(scale * Math.exp(-Math.max(-200, Math.min(200, by)) * 0.0015), e.clientX - r.left, e.clientY - r.top);
				return;
			}
			// With Shift, it goes through a list or a panel of the design that has more than it shows.
			const i = inside < 0 ? active : inside;
			const { x, y } = point(e, i);
			let inner = frame(i).elementFromPoint(x, y);
			while (inner && inner !== frame(i).body && inner !== frame(i).documentElement) {
				const { overflowY } = frames[i].contentWindow!.getComputedStyle(inner);
				if (/auto|scroll/.test(overflowY) && (by > 0 ? inner.scrollHeight - inner.clientHeight - inner.scrollTop > 1 : inner.scrollTop > 0)) break;
				inner = inner.parentElement;
			}
			if (inner && inner !== frame(i).body && inner !== frame(i).documentElement) inner.scrollBy(0, by);
			else roll(by / scale, i);
			hover = shared = null;
			if (el || asked) measure();
		};
		stage.addEventListener('wheel', onwheel, { passive: false });
		return () => stage.removeEventListener('wheel', onwheel);
	});
</script>

{#snippet mark(a: Area, kind: string)}
	<div class={['mark', kind]} style:left={`${a.x * scale}px`} style:top={`${a.y * scale}px`} style:width={`${a.w * scale}px`} style:height={`${a.h * scale}px`}></div>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions (the code bar and the zoom buttons do the same with the keyboard) -->
<div class={['stage', { panning }]} bind:this={stage} bind:clientWidth={width} bind:clientHeight={height} onpointerdown={onpan}>
	{#each { length: count }, i (i)}
		<div class="screen" style:transform={`translate(${at.x + offset(i) * scale}px, ${at.y}px)`} style:width={`${wide * scale}px`} style:height={`${tallOf(i) * scale}px`}>
			{#if split}<button class={['name', { on: box && i === active }]} title="See this section as wide as it fits" onpointerdown={(e) => e.stopPropagation()} onclick={() => focus(i)}>{names[i]}</button>{/if}
			<!-- allow-same-origin without allow-scripts: the app can read it and nothing inside can run. -->
			<iframe
				bind:this={frames[i]} srcdoc={SHELL} sandbox="allow-same-origin" title={split ? `Design: ${names[i]}` : 'Design'} tabindex="-1" onload={() => (loaded[i] = true)} {@attach () => () => { loaded[i] = false; drawn[i] = null; }}
				style:width={`${wide}px`} style:height={`${tallOf(i)}px`} style:transform={`scale(${scale})`}
			></iframe>
			<!-- svelte-ignore a11y_no_static_element_interactions (with the keyboard, the arrows and the toolbar do the same) -->
			<div
				class={['glass', { editable, dragging }]} bind:this={glasses[i]} onpointerdown={(e) => onpointerdown(e, i)} onpointermove={(e) => onpointermove(e, i)} onpointerup={(e) => onpointerup(e, i)} onpointercancel={(e) => onpointerup(e, i)}
				onpointerleave={() => (hover = shared = null)} {ondblclick}
			>
				{#if asked && i === active}{@render mark(asked, 'asked')}{/if}
				{#if hover && i === over}{@render mark(hover, 'hover')}{/if}
				{#if shared && i === over}
					{@render mark(shared, 'shared')}
					<span class="block" style:left={`${shared.x * scale}px`} style:top={`${Math.max(20, shared.y * scale)}px`}>{shared.name}</span>
				{/if}
				{#if box && i === active}
					{@render mark(box, 'chosen')}
					<span class="size" style:left={`${(box.x + box.w) * scale}px`} style:top={`${(box.y + box.h) * scale + 8}px`}>{Math.round(box.w)} × {Math.round(box.h)}</span>
					{#if !dragging}
						{#each SIDES as side (side)}
							<div
								class={['handle', side]} title="Drag to change the size" onpointerdown={(e) => onpointerdown(e, i, side)}
								style:left={`${(box.x + (side.includes('e') ? box.w : side.includes('w') ? 0 : box.w / 2)) * scale}px`} style:top={`${(box.y + (side.includes('s') ? box.h : side.startsWith('n') ? 0 : box.h / 2)) * scale}px`}
							></div>
						{/each}
					{/if}
				{/if}
				{#if line && i === active}
					{@render mark(line, line.w ? 'line flat' : 'line')}
					<span class="drop" style:left={`${(line.x + line.w / 2) * scale}px`} style:top={`${(line.y + line.h / 2) * scale}px`}>Drop here</span>
				{/if}
				{#if writing !== null && box && i === active}
					<input
						class="write" aria-label="Text" bind:value={writing} {@attach (node) => { node.focus(); node.select(); }} onblur={() => written(true)}
						onpointerdown={(e) => e.stopPropagation()} ondblclick={(e) => e.stopPropagation()}
						onkeydown={(e) => { if (e.key === 'Enter' && !e.isComposing) written(true); else if (e.key === 'Escape') written(false); }}
						style:left={`${box.x * scale}px`} style:top={`${(box.y + box.h / 2) * scale}px`} style:width={`${box.w * scale}px`}
					/>
				{/if}
			</div>
			{#if i === count - 1}
				<!-- svelte-ignore a11y_no_static_element_interactions (the width in the header does the same with the keyboard) -->
				<div class={['edge', { held: sizing === 'w' }]} title="Drag to change the width" onpointerdown={(e) => { e.preventDefault(); dragWidth(e); }}></div>
			{/if}
			<!-- svelte-ignore a11y_no_static_element_interactions (the height in the header does the same with the keyboard) -->
			<div class={['edge', 'low', { held: sizing === 'h' }]} title="Drag to change the height" onpointerdown={(e) => { e.preventDefault(); dragHeight(e); }}></div>
			{#if longer(i)}
				<!-- svelte-ignore a11y_no_static_element_interactions (the wheel does the same) -->
				<div class="rail" title="Drag to scroll the design" onpointerdown={(e) => onrail(e, i)}><i style:top={`${(scrolls[i].top / scrolls[i].all) * 100}%`} style:height={`${(tallOf(i) / scrolls[i].all) * 100}%`}></i></div>
			{/if}
		</div>
	{/each}
	<div class="zoom" role="group" aria-label="Zoom" title="Drag empty space to move · scroll to zoom" onpointerdown={(e) => e.stopPropagation()}>
		<button aria-label="Zoom out" title="Zoom out" disabled={scale <= ZOOM.min} onclick={() => stepZoom(-1)}><ZoomOut size={15} /></button>
		<span role="status">{Math.round(scale * 100)}%</span>
		<button aria-label="Zoom in" title="Zoom in" disabled={scale >= ZOOM.max} onclick={() => stepZoom(1)}><ZoomIn size={15} /></button>
		<button aria-label="Fit the canvas" title="Fit: the whole design in view" onclick={fit}><Maximize size={14} /></button>
	</div>
</div>

<style>
	.stage { flex: 1; min-width: 0; min-height: 0; position: relative; overflow: hidden; background: var(--bg); cursor: grab; touch-action: none; }
	.stage.panning, .panning .glass, .panning .glass.editable { cursor: grabbing; }
	.screen { position: absolute; top: 0; left: 0; box-shadow: 0 0 0 1px var(--border-strong), 0 10px 30px rgb(0 0 0 / 0.4); }
	.name { position: absolute; bottom: calc(100% + 5px); left: 0; max-width: 100%; padding: 2px 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--text-dim); background: none; border: 0; border-radius: var(--radius-sm); cursor: pointer; }
	.name:hover { color: var(--text); background: var(--bg-hover); }
	.name.on { color: var(--accent-text); }
	iframe { position: absolute; top: 0; left: 0; border: 0; background: #fff; transform-origin: 0 0; }
	.glass { position: absolute; inset: 0; overflow: clip; overflow-clip-margin: 8px; touch-action: none; user-select: none; }
	.glass.editable { cursor: default; }
	.glass.dragging { cursor: grabbing; }
	.zoom { position: absolute; right: 14px; bottom: 14px; z-index: 4; display: flex; align-items: center; gap: 2px; padding: 4px; cursor: default; background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius); box-shadow: 0 6px 18px rgb(0 0 0 / 0.4); }
	.zoom button { display: grid; place-items: center; width: 26px; height: 26px; padding: 0; color: var(--text-dim); background: none; border: 0; border-radius: var(--radius-sm); cursor: pointer; }
	.zoom button:hover:not(:disabled) { color: var(--text); background: var(--bg-hover); }
	.zoom button:disabled { opacity: 0.4; cursor: default; }
	.zoom span { min-width: 38px; text-align: center; font: 12px var(--mono); }
	.edge { position: absolute; inset: 0 -20px 0 auto; width: 20px; cursor: ew-resize; touch-action: none; }
	.edge::after { content: ''; position: absolute; top: 50%; left: 7px; width: 5px; height: 46px; margin-top: -23px; background: var(--border-strong); border-radius: 3px; }
	.edge.low { inset: auto 0 -20px; width: auto; height: 20px; cursor: ns-resize; }
	.edge.low::after { top: 7px; left: 50%; width: 46px; height: 5px; margin: 0 0 0 -23px; }
	.rail { position: absolute; inset: 0 0 0 auto; width: 12px; cursor: default; touch-action: none; }
	.rail i { position: absolute; right: 2px; width: 6px; min-height: 24px; background: var(--border-strong); border-radius: 3px; opacity: 0.85; }
	.rail:hover i { background: var(--accent); }
	.edge:hover::after, .edge.held::after { background: var(--accent); }
	.mark { position: absolute; pointer-events: none; }
	.hover { outline: 1px solid var(--accent); }
	.shared { outline: 2px solid var(--shared); outline-offset: 3px; }
	.block { position: absolute; max-width: 100%; transform: translate(-3px, calc(-100% - 5px)); padding: 0 8px; font: 11px/17px var(--mono); white-space: nowrap; color: var(--bg); background: var(--shared); border-radius: 999px; pointer-events: none; }
	.asked { outline: 2px dashed var(--accent); outline-offset: 3px; background: rgb(139 124 246 / 0.12); }
	.chosen { outline: 2px solid var(--accent); }
	.line { width: 0; outline: 1px dashed var(--accent); }
	.handle { position: absolute; width: 11px; height: 11px; margin: -6px 0 0 -6px; background: #fff; border: 2px solid var(--accent); border-radius: 3px; }
	.e, .w { cursor: ew-resize; }
	.s, .n { cursor: ns-resize; }
	.se, .nw { cursor: nwse-resize; }
	.ne, .sw { cursor: nesw-resize; }
	.size { position: absolute; transform: translateX(-100%); padding: 0 5px; font: 11px/16px var(--mono); white-space: nowrap; color: var(--text-dim); background: var(--bg); border-radius: 4px; pointer-events: none; }
	.drop { position: absolute; transform: translate(-50%, -50%); padding: 1px 8px; font-size: 11px; white-space: nowrap; color: var(--accent-text); background: var(--accent-soft); border-radius: 999px; pointer-events: none; }
	.write { position: absolute; min-width: 140px; min-height: 30px; padding: 3px 8px; transform: translateY(-50%); font-size: 13px; background: var(--bg); border: 1px solid var(--accent); border-radius: var(--radius-sm); }
</style>
