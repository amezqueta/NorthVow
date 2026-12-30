<script lang="ts">
	import './pages.css';
	import { pointTo } from '#lib/doc.ts';
	import { appear } from '#lib/state/motion.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import { hasToBeBuilt } from './proposals.ts';

	const error = $derived(review.accepted?.error);

	let undoing = $state(false);
	async function undo() {
		undoing = true;
		await review.undo();
		undoing = false;
	}
</script>

<!-- Always present: a screen reader only announces what changes inside. -->
<div role="status">
	{#if review.accepted}
		<div class={['pg-notice', error ? 'danger' : 'ok']} in:appear>
			<p>
				{#if error}It was not undone. {error}
				{:else}
					Written in {#each review.accepted.paths as path, i (path)}{i ? ', ' : ''}<a href={pointTo(path, '')} data-beside>{project.titleOf(path)}</a>{/each}: "{review.accepted.proposal.title}".
					{#if hasToBeBuilt(review.accepted.proposal)}It still has to be built.{/if}
				{/if}
			</p>
			<div class="pg-actions">
				{#if !error}<button class="btn" disabled={undoing} onclick={undo}>Undo</button>{/if}
				<button class="btn ghost" onclick={() => (review.accepted = null)}>Close</button>
			</div>
		</div>
	{/if}
</div>

<style>
	div[role='status'] { position: sticky; top: 0; z-index: 2; }
</style>
