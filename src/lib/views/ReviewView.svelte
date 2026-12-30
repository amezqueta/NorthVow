<script lang="ts">
	import '#lib/components/pages/pages.css';
	import { RefreshCw } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import AcceptedNotice from '#lib/components/pages/AcceptedNotice.svelte';
	import ProposalCard from '#lib/components/pages/ProposalCard.svelte';
	import ReviewerDialog from '#lib/components/pages/ReviewerDialog.svelte';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { raisedBy, sources } from '#lib/reviewers.ts';
	import { shrink } from '#lib/state/motion.svelte.ts';
	import { getHere } from '#lib/state/panes.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';

	const here = getHere();
	let dialog = $state<ReviewerDialog>();
	let error = $state<string | null>(null);

	const ORDER = { conflict: 0, code: 1, change: 2, friction: 3, rule: 4 };
	const by = $derived(sources(review.proposals));
	let chosen = $state<string | null>(null);
	/** When the last note of the chosen one is decided, everything shows again. */
	const only = $derived(by.some((s) => s.by.id === chosen) ? chosen : null);
	// A link points to one note: the filter cannot hide it.
	$effect(() => {
		if (here.url.searchParams.has('quote')) chosen = null;
	});
	const list = $derived(review.proposals.filter((p) => !only || raisedBy(p).id === only).sort((a, b) => ORDER[a.kind] - ORDER[b.kind]));
	const thinking = $derived(review.state?.status === 'thinking');

	async function all(by: string) {
		error = null;
		try {
			await api.reviewAll(by);
		} catch (e) {
			error = errorMessage(e);
		}
	}
</script>

<div class="page">
	<div class="page-head pg-head">
		<div>
			<h1>Review</h1>
			<p>What the AI found when reviewing your project. Nothing changes until you accept it.</p>
		</div>
		<button class="btn" disabled={thinking} aria-haspopup="dialog" onclick={() => dialog?.open()}><RefreshCw size={16} /> Review the whole project</button>
	</div>
	{#if error ?? review.error}<div class="pg-notice danger" role="alert"><p>{error ?? review.error}</p></div>{/if}

	<AcceptedNotice />
	{#if by.length > 1}
		<div class="pg-chips filter" role="group" aria-label="Show the notes of">
			<button class="pg-chip" aria-pressed={!only} onclick={() => (chosen = null)}>All {review.proposals.length}</button>
			{#each by as s (s.by.id)}
				<button class="pg-chip" aria-pressed={only === s.by.id} onclick={() => (chosen = s.by.id)}>{s.by.name} {s.count}</button>
			{/each}
		</div>
	{/if}
	{#if list.length}
		<ul class="pg-list">
			{#each list as p (p.id)}
				<li data-point={p.id} out:shrink|global={() => !review.proposals.some((q) => q.id === p.id)}>
					{#if p.cause}<p class="cause muted">Because of the change in {p.cause}</p>{/if}
					<ProposalCard proposal={p} />
				</li>
			{/each}
		</ul>
	{:else}
		<div class={['panel pg-empty', { flowing: thinking }]}>
			<h2>{thinking ? 'The AI is reviewing' : 'Nothing to review'}</h2>
			<p>Every time you change something, the AI will look for what else would need changing and what conflicts. What it finds will appear here.</p>
		</div>
	{/if}
</div>
<ReviewerDialog bind:this={dialog} choose={all} />

<style>
	.page > :global(*) { max-width: 1060px; }
	.filter { margin-bottom: 14px; }
	.cause { margin: 0 0 4px; font-size: 13px; }
</style>