<script lang="ts">
	import '#lib/components/pages/pages.css';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { onMount } from 'svelte';
	import { api } from '#lib/api.ts';
	import ReadsSetting from '#lib/components/pages/ReadsSetting.svelte';
	import ServerSetting from '#lib/components/pages/ServerSetting.svelte';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { LANGUAGES, type Animations } from '#lib/settings.ts';
	import { motion } from '#lib/state/motion.svelte.ts';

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
			const settings = await api.settings();
			language = settings.language ?? '';
			motion.choice = settings.animations;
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

	let motionSaved = $state(false);
	let motionError = $state<string | null>(null);
	async function animate(select: HTMLSelectElement) {
		motionSaved = false;
		motionError = null;
		try {
			motion.choice = (await api.saveAnimations(select.value as Animations)).animations;
			motionSaved = true;
		} catch (e) {
			motionError = `The choice was not saved: ${errorMessage(e)}`;
			select.value = motion.choice;
		}
	}
</script>

<div class="page">
	<div class="page-head">
		<h1>Settings</h1>
		<p>Saved on this computer, for this project.</p>
	</div>

	<section class="panel">
		<h2>Language</h2>
		<p class="help" id="language-help">The AI speaks to you in this language, from the next answer on. Documents stay in English.</p>
		{#if language !== null}
			<select class="input" value={language} disabled={saving} aria-label="Language" aria-describedby="language-help" onchange={(e) => choose(e.currentTarget)}>
				<option value="">The one I write in</option>
				{#each LANGUAGES as { code, label } (code)}<option value={code} lang={code}>{label}</option>{/each}
			</select>
		{:else if !error}<Skeleton shape="form" count={1} />{/if}
		<p class={{ saved }} role="status">{saved ? 'Saved' : ''}</p>
		{#if error}
			<p class="error-text" role="alert">{error}</p>
			{#if language === null}<button class="btn" onclick={load}>Retry</button>{/if}
		{/if}
	</section>
	<section class="panel">
		<h2>Animations</h2>
		<p class="help" id="motion-help">They follow reduced motion in your system by default.</p>
		{#if language !== null}
			<select class="input" value={motion.choice} aria-label="Animations" aria-describedby="motion-help" onchange={(e) => animate(e.currentTarget)}>
				<option value="system">Follow the system</option>
				<option value="on">On</option>
				<option value="off">Off</option>
			</select>
		{/if}
		<p class={{ saved: motionSaved }} role="status">{motionSaved ? 'Saved' : ''}</p>
		{#if motionError}<p class="error-text" role="alert">{motionError}</p>{/if}
	</section>
	<section class="panel"><h2>Server</h2><ServerSetting onsaved={() => moved++} /></section>
	<section class="panel"><h2>What the AI can read</h2>{#key moved}<ReadsSetting />{/key}</section>
</div>

<style>
	.page > * { max-width: 720px; margin-inline: auto; }
	.page-head h1 { font-size: 22px; }
	section { margin-bottom: 22px; padding: 16px; }
	h2 { margin: 0 0 6px; font-size: 16px; }
	.help { margin: 0 0 12px; color: var(--text-dim); }
	.saved { margin: 8px 0 0; font-size: 14px; color: var(--ok); }
	[role='status']:not(.saved) { margin: 0; }
</style>
