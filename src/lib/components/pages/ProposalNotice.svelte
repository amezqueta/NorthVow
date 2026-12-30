<script lang="ts">
	import { ChevronRight, TriangleAlert, Sparkles } from '@lucide/svelte';
	import { raisedBy } from '#lib/reviewers.ts';
	import type { Proposal } from '#lib/types.ts';
	import { labelOf } from './proposals.ts';

	/** Just enough to know what it is about. The whole thing shows in Revision, which opens beside it. */
	let { proposal }: { proposal: Proposal } = $props();
	const kind = $derived(labelOf(proposal));
</script>

<a href={`/review?quote=${proposal.id}`} style:--c={kind.color}>
	{#if proposal.kind === 'conflict'}<TriangleAlert size={17} aria-hidden="true" />{:else}<Sparkles size={17} aria-hidden="true" />{/if}
	<span><small>{kind.label} · {raisedBy(proposal).name}</small><b>{proposal.title}</b></span>
	<ChevronRight size={17} aria-hidden="true" />
</a>

<style>
	a { display: flex; align-items: center; gap: 12px; padding: 9px 12px; color: var(--text); text-decoration: none; background: var(--bg-raised); border: 1px solid var(--c); border-radius: var(--radius); }
	a:hover { background: var(--bg-hover); }
	a > :global(svg) { flex: none; color: var(--c); }
	span { flex: 1; min-width: 0; }
	small { display: block; font-size: 13px; color: var(--c); }
	b { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; font-size: 14px; font-weight: 600; line-height: 20px; }
</style>
