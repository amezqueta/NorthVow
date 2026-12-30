<script lang="ts">
	import { shrink } from '#lib/state/motion.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import type { Proposal } from '#lib/types.ts';
	import Diff, { changedLines } from '../pages/Diff.svelte';
	import { hasToBeBuilt, versionsOf } from '../pages/proposals.ts';
	import { errorMessage } from '../pages/util.ts';

	/** A proposal inside the answer that made it. */
	let { proposal, disabled = false }: { proposal: Proposal; disabled?: boolean } = $props();

	const version = $derived(versionsOf(proposal).at(-1));
	const files = $derived([...Map.groupBy(version?.edits ?? [], (e) => e.path)]);
	const count = $derived(version?.edits.length ?? 0);
	/** What the document will say, without the marks of the format. */
	const plain = (line: string) => project.show(line).replace(/^\s*(?:#{1,6}|[-*•]|\d+[.)])\s+/, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '');
	const summary = (edit: Proposal['edits'][number]) => {
		const lines = changedLines(edit);
		const added = lines.filter((l) => l.sign === '+');
		const shown = added.length ? added : lines;
		return { text: shown.length ? plain(shown[0].text) : proposal.title, removed: !added.length && shown.length > 0, more: shown.length - 1 };
	};

	let busy = $state(false);
	let error = $state<string | null>(null);
	async function resolve(accept: boolean) {
		busy = true;
		error = null;
		try {
			await review.resolve(proposal, accept, version, true);
		} catch (e) {
			error = errorMessage(e);
		} finally {
			busy = false;
		}
	}
</script>

<section class="proposal" out:shrink|global={() => !review.proposals.some((p) => p.id === proposal.id)} aria-label={`Proposed change: ${proposal.title}`}>
	{#if proposal.rule}
		<div class="head"><code>rules</code> <span>{proposal.replaces ? `Replaces the rule "${proposal.replaces}"` : 'New rule'}</span></div>
		<p class="line">{proposal.title}</p>
	{:else}
		{#each files as [path, edits], n (path)}
			<div class="head"><code>{path}</code>{#if !n && count > 1}<span>{count} changes, decided together</span>{/if}</div>
			{#each edits as edit, i (i)}
				{const s = $derived(summary(edit))}
				<p class="line">{#if s.removed}<span class="muted">Removes:</span> {/if}{s.text}{#if s.more > 0}<span class="muted"> and {s.more} more {s.more === 1 ? 'line' : 'lines'}</span>{/if}</p>
			{/each}
		{:else}<p class="line">{proposal.title}</p>{/each}
	{/if}
	<div class="foot">
		{#if version}
			<details>
				<summary>See the change</summary>
				{#if proposal.why}<p class="muted">{proposal.why}</p>{/if}
				<Diff edits={version.edits} compact />
			</details>
		{/if}
		<div class="decide">
			{#if version && !version.stale}<button class="btn accept" disabled={disabled || busy} onclick={() => resolve(true)}>Accept</button>{/if}
			<button class="btn" disabled={disabled || busy} onclick={() => resolve(false)}>Reject</button>
		</div>
	</div>
	{#if version?.stale}<p class="warn" role="status">The text has changed and this change no longer fits. Ask for another one.</p>
	{:else if version && hasToBeBuilt(proposal)}<p class="muted">This only changes the document. What it says still has to be built.</p>{/if}
	{#if error}<p class="error-text" role="alert">Could not apply. {error}</p>{/if}
</section>

<style>
	.proposal { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; min-width: 0; padding: 10px 12px; background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius); }
	.head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; }
	code { font: 13px/1.5 var(--mono); overflow-wrap: anywhere; }
	.head span { font-size: 12px; color: var(--text-dim); }
	p { margin: 0; font-size: 13px; overflow-wrap: anywhere; }
	.line { font-size: 14px; }
	.warn { color: var(--warn); }
	/* The buttons stay at the right; the open change takes the whole width under them. */
	.foot { position: relative; min-height: 30px; }
	.decide { position: absolute; top: 0; right: 0; display: flex; gap: 8px; }
	.btn { min-height: 30px; padding: 3px 10px; font-size: 13px; background: var(--bg-panel); border-color: var(--border); border-radius: var(--radius); }
	.accept { background: var(--accent); border-color: var(--accent); color: var(--bg); }
	.accept:hover:not(:disabled) { background: var(--accent-text); }
	summary { width: fit-content; line-height: 30px; font-size: 13px; color: var(--text-dim); cursor: pointer; }
	summary:hover { color: var(--text); }
	details p { margin: 4px 0 8px; }
	details > :global(.diff + .diff) { margin-top: 8px; }
</style>
