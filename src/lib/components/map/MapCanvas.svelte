<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { Check, ChevronDown, ChevronRight, Layers, Maximize, Minus, Pencil, Plus, TriangleAlert } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import DesignThumb from '#lib/components/design/DesignThumb.svelte';
	import { fitAll, frame, layoutMap, reveal, ZOOM, zoomAt, type Box, type Camera } from './layout.ts';
	import { colorFor, iconFor } from './looks.ts';
	import { flatten, type MapNode, type NodeState } from './tree.ts';
	import { getMapView } from './view.svelte.ts';

	let { root, closed, states, selected, found, covered, onselect, ontoggle, onadd }: {
		root: MapNode;
		closed: ReadonlySet<string>;
		states: ReadonlyMap<string, NodeState>;
		selected: string | null;
		/** What is being searched for or asked to be seen; null if it is everything. */
		found: ReadonlySet<string> | null;
		/** Width that covers the sheet on the right. */
		covered: number;
		onselect: (node: MapNode) => void;
		ontoggle: (node: MapNode) => void;
		onadd: (node: MapNode) => void;
	} = $props();

	const mapView = getMapView();
	const STATES = { written: Check, empty: Pencil, conflict: TriangleAlert, group: Layers };

	let stage: HTMLElement;
	let width = $state(0);
	let height = $state(0);
	/** Moves on its own: with transition. While dragging, no. */
	let gliding = $state(false);
	let dragging = $state(false);

	const map = $derived(layoutMap(root, closed));
	const cam = $derived(mapView.camera ?? { x: 0, y: 0, z: 1 });
	const far = $derived(cam.z < ZOOM.read);
	const room = $derived(Math.max(200, width - covered));

	function look(next: Camera, glide = true) {
		gliding = glide;
		mapView.camera = next;
		mapView.fitted = false;
	}

	export function fit(glide = true) {
		look(fitAll(map, room, height), glide);
		mapView.fitted = true;
	}
	export const zoom = (k: number) => look(zoomAt(cam, cam.z * k, room / 2, height / 2));
	export function show(id: string) {
		const box = map.boxes.find((b) => b.node.id === id);
		if (box) look(reveal(cam, box, room, height));
	}

	// The first time the whole project is seen, and it stays so even if the panel changes size or something is new.
	$effect(() => {
		void map;
		if (width && height && untrack(() => !mapView.camera || (mapView.fitted && selected === null))) untrack(() => fit(false));
	});
	// What is opened cannot stay under its own sheet.
	$effect(() => {
		void covered;
		const id = selected;
		if (id !== null && width) void tick().then(() => untrack(() => show(id)));
	});

	// When searching, the map goes to the results and leaves them next to the list.
	$effect(() => {
		const boxes = found ? map.boxes.filter((b) => found.has(b.node.id)) : [];
		if (boxes.length) untrack(() => look(frame(boxes, room > 800 ? 350 : 0, room, height)));
	});

	// --- Drag, wheel and pinch ---

	const fingers = new Map<number, { x: number; y: number }>();
	/** A click with a little shake is still a click. */
	const SLACK = 5;
	let start: { x: number; y: number } | null = null;

	function onpointerdown(e: PointerEvent) {
		if (e.button > 1 || (e.target as HTMLElement).closest('.mini')) return;
		if (e.button === 1) e.preventDefault();
		fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		start = { x: e.clientX, y: e.clientY };
		dragging = false;
	}

	function onpointermove(e: PointerEvent) {
		const last = fingers.get(e.pointerId);
		if (!last) return;
		if (!dragging) {
			if (fingers.size === 1 && Math.hypot(e.clientX - start!.x, e.clientY - start!.y) < SLACK) return;
			dragging = true;
			stage.setPointerCapture(e.pointerId);
		}
		const now = { x: e.clientX, y: e.clientY };
		const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
		fingers.set(e.pointerId, now);
		if (!other) return look({ ...cam, x: cam.x + now.x - last.x, y: cam.y + now.y - last.y }, false);
		const size = (p: typeof now) => Math.hypot(p.x - other.x, p.y - other.y) || 1;
		const rect = stage.getBoundingClientRect();
		const middle = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };
		const moved = { ...cam, x: cam.x + (now.x - last.x) / 2, y: cam.y + (now.y - last.y) / 2 };
		look(zoomAt(moved, cam.z * (size(now) / size(last)), middle.x - rect.left, middle.y - rect.top), false);
	}

	function onpointerup(e: PointerEvent) {
		fingers.delete(e.pointerId);
		if (!fingers.size && dragging) {
			mapView.save();
			// The click that ends a drag comes after this event: it should not count yet.
			setTimeout(() => (dragging = false));
		}
	}

	function onclickcapture(e: MouseEvent) {
		if (!dragging) return;
		e.stopPropagation();
		e.preventDefault();
	}

	let saving: ReturnType<typeof setTimeout> | undefined;
	function onwheel(e: WheelEvent) {
		e.preventDefault();
		const rect = stage.getBoundingClientRect();
		const unit = e.deltaMode === 1 ? 33 : 1;
		const [dx, dy] = [e.deltaX * unit, e.deltaY * unit];
		// The wheel gives big vertical jumps: zoom. Two fingers on a touch panel give fine steps: move.
		const wheel = !dx && Math.abs(dy) >= 60 && !e.shiftKey;
		if (e.ctrlKey || e.metaKey || wheel) {
			const step = e.ctrlKey && !wheel ? dy * 0.01 : Math.sign(dy) * Math.min(0.2, Math.abs(dy) * 0.0018);
			look(zoomAt(cam, cam.z * Math.exp(-step), e.clientX - rect.left, e.clientY - rect.top), false);
		} else look({ ...cam, x: cam.x - (e.shiftKey ? dy : dx), y: cam.y - (e.shiftKey ? 0 : dy) }, false);
		clearTimeout(saving);
		saving = setTimeout(() => mapView.save(), 300);
	}
	onMount(() => {
		// With a normal listener the browser would also zoom the whole page.
		stage.addEventListener('wheel', onwheel, { passive: false });
		return () => {
			clearTimeout(saving);
			mapView.save();
		};
	});

	// --- Keyboard ---

	const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

	/** The closest card in that direction; what drifts to one side counts double. */
	function beside(from: Box, [dx, dy]: [number, number]): Box | undefined {
		const center = (b: Box) => [b.x + b.w / 2, b.y + b.h / 2];
		const [x, y] = center(from);
		return map.boxes.flatMap((b) => {
			const [ax, ay] = [center(b)[0] - x, center(b)[1] - y];
			const ahead = ax * dx + ay * dy;
			const aside = Math.abs(ax * dy) + Math.abs(ay * dx);
			return b === from || ahead <= 1 ? [] : [{ b, score: ahead + aside * 2 }];
		}).sort((a, b) => a.score - b.score)[0]?.b;
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.key === '+' || e.key === '=') zoom(1.25);
		else if (e.key === '-') zoom(0.8);
		else if (e.key === '0') fit();
		else if (ARROWS[e.key]) {
			const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id;
			const from = map.boxes.find((b) => b.node.id === id);
			if (from) {
				const next = beside(from, ARROWS[e.key]);
				if (next) focus(next.node.id);
			} else look({ ...cam, x: cam.x - ARROWS[e.key][0] * 80, y: cam.y - ARROWS[e.key][1] * 80 });
		} else return;
		e.preventDefault();
	}

	export function focus(id: string) {
		stage.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] .open`)?.focus({ preventScroll: true });
	}

	/** When arriving by keyboard at something not seen, the map goes there. */
	function onfocusin(e: FocusEvent) {
		stage.scrollTo(0, 0);
		const target = e.target as HTMLElement;
		const id = target.closest<HTMLElement>('[data-id]')?.dataset.id;
		// Not with the mouse: the map would move under the pointer before releasing and the click would be lost.
		if (id !== undefined && !fingers.size && target.matches(':focus-visible')) show(id);
	}

	const inside = (n: MapNode) => flatten(n).length - 1;
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (arrows move the map) -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section
	class={['stage', { far, dragging }]} aria-label="Project map" tabindex="0"
	bind:this={stage} bind:clientWidth={width} bind:clientHeight={height}
	style:--z={cam.z} style:background-size={`${28 * cam.z * (far ? 2 : 1)}px ${28 * cam.z * (far ? 2 : 1)}px`} style:background-position={`${cam.x}px ${cam.y}px`}
	{onpointerdown} {onpointermove} {onpointerup} onpointercancel={onpointerup} {onclickcapture} {onkeydown} {onfocusin}
	ondragstart={(e) => e.preventDefault()}
>
	<div class={['plane', { gliding }]} style:transform={`translate(${cam.x}px, ${cam.y}px) scale(${cam.z})`}>
		<svg width={map.width} height={map.height} aria-hidden="true">
			{#each map.lines as line, i (i)}<path d={line.d} stroke={colorFor(line.branch)} />{/each}
		</svg>
		{#each map.boxes as box (box.node.id)}
			{const node = $derived(box.node)}
			{const Icon = $derived(iconFor(node.title))}
			{const folded = $derived(closed.has(node.id) && node.children.length > 0)}
			{const state = $derived(states.get(node.id))}
			{const State = $derived(state && STATES[state.kind])}
			<div
				class={['card', { root: box.branch < 0, main: node.depth === 1, selected: selected === node.id, bad: state?.kind === 'conflict', blank: state?.kind === 'empty', roomy: !!node.description, dim: found && !found.has(node.id), hit: found?.has(node.id) }]}
				data-id={node.id} style:--c={box.branch < 0 ? 'var(--accent)' : colorFor(box.branch)}
				style:left={`${box.x}px`} style:top={`${box.y}px`} style:width={`${box.w}px`} style:height={`${box.h}px`}
			>
				<button class="open" aria-pressed={selected === node.id} onclick={() => onselect(node)}>
					<span class="text">
						<span class="name">
							{#if box.branch >= 0}<Icon size={16} aria-hidden="true" />{/if}
							<b>{node.title}</b>
						</span>
						{#if node.description && box.branch >= 0}<span class="about">{node.description}</span>{/if}
						{#if state}<span class={['state', state.kind]}>{state.label}</span>{/if}
					</span>
					{#if node.image}<img src={api.rawUrl(node.image)} alt="" loading="lazy" draggable="false" />
					{:else if node.design}<span class="cover"><DesignThumb path={node.design.path} version={node.design.mtime} /></span>{/if}
					{#if state && State}<span class={['badge', state.kind]} title={state.label}><State aria-hidden="true" />{#if state.count}<i aria-hidden="true">{state.count}</i>{/if}</span>{/if}
				</button>
				{#if node.folder}
					<div class="tools">
						{#if node.children.length && box.branch >= 0}
							<button class={['mini', 'fold', { folded }]} aria-expanded={!folded} aria-label={`${folded ? 'Expand' : 'Fold'} ${node.title}`} title={folded ? 'Expand' : 'Fold'} onclick={() => ontoggle(node)}>
								{#if folded}<ChevronRight size={14} /> {inside(node)}{:else}<ChevronDown size={14} />{/if}
							</button>
						{/if}
						<button class="mini add" aria-label={`Add a folder inside ${node.title}`} title="Add a folder inside" onclick={() => onadd(node)}><Plus size={14} /></button>
					</div>
				{/if}
			</div>
		{/each}
	</div>
</section>

<div class="zoom panel" role="group" aria-label="Zoom">
	<button class="btn icon ghost" aria-label="Zoom out" title="Zoom out (-)" onclick={() => zoom(0.8)}><Minus size={16} /></button>
	<output>{Math.round(cam.z * 100)} %</output>
	<button class="btn icon ghost" aria-label="Zoom in" title="Zoom in (+)" onclick={() => zoom(1.25)}><Plus size={16} /></button>
	<button class="btn ghost" title="See the whole project (0)" onclick={() => fit()}><Maximize size={15} /> See all</button>
</div>

<style>
	.stage {
		position: absolute; inset: 0; overflow: hidden; cursor: grab; touch-action: none; user-select: none;
		background-image: radial-gradient(circle, #24233b 1px, transparent 1.5px);
	}
	.stage:focus-visible { outline-offset: -3px; }
	.stage.dragging, .stage.dragging * { cursor: grabbing !important; }
	.plane { position: absolute; top: 0; left: 0; transform-origin: 0 0; }
	.plane.gliding { transition: transform 0.28s ease-out; }
	svg { position: absolute; top: 0; left: 0; overflow: visible; pointer-events: none; }
	path { fill: none; stroke-width: 2; stroke-opacity: 0.45; }
	.far path { stroke-width: calc(1.5 / var(--z)); }

	.card { position: absolute; transition: opacity 0.15s; }
	.open {
		position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; padding: 0; overflow: hidden; text-align: left; cursor: pointer; color: var(--text);
		background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius);
	}
	.open:hover { background: var(--bg-hover); border-color: var(--c); }
	.main > .open { border-color: var(--c); box-shadow: inset 0 3px 0 var(--c); }
	img { flex: 1; min-height: 0; width: 100%; object-fit: cover; object-position: top; pointer-events: none; }
	.cover { flex: 1; min-height: 0; overflow: hidden; }
	.text { flex: none; display: grid; gap: 4px; padding: 12px 14px; }
	.name { display: flex; align-items: center; gap: 7px; min-width: 0; padding-right: 30px; font-size: 15px; line-height: 20px; }
	.name :global(svg) { flex: none; color: var(--c); }
	b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.about { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; height: 36px; font-size: 13px; line-height: 18px; color: var(--text-dim); }
	.state { font-size: 13px; line-height: 18px; color: var(--text-dim); white-space: nowrap; }
	.state.empty { color: var(--warn); }
	.state.conflict { color: var(--danger); }
	/* The state at a glance, in the corner, also from far away. */
	.badge {
		--b: var(--c); position: absolute; top: 8px; right: 8px; display: inline-flex; align-items: center; justify-content: center; gap: 0.15em; min-width: 1em; height: 1em; font-size: 20px;
		color: var(--b); background: color-mix(in srgb, var(--b) 15%, var(--bg-raised)); border: 1px solid color-mix(in srgb, var(--b) 45%, transparent); border-radius: 1em;
	}
	.badge :global(svg) { width: 0.6em; height: 0.6em; stroke-width: 2.6; }
	.badge i { font: 600 0.58em/1 var(--font); }
	.badge.written { --b: var(--ok); }
	.badge.empty { --b: var(--warn); }
	.badge.conflict { --b: var(--danger); }
	.badge.group { padding: 0 0.3em; }
	.root > .open { background: var(--accent-soft); border: 2px solid var(--accent); text-align: center; justify-content: center; }
	.root .text { padding: 0; }
	.root .name { justify-content: center; padding: 0; font-size: 20px; line-height: 26px; }
	.blank > .open { background: var(--bg); border: 2px dashed var(--warn); }
	.bad > .open { background: var(--danger-soft); border: 2px solid var(--danger); }
	.selected > .open { background: var(--accent-soft); border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent); }
	.hit > .open { box-shadow: 0 0 0 3px var(--c); }
	.dim { opacity: 0.22; }

	/* From far away only the title fits, but it must be readable. */
	.far .about, .far .name > :global(svg), .far .tools { display: none; }
	.far .text { gap: 2px; padding: 8px 11px; }
	.far .name { padding: 0; font-size: clamp(16px, calc(12px / var(--z)), 28px); line-height: 1.05; }
	.far .root .name { padding: 0; font-size: clamp(17px, calc(13px / var(--z)), 30px); line-height: 1.1; }
	/* The title takes the whole width: the badge goes down to the corner. */
	.far .badge { top: auto; bottom: 8px; font-size: clamp(18px, calc(11px / var(--z)), 26px); }
	.far .roomy b { -webkit-line-clamp: 2; line-clamp: 2; }
	.far b { display: -webkit-box; white-space: normal; -webkit-box-orient: vertical; -webkit-line-clamp: 1; line-clamp: 1; overflow-wrap: anywhere; hyphens: auto; }
	.far .state { font-size: clamp(12px, calc(10px / var(--z)), 22px); line-height: 1.05; }

	.tools { position: absolute; z-index: 1; right: 10px; bottom: -12px; display: flex; gap: 4px; }
	.root .tools { right: 50%; translate: 50% 0; }
	.mini {
		display: inline-flex; align-items: center; justify-content: center; gap: 2px; min-width: 24px; height: 24px; padding: 0 5px; cursor: pointer; font-size: 12px;
		color: var(--text-dim); background: var(--bg-panel); border: 1px solid var(--border-strong); border-radius: 12px;
	}
	.mini:hover { color: var(--text); background: var(--bg-hover); }
	/* Folding is always at hand, and so is adding where nothing is written. */
	.add { opacity: 0; }
	.blank .add { opacity: 1; }
	.card:hover .add, .card:focus-within .add, .card.selected .add { opacity: 1; }
	.mini.folded { color: var(--text); border-color: var(--c); }
	@media (hover: none) { .add { opacity: 1; } }

	.zoom { position: absolute; left: 14px; bottom: 14px; display: flex; align-items: center; padding: 3px; }
	.zoom .btn { min-height: 32px; font-size: 14px; }
	.zoom .icon { width: 32px; }
	output { min-width: 46px; text-align: center; font-size: 13px; color: var(--text-dim); font-variant-numeric: tabular-nums; }
</style>