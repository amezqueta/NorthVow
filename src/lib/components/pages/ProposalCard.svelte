<script lang="ts">
	import { ChevronLeft, ChevronRight, Hammer } from '@lucide/svelte';
	import { pointTo } from '#lib/doc.ts';
	import { isCode, inProject } from '#lib/code.ts';
	import { raisedBy } from '#lib/reviewers.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import type { Proposal } from '#lib/types.ts';
	import Diff from './Diff.svelte';
	import ProposalTalk from './ProposalTalk.svelte';
	import { hasToBeBuilt, labelOf, targets, versionsOf } from './proposals.ts';
	import { errorMessage } from './util.ts';

	let { proposal }: { proposal: Proposal } = $props();

	const id = $props.id();
	const kind = $derived(labelOf(proposal));

	const versions = $derived(versionsOf(proposal));
	/** The version chosen by hand. When another one arrives, the new one is shown. */
	let chosen = $state<{ at: number; of: number } | null>(null);
	const at = $derived(chosen?.of === versions.length ? chosen.at : versions.length - 1);
	const version = $derived<ReturnType<typeof versionsOf>[number] | undefined>(versions[at]);
	const names = $derived(version ? targets(version).map((p) => project.titleOf(p)).join(', ') : '');
	const show = (n: number) => (chosen = { at: n, of: versions.length });

	let change = $state<HTMLElement>();
	// svelte-ignore state_referenced_locally
	let seen = versions.length;
	$effect(() => {
		// The new version takes the place of the one above, which may be out of sight.
		if (versions.length > seen) change?.scrollIntoView({ block: 'nearest' });
		seen = versions.length;
	});

	/** From variables.json, the key being quoted; from a document, the phrase. */
	const place = (q: { path: string; text: string }) => q.path === 'variables.json' ? (project.variables.find((v) => q.text.includes(v.key))?.key ?? '') : q.text;

	let busy = $state(false);
	let error = $state<string | null>(null);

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
	const resolve = (accept: boolean) => act(() => review.resolve(proposal, accept, version));
</script>

<article class="panel">
	<div class="text">
		<span class="kind" style:color={kind.color}>{kind.label}</span><span class="by">· {raisedBy(proposal).name}</span>
		<h2>{proposal.title}</h2>
		{#if proposal.why}<p class="muted">{proposal.why}</p>{/if}
	</div>
	{#if proposal.quotes.length}
		<ul>
			{#each proposal.quotes as q, i (i)}
				<li>{#if isCode(q.path)}<code>{inProject(q.path)}</code>{#if q.text}: <q class="code">{q.text}</q>{/if}{:else}<a href={pointTo(q.path, place(q))} data-beside title="See side by side, where it says so">{project.titleOf(q.path)}</a>{#if q.text}: <q>{project.show(q.text)}</q>{/if}{/if}</li>
			{/each}
		</ul>
	{/if}

	<section class="change" bind:this={change} aria-label="Proposed change">
		{#if versions.length > 1}
			<div class="versions">
				<p role="status">{version?.asked ? `Changed as you asked: "${version.asked}"` : 'The initial change'}</p>
				<span>
					<button class="btn ghost icon" aria-label="Previous version" title="Previous version" disabled={at === 0} onclick={() => show(at - 1)}><ChevronLeft size={16} /></button>
					Version {at + 1} of {versions.length}
					<button class="btn ghost icon" aria-label="Next version" title="Next version" disabled={at === versions.length - 1} onclick={() => show(at + 1)}><ChevronRight size={16} /></button>
				</span>
			</div>
		{/if}
		{#if version}<Diff edits={version.edits} />
		{:else}<p class="muted">The AI does not propose a concrete change: tell it below what you want.</p>{/if}
		{#if version?.stale}<p class="warn" role="status">The text has changed and this change no longer fits. Ask for another one.</p>
		{:else if proposal.stale === 'quote'}<p class="warn" role="status">The phrase quoted has changed: it may already be resolved.</p>
		{:else if proposal.stale === 'unread'}<p class="warn" role="status">The AI no longer reads that code: this note may be out of date.</p>{/if}
		{#if proposal.kind === 'code'}<p class="muted">If the code is what is wrong, the AI that builds has to fix it. Projectbook never touches the code.</p>{/if}
		{#if version && !version.stale && hasToBeBuilt(proposal)}
			<p class="build"><Hammer size={15} aria-hidden="true" /> This only changes the document. What it says still has to be built.</p>
		{/if}

		<div class="decide">
			{#if version && !version.stale}
				<div>
					<button class="btn primary" aria-describedby={`${id}-accept`} disabled={busy} onclick={() => resolve(true)}>Accept</button>
					<small id={`${id}-accept`}>Writes this change in {names}.</small>
				</div>
			{/if}
			<div>
				<button class="btn" aria-describedby={`${id}-reject`} disabled={busy} onclick={() => resolve(false)}>Reject</button>
				<small id={`${id}-reject`}>{proposal.session ? 'Everything stays as it is.' : 'It is not a problem. Everything stays as it is, and it does not come back while the text is the same.'}</small>
			</div>
			{#if !proposal.rule}
				<div>
					<button class="btn" aria-describedby={`${id}-later`} disabled={busy} onclick={() => act(() => review.leave(proposal.id))}>Decide later</button>
					<small id={`${id}-later`}>Everything stays as it is for now. It goes to Questions, with answers to choose from.</small>
				</div>
			{/if}
		</div>
		{#if error}<p class="error-text" role="alert">Could not apply. {error}</p>{/if}
	</section>

	<ProposalTalk {proposal} showing={version?.answer} show={(answer) => show(versions.findIndex((v) => v.answer === answer))} />
</article>

<style>
	article { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; padding: 14px 18px; border-radius: 12px; min-width: 0; }
	.text { min-width: 0; overflow-wrap: anywhere; }
	.kind { font-size: 13px; font-weight: 600; }
	.by { margin-left: 5px; font-size: 13px; color: var(--text-dim); }
	h2 { margin: 2px 0 4px; font-size: 17px; }
	p { margin: 0; font-size: 14px; }
	.code { font-family: var(--mono, monospace); font-size: 13px; }
	.warn { color: var(--warn); }
	ul { margin: 0; padding-left: 18px; font-size: 14px; }
	.change { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; min-width: 0; }
	.versions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 16px; }
	.versions p { min-width: 0; overflow-wrap: anywhere; }
	.versions span { display: flex; align-items: center; gap: 4px; margin-left: auto; font-size: 13px; color: var(--text-dim); white-space: nowrap; }
	.build { display: flex; align-items: center; gap: 8px; color: var(--text-dim); }
	.build :global(svg) { flex: none; color: var(--accent-text); }
	.decide { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px 18px; }
	.decide > div { display: grid; align-content: start; gap: 5px; }
	.decide .btn { justify-self: start; min-width: 110px; justify-content: center; }
	small { font-size: 13px; line-height: 18px; color: var(--text-dim); overflow-wrap: anywhere; }
</style>
