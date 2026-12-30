<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { Maximize, ZoomIn, ZoomOut } from '@lucide/svelte';
	import { sizeFor, WIDTHS, type Area, type Look } from '#lib/design.ts';
	import {
		alignTo, areaOf, backToFlow, bringInside, draw, follow, growText, isFree, landing, moveTo, nameOf, outlineOf, pick, placeOf, plain, read, resizeTo, setBold, setFree, setItalic, SHELL, textLook, toggleList, wayTo, type Align, type Landing, type TextLook, type Part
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
	/** Pixels high of the whole design: it is seen complete, without scrolling inside. */
	let tall = $state(800);
	const size = $derived({ w: wide, h: tall });

	// --- View: like a map, it is dragged and zoomed ---

	const ZOOM = { min: 0.1, max: 4 };
	const STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4];
	let stage: HTMLElement;
	/** Where the person has taken it. null: as wide as it fits, in the middle. */
	let taken = $state.raw<{ x: number; y: number; scale: number } | null>(null);
	/** The scale stays while the width is dragged: it has to follow the pointer. */
	let held = $state<number | null>(null);
	const at = $derived.by(() => {
		if (taken) return taken;
		const scale = held ?? Math.max(ZOOM.min, Math.min(1, (width - 56) / wide));
		return { scale, x: (width - wide * scale) / 2, y: Math.max(16, (height - tall * scale) / 2) };
	});
	const scale = $derived(at.scale);

	/** Something of the design always stays in view. */
	function take(x: number, y: number, to = scale) {
		const [w, h] = [wide * to, tall * to];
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
		const to = Math.max(ZOOM.min, Math.min(1, (width - 56) / wide, (height - 32) / tall));
		taken = { scale: to, x: (width - wide * to) / 2, y: (height - tall * to) / 2 };
	}
	/** Another design starts as wide as it fits. */
	export const recenter = () => (taken = null);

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
			hover = null;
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
		const [x, y, w, h] = [at.x + a.x * scale, at.y + a.y * scale, a.w * scale, a.h * scale];
		const hidden = (from: number, long: number, room: number) => from + Math.min(long, 40) > room || from + long < 40;
		if (hidden(x, w, width) || hidden(y, h, height)) take(at.x + (hidden(x, w, width) ? (width - w) / 2 - x : 0), at.y + (hidden(y, h, height) ? Math.max(20, (height - h) / 2) - y : 0));
	}

	/** Measured from the height of its screen: what is as tall as the screen would grow with each measure. */
	function spread() {
		if (!ready) return;
		iframe.style.height = `${sizeFor(wide).h}px`;
		tall = Math.min(20_000, Math.max(sizeFor(wide).h, frame().documentElement.scrollHeight));
		iframe.style.height = `${tall}px`;
	}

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
			spread();
			parts = outlineOf(frame());
		});
	});
	$effect(() => {
		void wide;
		if (ready) untrack(spread);
	});
	$effect(() => {
		void look;
		if (!ready) return;
		const part = marked && follow(frame(), marked);
		untrack(() => {
			if (part) reveal(part);
			measure();
		});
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
		spread();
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
		spread();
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
		reveal(part);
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
	/** Drags the width, from the edge or from its control. While it is centered, the other edge moves as much. */
	export function dragWidth(e: PointerEvent, ended?: (moved: boolean) => void) {
		if (e.button) return;
		e.stopPropagation();
		const grip = e.currentTarget as HTMLElement;
		const [from, start, by] = [e.clientX, wide, (taken ? 1 : 2) / scale];
		let moved = false;
		const move = (m: PointerEvent) => {
			if (!moved && Math.abs(m.clientX - from) < 3) return;
			if (!moved) {
				moved = true;
				held = scale;
				grip.setPointerCapture(e.pointerId);
			}
			setWidth(start + (m.clientX - from) * by);
		};
		const end = () => {
			held = null;
			for (const type of ['pointerup', 'pointercancel']) window.removeEventListener(type, end);
			window.removeEventListener('pointermove', move);
			ended?.(moved);
		};
		window.addEventListener('pointermove', move);
		for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, end);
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
		// What is not for the design moves the view.
		if (!editable || e.button) return;
		const { x, y } = point(e);
		// What is already chosen is dragged whole, even if the pointer is on something inside it.
		const target = side || (el && box && within(box, x, y)) ? el : pick(frame(), x, y);
		if (!target) return;
		e.stopPropagation();
		glass.setPointerCapture(e.pointerId);
		grab = { x, y, target, side, box: target && areaOf(target), free: !!target && isFree(target), ...(target ? placeOf(target) : { left: 0, top: 0 }) };
	}

	function onpointermove(e: PointerEvent) {
		if (!editable || panning) return;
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
			const r = stage.getBoundingClientRect();
			const near = e.clientY < r.top + 30 ? 12 : e.clientY > r.bottom - 30 ? -12 : 0;
			if (near) take(at.x, at.y + near);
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
			const by = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 33 : 1);
			if (!e.shiftKey) {
				const r = stage.getBoundingClientRect();
				zoom(scale * Math.exp(-Math.max(-200, Math.min(200, by)) * 0.0015), e.clientX - r.left, e.clientY - r.top);
				return;
			}
			// With Shift, it goes through a list or a panel of the design that has more than it shows.
			const { x, y } = point(e);
			let inner = frame().elementFromPoint(x, y);
			while (inner && inner !== frame().body && inner !== frame().documentElement) {
				const { overflowY } = iframe.contentWindow!.getComputedStyle(inner);
				if (/auto|scroll/.test(overflowY) && (by > 0 ? inner.scrollHeight - inner.clientHeight - inner.scrollTop > 1 : inner.scrollTop > 0)) break;
				inner = inner.parentElement;
			}
			if (inner && inner !== frame().body && inner !== frame().documentElement) inner.scrollBy(0, by);
			hover = null;
			if (el || asked) measure();
		};
		stage.addEventListener('wheel', onwheel, { passive: false });
		return () => stage.removeEventListener('wheel', onwheel);
	});
</script>

{#snippet mark(a: Area, kind: string)}
	<div class={['mark', kind]} style:left={`${a.x * scale}px`} style:top={`${a.y * scale}px`} style:width={`${a.w * scale}px`} style:height={`${a.h * scale}px`}></div>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions (the hierarchy and the zoom buttons do the same with the keyboard) -->
<div class={['stage', { panning }]} bind:this={stage} bind:clientWidth={width} bind:clientHeight={height} onpointerdown={onpan}>
	<div class="screen" style:transform={`translate(${at.x}px, ${at.y}px)`} style:width={`${size.w * scale}px`} style:height={`${size.h * scale}px`}>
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
		<div class={['edge', { held: held !== null }]} title="Drag to change the width" onpointerdown={(e) => { e.preventDefault(); dragWidth(e); }}></div>
	</div>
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
