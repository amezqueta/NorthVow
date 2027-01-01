<script lang="ts">
	import More from '#lib/components/More.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { Trash2 } from '@lucide/svelte';
	import { personalityOf, STANDARD } from '#lib/personalities.ts';
	import { chat } from './chat.svelte.ts';
	import Origin from './Origin.svelte';

	/** Thread about to be deleted. */
	let confirming = $state<string | null>(null);

	const SORTS = { recent: 'Recent', oldest: 'Oldest', waiting: 'Most waiting' };
	const KEY = 'projectbook:threads';
	/** How the person looks at them, remembered in this browser. */
	let only = $state(false);
	let sort = $state<keyof typeof SORTS>('recent');
	try {
		const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}');
		only = kept.only === true;
		if (kept.sort in SORTS) sort = kept.sort;
	} catch {
		// It is only a convenience.
	}
	function keep() {
		try {
			localStorage.setItem(KEY, JSON.stringify({ only, sort }));
		} catch {
			// It is only a convenience.
		}
	}
	/** What a review found is in Review until it is opened from there. */
	const threads = $derived(chat.sessions.filter((s) => !s.unopened));
	/** The most recent first, as they come. */
	const listed = $derived.by(() => {
		const list = only ? threads.filter((s) => chat.waitsIn(s.id)) : threads;
		return sort === 'oldest' ? list.toReversed() : sort === 'waiting' ? list.toSorted((a, b) => chat.waitsIn(b.id) - chat.waitsIn(a.id)) : list;
	});

	const STEP = 30;
	let limit = $state(STEP);
	$effect(() => {
		void [only, sort];
		limit = STEP;
	});

	const today = new Date().toDateString();
	const when = (at: string) => {
		const date = new Date(at);
		return date.toDateString() === today ? date.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' }) : date.toLocaleDateString('en', { day: 'numeric', month: 'short' });
	};
</script>

<div class="threads">
{#if threads.length}
	<div class="bar">
		<div class="show" role="group" aria-label="Which threads">
			<button aria-pressed={!only} onclick={() => { only = false; keep(); }}>All</button>
			<button aria-pressed={only} title="Only the ones with something to decide" onclick={() => { only = true; keep(); }}>Waiting</button>
		</div>
		<label>Sort <select bind:value={sort} onchange={keep}>{#each Object.entries(SORTS) as [id, name] (id)}<option value={id}>{name}</option>{/each}</select></label>
	</div>
{/if}
<ul aria-label="Threads">
	{#each listed.slice(0, limit) as s (s.id)}
		{const count = $derived(chat.waitsIn(s.id))}
		{const answering = $derived(chat.running?.sessionId === s.id)}
		<li class={{ waits: count }}>
			<button class="thread" aria-current={s.id === chat.current?.id ? 'true' : undefined} title={s.title} onclick={() => chat.open(s.id)}>
				<span class="title"><Origin session={s} size={15} done={chat.resolved(s)} /><b>{s.title}</b></span>
				<small>{(s.by ?? personalityOf(s.personality) ?? STANDARD).name} · {when(s.updatedAt)}</small>
			</button>
			{#if answering}<span class="state" role="status">Answering…</span>
			{:else if chat.queue.some((m) => m.tab.id === s.id)}<span class="state" title="Its message is sent when the AI is free">Queued</span>
			{:else if count}<span class="state">{count} waiting</span>
			{:else if chat.resolved(s)}<span class="state done">Resolved</span>{/if}
			<button class="btn icon ghost delete" aria-label={`Delete "${s.title}"`} title="Delete this thread" disabled={answering} onclick={() => (confirming = s.id)}><Trash2 size={15} /></button>
			{#if confirming === s.id}
				<div class="confirm" role="alertdialog" tabindex="-1" aria-label="Delete this thread" onkeydown={(e) => { if (e.key === 'Escape') confirming = null; }}>
					<p>The whole conversation will be deleted. This cannot be undone. Documents do not change{count ? ', and what it proposed still waits, in a thread of its own' : ''}.</p>
					<div>
						<button class="btn" {@attach (node) => node.focus()} onclick={() => (confirming = null)}>Cancel</button>
						<button class="btn danger" onclick={() => { confirming = null; void chat.remove(s.id); }}>Delete thread</button>
					</div>
				</div>
			{/if}
		</li>
	{:else}<li class="none">{#if chat.loading}<Skeleton shape="rows" count={5} label="Loading threads" />{:else}{threads.length ? 'Nothing waits for you in any thread.' : 'There are no threads yet.'}{/if}</li>{/each}
	{#if limit < listed.length}<li class="none"><More bind:limit step={STEP} /></li>{/if}
</ul>
</div>

<style>
	.threads { grid-area: messages; display: flex; flex-direction: column; min-height: 0; }
	.bar { flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; padding: 12px 20px 0; font-size: 13px; }
	.show { display: flex; gap: 6px; }
	.show button { padding: 4px 12px; font-size: 13px; color: var(--text-dim); background: none; border: 1px solid var(--border); border-radius: 999px; cursor: pointer; }
	.show button:hover { border-color: var(--border-strong); }
	.show button[aria-pressed='true'] { color: var(--accent-text); background: var(--accent-soft); border-color: var(--accent-strong); }
	label { display: flex; align-items: center; gap: 8px; color: var(--text-dim); }
	select { padding: 5px 8px; font: inherit; color: var(--text); background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm); }
	ul { flex: 1; display: grid; align-content: start; gap: 10px; min-height: 0; margin: 0; padding: 16px 20px; overflow-y: auto; list-style: none; }
	li { display: flex; flex-wrap: wrap; align-items: center; min-width: 0; padding-right: 8px; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); }
	li:hover { border-color: var(--border-strong); }
	li.waits { border-color: var(--accent); }
	.none { padding: 0; color: var(--text-dim); background: none; border: 0; }
	.thread { display: grid; flex: 1 1 0; gap: 2px; min-width: 0; padding: 12px 14px; text-align: left; background: none; border: 0; border-radius: var(--radius); cursor: pointer; }
	.thread:focus-visible { outline-offset: -2px; }
	b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; font-weight: 500; }
	.title { display: flex; align-items: center; gap: 8px; min-width: 0; }
	.state.done { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 40%, var(--border)); }
	small { font-size: 13px; color: var(--text-dim); }
	.state { padding: 2px 9px; font-size: 12px; white-space: nowrap; color: var(--accent-text); border: 1px solid var(--accent-strong); border-radius: 999px; }
	.delete { margin-left: 4px; color: var(--text-dim); }
	.delete:hover:not(:disabled) { color: var(--danger); }
	.confirm { flex: 1 0 100%; padding: 10px 6px 10px 14px; border-top: 1px solid var(--border); font-size: 13px; }
	.confirm p { margin: 0 0 10px; }
	.confirm div { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
	.confirm .btn { min-height: 32px; padding: 4px 10px; font-size: 13px; }
	.danger { color: var(--danger); border-color: var(--danger); }
</style>
