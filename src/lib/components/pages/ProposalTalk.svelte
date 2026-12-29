<script lang="ts">
	import { SendHorizontal, Sparkles } from '@lucide/svelte';
	import { renderAnswer } from '#lib/markdown.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import type { Proposal } from '#lib/types.ts';
	import Diff from './Diff.svelte';

	let { proposal, compact, busy, accept }: {
		proposal: Proposal; compact: boolean; busy: boolean; accept: (answer: string) => void;
	} = $props();

	/** Three questions that help decide. The fourth is written by the person. */
	const READY = {
		conflict: ['Which of the two do I keep?', 'What changes for whoever uses it?', 'Give me another way to solve it'],
		change: ['What happens if I do not change it?', 'What else does it affect?', 'Give me another way to do it'],
		friction: ['Is it really that annoying for whoever uses it?', 'What do I lose if I change it?', 'Give me another way to improve it'],
		rule: ['What mistake does it prevent?', 'When would it get in the way?', 'Does not another document already say it?']
	};
	const talk = $derived(proposal.talk ?? []);
	const asking = $derived(review.asking[proposal.id]);
	const waiting = $derived(!!asking && !asking.error);
	const ready = $derived(READY[proposal.kind].filter((q) => !talk.some((t) => t.question === q)));
	/** The change that accompanies the answer is shown separately, at the end. */
	const partial = $derived(asking?.text.split('```')[0].trim() ?? '');

	let own = $state('');
	let seconds = $state(0);

	$effect(() => {
		if (!waiting) return;
		const since = asking.since;
		const tick = () => (seconds = Math.floor((Date.now() - since) / 1000));
		tick();
		const timer = setInterval(tick, 1000);
		return () => clearInterval(timer);
	});

	async function ask(question: string, typed = false) {
		if (waiting || !question.trim()) return;
		if (typed) own = '';
		// If the question could not be asked, the typed text goes back into the box.
		if (!(await review.ask(proposal.id, question)) && typed) own ||= question;
	}
</script>

<section class={{ compact }} aria-label="Ask the AI about this">
	{#if talk.length || asking}
		<ol aria-live="polite">
			{#each talk as t (t.id)}
				<li>
					<p class="question">{t.question}</p>
					{#if t.answer}<div class="answer">{@html renderAnswer(t.answer)}</div>{/if}
					{#if t.failed}<p class="note">It also proposed a change, but it does not fit what the documents say. Ask for it another way.</p>{/if}
					{#if t.edits.length}
						<div class="option">
							<Diff edits={t.edits} {compact} />
							{#if t.stale}<p class="note">The text has changed and no longer fits.</p>
							{:else}<button class="btn primary" disabled={busy} onclick={() => accept(t.id)}>Accept this change</button>{/if}
						</div>
					{/if}
				</li>
			{/each}
			{#if asking}
				<li>
					<p class="question">{asking.question}</p>
					{#if partial}<div class="answer">{@html renderAnswer(partial)}</div>{/if}
					{#if asking.error}
						<p class="error-text" role="alert">{asking.error}</p>
						<button class="btn" onclick={() => ask(asking.question)}>Ask again</button>
					{:else}
						<p class="note"><span class="dot"></span> {partial ? 'Writing' : 'Thinking'}… {seconds} s <button class="link" onclick={() => review.stopAsking(proposal.id)}>Stop</button></p>
					{/if}
				</li>
			{/if}
		</ol>
	{/if}
	<div class="ask">
		<Sparkles size={16} color="var(--accent-text)" aria-hidden="true" />
		{#each ready as q (q)}<button class="chip" disabled={waiting} onclick={() => ask(q)}>{q}</button>{/each}
		<form onsubmit={(e) => { e.preventDefault(); void ask(own, true); }}>
			<input class="input" bind:value={own} aria-label="Your question or how you want it" placeholder="Write your question" autocomplete="off" />
			<button class="btn icon" aria-label="Ask" disabled={waiting || !own.trim()}><SendHorizontal size={16} /></button>
		</form>
	</div>
</section>

<style>
section { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0; padding-top: 12px; border-top: 1px solid var(--border); }
ol { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; margin: 0; padding: 0; list-style: none; }
li { display: grid; gap: 8px; min-width: 0; justify-items: start; }
p { margin: 0; }
.question { justify-self: end; max-width: 86%; padding: 6px 12px; font-size: 14px; overflow-wrap: anywhere; background: var(--accent-soft); border-radius: 10px; }
.answer { max-width: 76ch; min-width: 0; font-size: 14px; overflow-wrap: anywhere; }
.answer > :global(:first-child) { margin-top: 0; }
.answer > :global(:last-child) { margin-bottom: 0; }
.answer :global(:is(p, ul, ol)) { margin: 6px 0; }
.answer :global(:is(ul, ol)) { padding-left: 20px; }
.option { display: grid; gap: 8px; justify-items: start; width: 100%; min-width: 0; }
.option > :global(.diff) { width: 100%; }
.note { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 13px; color: var(--text-dim); font-variant-numeric: tabular-nums; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); animation: pulse 1.2s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: 0.25; } }
.link { padding: 0; border: 0; background: none; color: var(--accent-text); text-decoration: underline; cursor: pointer; }
.ask { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.chip {
	min-height: 34px; padding: 4px 12px; font-size: 13px; color: var(--text); text-align: left;
	background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: 17px; cursor: pointer;
}
.chip:hover:not(:disabled) { background: var(--bg-hover); border-color: var(--accent); }
.chip:disabled { opacity: 0.5; cursor: default; }
form { display: flex; flex: 1 1 260px; gap: 6px; min-width: 0; }
form .input { flex: 1; min-width: 0; }
.compact form { flex-basis: 100%; }
</style>