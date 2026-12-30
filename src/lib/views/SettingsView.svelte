<script lang="ts">
	import '#lib/components/pages/pages.css';
	import { onMount } from 'svelte';
	import { api } from '#lib/api.ts';
	import ReadsSetting from '#lib/components/pages/ReadsSetting.svelte';
	import ServerSetting from '#lib/components/pages/ServerSetting.svelte';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { LANGUAGES } from '#lib/settings.ts';

	/** '' is the language the person writes in. null: not read yet. */
	let language = $state<string | null>(null);
	let saved = $state(false);
	let saving = $state(false);
	/** What the AI reads depends on where it is: it is read again. */
	let moved = $state(0);
	let error = $state<string | null>(null);

	async function load() {
		error = null;
		try {
			language = (await api.settings()).language ?? '';
		} catch (e) {
			error = `The settings could not be read: ${errorMessage(e)}`;
		}
	}
	onMount(load);

	async function choose(select: HTMLSelectElement) {
		saving = true;
		saved = false;
		error = null;
		try {
			language = (await api.saveSettings(select.value || null)).language ?? '';
			saved = true;
		} catch (e) {
			error = `The language was not saved: ${errorMessage(e)}`;
			select.value = language ?? '';
		}
		saving = false;
	}
</script>

<div class="page">
	<div class="page-head">
		<h1>Settings</h1>
		<p>They are saved only on this computer, for this project.</p>
	</div>

	<section class="pg-section">
		<h2>AI</h2>
		{#if language !== null}
			<label class="pg-field">
				<span>Language the AI talks to you in</span>
				<select class="input" value={language} disabled={saving} aria-describedby="language-help" onchange={(e) => choose(e.currentTarget)}>
					<option value="">The one I write in</option>
					{#each LANGUAGES as { code, label } (code)}<option value={code} lang={code}>{label}</option>{/each}
				</select>
			</label>
			<p class="help" id="language-help">For the chat, its questions and the review notes, from the next answer on. The documents are always written in English.</p>
		{:else if !error}<p class="muted">Loading…</p>{/if}
		<p class="saved" role="status">{saved ? 'Saved' : ''}</p>
		{#if error}
			<p class="error-text" role="alert">{error}</p>
			{#if language === null}<button class="btn" onclick={load}>Retry</button>{/if}
		{/if}
	</section>
	<section class="pg-section"><h2>AI server</h2><ServerSetting onsaved={() => moved++} /></section>
	<section class="pg-section"><h2>Your code</h2>{#key moved}<ReadsSetting />{/key}</section>
</div>

<style>
	select { max-width: 320px; }
	.help { max-width: 60ch; margin: 8px 0 0; font-size: 14px; color: var(--text-dim); }
	.saved { min-height: 1.5em; margin: 8px 0 0; font-size: 14px; color: var(--ok); }
</style>
