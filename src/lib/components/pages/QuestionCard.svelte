<script lang="ts">
	import './pages.css';
	import { ChevronDown, MessageSquare } from '@lucide/svelte';
	import Diff from '#lib/components/pages/Diff.svelte';
	import Suggest from '#lib/components/pages/Suggest.svelte';
	import { api } from '#lib/api.ts';
	import { chat } from '#lib/components/chat/chat.svelte.ts';
	import { renderMarkdown } from '#lib/markdown.ts';
	import { resolveRefs } from '#lib/refs.ts';
	import { shrink } from '#lib/state/motion.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import type { Question } from '#lib/types.ts';
	import { errorMessage } from './util.ts';

	let { question, open, toggle, onsettled }: {
		question: Question;
		open: boolean;
		toggle: () => void;
		/** It was answered with that text or, without it, removed. */
		onsettled: (question: Question, answer?: string) => void;
	} = $props();

	const id = $props.id();

	/** Position of the chosen answer. -1: the person writes their own. */
	let chosen = $state(0);
	let own = $state('');
	let sending = $state(false);
	/** The AI could not word the person's own answer: it can be written as it is. */
	let wordFailed = $state(false);
	let error = $state<string | null>(null);

	const picked = $derived(question.answers[chosen]);
	const failed = $derived(question.answers.length ? undefined : project.unprepared[question.id]);
	/** Without the AI, it can still be answered by hand if it is known where it goes. */
	const answerable = $derived(!!question.target && (question.answers.length > 0 || !!failed));

	async function act(work: () => Promise<void>) {
		sending = true;
		error = null;
		try {
			await work();
		} catch (e) {
			error = errorMessage(e);
		} finally {
			sending = false;
		}
	}

	const write = (text: string) => act(async () => {
		await api.answerQuestion(question.id, text);
		onsettled(question, text);
	});

	/** The document is in English and in its own style: the person sees how their answer ends up before writing it. */
	const word = () => act(async () => {
		const typed = own.trim();
		try {
			const list = await api.wordAnswer(question.id, typed);
			project.setQuestions(list);
			chosen = list.find((q) => q.id === question.id)?.answers.findLastIndex((a) => a.label === typed) ?? -1;
		} catch (e) {
			wordFailed = true;
			throw e;
		}
		own = '';
	});

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (sending) return;
		if (picked) void write(picked.text);
		else if (own.trim()) void (wordFailed ? write(own) : word());
	}

	const remove = () => act(async () => {
		await api.removeQuestion(question.id);
		onsettled(question);
	});
	const setBlocks = () => act(async () => project.setQuestions(await api.changeQuestion(question.id, { blocks: !question.blocks })));
</script>

<li class={['panel', { open }]} data-point={question.title} out:shrink|global={() => !project.questions.some((q) => q.id === question.id)}>
	<h3>
		<button aria-expanded={open} aria-controls={`${id}-body`} onclick={toggle}>
			<span class="title">{question.title}</span>
			<ChevronDown size={18} aria-hidden="true" />
			{#if question.why}<span class="why">{question.why}</span>{/if}
		</button>
	</h3>

	{#if open}
		<div class="body" id={`${id}-body`}>
			{#if !question.answers.length}
				<p class={['muted', { flowing: !failed, wait: !failed }]} role="status">
					{#if failed}The AI could not prepare answers: {failed} <button class="link" onclick={() => project.prepareAgain(question.id)}>Try again</button>
					{:else}The AI is preparing answers to choose from…{/if}
				</p>
			{/if}
			{#if answerable}
				<form id={`${id}-form`} onsubmit={submit}>
					{#each question.answers as a, i (a.text)}
						<label class={{ chosen: chosen === i }}>
							<input type="radio" name={`${id}-answer`} value={i} bind:group={chosen} />
							<span>{a.label}</span>
							{#if i === 0}<small>Recommended</small>{/if}
						</label>
					{/each}
					<Suggest>
						<textarea class="input" rows="1" aria-label="Your own answer" placeholder={question.answers.length ? 'Or write your own answer' : 'Write your answer'}
							bind:value={own} onfocus={() => (chosen = -1)} oninput={() => (wordFailed = false)}></textarea>
					</Suggest>
				</form>
			{/if}
			{#if picked}
				<div>
					<p class="caption">What will be written</p>
					<Diff edits={[{ path: question.target, before: picked.replaces, after: picked.text }]} compact />
				</div>
			{/if}
			{#if error}<p class="error-text" role="alert">{error}</p>{/if}
			<div class="pg-actions">
				{#if answerable}
					<button class="btn primary" form={`${id}-form`} disabled={sending || !(picked || own.trim())}>
						{picked || wordFailed ? (sending ? 'Writing…' : picked ? 'Write this answer' : 'Write it as it is') : sending ? 'Preparing…' : 'See how it is written'}
					</button>
				{/if}
				<button class="btn" disabled={!!chat.running} title={chat.running ? 'The AI is answering something else in the chat' : undefined} onclick={() => chat.discuss(question)}>
					<MessageSquare size={16} /> {question.talk ? 'Back to the chat' : 'Ask the AI'}
				</button>
				<span class="rest">
					<button class="btn ghost" disabled={sending} title={question.blocks ? 'The project can start without this answer' : 'The project should not start without this answer'} onclick={setBlocks}>{question.blocks ? 'It can wait' : 'Answer before starting'}</button>
					<button class="btn ghost" disabled={sending} title="Remove without answering" onclick={remove}>Remove</button>
				</span>
			</div>
			{#if question.body}
				<details>
					<summary>Where it comes from</summary>
					<div class="prose muted">{@html renderMarkdown(resolveRefs(question.body, project.variables))}</div>
				</details>
			{/if}
		</div>
	{/if}
</li>

<style>
	li { min-width: 0; overflow: hidden; }
	li.open { border-color: var(--border-strong); }
	h3 { margin: 0; font-size: 16px; font-weight: 600; }
	h3 button { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 14px; align-items: center; width: 100%; padding: 14px 18px; text-align: left; font: inherit; background: none; border: 0; cursor: pointer; overflow-wrap: anywhere; }
	h3 button:hover { background: var(--bg-hover); }
	.open h3 button:hover { background: none; }
	h3 button:focus-visible { outline-offset: -2px; border-radius: var(--radius); }
	h3 :global(svg) { color: var(--text-dim); }
	.open h3 :global(svg) { rotate: 180deg; }
	.why { font-size: 14px; font-weight: 400; color: var(--text-dim); }
	.body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 2px 18px 18px; }
	p { margin: 0; font-size: 14px; }
	.wait { padding: 12px 14px; border: 1px solid var(--accent); border-radius: var(--radius-sm); }
	form { display: grid; gap: 8px; }
	label { display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 8px 12px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); cursor: pointer; }
	label:hover { background: var(--bg-hover); }
	label span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
	label input { flex: none; margin: 0; accent-color: var(--accent); }
	label small { flex: none; font-size: 12px; color: var(--accent-text); }
	.chosen { background: var(--accent-soft); border-color: var(--accent); }
	textarea.input { field-sizing: content; min-height: 42px; max-height: 180px; }
	.caption { margin-bottom: 6px; font-size: 13px; color: var(--text-dim); }
	.rest { display: flex; flex-wrap: wrap; margin-left: auto; }
	.rest .btn { padding-inline: 10px; font-size: 14px; color: var(--text-dim); }
	details { font-size: 14px; }
	summary { width: fit-content; font-size: 13px; color: var(--text-dim); cursor: pointer; }
	details .prose { margin-top: 8px; }
	.link { padding: 0; border: 0; background: none; color: var(--accent-text); text-decoration: underline; cursor: pointer; }
	@container panel (max-width: 560px) { .rest { margin-left: 0; } }
</style>
