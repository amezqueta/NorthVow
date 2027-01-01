<script lang="ts">
	import '#lib/components/pages/pages.css';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.ts';
	import IssueList from '#lib/components/pages/IssueList.svelte';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { pageOf } from '#lib/doc.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import type { Handoff } from '#lib/types.ts';

	const STATES: Record<Handoff['state'], string> = {
		new: 'It has not been generated yet.',
		changed: 'The documentation has changed since last time. Generate it again.',
		'current': 'AGENTS.md is up to date.'
	};

	let handoff = $state.raw<Handoff | null>(null);
	let error = $state<string | null>(null);
	let writing = $state(false);
	let writeError = $state<string | null>(null);
	let importInClaude = $state(true);

	const blocking = $derived(handoff?.issues.some((i) => i.blocking) ?? false);
	const number = new Intl.NumberFormat('en');

	let request = 0;
	$effect(() => {
		void project.revision;
		untrack(load);
	});

	async function load() {
		const id = ++request;
		try {
			const result = await api.handoff();
			if (id !== request) return;
			handoff = result;
			error = null;
		} catch (e) {
			if (id === request) error = errorMessage(e);
		}
	}

	async function write() {
		writing = true;
		writeError = null;
		try {
			const result = await api.writeHandoff(importInClaude);
			request++;
			handoff = result;
		} catch (e) {
			writeError = errorMessage(e);
		} finally {
			writing = false;
		}
	}
</script>

<div class="page">
	<div class="page-head">
		<h1>Hand off to the AI</h1>
		<p>Generates AGENTS.md, the file that Claude Code, Codex and other tools read when they start.</p>
	</div>

	{#if error}
		<div class="pg-notice danger" role="alert">
			<p>It could not be prepared: {error}</p>
			<button class="btn" onclick={load}>Retry</button>
		</div>
	{/if}

	{#if handoff}
		<section class="pg-section" aria-label="Generate">
			<div class={['pg-notice', { ok: handoff.state === 'current' }]}>
				<p role="status">{STATES[handoff.state]}</p>
				<button class="btn primary" disabled={writing || project.info?.missing || (handoff.state === 'current' && handoff.claude === 'ok')} onclick={write}>
					{writing ? 'Generating…' : blocking ? 'Generate anyway' : 'Generate AGENTS.md'}
				</button>
			</div>
			{#if writeError}<div class="pg-notice danger" role="alert"><p>{writeError}</p></div>{/if}
			{#if handoff.claude === 'missing'}
				<label class="check">
					<input type="checkbox" bind:checked={importInClaude} />
					<span>Add @AGENTS.md at the top of CLAUDE.md. Otherwise, Claude Code will read CLAUDE.md and not this file.</span>
				</label>
			{/if}
			{#if handoff.otherTokens}
				<p class="muted">AGENTS.md already has your own text, about {number.format(handoff.otherTokens)} tokens. Projectbook does not touch it: it only changes its block.</p>
			{/if}
		</section>

		{#if handoff.issues.length}
			<section class="pg-section" aria-labelledby="issues-title">
				<h2 id="issues-title">{blocking ? 'Still to resolve' : 'Warnings'}</h2>
				<IssueList issues={handoff.issues} />
			</section>
		{/if}

		<section class="pg-section" aria-labelledby="preview-title">
			<h2 id="preview-title">What the AI always reads</h2>
			<p class="muted">About {number.format(handoff.tokens)} tokens in {handoff.lines} lines. It is an estimate: each model counts its own way.</p>
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (allows scrolling it with the keyboard) -->
			<pre class="panel" tabindex="0">{handoff.block}</pre>
		</section>

		{#if handoff.documents.length}
			<section class="pg-section" aria-labelledby="docs-title">
				<h2 id="docs-title">What it reads only if it needs to</h2>
				<ul class="panel docs">
					{#each handoff.documents as d (d.path)}
						<li><a class="path" href={pageOf(d.path)}>{d.path}</a><span class="muted">about {number.format(d.tokens)} tokens</span></li>
					{/each}
				</ul>
			</section>
		{/if}
	{:else if !error}
		<Skeleton shape="text" count={3} />
	{/if}
</div>

<style>
pre { margin: 0; padding: 18px 20px; overflow-x: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: 13px/1.6 var(--mono); }
.check { display: flex; gap: 10px; margin-bottom: 12px; }
.check input { flex: none; margin-top: 5px; accent-color: var(--accent); }
.docs { margin: 0; padding: 0; list-style: none; }
.docs li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; padding: 11px 16px; }
.docs li + li { border-top: 1px solid var(--border); }
section > p { margin: 0 0 12px; }
</style>