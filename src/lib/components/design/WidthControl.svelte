<script lang="ts">
	import { ChevronDown, MoveHorizontal } from '@lucide/svelte';
	import { STANDARD, WIDTHS } from '#lib/design.ts';

	/** drag: follows the pointer. Returns whether it moved when it ends. */
	let { wide, set, drag }: { wide: number; set: (to: number) => void; drag: (e: PointerEvent, ended: (moved: boolean) => void) => void } = $props();

	let open = $state(false);
	let typing = $state<string | null>(null);
	let control: HTMLElement;

	function onpointerdown(e: PointerEvent) {
		const target = e.target as Element;
		if (typing !== null || target.closest('ul')) return;
		drag(e, (moved) => {
			if (moved) open = false;
			else if (target.closest('.value')) type();
			else open = !open;
		});
	}
	function type() {
		open = false;
		typing = String(wide);
	}
	function typed(keep: boolean) {
		const to = Number(typing?.replace(/[^\d.]/g, ''));
		typing = null;
		if (keep && to) set(to);
	}
	function onkeydown(e: KeyboardEvent) {
		if (typing !== null) return;
		const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
		if (by && !(e.target as Element).closest('ul')) set(wide + by * (e.shiftKey ? 100 : 10));
		else if (e.key === 'Escape' && open) open = false;
		else if (e.key === 'Enter' && (e.target as Element).closest('.value')) type();
		else return;
		e.preventDefault();
		e.stopPropagation();
	}
</script>

<svelte:window onpointerdown={(e) => { if (open && !control.contains(e.target as Node)) open = false; }} />

<!-- svelte-ignore a11y_no_static_element_interactions (the number inside is the slider, with its keys) -->
<div class="width" bind:this={control} title="Drag to resize the canvas · click the number to type a width" {onpointerdown} {onkeydown}>
	<MoveHorizontal size={14} aria-hidden="true" />
	{#if typing !== null}
		<input
			aria-label="Width in pixels" inputmode="numeric" bind:value={typing} {@attach (node) => { node.focus(); node.select(); }} onblur={() => typed(true)}
			onkeydown={(e) => { if (e.key === 'Enter') typed(true); else if (e.key === 'Escape') typed(false); else return; e.stopPropagation(); }}
		/>
	{:else}
		<span class="value" role="slider" tabindex="0" aria-label="Width of the design" aria-valuenow={wide} aria-valuemin={WIDTHS.min} aria-valuemax={WIDTHS.max} aria-valuetext={`${wide} pixels`}>{wide}</span>
	{/if}
	<span>px</span>
	<!-- Without the pointer, which the control itself handles, it opens with the keyboard. -->
	<button aria-label="Standard sizes" aria-expanded={open} onclick={(e) => { if (!e.detail) open = !open; }}><ChevronDown size={13} /></button>
	{#if open}
		<ul>
			{#each STANDARD as s (s.w)}<li><button aria-current={s.w === wide ? 'true' : undefined} onclick={() => { set(s.w); open = false; }}>{s.label} <span>{s.w}</span></button></li>{/each}
		</ul>
	{/if}
</div>

<style>
	.width { position: relative; display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 4px 0 10px; font: 12px var(--mono); font-variant-numeric: tabular-nums; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); cursor: ew-resize; touch-action: none; user-select: none; }
	.width > :global(svg) { color: var(--text-dim); }
	.value { min-width: 4ch; padding: 3px 2px; text-align: right; border-radius: 4px; cursor: text; }
	.value:hover { background: var(--bg-hover); }
	input { width: 5ch; padding: 3px 2px; font: inherit; text-align: right; color: var(--text); background: var(--bg); border: 0; outline: 1px solid var(--accent); border-radius: 4px; }
	button { display: grid; place-items: center; width: 22px; height: 24px; padding: 0; color: var(--text-dim); background: none; border: 0; border-radius: var(--radius-sm); cursor: pointer; }
	button:hover { color: var(--text); background: var(--bg-hover); }
	ul { position: absolute; top: calc(100% + 6px); right: 0; z-index: 12; min-width: 180px; margin: 0; padding: 5px; list-style: none; cursor: default; background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius); box-shadow: 0 10px 26px rgb(0 0 0 / 0.45); }
	li button { display: flex; width: 100%; height: 30px; padding: 0 9px; font: 13px var(--font, inherit); color: var(--text); }
	li span { margin-left: auto; font: 12px var(--mono); color: var(--text-dim); }
	li button[aria-current] { color: var(--accent-text); background: var(--accent-soft); }
</style>
