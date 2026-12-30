<script lang="ts">
	import { MessageSquare, TriangleAlert } from '@lucide/svelte';
	import Options from '#lib/components/chat/Options.svelte';
	import { chat } from '#lib/components/chat/chat.svelte.ts';
	import type { DesignDraft, Look } from '#lib/design.ts';
	import { appear, shrink } from '#lib/state/motion.svelte.ts';
	import { changesOf } from './dom.ts';
	import Preview from './Preview.svelte';

	/** What the AI proposes for the design, with what it asks about it. busy: something is being asked or saved. */
	let { draft, look, now, path, wide, current, comparing, busy, answering, settled, onview, onaccept, oncompare, ondiscard, onanswer, onstop }: {
		draft: DesignDraft;
		/** The design with it. */
		look: Look & { whole: boolean };
		now: Look | null;
		path: string;
		/** Pixels wide the design is seen at. */
		wide: number;
		/** It is the one in view. */
		current: boolean;
		comparing: boolean;
		busy: boolean;
		/** The AI is redoing it. */
		answering: boolean;
		/** The person has just decided it. */
		settled: () => boolean;
		onview: () => void;
		onaccept: () => void;
		oncompare: () => void;
		ondiscard: () => void;
		/** Resolves to whether the proposal was updated. */
		onanswer: (text: string) => Promise<boolean>;
		onstop: () => void;
	} = $props();

	let text = $state('');
	const changes = $derived(now ? changesOf(now, look) : []);

	async function send() {
		const own = text.trim();
		if (!own || busy) return;
		// What was written stays if it fails.
		if (await onanswer(own) && text.trim() === own) text = '';
	}
</script>

{#snippet line()}
	<form onsubmit={(e) => { e.preventDefault(); void send(); }}>
		<textarea
			class="input" rows="1" bind:value={text} aria-label={draft.note ? 'Your answer' : 'What to change in this proposal'}
			placeholder={draft.note ? 'Another answer, or a change…' : 'Change something in this one…'}
			onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void send(); } }}
		></textarea>
		<button class="btn" disabled={busy || !text.trim()}>Send</button>
	</form>
	<button class="talk" disabled={!!chat.running} title={chat.running ? 'The AI is answering in the chat' : 'Opens a thread about this proposal; the one you have open stays in the list'} onclick={() => chat.discussDesign(path, draft)}><MessageSquare size={13} aria-hidden="true" /> Discuss in chat</button>
{/snippet}

<article class={{ current, flowing: answering }} in:appear out:shrink={settled} aria-label={`Proposal: ${draft.request}`} aria-current={current ? 'true' : undefined}>
	<div class="head"><span class={['src', { chat: draft.session }]}>{draft.session ? 'Chat' : 'Editor'}</span><span class="scope">{draft.part?.name ?? 'Whole design'}</span></div>
	<button class="what" title={current ? 'Back to the design' : 'See it in the design'} aria-pressed={current} onclick={onview}>“{draft.request}” <span>Nothing is saved until you accept.</span></button>
	<Preview before={now} after={look} {wide} />
	{#if changes.length}<ul>{#each changes as c (c.tag)}<li><span class={['tag', c.tag.toLowerCase()]}>{c.tag}</span> <span>{c.text}</span></li>{/each}</ul>{/if}
	{#if look.whole}<p class="warn"><TriangleAlert size={13} aria-hidden="true" /> <span>That part has changed since. Accepting it brings back the whole design it was made from.</span></p>{/if}

	{#if draft.note && !answering}
		<div class="note">
			<h3>A question about it</h3>
			<p class="question">{draft.note.question}</p>
			{#if draft.note.answers.length}<Options options={draft.note.answers} disabled={busy} choose={(option) => void onanswer(option)} />{/if}
			<p>You can accept without answering: it stays in Questions.</p>
			{@render line()}
		</div>
	{/if}
	{#if answering}
		<div class="actions"><p role="status">Redoing it with your answer… It may take a couple of minutes.</p><button class="btn" onclick={onstop}>Stop</button></div>
	{:else}
		{#if current && !draft.note}{@render line()}{/if}
		<div class="actions">
			<button class="btn primary" disabled={busy} onclick={onaccept}>Accept</button>
			{#if now}<button class="btn" aria-pressed={current && comparing} title="See how it is now" onclick={oncompare}>Compare</button>{/if}
			<button class="btn" disabled={busy} onclick={ondiscard}>Discard</button>
		</div>
	{/if}
</article>

<style>
	article { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 11px; overflow-wrap: anywhere; background: var(--bg-raised); border: 1px solid var(--border); border-radius: var(--radius); }
	.flowing { border-color: var(--accent); }
	.current { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
	.head { display: flex; align-items: center; gap: 7px; min-width: 0; }
	.src { flex: none; padding: 1px 7px; font: 11px/1.5 var(--mono); color: var(--text-dim); border: 1px solid var(--border); border-radius: 999px; }
	.src.chat { color: var(--accent-text); border-color: var(--border-strong); }
	.scope { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--text-dim); }
	.what { padding: 0; font-size: 13px; line-height: 1.5; text-align: left; overflow-wrap: anywhere; color: var(--text); background: none; border: 0; cursor: pointer; }
	.what span { color: var(--text-dim); }
	.what:hover { text-decoration: underline; }
	p, h3 { margin: 0; }
	p { font-size: 12px; color: var(--text-dim); }
	ul { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
	li { display: flex; align-items: baseline; gap: 8px; color: var(--text-dim); }
	.tag { flex: none; min-width: 64px; padding: 1px 6px; font: 11px/1.4 var(--mono); text-align: center; border: 1px solid var(--border); border-radius: 999px; }
	.tag.added { color: var(--accent-text); background: var(--accent-soft); border-color: var(--border-strong); }
	.tag.look { background: var(--bg-raised); }
	.warn { display: flex; gap: 7px; }
	.warn :global(svg) { flex: none; margin-top: 3px; }
	.warn { color: var(--warn); }
	.note { display: grid; gap: 8px; padding-top: 9px; border-top: 1px solid var(--border); }
	h3 { font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent-text); }
	.question { font-size: 13px; color: var(--text); }
	.note :global(.option) { min-height: 32px; font-size: 13px; }
	form { display: flex; align-items: flex-end; gap: 7px; }
	textarea { flex: 1; min-width: 0; min-height: 32px; padding: 5px 9px; font-size: 13px; resize: none; field-sizing: content; max-height: 120px; }
	.btn { min-height: 32px; padding: 4px 11px; font-size: 13px; background: var(--bg-panel); border-color: var(--border); border-radius: var(--radius); }
	.btn.primary { background: var(--accent-strong); border-color: var(--accent-strong); }
	.btn[aria-pressed='true'] { background: var(--accent-soft); border-color: var(--accent-strong); }
	.talk { display: inline-flex; align-items: center; gap: 6px; justify-self: start; padding: 0; font-size: 12px; color: var(--accent-text); background: none; border: 0; cursor: pointer; }
	.talk:hover:not(:disabled) { text-decoration: underline; }
	.talk:disabled { opacity: 0.5; cursor: default; }
	.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
	.actions p { flex: 1; }
</style>
