<script lang="ts">
	import { CircleX, TriangleAlert } from '@lucide/svelte';
	import type { Issue } from '#lib/types.ts';

	let { issues }: { issues: Issue[] } = $props();
</script>

<ul class="panel">
	{#each issues as issue, i (i)}
		<li>
			{#if issue.blocking}<CircleX size={18} color="var(--danger)" aria-label="Blocks the start" />
			{:else}<TriangleAlert size={18} color="var(--warn)" aria-label="Warning" />{/if}
			<span>{issue.text}</span>
			<a href={issue.href}>Open<span class="sr">: {issue.text}</span></a>
		</li>
	{/each}
</ul>

<style>
	ul { margin: 0; padding: 0; list-style: none; }
	li { display: flex; align-items: flex-start; gap: 10px; padding: 11px 16px; }
	li + li { border-top: 1px solid var(--border); }
	li > :global(svg) { flex: none; margin-top: 2px; }
	li > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>