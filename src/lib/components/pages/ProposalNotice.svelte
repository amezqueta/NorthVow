<script lang="ts">
	import { ChevronRight, TriangleAlert, Sparkles } from '@lucide/svelte';
	import { chat } from '#lib/components/chat/chat.svelte.ts';
	import { raisedBy } from '#lib/reviewers.ts';
	import type { Proposal } from '#lib/types.ts';
	import { labelOf } from './proposals.ts';

	/** Just enough to know what it is about. The whole thing is in its thread of the chat, which opens right at it. */
	let { proposal }: { proposal: Proposal } = $props();
	const kind = $derived(labelOf(proposal));
</script>

<button title="Open it in the chat" onclick={() => chat.reveal(proposal)} style:--c={kind.color}>
	{#if proposal.kind === 'conflict'}<TriangleAlert size={17} aria-hidden="true" />{:else}<Sparkles size={17} aria-hidden="true" />{/if}
	<span><small>{kind.label} · {raisedBy(proposal).name}</small><b>{proposal.title}</b></span>
	<ChevronRight size={17} aria-hidden="true" />
</button>

<style>
	button { display: flex; width: 100%; font: inherit; text-align: left; cursor: pointer; align-items: center; gap: 12px; padding: 9px 12px; color: var(--text); text-decoration: none; background: var(--bg-raised); border: 1px solid var(--c); border-radius: var(--radius); }
	button:hover { background: var(--bg-hover); }
	button > :global(svg) { flex: none; color: var(--c); }
	span { flex: 1; min-width: 0; }
	small { display: block; font-size: 13px; color: var(--c); }
	b { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; font-size: 14px; font-weight: 600; line-height: 20px; }
</style>
