<script lang="ts">
	import './pages.css';
	import { api } from '#lib/api.ts';
	import { renderMarkdown } from '#lib/markdown.ts';
	import { resolveRefs } from '#lib/refs.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import type { Question } from '#lib/types.ts';
	import { errorMessage } from './util.ts';

	let { question, onanswered }: {
		question: Question;
		onanswered: (question: Question, target: string, answer: string) => void;
	} = $props();

	let open = $state(false);
	let answer = $state('');
	let target = $state('');
	const targets = $derived(project.nodes.filter((n) => n.doc && n.id && n.id !== 'rules.md'));
	let sending = $state(false);
	let error = $state<string | null>(null);

	async function toggle() {
		sending = true;
		error = null;
		try {
			await api.setBlocking(question.id, !question.blocking);
			await project.refresh();
		} catch (e) {
			error = errorMessage(e);
		} finally {
			sending = false;
		}
	}

	async function remove() {
		if (!confirm(`Remove the question "${question.title}" without answering it?`)) return;
		sending = true;
		error = null;
		try {
			await api.removeQuestion(question.id);
			await project.refresh();
		} catch (e) {
			error = errorMessage(e);
		} finally {
			sending = false;
		}
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (sending || !answer.trim() || !target) return;
		sending = true;
		error = null;
		try {
			await api.answerQuestion(question.id, answer, target);
			onanswered(question, target, answer);
		} catch (e) {
			error = errorMessage(e);
		} finally {
			sending = false;
		}
	}
</script>

<li class="panel" data-point={question.title}>
<div class="pg-head">
	<h3>{question.title}</h3>
	<button class="btn" aria-expanded={open} onclick={() => (open = !open)}>{open ? 'Close' : 'Answer'}</button>
</div>
<p class={['level', question.blocking ? 'blocking' : 'muted']}>
	{question.blocking ? 'Blocks starting.' : 'Can wait.'}
	<button class="link" disabled={sending} onclick={toggle}>{question.blocking ? 'Mark as can wait' : 'Mark as blocks starting'}</button> ·
	<button class="link" disabled={sending} onclick={remove}>Remove</button>
</p>
{#if error && !open}<p class="error-text" role="alert">{error}</p>{/if}
{#if question.body}
	<div class="prose muted">{@html renderMarkdown(resolveRefs(question.body, project.variables))}</div>
{/if}
{#if open}
	<form class="pg-form" onsubmit={submit}>
		<label class="pg-field">
			<span>What it is, written as it should end up in the project</span>
			<textarea class="input" rows="3" bind:value={answer} required></textarea>
		</label>
		<label class="pg-field">
			<span>Where it gets written</span>
			<select class="input" bind:value={target} required>
				<option value="" disabled>Choose a folder</option>
				{#each targets as n (n.id)}
					<option value={n.doc!.path}>{'\u00a0\u00a0'.repeat(n.depth - 1)}{n.title}</option>
				{/each}
			</select>
		</label>
		{#if error}<p class="error-text" role="alert">{error}</p>{/if}
		<div class="pg-actions">
			<button class="btn primary" disabled={sending || !answer.trim() || !target}>{sending ? 'Saving…' : 'Save to the project'}</button>
		</div>
	</form>
{/if}
</li>

<style>
li { display: grid; gap: 14px; padding: 16px 18px; }
h3 { margin: 0; font-size: 16px; overflow-wrap: anywhere; }
p { margin: 0; }
.level { font-size: 14px; }
.blocking { color: var(--warn); }
.link { padding: 0; border: 0; background: none; color: var(--accent-text); text-decoration: underline; cursor: pointer; }
form { padding-top: 14px; border-top: 1px solid var(--border); }
</style>