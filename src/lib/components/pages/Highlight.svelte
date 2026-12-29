<script lang="ts">
	import { highlight } from './util.ts';

	let { text, query }: { text: string; query: string } = $props();
</script>

{#each highlight(text, query) as segment, i (i)}{#if segment.hit}<mark>{segment.text}</mark>{:else}{segment.text}{/if}{/each}

<style>
	mark { padding: 0 1px; border-radius: 3px; background: var(--accent-soft); color: var(--accent-text); }
</style>
