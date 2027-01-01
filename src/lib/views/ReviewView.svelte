<script lang="ts">
	import '#lib/components/pages/pages.css';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { ChevronRight, MessageSquare, PanelsTopLeft, PenTool, RefreshCw } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import { chat } from '#lib/components/chat/chat.svelte.ts';
	import { labelOf, targets, changeOf } from '#lib/components/pages/proposals.ts';
	import ReviewerDialog from '#lib/components/pages/ReviewerDialog.svelte';
	import { errorMessage, parentOf } from '#lib/components/pages/util.ts';
	import { pageOf, proposalPage } from '#lib/doc.ts';
	import { personalityOf, STANDARD } from '#lib/personalities.ts';
	import { shrink } from '#lib/state/motion.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import type { Proposal } from '#lib/types.ts';

	let dialog = $state<ReviewerDialog>();
	let error = $state<string | null>(null);

	const ORDER = { conflict: 0, code: 1, change: 2, friction: 3, rule: 4 };
	/** What waits, by the thread where it is decided: the ones with a conflict first, then the most recent. */
	const threads = $derived.by(() => {
		const place = new Map(chat.sessions.map((s, i) => [s.id, i]));
		return [...Map.groupBy(review.waiting, (p) => p.session)].map(([id, list]) => {
			const session = chat.sessions.find((s) => s.id === id);
			return {
				id, list: list.toSorted((a, b) => ORDER[a.kind] - ORDER[b.kind]), title: session?.title ?? 'Chat',
				by: session ? (session.by ?? personalityOf(session.personality) ?? STANDARD).name : '', bad: list.some((p) => p.kind === 'conflict'), at: place.get(id ?? '') ?? Infinity
			};
		}).sort((a, b) => Number(b.bad) - Number(a.bad) || a.at - b.at);
	});
	/** Each design once, with how many proposals it has. */
	const designs = $derived([...Map.groupBy(review.drawn, (d) => d.path)]);
	const thinking = $derived(review.state?.status === 'thinking');

	const placeOf = (p: Proposal) => {
		const change = changeOf(p);
		return [...new Set(change ? targets(change) : p.quotes.map((q) => q.path))].map((path) => project.titleOf(path)).join(', ');
	};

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
			<p>Everything that waits for your decision. Each one opens in its thread of the chat, where you decide it or talk it over.</p>
		</div>
		<button class="btn" disabled={thinking} aria-haspopup="dialog" title={thinking ? 'The AI is already reviewing something' : 'The AI looks at all the documents. What it finds arrives as a thread'} onclick={() => dialog?.open()}><RefreshCw size={16} /> Review the whole project</button>
	</div>
	{#if error ?? review.error}<div class="pg-notice danger" role="alert"><p>{error ?? review.error}</p></div>{/if}

	{#if threads.length || designs.length || review.blocks.length}
		<ul class="pg-list">
			{#each threads as t (t.id)}
				{const open = $derived(chat.visible && !chat.listing && chat.current?.id === t.id)}
				<li class={['panel', { open }]} aria-label={t.title} out:shrink|global={() => true}>
					<div class="head"><MessageSquare size={16} aria-hidden="true" /> <h2>{t.title}</h2> <small>{t.by}</small> <span class="state">{t.list.length} waiting</span></div>
					<ul>
						{#each t.list as p (p.id)}
							{const label = $derived(labelOf(p))}
							{const place = $derived(placeOf(p))}
							<li><button title="Open it in the chat" onclick={() => chat.reveal(p)}>
								<span class="kind" style:color={label.color}>{label.label}</span>
								<span class="what"><b>{p.title}</b>{#if place}<small>{place}</small>{/if}</span>
								<ChevronRight size={16} aria-hidden="true" />
							</button></li>
						{/each}
					</ul>
				</li>
			{/each}
			{#if designs.length}
				<li class="panel" aria-label="Designs">
					<div class="head"><PenTool size={16} aria-hidden="true" /> <h2>Designs</h2> <small>Accepted in their editor</small> <span class="state">{review.drawn.length} waiting</span></div>
					<ul>
						{#each designs as [path, list] (path)}
							<li><a href={pageOf(path)} data-beside>
								<span class="kind">{list.length === 1 ? 'Proposal' : `${list.length} proposals`}</span>
								<span class="what"><b>{project.folder(parentOf(path))?.title ?? path}</b><small>{path.split('/').at(-1)}</small></span>
								<ChevronRight size={16} aria-hidden="true" />
							</a></li>
						{/each}
					</ul>
				</li>
			{/if}
			{#if review.blocks.length}
				<li class="panel" aria-label="Shared-Blocks">
					<div class="head"><PanelsTopLeft size={16} aria-hidden="true" /> <h2>Shared-Blocks</h2> <small>Compared without the AI</small> <span class="state">{review.blocks.length} waiting</span></div>
					<ul>
						{#each review.blocks as [name, list] (name)}
							{const files = $derived([...new Set([list[0].path, list[0].shared!.like, ...list.map((d) => d.path)])].map((p) => p.split('/').at(-1)))}
							<li><a href={proposalPage(list[0].path, list[0].id)} data-beside>
								<span class="kind warn">Blocks differ</span>
								<span class="what"><b>The {name} block in {files[0]} and the one in {files.slice(1, 3).join(', ')}{files.length > 3 ? ` and ${files.length - 3} more` : ''}</b><small>A change is proposed in {list.length === 1 ? 'one design' : 'each design'}</small></span>
								<ChevronRight size={16} aria-hidden="true" />
							</a></li>
						{/each}
					</ul>
				</li>
			{/if}
		</ul>
	{:else if !review.loaded && !review.error}<Skeleton shape="rows" count={4} />
	{:else}
		<div class={['panel pg-empty', { flowing: thinking }]}>
			<h2>{thinking ? 'The AI is reviewing' : 'Nothing waits for you'}</h2>
			<p>Every time you change something, the AI looks for what else would need changing and what conflicts. What it finds appears here and in the chat.</p>
		</div>
	{/if}
</div>
<ReviewerDialog bind:this={dialog} choose={all} />

<style>
	.page > :global(*) { margin-inline: auto; }
	.panel { overflow: hidden; }
	.open { border-color: var(--accent); }
	.head { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 12px 16px; }
	.head > :global(svg) { flex: none; color: var(--text-dim); }
	h2 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 16px; font-weight: 600; }
	small { font-size: 13px; white-space: nowrap; color: var(--text-dim); }
	.state { margin-left: auto; padding: 2px 9px; font-size: 12px; white-space: nowrap; color: var(--accent-text); border: 1px solid var(--accent-strong); border-radius: 999px; }
	.panel ul { margin: 0; padding: 0; list-style: none; }
	.panel li { border-top: 1px solid var(--border); }
	li button, li a { display: flex; align-items: center; gap: 14px; width: 100%; padding: 11px 16px; font: inherit; text-align: left; text-decoration: none; color: var(--text); background: none; border: 0; cursor: pointer; }
	li button:hover, li a:hover { background: var(--bg-hover); }
	li button:focus-visible, li a:focus-visible { outline-offset: -2px; }
	li button > :global(svg), li a > :global(svg) { flex: none; color: var(--text-dim); }
	.kind { flex: 0 0 128px; font-size: 13px; color: var(--text-dim); }
	.kind.warn { color: var(--warn); }
	.what { display: grid; flex: 1; min-width: 0; gap: 1px; }
	.what b { font-weight: 500; overflow-wrap: anywhere; }
	.what small { overflow: hidden; text-overflow: ellipsis; }
	@container panel (max-width: 520px) {
		.head { flex-wrap: wrap; row-gap: 6px; }
		.head small { display: none; }
		li button, li a { flex-wrap: wrap; gap: 2px 10px; }
		.kind { flex-basis: 100%; }
	}
</style>
