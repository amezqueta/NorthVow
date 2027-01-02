<script lang="ts">
	import '../pages/pages.css';
	import { TriangleAlert } from '@lucide/svelte';
	import { shrink } from '#lib/state/motion.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import type { Proposal } from '#lib/types.ts';
	import { pointTo } from '#lib/doc.ts';
	import { linesLost, MANY_LINES } from '#lib/lost.ts';
	import { rowsOf } from '../pages/Diff.svelte';
	import Versions from './Versions.svelte';
	import { changeOf, hasToBeBuilt, labelOf } from '../pages/proposals.ts';
	import { errorMessage } from '../pages/util.ts';

	/** A proposal inside the answer that made it. */
	let { proposal, talk }: { proposal: Proposal; talk?: (id: string) => void } = $props();
	const finding = $derived(!!proposal.by);
	/** Already written. It is taken back from here. */
	const done = $derived(review.accepted.some((p) => p.id === proposal.id));

	const version = $derived(changeOf(proposal));
	const files = $derived([...Map.groupBy(version?.edits ?? [], (e) => e.path)]);
	const count = $derived(version?.edits.length ?? 0);
	/** Many lines that go away are said here: the summary only shows what is new. */
	const lost = $derived((version?.edits ?? []).reduce((n, e) => n + linesLost(e.before ?? '', e.after), 0));
	/** What the document will say, without the marks of the format. */
	const plain = (line: string) => project.show(line).replace(/^\s*(?:#{1,6}|[-*•]|\d+[.)])\s+/, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '');
	const summary = (edit: Proposal['edits'][number]) => {
		const lines = rowsOf(edit).filter((r) => r.kind !== 'same');
		const added = lines.filter((r) => r.kind === 'add');
		const shown = added.length ? added : lines;
		return { text: shown.length ? plain(shown[0].parts.map((p) => p.text).join('')) : proposal.title, removed: !added.length && shown.length > 0, more: shown.length - 1 };
	};

	const nameOf = (path: string) => path.split('/').at(-1);
	const several = (list: string[]) => `${list.slice(0, 4).join(', ')}${list.length > 4 ? ` and ${list.length - 4} more` : ''}`;
	/** Renaming reaches more than what is seen here: it is asked again before doing it. */
	let asking = $state<HTMLDialogElement>();

	let busy = $state(false);
	let error = $state<string | null>(null);
	let versions = $state<Versions>();
	/** The person left everything as it was: nothing would be written. */
	const nothing = $derived(!!version?.edits.every((e) => e.before === e.after));
	const resolve = (accept: boolean) => act(async () => {
		// What is being written in a block is part of what is accepted.
		if (accept) await versions?.save();
		else versions?.cancel();
		await review.resolve(review.proposals.find((p) => p.id === proposal.id) ?? proposal, accept);
	});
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

{#snippet reach()}
	<div class="caution">
		<TriangleAlert size={16} aria-hidden="true" />
		<div>
			<p>{proposal.reach?.links.length ? `The links to it are fixed in ${several(proposal.reach.links)}.` : 'No document has links to fix.'}</p>
			{#if proposal.reach?.named.length}<p><b>Still with the old name, to fix by hand:</b> {several(proposal.reach.named)}.</p>{/if}
			<p>Projectbook never touches the code: if it uses this file, it stops finding it.</p>
		</div>
	</div>
{/snippet}

<section class={['proposal', { finding, done }]} data-point={proposal.id} out:shrink|global={() => ![...review.proposals, ...review.accepted].some((p) => p.id === proposal.id)} aria-label={`${done ? 'Accepted' : 'Proposed'} change: ${proposal.title}`}>
	{#if finding}{const kind = $derived(labelOf(proposal))}<p class="kind" style:color={done ? 'var(--text-dim)' : kind.color}>{kind.label}</p>{/if}
	{#snippet undo()}<span class="pill">Resolved</span><span class="pill">Accepted</span><button class="btn undo" disabled={busy} title="The document says again what it said, and this waits to be decided" onclick={() => act(() => review.undo(proposal.id))}>Undo</button>{/snippet}
	{#if proposal.rule}
		<div class="head"><code>rules</code> <span>{proposal.replaces ? `Replaces the rule "${proposal.replaces}"` : 'New rule'}</span>{#if done}{@render undo()}{/if}</div>
		<p class="line">{proposal.title}</p>
	{:else if proposal.rename}
		<div class="head">{#if done}<a href={pointTo(proposal.rename.to, '')} data-beside><code>{proposal.rename.to}</code></a>{@render undo()}{:else}<code>{proposal.rename.from}</code> <span>Rename file</span>{/if}</div>
		<p class="line"><span class="muted">{done ? 'Before:' : 'New name:'}</span> <code>{nameOf(done ? proposal.rename.from : proposal.rename.to)}</code></p>
		{#if proposal.why && !done}<p class="muted">{proposal.why}</p>{/if}
		{#if !done && !proposal.stale}{@render reach()}{/if}
	{:else}
		{#each files as [path, edits], n (path)}
			<div class="head">{#if done}<a href={pointTo(path, '')} data-beside><code>{path}</code></a>{:else}<code>{path}</code>{/if}{#if !n && count > 1}<span>{count} changes, decided together</span>{/if}{#if done && !n}{@render undo()}{/if}</div>
			{#each edits as edit, i (i)}
				{const s = $derived(summary(edit))}
				<p class="line">{#if s.removed}<span class="muted">Removes:</span> {/if}{s.text}{#if s.more > 0}{' '}<span class="muted">and {s.more} more {s.more === 1 ? 'line' : 'lines'}</span>{/if}</p>
			{/each}
		{:else}<p class="muted">There is no change to accept yet. Talk it over and say what you want.</p>{/each}
	{/if}
	{#if lost >= MANY_LINES && !done}<p class="warn">Removes {lost} lines from what is written now. Look at the change before accepting.</p>{/if}
	{#if version}
		<details open={!done}>
			<summary>See the change</summary>
			{#if proposal.why && !finding}<p class="muted">{proposal.why}</p>{/if}
			<Versions bind:this={versions} {proposal} edits={version.edits} locked={done || version.stale || busy} />
		</details>
	{/if}
	{#if done}{#if hasToBeBuilt(proposal)}<p class="muted">It still has to be built.</p>{/if}
	{:else if nothing}<p class="muted">You left everything as it was, so there is nothing to accept.</p>
	{:else if proposal.rename && proposal.stale}<p class="warn" role="status">The file is no longer there or the new name is taken, so it cannot be renamed.</p>
	{:else if version?.stale}<p class="warn" role="status">The text has changed and this change no longer fits. Ask for another one.</p>
	{:else if proposal.stale === 'quote'}<p class="warn" role="status">The phrase quoted has changed: it may already be resolved.</p>
	{:else if proposal.stale === 'unread'}<p class="warn" role="status">The AI no longer reads that code: this may be out of date.</p>
	{:else if version && hasToBeBuilt(proposal)}<p class="muted">This only changes the document. What it says still has to be built.</p>{/if}
	{#if proposal.kind === 'code' && !done}<p class="muted">If the code is what is wrong, the AI that builds has to fix it. Projectbook never touches the code.</p>{/if}
	{#if proposal.later && !done}<p class="muted">You left it for later: it also waits in <a href="/questions">Questions</a>.</p>{/if}
	{#if !done}<div class="decide">
		{#if proposal.rename}{#if !proposal.stale}<button class="btn accept" disabled={busy} aria-haspopup="dialog" onclick={() => asking?.showModal()}>Accept</button>{/if}
		{:else if version && !version.stale && !nothing}<button class="btn accept" disabled={busy} onclick={() => resolve(true)}>Accept</button>{/if}
		<button class="btn" disabled={busy} title={finding ? 'It is not a problem. It does not come back while the text is the same' : undefined} onclick={() => resolve(false)}>Reject</button>
		{#if finding}
			{#if !proposal.later}<button class="btn" disabled={busy} title="Everything stays as it is for now. It also waits in Questions, with answers to choose from" onclick={() => act(() => review.leave(proposal.id))}>Decide later</button>{/if}
			{#if talk}<button class="btn" onclick={() => talk(proposal.id)}>Talk it over</button>{/if}
		{/if}
	</div>{/if}
	{#if error}<p class="error-text" role="alert">{done ? 'It was not undone.' : 'Could not apply.'} {error}</p>{/if}
</section>
{#if proposal.rename && !done}
	<dialog bind:this={asking} class="panel pg-dialog ask" aria-labelledby={`rename-${proposal.id}`}>
		<h2 id={`rename-${proposal.id}`}>Rename this file?</h2>
		<p class="names"><code>{proposal.rename.from}</code> will be called <code>{nameOf(proposal.rename.to)}</code></p>
		{@render reach()}
		<div class="pg-actions end">
			<!-- svelte-ignore a11y_autofocus -->
			<button class="btn" autofocus onclick={() => asking?.close()}>Cancel</button>
			<button class="btn accept" onclick={() => { asking?.close(); void resolve(true); }}>Rename file</button>
		</div>
	</dialog>
{/if}

<style>
	.proposal { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; min-width: 0; padding: 10px 12px; background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius); }
	.proposal.done { border-color: color-mix(in srgb, var(--ok) 40%, var(--border)); }
	.head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; }
	code { font: 13px/1.5 var(--mono); overflow-wrap: anywhere; }
	.head span { font-size: 12px; color: var(--text-dim); }
	.head .pill { padding: 1px 9px; color: var(--ok); border: 1px solid color-mix(in srgb, var(--ok) 40%, var(--border)); border-radius: 999px; }
	.undo { min-height: 28px; margin-left: auto; padding: 3px 10px; font-size: 13px; }
	p { margin: 0; font-size: 13px; overflow-wrap: anywhere; }
	.line { font-size: 14px; }
	.warn { color: var(--warn); }
	.caution { display: flex; gap: 9px; padding: 9px 11px; border: 1px solid color-mix(in srgb, var(--warn) 45%, var(--border)); border-radius: var(--radius-sm); }
	.caution > :global(svg) { flex: none; margin-top: 2px; color: var(--warn); }
	.caution div { display: grid; gap: 4px; min-width: 0; }
	.ask[open] { display: grid; gap: 16px; }
	.names { font-size: 14px; }
	.decide { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
	.kind { font-weight: 600; }
	.btn { min-height: 30px; padding: 3px 10px; font-size: 13px; background: var(--bg-panel); border-color: var(--border); border-radius: var(--radius); }
	.accept { background: var(--accent); border-color: var(--accent); color: var(--bg); }
	.accept:hover:not(:disabled) { background: var(--accent-text); }
	summary { width: fit-content; line-height: 30px; font-size: 13px; color: var(--text-dim); cursor: pointer; }
	summary:hover { color: var(--text); }
	details p { margin: 4px 0 8px; }
</style>
