<script lang="ts">
	import { AppWindow } from '@lucide/svelte';
	import type { Look } from '#lib/design.ts';
	import { previewOf } from './dom.ts';

	/** How the design would be with a proposal, in miniature. */
	let { before, after, wide }: { before: Look | null; after: Look; wide: number } = $props();

	let width = $state(0);
	const view = $derived(previewOf(before, after));
	const height = $derived(Math.max(wide * 0.6, Math.min(700, wide * 0.8)));
	const scale = $derived(width / wide);
</script>

<div class="preview">
	<div class="top"><AppWindow size={13} aria-hidden="true" /> If accepted <span>{wide} px</span></div>
	<div class="frame" bind:clientWidth={width} style:height={`${height * scale}px`} aria-hidden="true">
		<iframe srcdoc={view.page} sandbox="" title="" tabindex="-1" style:width={`${wide}px`} style:height={`${height}px`} style:transform={`scale(${scale})`}></iframe>
	</div>
	{#if view.changed || view.removed}
		<div class="key">{#if view.changed}<span><i></i> Changes</span>{/if}{#if view.removed}<span><i class="dashed"></i> Removed</span>{/if}</div>
	{/if}
</div>

<style>
	/* The design seen small: never as wide as the canvas above it. */
	.preview { display: grid; gap: 6px; max-width: 220px; font-size: 11px; color: var(--text-dim); }
	.top { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; }
	.top span { margin-left: auto; font-family: var(--mono); }
	.frame { position: relative; overflow: hidden; border: 1px dashed var(--border-strong); border-radius: 4px; }
	iframe { position: absolute; top: 0; left: 0; border: 0; transform-origin: 0 0; pointer-events: none; background: #fff; }
	.key { display: flex; flex-wrap: wrap; gap: 6px 10px; }
	.key span { display: inline-flex; align-items: center; gap: 5px; }
	.key i { width: 10px; height: 10px; background: var(--accent-soft); border: 1px solid var(--accent); border-radius: 3px; }
	.key .dashed { background: none; border: 1px dashed var(--border-strong); }
</style>
