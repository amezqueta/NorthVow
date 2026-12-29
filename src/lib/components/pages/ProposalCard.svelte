<script lang="ts">
	import { ENTRY_DOCS } from '#lib/entries.ts';
	import { pointTo } from '#lib/doc.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import type { Proposal } from '#lib/types.ts';
	import Diff from './Diff.svelte';
	import ProposalTalk from './ProposalTalk.svelte';
	import { labelOf } from './proposals.ts';
	import { errorMessage } from './util.ts';

	/** talk: false where there is already a chat beside. */
	let { proposal, compact = false, talk = true }: { proposal: Proposal; compact?: boolean; talk?: boolean } = $props();

	const kind = $derived(labelOf(proposal));
	/** If the AI has given another solution, each button says which one it accepts. */
	const another = $derived(talk && !!proposal.talk?.some((t) => t.edits.length && !t.stale));
	const actionable = $derived((proposal.edits.length > 0 || !!proposal.rule) && proposal.stale !== 'change');

	/** From variables.json, the key being quoted; from a document, the phrase. */
	const place = (q: { path: string; text: string }) => q.path === 'variables.json' ? (project.variables.find((v) => q.text.includes(v.key))?.key ?? '') : q.text;

	const NO_MORE = 'It is not a problem. It will not appear again while the text stays the same';

	let busy = $state(false);
	let error = $state<string | null>(null);

	const resolve = (accept: boolean, answer?: string) => act(() => review.resolve(proposal.id, accept, answer));
	async function act(work: () => Promise<void>) {
		busy = true;
		error = null;
		try {
			await work();
		} catch (e) {
			error = errorMessage(e);
		} finally {
			busy = false;
		}
	}
</script>

<article class={['panel', { compact }]}>
	<div class="head">
		<div class="text">
			<span class="kind" style:color={kind.color}>{kind.label}</span>
			<h2>{proposal.title}</h2>
			{#if proposal.why}<p class="muted">{proposal.why}</p>{/if}
		</div>
		<div class="actions">
			{#if actionable}
				<button class={['btn', { primary: !another }]} disabled={busy} onclick={() => resolve(true)}>{another ? 'Accept the initial change' : 'Accept'}</button>
				<button class="btn" disabled={busy} title={NO_MORE} onclick={() => resolve(false)}>Reject</button>
			{:else}
				<button class="btn" disabled={busy} title={NO_MORE} onclick={() => resolve(false)}>Dismiss warning</button>
			{/if}
			{#if talk && !proposal.rule}<button class="btn ghost" disabled={busy} title="It is true, but I do not know what to do yet: it goes to Questions" onclick={() => act(() => review.leave(proposal.id))}>Leave as a question</button>{/if}
		</div>
	</div>
	{#if proposal.stale}
		<p class="stale" role="status">{proposal.stale === 'quote' ? 'The phrase quoted has changed: it may already be resolved.' : `The text has changed and this change no longer fits. ${talk ? 'Ask for another way to solve it or discard it' : 'Ask for another or discard it'}.`}</p>
	{/if}
	{#if error}<p class="error-text" role="alert">Could not apply. {error}</p>{/if}
	{#if proposal.quotes.length && !compact}
		<ul>
			{#each proposal.quotes as q, i (i)}
				<li><a href={pointTo(q.path, place(q))} data-beside title="See side by side, where it says so">{project.titleOf(q.path)}</a>{#if q.text}: <q>{project.show(q.text)}</q>{/if}</li>
			{/each}
		</ul>
	{/if}
	{#if proposal.rule}
		{#if proposal.replaces}<p class="muted">Replaces "{proposal.replaces}"</p>{/if}
		{#each ENTRY_DOCS.rules.fields.filter((f) => f.key !== 'reason' && proposal.rule![f.key]) as f (f.key)}
			<p class="muted">{f.label}: <code>{proposal.rule[f.key]}</code></p>
		{/each}
	{/if}
	<Diff edits={proposal.edits} {compact} />
	{#if talk}<ProposalTalk {proposal} {compact} {busy} accept={(answer) => resolve(true, answer)} />{/if}
</article>

<style>
	article { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 14px 18px; border-radius: 12px; min-width: 0; }
	.head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px 18px; }
	.text { flex: 1 1 280px; min-width: 0; overflow-wrap: anywhere; }
	.kind { font-size: 13px; font-weight: 600; }
	h2 { margin: 2px 0 4px; font-size: 17px; }
	p { margin: 0; font-size: 14px; }
	.stale { color: var(--warn); }
	.actions { display: flex; flex-wrap: wrap; gap: 8px; }
	ul { margin: 0; padding-left: 18px; font-size: 14px; }
	.compact { padding: 12px; }
	.compact .text { flex-basis: 100%; }
	.compact h2 { font-size: 15px; }
</style>