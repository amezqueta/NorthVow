<script lang="ts">
	import '#lib/components/pages/pages.css';
	import { RefreshCw } from '@lucide/svelte';
	import AcceptedNotice from '#lib/components/pages/AcceptedNotice.svelte';
	import ProposalCard from '#lib/components/pages/ProposalCard.svelte';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { review } from '#lib/state/review.svelte.ts';

	let error = $state<string | null>(null);

	const ORDER = { conflict: 0, change: 1, friction: 2, rule: 3 };
	const list = $derived([...review.proposals].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]));
	const thinking = $derived(review.state?.status === 'thinking');

	async function all() {
		error = null;
		try {
			await review.run('all');
		} catch (e) {
			error = errorMessage(e);
		}
	}
</script>

<div class="page">
	<div class="page-head pg-head">
		<div>
			<h1>Review</h1>
			<p>What the AI found when reviewing your changes. Nothing changes until you accept it.</p>
		</div>
		<button class="btn" disabled={thinking} onclick={all}><RefreshCw size={16} /> Review the whole project</button>
	</div>
	{#if error ?? review.error}<div class="pg-notice danger" role="alert"><p>{error ?? review.error}</p></div>{/if}

	<AcceptedNotice />
	{#if list.length}
		<ul class="pg-list">
			{#each list as p (p.id)}
				<li data-point={p.id}>
					{#if p.cause}<p class="cause muted">Because of the change in {p.cause}</p>{/if}
					<ProposalCard proposal={p} />
				</li>
			{/each}
		</ul>
	{:else}
		<div class="panel pg-empty">
			<h2>{thinking ? 'The AI is reviewing' : 'Nothing to review'}</h2>
			<p>Every time you change something, the AI will look for what else would need changing and what conflicts. What it finds will appear here.</p>
		</div>
	{/if}
</div>

<style>
	.page > :global(*) { max-width: 1060px; }
	.cause { margin: 0 0 4px; font-size: 13px; }
</style>