<script lang="ts">
	import { RotateCcw } from '@lucide/svelte';
	import { personalityOf, STANDARD } from '#lib/personalities.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import { chat } from './chat.svelte.ts';

	/** Thread whose messages are about to be deleted. */
	let confirming = $state<string | null>(null);

	const waiting = $derived(Map.groupBy([...review.proposals, ...review.designs].filter((p) => p.session), (p) => p.session!));
	const today = new Date().toDateString();
	const when = (at: string) => {
		const date = new Date(at);
		return date.toDateString() === today ? date.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' }) : date.toLocaleDateString('en', { day: 'numeric', month: 'short' });
	};
</script>

<ul aria-label="Threads">
	{#each chat.sessions as s (s.id)}
		{const count = $derived(waiting.get(s.id)?.length ?? 0)}
		{const answering = $derived(chat.running?.sessionId === s.id)}
		<li class={{ waits: count }}>
			<button class="thread" aria-current={s.id === chat.current?.id ? 'true' : undefined} title={s.title} onclick={() => chat.open(s.id)}>
				<b>{s.title}</b>
				<small>{(personalityOf(s.personality) ?? STANDARD).name} · {when(s.updatedAt)}</small>
			</button>
			{#if answering}<span class="state" role="status">Answering…</span>
			{:else if count}<span class="state">{count} waiting</span>{/if}
			<button class="btn icon ghost" aria-label={`Restart "${s.title}"`} title="Restart this thread" disabled={answering} onclick={() => (confirming = s.id)}><RotateCcw size={15} /></button>
			{#if confirming === s.id}
				<div class="confirm" role="alertdialog" tabindex="-1" aria-label="Restart this thread" onkeydown={(e) => { if (e.key === 'Escape') confirming = null; }}>
					<p>Its messages will be deleted. This cannot be undone. Documents do not change.</p>
					<div>
						<button class="btn" {@attach (node) => node.focus()} onclick={() => (confirming = null)}>Cancel</button>
						<button class="btn danger" onclick={() => { confirming = null; void chat.reset(s.id); }}>Delete messages</button>
					</div>
				</div>
			{/if}
		</li>
	{:else}<li class="none">{chat.loading ? 'Loading threads…' : 'There are no threads yet.'}</li>{/each}
</ul>

<style>
	ul { grid-area: messages; display: grid; align-content: start; gap: 10px; min-height: 0; margin: 0; padding: 16px 20px; overflow-y: auto; list-style: none; }
	li { display: flex; flex-wrap: wrap; align-items: center; min-width: 0; padding-right: 8px; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); }
	li:hover { border-color: var(--border-strong); }
	li.waits { border-color: var(--accent); }
	.none { padding: 0; color: var(--text-dim); background: none; border: 0; }
	.thread { display: grid; flex: 1 1 0; gap: 2px; min-width: 0; padding: 12px 14px; text-align: left; background: none; border: 0; border-radius: var(--radius); cursor: pointer; }
	.thread:focus-visible { outline-offset: -2px; }
	b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; font-weight: 500; }
	small { font-size: 13px; color: var(--text-dim); }
	.state { padding: 2px 9px; font-size: 12px; white-space: nowrap; color: var(--accent-text); border: 1px solid var(--accent-strong); border-radius: 999px; }
	li > .btn { margin-left: 4px; }
	.confirm { flex: 1 0 100%; padding: 10px 6px 10px 14px; border-top: 1px solid var(--border); font-size: 13px; }
	.confirm p { margin: 0 0 10px; }
	.confirm div { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
	.confirm .btn { min-height: 32px; padding: 4px 10px; font-size: 13px; }
	.danger { color: var(--danger); border-color: var(--danger); }
</style>
