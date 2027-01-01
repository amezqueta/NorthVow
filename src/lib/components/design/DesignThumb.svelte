<script lang="ts">
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { api } from '#lib/api.ts';
	import { sizeOf, type Look } from '#lib/design.ts';
	import { still, tidy } from './dom.ts';

	/** version: changes when the file changes, to read it again. css: the shared look, while it is being changed. */
	let { path, version, css = null }: { path: string; version: unknown; css?: string | null } = $props();

	let width = $state(0);
	let look = $state.raw<Look | null>(null);
	const page = $derived(look ? still(css === null ? look : { html: look.html, css }) : '');
	let size = $state(sizeOf(null));

	/** It is read when it comes near the view: a page can have many. */
	let box: HTMLElement;
	let near = $state(false);
	$effect(() => {
		if (near) return;
		const watch = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) near = true; }, { rootMargin: '300px' });
		watch.observe(box);
		return () => watch.disconnect();
	});
	/** It could not be read, or there is nothing drawn yet. */
	let none = $state(false);

	$effect(() => {
		if (!near) return;
		void version;
		let alive = true;
		api.design(path).then((d) => {
			// A design that is only a proposal yet is seen as it was proposed.
			const next = d.html ? { html: d.html, css: d.css } : d.drafts.at(-1);
			if (!alive) return;
			none = !next;
			if (!next) return;
			size = sizeOf(tidy(next.html, path).size);
			look = next;
		}, () => { if (alive) none = true; });
		return () => (alive = false);
	});

	// A tall screen does not fill the card: it is seen whole, in the middle.
	const scale = $derived(Math.min(width / size.w, (width * 0.625) / size.h) || 0);
</script>

<span class="thumb" bind:this={box} bind:clientWidth={width} aria-hidden="true">
	{#if page && width}
		<iframe srcdoc={page} sandbox="" title="" tabindex="-1" loading="lazy" style:width={`${size.w}px`} style:height={`${size.h}px`} style:transform={`translate(-50%, 0) scale(${scale})`}></iframe>
	{:else if !none}<Skeleton shape="block" count={1} />{/if}
</span>

<style>
	.thumb { position: relative; display: block; width: 100%; aspect-ratio: 8 / 5; overflow: hidden; background: var(--bg); }
	iframe { position: absolute; left: 50%; top: 0; border: 0; transform-origin: 50% 0; pointer-events: none; background: #fff; }
</style>
