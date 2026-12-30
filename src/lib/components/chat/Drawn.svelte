<script lang="ts">
	import { PenTool } from '@lucide/svelte';
	import { belongs } from '#lib/design.ts';
	import { pageOf } from '#lib/doc.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import { chat } from './chat.svelte.ts';

	/** A design the AI drew in this answer. It is compared and accepted in its editor. */
	let { path }: { path: string } = $props();
	const waits = $derived(review.designs.some((d) => d.path === path && chat.current && belongs(d, chat.current.id)));
</script>

<section class="drawn" aria-label={`Design: ${path}`}>
	<div><code>{path}</code> <span>{waits ? 'Design to accept in the editor' : 'Design already decided'}</span></div>
	<a class={['btn', { primary: waits }]} href={pageOf(path)} data-beside><PenTool size={15} /> Open the design</a>
</section>

<style>
	.drawn { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; padding: 10px 12px; background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius); }
	div { min-width: 0; }
	code { display: block; font: 13px/1.5 var(--mono); overflow-wrap: anywhere; }
	span { font-size: 12px; color: var(--text-dim); }
	.btn { min-height: 30px; padding: 3px 10px; font-size: 13px; border-radius: var(--radius); }
</style>
