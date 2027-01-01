<script lang="ts">
	import '#lib/components/pages/pages.css';
	import { X } from '@lucide/svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { api } from '#lib/api.ts';
	import { chat, interview } from '#lib/components/chat/chat.svelte.ts';
	import QuestionCard from '#lib/components/pages/QuestionCard.svelte';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { pageOf, pointTo } from '#lib/doc.ts';
	import { getHere } from '#lib/state/panes.svelte.ts';
	import { appear } from '#lib/state/motion.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { redoing } from '#lib/state/redoing.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import type { Question } from '#lib/types.ts';

	const here = getHere();
	const groups = $derived([
		{ id: 'before', title: 'Before starting', help: 'Without these answers, the AI that builds would have to guess.', list: project.questions.filter((q) => q.blocks) },
		{ id: 'later', title: 'Can wait', help: 'The project can start without them.', list: project.questions.filter((q) => !q.blocks) }
	].filter((g) => g.list.length));

	/** The open question. undefined: the first one, so there is always something to answer; null: all closed. */
	let opened = $state<string | null | undefined>();
	const current = $derived.by(() => {
		if (opened === null) return null;
		const all = groups.flatMap((g) => g.list);
		return (all.find((q) => q.id === opened) ?? all[0])?.id;
	});
	// A link points to one question.
	$effect(() => {
		const quote = here.url.searchParams.get('quote');
		const pointed = quote && project.questions.find((q) => q.title === quote);
		if (pointed) opened = pointed.id;
	});

	let settled = $state<{ question: Question; answer?: string; error?: string } | null>(null);
	function onsettled(question: Question, answer?: string) {
		settled = { question, answer };
		opened = undefined;
		void project.refresh();
		// A finding left for later goes with its question.
		void review.load();
		if (answer) redoing.start(question, answer);
	}
	async function undo() {
		if (!settled) return;
		try {
			await api.undoQuestion(settled.question.id);
			redoing.drop(settled.question.id);
			opened = settled.question.id;
			settled = null;
			await Promise.all([project.refresh(), review.load()]);
		} catch (e) {
			if (settled) settled.error = errorMessage(e);
		}
	}
</script>

<div class="page">
	<header class="pg-head">
		<div class="page-head">
			<h1>Questions</h1>
			<p>What the AI still doubts about your project. Your answer is written in its document.</p>
		</div>
		<button class="btn" title="The AI asks you in the chat about what is missing" onclick={interview}>Interview me</button>
	</header>

	<div role="status" class="notices">
		{#if settled}
			<div class="pg-notice settled" in:appear>
				<p>
					{#if settled.error}{settled.error}
					{:else if settled.answer}Answer written in <a href={pointTo(settled.question.target, settled.answer)}>{settled.question.target}</a>: "{settled.answer}"
					{:else}Question removed: "{settled.question.title}"{/if}
				</p>
				<div class="pg-actions">
					{#if !settled.error}<button class="btn" onclick={undo}>Undo</button>{/if}
					<button class="btn icon ghost" aria-label="Close" title="Close" onclick={() => (settled = null)}><X size={16} /></button>
				</div>
			</div>
		{/if}
		{#each redoing.list as r (r.id)}
			{const name = $derived(r.path.split('/').at(-1))}
			<div class={['pg-notice', { flowing: r.state === 'working', danger: r.state === 'failed', ok: r.state === 'done' }]} in:appear>
				<p>
					{#if r.state === 'failed'}{name} was not redone with your answer. {r.error}
					{:else if r.state === 'done'}<a href={pageOf(r.path)} data-beside>{name}</a> has a new proposal with your answer.
					{:else}{r.state === 'working' ? 'Redoing' : 'When the AI is free, it redoes'} {name} with your answer: "{r.question}"{/if}
				</p>
				<div class="pg-actions">
					{#if r.state === 'failed'}<button class="btn" onclick={() => redoing.retry(r.id)}>Try again</button>{/if}
					<button class="btn ghost" onclick={() => redoing.drop(r.id)}>{r.state === 'working' || r.state === 'waiting' ? 'Stop' : 'Close'}</button>
				</div>
			</div>
		{/each}
	</div>
	{#if project.questionsError}
		<div class="pg-notice danger" role="alert">
			<p>The questions could not be read: {project.questionsError}</p>
			<button class="btn" onclick={() => project.loadQuestions()}>Retry</button>
		</div>
	{/if}

	{#each groups as group (group.id)}
		<section class="pg-section" aria-labelledby={`questions-${group.id}`}>
			<h2 id={`questions-${group.id}`}>{group.title} <span>{group.list.length}</span></h2>
			<p class="muted">{group.help}</p>
			<ul class="pg-list">
				{#each group.list as question (question.id)}
					<QuestionCard {question} open={current === question.id} toggle={() => (opened = current === question.id ? null : question.id)} {onsettled} />
				{/each}
			</ul>
		</section>
	{:else}
		{#if !project.info && !project.error && !project.questionsError}<Skeleton shape="cards" count={3} />
		{:else if !project.questionsError}
			<div class="panel pg-empty">
				<h2>There is nothing to answer</h2>
				<p>What the AI asks in the chat and you leave unanswered comes here, and also the review notes you do not know how to resolve yet.</p>
			</div>
		{/if}
	{/each}
</div>

<style>
	.page > * { max-width: 780px; margin-inline: auto; }
	.pg-head { margin-bottom: 20px; }
	/* In sight wherever the question answered was. */
	.notices { position: sticky; top: 0; z-index: 2; }
	.settled { background: var(--bg-raised); }
	.page-head { margin: 0; }
	.pg-section > h2 { margin-bottom: 2px; }
	h2 span { font-size: 15px; font-weight: 400; color: var(--text-dim); }
	section > p { margin: 0 0 12px; font-size: 14px; }
</style>
