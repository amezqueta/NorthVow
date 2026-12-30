<script lang="ts">
	import { CircleX, TriangleAlert } from '@lucide/svelte';
	import { chat } from '#lib/components/chat/chat.svelte.ts';
	import type { Issue } from '#lib/types.ts';

	let { issues }: { issues: Issue[] } = $props();
</script>

<ul class="panel">
	{#each issues as issue, i (i)}
		<li>
			{#if issue.blocking}<CircleX size={18} color="var(--danger)" aria-label="Blocks the start" />
			{:else}<TriangleAlert size={18} color="var(--warn)" aria-label="Warning" />{/if}
			<span>{issue.text}</span>
			{#if issue.finding}<button onclick={() => chat.reveal(issue.finding!)}>Open in the chat<span class="sr">: {issue.text}</span></button>
			{:else}<a href={issue.href}>Open<span class="sr">: {issue.text}</span></a>{/if}
		</li>
	{/each}
</ul>

<style>
	ul { margin: 0; padding: 0; list-style: none; }
	li { display: flex; align-items: flex-start; gap: 10px; padding: 11px 16px; }
	li + li { border-top: 1px solid var(--border); }
	li > :global(svg) { flex: none; margin-top: 2px; }
	li > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
	button { padding: 0; font: inherit; color: var(--accent-text); text-decoration: underline; background: none; border: 0; cursor: pointer; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>