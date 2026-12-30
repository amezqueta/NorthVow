<script lang="ts">
	import { ChevronLeft, ChevronRight, Plus, RotateCcw } from '@lucide/svelte';
	import { personalityOf, STANDARD } from '#lib/personalities.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import type { ChatSessionMeta } from '#lib/types.ts';
	import { chat } from './chat.svelte.ts';

	/** Narrow, it leaves only a mark per thread. go: does something with the threads and returns to the conversation. */
	let { open = $bindable(), go, create }: { open: boolean; go: (action: () => unknown) => void; create: () => void } = $props();

	let toggle: HTMLButtonElement;
	let confirming = $state(false);
	$effect(() => { if (!open) confirming = false; });

	const waiting = $derived(Map.groupBy(review.proposals.filter((p) => p.session), (p) => p.session!));
	const today = new Date().toDateString();
	const when = (at: string) => {
		const date = new Date(at);
		return date.toDateString() === today ? date.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' }) : date.toLocaleDateString('en', { day: 'numeric', month: 'short' });
	};
	const stateOf = (s: ChatSessionMeta) => {
		const n = waiting.get(s.id)?.length;
		return chat.running?.sessionId === s.id ? 'answering' : n ? `${n} waiting` : '';
	};
	const select = (s: ChatSessionMeta) => go(() => s.id !== chat.current?.id && chat.open(s.id));

	function onkeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape' || !open) return;
		if (confirming) confirming = false;
		else {
			open = false;
			toggle.focus();
		}
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<nav class={{ open }} aria-label="Threads" {onkeydown}>
	<div class="tools">
		<button class="btn icon" bind:this={toggle} aria-expanded={open} aria-label={open ? 'Collapse threads' : 'Expand threads'} title={open ? 'Collapse threads' : 'Expand threads'} onclick={() => (open = !open)}>
			{#if open}<ChevronRight size={16} />{:else}<ChevronLeft size={16} />{/if}
		</button>
		<button class="btn icon" aria-label="New thread" title="New thread" disabled={!chat.current} onclick={create}><Plus size={16} />{#if open}<span>New thread</span>{/if}</button>
	</div>
	<ul>
		{#each chat.sessions as s (s.id)}
			{const current = $derived(s.id === chat.current?.id)}
			{const doing = $derived(stateOf(s))}
			<li class={{ current, waits: !!doing }}>
				{#if open}
					<button class="thread" aria-current={current ? 'true' : undefined} title={s.title} onclick={() => select(s)}>
						<b>{s.title}</b>
						<small>{(personalityOf(s.personality) ?? STANDARD).name} · {when(s.updatedAt)}{#if doing}{' · '}<em>{doing}</em>{/if}</small>
					</button>
					{#if current}
						<button class="btn icon ghost" aria-label="Restart this thread" title="Restart this thread" disabled={!chat.current?.messages.length || chat.runningHere} onclick={() => (confirming = true)}><RotateCcw size={15} /></button>
					{/if}
				{:else}
					<button class="mark" aria-current={current ? 'true' : undefined} aria-label={`${s.title}${doing ? `, ${doing}` : ''}`} title={`${s.title}${doing ? ` — ${doing}` : ''}`} onclick={() => select(s)}></button>
				{/if}
			</li>
			{#if current && open && confirming}
				<li class="confirm">
					<div class="ask" role="alertdialog" tabindex="-1" aria-label="Restart this thread">
						<p>Its messages will be deleted. This cannot be undone. Documents do not change.</p>
						<div>
							<button class="btn" {@attach (node) => node.focus()} onclick={() => (confirming = false)}>Cancel</button>
							<button class="btn danger" onclick={() => { confirming = false; go(chat.reset); }}>Delete messages</button>
						</div>
					</div>
				</li>
			{/if}
		{/each}
	</ul>
</nav>

<style>
	nav { grid-area: threads; display: flex; flex-direction: column; gap: 14px; width: 56px; min-height: 0; padding: 12px 10px 0; background: var(--bg-panel); border-right: 1px solid var(--border); }
	nav.open { width: 260px; }
	.tools { display: grid; gap: 8px; justify-items: center; }
	.open .tools { display: flex; justify-content: space-between; }
	.tools .btn { background: var(--bg-panel); border-color: var(--border); border-radius: var(--radius); }
	.tools .btn:hover:not(:disabled) { background: var(--bg-hover); }
	.open .tools .btn:last-child { width: auto; padding: 0 12px; font-size: 14px; }
	ul { flex: 1; min-height: 0; margin: 0; padding: 0 0 12px; overflow-y: auto; list-style: none; scrollbar-width: none; }
	.open ul { display: grid; align-content: start; gap: 4px; scrollbar-width: thin; }
	/* The mark is thin; what can be clicked goes from one to the next. */
	.mark { display: block; width: 100%; padding: 4px 0; background: none; border: 0; cursor: pointer; }
	.mark::before { content: ''; display: block; height: 6px; background: var(--border); border-radius: 999px; }
	.mark:hover::before { background: var(--border-strong); }
	.waits .mark::before { background: var(--accent); }
	.current .mark::before { height: 22px; background: var(--bg); border: 1px solid var(--accent); border-radius: var(--radius); }
	.mark:focus-visible { outline-offset: -2px; }
	.open li { display: flex; align-items: center; min-width: 0; border: 1px solid transparent; border-radius: var(--radius); }
	.open li:not(.confirm):hover { background: var(--bg-hover); }
	.open li.current { background: var(--bg); border-color: var(--accent); }
	.thread { display: grid; flex: 1; min-width: 0; padding: 7px 10px; text-align: left; background: none; border: 0; border-radius: var(--radius); cursor: pointer; }
	b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 500; }
	small { font-size: 12px; color: var(--text-dim); }
	em { font-style: normal; color: var(--accent-text); }
	.open .confirm { display: block; padding: 10px; border-color: var(--border-strong); font-size: 13px; }
	.confirm p { margin: 0 0 10px; }
	.ask div { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
	.confirm .btn { padding: 4px 10px; font-size: 13px; }
	.danger { color: var(--danger); border-color: var(--danger); }
</style>
