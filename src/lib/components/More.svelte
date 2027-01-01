<script lang="ts">
	import Skeleton from './Skeleton.svelte';

	/** End of a long list: when it comes near the view, more of it is written. */
	let { limit = $bindable(), step }: { limit: number; step: number } = $props();

	let end: HTMLElement;
	$effect(() => {
		// Watched again after each step, in case what came does not fill the view.
		void limit;
		const watch = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) limit += step; }, { rootMargin: '300px' });
		watch.observe(end);
		return () => watch.disconnect();
	});
</script>

<div bind:this={end}><Skeleton shape="lines" count={2} /></div>

<style>
	div { padding: 8px 12px; }
</style>
