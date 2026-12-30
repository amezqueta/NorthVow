<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { WIDTHS, type Area, type Look } from '#lib/design.ts';
	import {
		alignTo, areaOf, backToFlow, draw, follow, growText, isFree, landing, moveTo, nameOf, outlineOf, pick, placeOf, plain, read, resizeTo, setBold, setFree, setItalic, SHELL, textLook, toggleList, wayTo, type Align, type Landing, type TextLook, type Part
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
	}

	let { look, path, wide = $bindable(), editable, picked = $bindable(null), marked = null, parts = $bindable([]), dragging = $bindable(false), onchange }: {
		look: Look;
		path: string;
		/** Pixels wide it is seen at. */
		wide: number;
		/** false: it is only looked at. */
		editable: boolean;
		picked?: Picked | null;
		/** Way to the part the AI asks about: it stays marked. */
		marked?: number[] | null;
		/** Its hierarchy, as it is drawn. */
		parts?: Part[];
		/** What is chosen is being dragged. */
		dragging?: boolean;
		onchange: (html: string) => void;
	} = $props();

	let iframe: HTMLIFrameElement;
	let glass: HTMLElement;
	let width = $state(0);
	let height = $state(0);
	let ready = $state(false);
	/** The scale stays while the edge is dragged: it has to follow the pointer. */
	let held = $state<number | null>(null);
	const scale = $derived(held ?? Math.max(0.05, Math.min(1, (width - 56) / wide)));
	/** All the height there is: what does not fit is scrolled. */
	const size = $derived({ w: wide, h: Math.max(240, Math.round((height - 32) / scale)) });

	const frame = () => iframe.contentDocument!;
	let el: HTMLElement | null = null;
	let box = $state<Area | null>(null);
	let hover = $state<Area | null>(null);
	let line = $state<Area | null>(null);
	let asked = $state<Area | null>(null);
	/** The text being written over the design. */
	let writing = $state<string | null>(null);

	// --- Drawing ---

	/** What is already in the frame: what is changed by hand does not have to be drawn again. */
	let drawn: Look | null = null;
	$effect(() => {
		const next = look;
		if (!ready || (next.html === drawn?.html && next.css === drawn.css)) return;
		untrack(() => {
			const way = drawn && el ? wayTo(el) : null;
			draw(frame(), next);
			drawn = next;
			hover = line = null;
			select(way && editable ? (follow(frame(), way) as HTMLElement | null) : null);
			parts = outlineOf(frame());
		});
	});
	$effect(() => {
		void look;
		if (!ready) return;
		const part = marked && follow(frame(), marked);
		part?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		untrack(measure);
	});
	$effect(() => {
		if (!editable) untrack(() => select(null));
	});
	$effect(() => {
		void size;
		if (ready) void tick().then(measure);
	});

	/** The look that is being tried, before keeping it. */
	export function tryCss(css: string) {
		const style = frame().querySelector('[data-shared-look]');
		if (style) style.textContent = css;
		measure();
	}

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
			free: isFree(el), nested: !!el.parentElement && el.parentElement !== frame().body, look: textLook(el)
		};
	}

	function done() {
		measure();
		const html = read(frame(), path);
		if (html === look.html) return;
		parts = outlineOf(frame());
		drawn = { css: look.css, html };
		onchange(html);
	}

	// --- Tools ---

	export const clear = () => select(null);
	/** Highlights a part and brings it into view. When it is only looked at, it is marked but not chosen. */
	export function show(way: number[]) {
		const part = follow(frame(), way) as HTMLElement | null;
		if (!part) return;
		part.scrollIntoView({ block: 'nearest', inline: 'nearest' });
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

	// --- Width ---

	export const setWidth = (to: number) => (wide = Math.round(Math.min(WIDTHS.max, Math.max(WIDTHS.min, to))));
	/** Drags the edge of the canvas. It is centered, so the other edge moves as much. */
	export function dragWidth(e: PointerEvent) {
		if (e.button) return;
		e.preventDefault();
		const grip = e.currentTarget as HTMLElement;
		grip.setPointerCapture(e.pointerId);
		const [from, start, by] = [e.clientX, wide, 2 / scale];
		held = scale;
		const move = (m: PointerEvent) => setWidth(start + (m.clientX - from) * by);
		const end = () => {
			held = null;
			grip.removeEventListener('pointermove', move);
			grip.removeEventListener('lostpointercapture', end);
		};
		grip.addEventListener('pointermove', move);
		grip.addEventListener('lostpointercapture', end);
	}
	export function widthKey(e: KeyboardEvent) {
		const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
		if (!by) return;
		e.preventDefault();
		e.stopPropagation();
		setWidth(wide + by * (e.shiftKey ? 100 : 10));
	}

	// --- Mouse ---

	// The glass on top receives everything: the design is a picture, and nothing in it reacts.
	const point = (e: MouseEvent) => {
		const r = iframe.getBoundingClientRect();
		return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
	};
	const within = (a: Area, x: number, y: number) => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h;

	const SIDES = ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'] as const;
	type Side = (typeof SIDES)[number];
	let grab: { x: number; y: number; target: HTMLElement | null; box: Area | null; left: number; top: number; side: Side | null; free: boolean } | null = null;
	let spot: Landing | null = null;
	let dressed: string | null = null;

	function onpointerdown(e: PointerEvent, side: Side | null = null) {
		if (!editable || e.button) return;
		e.stopPropagation();
		glass.setPointerCapture(e.pointerId);
		const { x, y } = point(e);
		// What is already chosen is dragged whole, even if the pointer is on something inside it.
		const target = side || (el && box && within(box, x, y)) ? el : pick(frame(), x, y);
		grab = { x, y, target, side, box: target && areaOf(target), free: !!target && isFree(target), ...(target ? placeOf(target) : { left: 0, top: 0 }) };
	}

	function onpointermove(e: PointerEvent) {
		if (!editable) return;
		const { x, y } = point(e);
		if (!grab) {
			const over = pick(frame(), x, y);
			hover = over && over !== el ? areaOf(over) : null;
			return;
		}
		const { target } = grab;
		const [dx, dy] = [x - grab.x, y - grab.y];
		if (!target || (!dragging && Math.hypot(dx, dy) * scale < 4)) return;
		if (!dragging) {
			dragging = true;
			hover = null;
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
			const near = y < 30 ? -12 : y > size.h - 30 ? 12 : 0;
			if (near) frame().scrollingElement?.scrollBy(0, near);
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

	function onpointerup(e: PointerEvent) {
		if (!grab) return;
		const { target, side, free } = grab;
		const moved = dragging;
		const to = spot;
		grab = spot = line = null;
		dragging = false;
		if (!moved) {
			// A click inside what is chosen goes to what is under the pointer.
			if (!side) select(pick(frame(), point(e).x, point(e).y));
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
			const { x, y } = point(e);
			const by = e.deltaY * (e.deltaMode === 1 ? 33 : 1);
			let at = frame().elementFromPoint(x, y);
			while (at && at !== frame().body && at !== frame().documentElement) {
				const { overflowY } = iframe.contentWindow!.getComputedStyle(at);
				const room = by > 0 ? at.scrollHeight - at.clientHeight - at.scrollTop > 1 : at.scrollTop > 0;
				if (/auto|scroll/.test(overflowY) && room) break;
				at = at.parentElement;
			}
			const scroller = at && at !== frame().body ? at : frame().scrollingElement;
			scroller?.scrollBy(e.deltaX, by);
			hover = null;
			if (el || asked) measure();
		};
		glass.addEventListener('wheel', onwheel, { passive: false });
		return () => glass.removeEventListener('wheel', onwheel);
	});
</script>

{#snippet mark(a: Area, kind: string)}
	<div class={['mark', kind]} style:left={`${a.x * scale}px`} style:top={`${a.y * scale}px`} style:width={`${a.w * scale}px`} style:height={`${a.h * scale}px`}></div>
{/snippet}

<div class="stage" bind:clientWidth={width} bind:clientHeight={height}>
	<div class="screen" style:width={`${size.w * scale}px`} style:height={`${size.h * scale}px`}>
		<!-- allow-same-origin without allow-scripts: the app can read it and nothing inside can run. -->
		<iframe
			bind:this={iframe} srcdoc={SHELL} sandbox="allow-same-origin" title="Design" tabindex="-1" onload={() => (ready = true)}
			style:width={`${size.w}px`} style:height={`${size.h}px`} style:transform={`scale(${scale})`}
		></iframe>
		<!-- svelte-ignore a11y_no_static_element_interactions (with the keyboard, the arrows and the toolbar do the same) -->
		<div
			class={['glass', { editable, dragging }]} bind:this={glass} onpointerdown={(e) => onpointerdown(e)} {onpointermove} {onpointerup} onpointercancel={onpointerup}
			onpointerleave={() => (hover = null)} {ondblclick}
		>
			{#if asked}{@render mark(asked, 'asked')}{/if}
			{#if hover}{@render mark(hover, 'hover')}{/if}
			{#if box}
				{@render mark(box, 'chosen')}
				<span class="size" style:left={`${(box.x + box.w) * scale}px`} style:top={`${(box.y + box.h) * scale + 8}px`}>{Math.round(box.w)} × {Math.round(box.h)}</span>
				{#if !dragging}
					{#each SIDES as side (side)}
						<div
							class={['handle', side]} title="Drag to change the size" onpointerdown={(e) => onpointerdown(e, side)}
							style:left={`${(box.x + (side.includes('e') ? box.w : side.includes('w') ? 0 : box.w / 2)) * scale}px`} style:top={`${(box.y + (side.includes('s') ? box.h : side.startsWith('n') ? 0 : box.h / 2)) * scale}px`}
						></div>
					{/each}
				{/if}
			{/if}
			{#if line}
				{@render mark(line, line.w ? 'line flat' : 'line')}
				<span class="drop" style:left={`${(line.x + line.w / 2) * scale}px`} style:top={`${(line.y + line.h / 2) * scale}px`}>Drop here</span>
			{/if}
			{#if writing !== null && box}
				<input
					class="write" aria-label="Text" bind:value={writing} {@attach (node) => { node.focus(); node.select(); }} onblur={() => written(true)}
					onpointerdown={(e) => e.stopPropagation()} ondblclick={(e) => e.stopPropagation()}
					onkeydown={(e) => { if (e.key === 'Enter' && !e.isComposing) written(true); else if (e.key === 'Escape') written(false); }}
					style:left={`${box.x * scale}px`} style:top={`${(box.y + box.h / 2) * scale}px`} style:width={`${box.w * scale}px`}
				/>
			{/if}
		</div>
		<!-- svelte-ignore a11y_no_static_element_interactions (the width in the header does the same with the keyboard) -->
		<div class={['edge', { held: held !== null }]} title="Drag to change the width" onpointerdown={dragWidth}></div>
	</div>
</div>

<style>
	.stage { flex: 1; min-width: 0; min-height: 0; display: grid; place-items: center; overflow: hidden; background: var(--bg); }
	.screen { position: relative; box-shadow: 0 0 0 1px var(--border-strong), 0 10px 30px rgb(0 0 0 / 0.4); }
	iframe { position: absolute; top: 0; left: 0; border: 0; background: #fff; transform-origin: 0 0; }
	.glass { position: absolute; inset: 0; overflow: clip; overflow-clip-margin: 8px; touch-action: none; user-select: none; }
	.glass.editable { cursor: default; }
	.glass.dragging { cursor: grabbing; }
	.edge { position: absolute; inset: 0 -20px 0 auto; width: 20px; cursor: ew-resize; touch-action: none; }
	.edge::after { content: ''; position: absolute; top: 50%; left: 7px; width: 5px; height: 46px; margin-top: -23px; background: var(--border-strong); border-radius: 3px; }
	.edge:hover::after, .edge.held::after { background: var(--accent); }
	.mark { position: absolute; pointer-events: none; }
	.hover { outline: 1px solid var(--accent); }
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
