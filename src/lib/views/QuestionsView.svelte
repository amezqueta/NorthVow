<script lang="ts">
	import '#lib/components/pages/pages.css';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.ts';
	import QuestionCard from '#lib/components/pages/QuestionCard.svelte';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { pointTo } from '#lib/doc.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import type { Question } from '#lib/types.ts';

	let questions = $state.raw<Question[] | null>(null);
	let error = $state<string | null>(null);
	let title = $state('');
	let body = $state('');
	let blocking = $state(true);
	let adding = $state(false);
	let addError = $state<string | null>(null);
	let answered = $state<{ title: string; target: string; answer: string } | null>(null);

	let request = 0;
	$effect(() => {
		void project.revision;
		untrack(load);
	});

	async function load() {
		const id = ++request;
		try {
			const list = await api.questions();
			if (id !== request) return;
			questions = list;
			error = null;
		} catch (e) {
			if (id === request) error = errorMessage(e);
		}
	}

	async function add(event: SubmitEvent) {
		event.preventDefault();
		if (adding || !title.trim()) return;
		adding = true;
		addError = null;
		try {
			await api.addQuestion(title.trim(), body.trim(), blocking);
			title = body = '';
			await project.refresh();
		} catch (e) {
			addError = errorMessage(e);
		} finally {
			adding = false;
		}
	}

	function onanswered(question: Question, target: string, answer: string) {
		answered = { title: question.title, target, answer };
		project.refresh();
	}
</script>

<div class="page">
	<div class="page-head">
		<h1>Questions</h1>
		<p>What is still not clear. It is not part of the project until you answer it: then it is written in its folder and disappears from here.</p>
	</div>

	<div role="status">
		{#if answered}
			<div class="pg-notice ok">
				<p>"{answered.title}" is resolved. The answer has been written in <a href={pointTo(answered.target, answered.answer)}>{project.titleOf(answered.target)}</a>.</p>
				<button class="btn ghost" onclick={() => (answered = null)}>Close</button>
			</div>
		{/if}
	</div>

	<section class="pg-section" aria-labelledby="open-title">
		<h2 id="open-title">Open{questions?.length ? ` (${questions.length})` : ''}</h2>
		{#if error}
			<div class="pg-notice danger" role="alert">
				<p>The questions could not be read: {error}</p>
				<button class="btn" onclick={load}>Retry</button>
			</div>
		{/if}
		{#if questions?.length}
			<ul class="pg-list">
				{#each questions as question (`${question.id} ${question.title}`)}
					<QuestionCard {question} {onanswered} />
				{/each}
			</ul>
		{:else if questions}
			<div class="panel pg-empty">
				<h2>There are no open questions</h2>
				<p>If you are unsure about something, note it here so it is not lost without mixing it with what is already the project.</p>
			</div>
		{:else if !error}
			<p class="muted" role="status">Loading…</p>
		{/if}
	</section>

	<section class="pg-section" aria-labelledby="add-title">
		<h2 id="add-title">Add question</h2>
		<form class="panel pg-form" onsubmit={add}>
			<label class="pg-field">
				<span>Question</span>
				<input class="input" bind:value={title} required autocomplete="off" />
			</label>
			<label class="pg-field">
				<span>Context (optional)</span>
				<textarea class="input" rows="3" bind:value={body}></textarea>
			</label>
			<label class="check"><input type="checkbox" bind:checked={blocking} /> <span>Must be resolved before the AI starts</span></label>
			{#if addError}<p class="error-text" role="alert">{addError}</p>{/if}
			<div class="pg-actions">
				<button class="btn primary" disabled={adding || !title.trim()}>{adding ? 'Adding…' : 'Add question'}</button>
			</div>
		</form>
	</section>
</div>

<style>
	form { padding: 18px; }
	.check { display: flex; align-items: baseline; gap: 10px; }
	.check input { accent-color: var(--accent); }
</style>