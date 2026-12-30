<script lang="ts">
	import { SendHorizontal, Sparkles } from '@lucide/svelte';
	import { renderAnswer } from '#lib/markdown.ts';
	import { ANOTHER_WAY, SKEPTIC, TECHNICAL } from '#lib/reviewers.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import type { Proposal } from '#lib/types.ts';
	import Options from '#lib/components/chat/Options.svelte';

	/** showing: the answer whose change is the one seen below. */
	let { proposal, showing, show }: {
		proposal: Proposal; showing?: string; show: (answer: string) => void;
	} = $props();
	const id = $props.id();

	/** Three questions that help decide. The fourth is written by the person. */
	const READY = {
		conflict: ['Which of the two do I keep?', 'What changes for whoever uses it?', `${ANOTHER_WAY} to solve it`],
		code: ['Which of the two should change?', 'What does the code do exactly?', 'What changes for whoever uses it?'],
		change: ['What happens if I do not change it?', 'What else does it affect?', `${ANOTHER_WAY} to do it`],
		friction: ['Is it really that annoying for whoever uses it?', 'What do I lose if I change it?', `${ANOTHER_WAY} to improve it`],
		rule: ['What mistake does it prevent?', 'When would it get in the way?', 'Does not another document already say it?']
	};
	const talk = $derived(proposal.talk ?? []);
	const asking = $derived(review.asking[proposal.id]);
	const waiting = $derived(!!asking && !asking.error);
	/** These two do not talk about what annoys whoever uses it. */
	const outside = $derived(proposal.kind === 'friction' && [TECHNICAL.id, SKEPTIC.id].includes(proposal.by?.id ?? ''));
	const ready = $derived((outside ? ['What happens if I leave it as it is?', ...READY.friction.slice(1)] : READY[proposal.kind]).filter((q) => !talk.some((t) => t.question === q)));
	/** The change that accompanies the answer is shown separately, at the end. */
	const partial = $derived(asking?.text.split('```')[0].trim() ?? '');

	/** Only the last question is still waiting for an answer. */
	const options = $derived(asking ? [] : (talk.at(-1)?.options ?? []));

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

	let chat = $state<HTMLElement>();
	let atEnd = true;
	const nearEnd = (el: HTMLElement) => el.scrollHeight - el.scrollTop - el.clientHeight < 40;
	$effect(() => {
		// What is new only pulls down if the person was not reading further up.
		void [talk.length, asking?.text, asking?.error];
		if (chat && atEnd) chat.scrollTop = chat.scrollHeight;
	});

	async function ask(question: string, typed = false) {
		if (waiting || !question.trim()) return;
		atEnd = true;
		if (typed) own = '';
		// If the question could not be asked, the typed text goes back into the box.
		if (!(await review.ask(proposal.id, question)) && typed) own ||= question;
	}
</script>

<section aria-labelledby={`${id}-title`}>
	<div>
		<h3 id={`${id}-title`}><Sparkles size={16} color="var(--accent-text)" aria-hidden="true" /> Talk it over with the AI</h3>
		<p class="help">Ask before deciding, or say what to change: the new version appears below with everything you have asked for, to accept or reject it.</p>
	</div>
	{#if talk.length || asking}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex: without it, the keyboard cannot scroll it. -->
		<ol aria-live="polite" aria-label="Conversation" tabindex="0" bind:this={chat} onscroll={(e) => (atEnd = nearEnd(e.currentTarget))}>
			{#each talk as t (t.id)}
				<li>
					<p class="question">{t.question}</p>
					{#if t.answer}<div class="answer">{@html renderAnswer(t.answer)}</div>{/if}
					{#if t.failed}<p class="note">It also proposed a change, but it does not fit what the documents say. Ask for it another way.</p>{/if}
					{#if t.edits.length || t.rule}
						<p class="note">{#if showing === t.id}Its change is the one below.{:else}It brought another change. <button class="link" onclick={() => show(t.id)}>See it below</button>{/if}</p>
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
						<p class="note wait flowing"><span class="dot"></span> {partial ? 'Writing' : 'Thinking'}… {seconds} s <button class="link" onclick={() => review.stopAsking(proposal.id)}>Stop</button></p>
					{/if}
				</li>
			{/if}
		</ol>
	{/if}
	{#if options.length}<Options {options} choose={ask} />{/if}
	<div class="ask">
		<form onsubmit={(e) => { e.preventDefault(); void ask(own, true); }}>
			<input class="input" bind:value={own} aria-label="How you want it, or your question" placeholder={options.length ? 'Or write your own answer' : 'For example: say it in fewer words'} autocomplete="off" />
			<button class="btn icon" aria-label="Send to the AI" title="Send to the AI" disabled={waiting || !own.trim()}><SendHorizontal size={16} /></button>
		</form>
		{#each ready as q (q)}<button class="chip" disabled={waiting} onclick={() => ask(q)}>{q}</button>{/each}
	</div>
</section>

<style>
section { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0; padding-top: 12px; border-top: 1px solid var(--border); }
ol {
	display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 14px; margin: 0; padding: 12px; list-style: none;
	max-height: min(46vh, 420px); overflow-y: auto; overscroll-behavior: contain; border: 1px solid var(--border); border-radius: 8px;
}
li { display: grid; gap: 8px; min-width: 0; justify-items: start; }
p { margin: 0; }
h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 2px; font-size: 15px; }
.help { font-size: 13px; color: var(--text-dim); }
.question { justify-self: end; max-width: 86%; padding: 6px 12px; font-size: 14px; overflow-wrap: anywhere; background: var(--accent-soft); border-radius: 10px; }
.answer { max-width: 76ch; min-width: 0; font-size: 14px; overflow-wrap: anywhere; }
.answer > :global(:first-child) { margin-top: 0; }
.answer > :global(:last-child) { margin-bottom: 0; }
.answer :global(:is(p, ul, ol)) { margin: 6px 0; }
.answer :global(:is(ul, ol)) { padding-left: 20px; }
.note { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 13px; color: var(--text-dim); font-variant-numeric: tabular-nums; }
.wait { padding: 8px 12px; border: 1px solid var(--accent); border-radius: 10px; }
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
form { display: flex; flex: 1 1 100%; gap: 6px; min-width: 0; }
form .input { flex: 1; min-width: 0; }
</style>