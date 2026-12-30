<script lang="ts">
	import { onMount } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { format, leaves, place, type Divider } from '#lib/panes.ts';
	import { panes } from '#lib/state/panes.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import PaneFrame from './PaneFrame.svelte';

	let box: HTMLElement;
	let width = $state(0);
	let height = $state(0);
	const layout = $derived(place(panes.shown));
	// The DOM order is fixed: moving them there would reload what they contain.
	const frames = $derived([...layout.panes].sort((a, b) => a.leaf.id - b.leaf.id));
	const views: Record<number, PaneFrame> = $state({});

	$effect(() => { panes.size = { w: width, h: height }; });

	beforeNavigate((nav) => {
		// When closing or reloading, cancel() makes the browser show its own warning.
		if (nav.willUnload) return void (panes.loses(null) && nav.cancel());
		if (nav.to && panes.loses(nav.to.url, nav.type === 'popstate') && !confirm('There are unsaved changes. Leave and discard them?')) nav.cancel();
	});

	// --- The layout is remembered in this browser ---

	const key = $derived(project.info && !project.info.missing ? `projectbook:panes:${project.info.name}` : null);
	const fresh = page.url.pathname === '/' && !page.url.search;
	let restored = false;
	$effect(() => {
		if (!key) return;
		const at = format(panes.tree);
		try {
			if (!restored) {
				restored = true;
				const saved = localStorage.getItem(key);
				if (fresh && at === '/' && saved?.startsWith('/') && saved !== '/') return void goto(saved, { replace: true, reset: false });
			}
			localStorage.setItem(key, at);
		} catch {
			// It is only a convenience.
		}
	});

	// --- Links ---

	onMount(() => {
		const app = box.closest<HTMLElement>('.app') ?? box;
		const onclick = (e: MouseEvent) => {
			const a = (e.target as Element).closest('a');
			const raw = a?.getAttribute('href');
			if (!a || !raw || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return;
			const from = Number(a.closest<HTMLElement>('[data-panel]')?.dataset.panel) || null;
			const url = new URL(a.href);
			if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
			e.preventDefault();
			if (raw.startsWith('#')) return void (from && views[from]?.toAnchor(raw));
			const at = url.pathname + url.search + url.hash;
			if (a.closest('[data-menu]')) void panes.go(panes.main.id, at);
			else void panes.open(from ?? panes.main.id, at, a.hasAttribute('data-beside'));
		};
		app.addEventListener('click', onclick);
		return () => app.removeEventListener('click', onclick);
	});

	// --- Splits ---

	const pct = (n: number) => `${n * 100}%`;
	function onpointerdown(e: PointerEvent, d: Divider) {
		e.preventDefault();
		const bar = e.currentTarget as HTMLElement;
		bar.setPointerCapture(e.pointerId);
		const area = box.getBoundingClientRect();
		const move = (m: PointerEvent) => panes.drag(d.path, d.dir === 'row'
			? ((m.clientX - area.left) / area.width - d.of.x) / d.of.w
			: ((m.clientY - area.top) / area.height - d.of.y) / d.of.h);
		const end = () => {
			bar.removeEventListener('pointermove', move);
			panes.drop();
		};
		bar.addEventListener('pointermove', move);
		bar.addEventListener('lostpointercapture', end, { once: true });
	}
	function onkeydown(e: KeyboardEvent, d: Divider) {
		const by = { ArrowLeft: -0.05, ArrowUp: -0.05, ArrowRight: 0.05, ArrowDown: 0.05 }[e.key];
		if (!by) return;
		e.preventDefault();
		panes.drag(d.path, d.part + by);
		panes.drop();
	}
</script>

<div class="workspace" bind:this={box} bind:clientWidth={width} bind:clientHeight={height}>
	{#each frames as { leaf, rect } (leaf.id)}
		<section
			data-panel={leaf.id} aria-label={`Pane ${layout.panes.findIndex((p) => p.leaf.id === leaf.id) + 1}`}
			style:left={pct(rect.x)} style:top={pct(rect.y)} style:width={pct(rect.w)} style:height={pct(rect.h)}
			onpointerdowncapture={() => panes.touch(leaf.id)} onfocusin={() => panes.touch(leaf.id)}
		>
			<PaneFrame bind:this={views[leaf.id]} {leaf} main={leaf.id === leaves(panes.shown)[0].id} count={frames.length} />
		</section>
	{/each}
	{#each layout.dividers as d (d.path)}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (a movable separator is a control) -->
		<div
			class={['divider', d.dir]} role="separator" tabindex="0" aria-label="Pane size" aria-orientation={d.dir === 'row' ? 'vertical' : 'horizontal'}
			aria-valuenow={Math.round(d.part * 100)} title="Drag to change the size. Double click: half and half"
			style:left={pct(d.x)} style:top={pct(d.y)} style:width={d.dir === 'row' ? null : pct(d.w)} style:height={d.dir === 'row' ? pct(d.h) : null}
			onpointerdown={(e) => onpointerdown(e, d)} onkeydown={(e) => onkeydown(e, d)} ondblclick={() => { panes.drag(d.path, 0.5); panes.drop(); }}
		></div>
	{/each}
</div>

<style>
	.workspace { position: relative; height: 100%; overflow: clip; }
	section { position: absolute; display: flex; flex-direction: column; overflow: clip; background: var(--bg); }
	.divider { position: absolute; z-index: 5; touch-action: none; }
	.divider.row { width: 9px; margin-left: -4px; cursor: col-resize; background: linear-gradient(to right, transparent 3.5px, var(--border-strong) 3.5px 5.5px, transparent 5.5px); }
	.divider.column { height: 9px; margin-top: -4px; cursor: row-resize; background: linear-gradient(to bottom, transparent 3.5px, var(--border-strong) 3.5px 5.5px, transparent 5.5px); }
	.divider:hover, .divider:active { background: color-mix(in srgb, var(--accent) 45%, transparent); }
	.divider:focus-visible { outline: none; background: var(--accent); }
</style>