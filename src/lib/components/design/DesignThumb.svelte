<script lang="ts">
	import { api } from '#lib/api.ts';
	import { sizeOf } from '#lib/design.ts';
	import { still, tidy } from './dom.ts';

	/** version: changes when the file changes, to read it again. */
	let { path, version }: { path: string; version: unknown } = $props();

	let width = $state(0);
	let page = $state('');
	let size = $state(sizeOf(null));

	$effect(() => {
		void version;
		let alive = true;
		api.design(path).then((d) => {
			// A design that is only a proposal yet is seen as it was proposed.
			const look = d.html ? { html: d.html, css: d.css } : d.drafts.at(-1);
			if (!alive || !look) return;
			size = sizeOf(tidy(look.html, path).size);
			page = still(look);
		}, () => {});
		return () => (alive = false);
	});

	// A tall screen does not fill the card: it is seen whole, in the middle.
	const scale = $derived(Math.min(width / size.w, (width * 0.625) / size.h) || 0);
</script>

<span class="thumb" bind:clientWidth={width} aria-hidden="true">
	{#if page && width}
		<iframe srcdoc={page} sandbox="" title="" tabindex="-1" loading="lazy" style:width={`${size.w}px`} style:height={`${size.h}px`} style:transform={`translate(-50%, 0) scale(${scale})`}></iframe>
	{/if}
</span>

<style>
	.thumb { position: relative; display: block; width: 100%; aspect-ratio: 8 / 5; overflow: hidden; background: var(--bg); }
	iframe { position: absolute; left: 50%; top: 0; border: 0; transform-origin: 50% 0; pointer-events: none; background: #fff; }
</style>
