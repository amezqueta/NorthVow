<script lang="ts">
	import { AppWindow } from '@lucide/svelte';
	import { sizeOf, type Look } from '#lib/design.ts';
	import { previewOf, tidy } from './dom.ts';

	/** How the design would be with a proposal, in miniature. */
	let { before, after, path }: { before: Look | null; after: Look; path: string } = $props();

	let width = $state(0);
	const size = $derived(sizeOf(tidy(after.html, path).size));
	const view = $derived(previewOf(before, after));
	// A tall screen shows its top: whole, it could not be read.
	const height = $derived(Math.min(size.h, size.w * 0.7));
	const scale = $derived(width / size.w);
</script>

<div class="preview">
	<div class="top"><AppWindow size={13} aria-hidden="true" /> Preview if accepted <span>{size.label}</span></div>
	<div class="frame" bind:clientWidth={width} style:height={`${height * scale}px`} aria-hidden="true">
		<iframe srcdoc={view.page} sandbox="" title="" tabindex="-1" style:width={`${size.w}px`} style:height={`${size.h}px`} style:transform={`scale(${scale})`}></iframe>
	</div>
	{#if view.changed || view.removed}
		<div class="key">{#if view.changed}<span><i></i> Changes</span>{/if}{#if view.removed}<span><i class="dashed"></i> Removed</span>{/if}</div>
	{/if}
</div>

<style>
	.preview { display: grid; gap: 7px; padding: 8px; font-size: 11px; color: var(--text-dim); background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm); }
	.top { display: flex; align-items: center; gap: 6px; }
	.top span { margin-left: auto; font-family: var(--mono); }
	.frame { position: relative; overflow: hidden; border: 1px dashed var(--border-strong); border-radius: 4px; }
	iframe { position: absolute; top: 0; left: 0; border: 0; transform-origin: 0 0; pointer-events: none; background: #fff; }
	.key { display: flex; flex-wrap: wrap; gap: 6px 10px; }
	.key span { display: inline-flex; align-items: center; gap: 5px; }
	.key i { width: 10px; height: 10px; background: var(--accent-soft); border: 1px solid var(--accent); border-radius: 3px; }
	.key .dashed { background: none; border: 1px dashed var(--border-strong); }
</style>
