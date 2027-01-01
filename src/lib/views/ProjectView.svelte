<script lang="ts">
	import '#lib/components/pages/pages.css';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import Suggest from '#lib/components/pages/Suggest.svelte';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.ts';
	import { BRIEF_SECTIONS, type Brief } from '#lib/brief.ts';
	import { guardUnsaved } from '#lib/components/pages/unsaved.ts';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { TEMPLATES } from '#lib/templates.ts';
	import { project } from '#lib/state/project.svelte.ts';

	let draft = $state<Brief | null>(null);
	let base = $state.raw<Brief | null>(null);
	let latest: Brief | null = null;
	let error = $state<string | null>(null);
	let saveError = $state<string | null>(null);
	let diskChanged = $state(false);
	let saving = $state(false);
	let saved = $state(false);

	const same = (a: Brief | null, b: Brief | null) => JSON.stringify(a) === JSON.stringify(b);
	const dirty = $derived(draft !== null && !same(draft, base));

	guardUnsaved(() => dirty);

	let request = 0;
	$effect(() => {
		void project.revision;
		untrack(load);
	});

	function reset(brief: Brief) {
		base = latest = brief;
		draft = { ...brief };
		diskChanged = false;
		saveError = null;
	}

	async function load() {
		const id = ++request;
		try {
			const result = await api.brief();
			if (id !== request || saving) return;
			error = null;
			latest = result.brief;
			if (!dirty) reset(result.brief);
			else diskChanged = !same(result.brief, base);
		} catch (e) {
			if (id === request) error = errorMessage(e);
		}
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!draft || saving) return;
		saving = true;
		saved = false;
		saveError = null;
		try {
			reset(await api.saveBrief($state.snapshot(draft)));
			request++;
			saved = true;
		} catch (e) {
			saveError = errorMessage(e);
			return;
		} finally {
			saving = false;
		}
		await project.refresh();
	}

	function discard() {
		if (latest && confirm('Discard the unsaved changes?')) reset(latest);
	}
</script>

<div class="page">
	<div class="page-head">
		<h1>The project</h1>
		<p>The premises: what the AI that builds it always reads. Everything else lives in the folders of the <a href="/">map</a>.</p>
	</div>

	{#if error}
		<div class="pg-notice danger" role="alert">
			<p>The project could not be read: {error}</p>
			<button class="btn" onclick={load}>Retry</button>
		</div>
	{/if}

	{#if draft}
		<section class="pg-section">
			{#if diskChanged}
				<div class="pg-notice warn" role="alert">
					<p>project.md changed on disk while you were editing it. If you save, your version will replace those changes.</p>
					<button class="btn" onclick={discard}>Load the version from disk</button>
				</div>
			{/if}
			<form class="panel pg-form" onsubmit={save}>
				<label class="pg-field">
					<span class="question">Name</span>
					<input class="input" bind:value={draft.name} required autocomplete="off" />
				</label>
				<label class="pg-field">
					<span class="question">In one sentence, what is it?</span>
					<input class="input" bind:value={draft.description} required autocomplete="off" />
				</label>
				<label class="pg-field">
					<span class="question">Type</span>
					<input class="input" bind:value={draft.type} autocomplete="off" list="types" />
					<datalist id="types">{#each TEMPLATES as t (t.type)}<option value={t.type}></option>{/each}</datalist>
				</label>
				{#each BRIEF_SECTIONS as section (section.key)}
					<Suggest>
						<label class="pg-field">
							<span class="question">{section.question}</span>
							{#if section.hint}<small class="muted">{section.hint}</small>{/if}
							<textarea class={['input', { mono: section.key === 'commands' }]} rows={section.rows} bind:value={draft[section.key]}></textarea>
						</label>
					</Suggest>
				{/each}
				{#if saveError}<p class="error-text" role="alert">{saveError}</p>{/if}
				<div class="pg-actions">
					<button class="btn primary" disabled={saving || !dirty || !draft.name.trim()}>
						{saving ? 'Saving…' : 'Save changes'}
					</button>
					{#if dirty}<button type="button" class="btn" disabled={saving} onclick={discard}>Discard</button>{/if}
					<span class="muted" role="status">{dirty ? 'Unsaved changes' : saved ? 'Saved' : ''}</span>
				</div>
			</form>
		</section>
	{:else if !error}
		<Skeleton shape="form" count={5} />
	{/if}
</div>

<style>
	form { gap: 18px; padding: 20px; }
	.question { font-size: 15px !important; color: var(--text) !important; }
	small { font-size: 13px; }
	.mono { font-family: var(--mono); font-size: 14px; }
</style>