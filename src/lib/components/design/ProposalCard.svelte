<script lang="ts">
	import { MessageSquare, RotateCw, TriangleAlert } from '@lucide/svelte';
	import Options from '#lib/components/chat/Options.svelte';
	import { chat } from '#lib/components/chat/chat.svelte.ts';
	import type { DesignDraft, Look } from '#lib/design.ts';
	import { pageOf } from '#lib/doc.ts';
	import { appear, shrink } from '#lib/state/motion.svelte.ts';
	import { changedSections, changesOf, sectionAt } from './dom.ts';
	import Preview from './Preview.svelte';

	/** What the AI proposes for the design, with what it asks about it. busy: something is being asked or saved. */
	let { draft, look, now, path, wide, current, comparing, busy, answering, settled, onretry, onview, onaccept, oncompare, ondiscard, onanswer, onstop }: {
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
		/** Another one in its place. */
		onretry: () => void;
		onview: () => void;
		onaccept: () => void;
		oncompare: () => void;
		ondiscard: () => void;
		onanswer: (text: string) => void;
		onstop: () => void;
	} = $props();

	const changes = $derived(now ? changesOf(now, look) : []);
	/** What it changes: an element, one or more sections, or all of it. */
	const scope = $derived.by(() => {
		if (!draft.part) return (now && changedSections(now.html, look.html)?.join(', ')) || 'Whole design';
		const section = sectionAt(draft.html, draft.part.way);
		return section && !draft.part.name.startsWith('Section ') ? `${section} · ${draft.part.name}` : draft.part.name;
	});
</script>

{#snippet discuss()}
	<button class="talk" title="Opens a thread about this proposal, to ask about it, give another answer or change it" onclick={() => { if (!current) onview(); void chat.discussDesign(path, draft); }}><MessageSquare size={13} aria-hidden="true" /> Discuss in chat</button>
{/snippet}

<article class={{ current, flowing: answering }} in:appear out:shrink={settled} aria-label={`Proposal: ${draft.request}`} aria-current={current ? 'true' : undefined}>
	<div class="head"><span class={['src', { chat: draft.session, shared: draft.shared }]}>{draft.shared ? 'Review' : draft.session ? 'Chat' : 'Editor'}</span><span class="scope">{scope}</span></div>
	<button class="what" title={current ? 'Back to the design' : 'See it in the design'} aria-pressed={current} onclick={onview}>“{draft.request}” <span>Nothing is saved until you accept.</span></button>
	<div class="small"><Preview before={now} after={look} {wide} /></div>
	<div class="rest">
		{#if changes.length}<ul>{#each changes as c (c.tag)}<li><span class={['tag', c.tag.toLowerCase()]}>{c.tag}</span> <span>{c.text}</span></li>{/each}</ul>{/if}
		{#if draft.shared}<p>Both have the name {draft.shared.name}. Compared with <a href={pageOf(draft.shared.like)} title={draft.shared.like} data-beside>{draft.shared.like.split('/').at(-1)}</a>, without the AI.</p>{/if}
		{#if look.whole}<p class="warn"><TriangleAlert size={13} aria-hidden="true" /> <span>That part has changed since. Accepting it brings back the whole design it was made from.</span></p>{/if}

		{#if draft.note && !answering}
			<div class="note">
				<h3>A question about it</h3>
				<p class="question">{draft.note.question}</p>
				{#if draft.note.answers.length}<Options options={draft.note.answers} label="Answer the question about the proposal" disabled={busy} choose={onanswer} />{/if}
				<p>You can accept without answering: it stays in Questions.</p>
				{@render discuss()}
			</div>
		{/if}
		{#if answering}
			<div class="actions"><p role="status">Redoing it… It may take a couple of minutes.</p><button class="btn" onclick={onstop}>Stop</button></div>
		{:else}
			{#if current && !draft.note && !draft.shared}{@render discuss()}{/if}
			<div class="actions">
				<button class="btn primary" disabled={busy} onclick={onaccept}>Accept</button>
				{#if now}<button class="btn" aria-pressed={current && comparing} title="See how it is now" onclick={oncompare}>Compare</button>{/if}
				{#if !draft.shared}<button class="btn" disabled={busy} title="The AI makes another one in place of this one, which is lost" onclick={onretry}><RotateCw size={13} /> Retry</button>{/if}
				<button class="btn" disabled={busy} title={draft.shared ? 'This one stays as it is until one of the two changes' : undefined} onclick={ondiscard}>Discard</button>
			</div>
			{#if current && !draft.shared}<p>Retry replaces this proposal.</p>{/if}
		{/if}
	</div>
</article>

<style>
	article { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 11px; overflow-wrap: anywhere; background: var(--bg-raised); border: 1px solid var(--border); border-radius: var(--radius); }
	.rest { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
	.flowing { border-color: var(--accent); }
	.current { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
	.head { display: flex; align-items: center; gap: 7px; min-width: 0; }
	.src { flex: none; padding: 1px 7px; font: 11px/1.5 var(--mono); color: var(--text-dim); border: 1px solid var(--border); border-radius: 999px; }
	.src.chat { color: var(--accent-text); border-color: var(--border-strong); }
	.src.shared { color: var(--shared); border-color: var(--border-strong); }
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
	.btn { min-height: 32px; padding: 4px 11px; font-size: 13px; background: var(--bg-panel); border-color: var(--border); border-radius: var(--radius); }
	.btn.primary { background: var(--accent-strong); border-color: var(--accent-strong); }
	.btn[aria-pressed='true'] { background: var(--accent-soft); border-color: var(--accent-strong); }
	.talk { display: inline-flex; align-items: center; gap: 6px; justify-self: start; padding: 0; font-size: 12px; color: var(--accent-text); background: none; border: 0; cursor: pointer; }
	.talk:hover:not(:disabled) { text-decoration: underline; }
	.talk:disabled { opacity: 0.5; cursor: default; }
	.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
	.actions p { flex: 1; }
	/* Below the design there is little height: the miniature goes beside what it says. */
	@container panel (max-width: 939px) {
		article { flex: 0 0 380px; align-content: start; grid-template-columns: 136px minmax(0, 1fr); grid-template-rows: auto auto 1fr; gap: 8px 10px; }
		.head { grid-column: 1 / -1; }
		.small { grid-area: 2 / 1 / 4 / 2; }
		.what, .rest { grid-column: 2; align-content: start; align-self: start; }
	}
	@container panel (max-width: 700px) { article { flex-basis: 320px; grid-template-columns: 104px minmax(0, 1fr); } }
</style>
