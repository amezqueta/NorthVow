<script lang="ts">
	import './pages.css';
	import { Folder } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { api } from '#lib/api.ts';
	import { TEMPLATES } from '#lib/templates.ts';
	import { interview } from '#lib/components/chat/chat.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { errorMessage } from './util.ts';

	let name = $state('');
	let sentence = $state('');
	let type = $state(TEMPLATES[0].type);
	let error = $state<string | null>(null);
	let creating = $state(false);

	onMount(async () => {
		try {
			const { brief } = await api.brief();
			name ||= brief.name;
			sentence ||= brief.description;
		} catch {
			// It is only a help: the fields can be filled in by hand.
		}
	});

	async function create(e: SubmitEvent) {
		e.preventDefault();
		if (creating) return;
		creating = true;
		error = null;
		try {
			await api.createProject(name, sentence, type);
			await project.refresh();
			interview();
		} catch (err) {
			error = errorMessage(err);
		} finally {
			creating = false;
		}
	}
</script>

<div class="page">
	<form onsubmit={create}>
		<div>
			<h1>What are you going to create?</h1>
			<p class="muted">You start with these folders. Later you can add, remove and rename any of them.</p>
		</div>
		<div class="fields">
			<label class="pg-field"><span>Name</span><input class="input" bind:value={name} required autocomplete="off" placeholder="Last light" /></label>
			<label class="pg-field"><span>Describe it in one sentence</span><input class="input" bind:value={sentence} required autocomplete="off" placeholder="A game about guiding ships with a lighthouse that goes out" /></label>
		</div>
		<fieldset>
			<legend class="sr">Project type</legend>
			{#each TEMPLATES as t (t.type)}
				<label class={['card', { on: type === t.type }]}>
					<span class="head"><input type="radio" name="type" value={t.type} bind:group={type} /> <b>{t.type}</b></span>
					<span class="muted">{t.hint}</span>
					<ul>
						{#each t.folders as f (f.title)}<li><Folder size={15} color="var(--accent-text)" aria-hidden="true" /> {f.title}</li>{/each}
					</ul>
				</label>
			{/each}
		</fieldset>
		{#if error}<p class="error-text" role="alert">{error}</p>{/if}
		<div class="pg-actions">
			<button class="btn primary" disabled={creating || !name.trim() || !sentence.trim()}>{creating ? 'Creating…' : 'Create and see the map'}</button>
			<span class="muted">Afterwards, the AI will ask you questions to define what is missing.</span>
		</div>
	</form>
</div>

<style>
	form { display: grid; gap: 22px; max-width: 1040px; margin: 0 auto; }
	h1 { margin: 0 0 4px; font-size: 30px; }
	p { margin: 0; }
	.fields { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 3fr); gap: 14px; }
	fieldset { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 18px; min-width: 0; margin: 0; padding: 0; border: 0; }
	.card { padding: 20px; cursor: pointer; background: var(--bg-panel); border: 1px solid var(--border-strong); border-radius: 12px; }
	.card.on { background: var(--accent-soft); border-color: var(--accent); }
	.card:has(:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
	.head { display: flex; align-items: center; gap: 12px; font-size: 18px; }
	.head input { width: 18px; height: 18px; margin: 0; accent-color: var(--accent); }
	.card > .muted { font-size: 14px; }
	ul { margin: 14px 0 0; padding: 0; list-style: none; font-size: 14px; }
	li { display: flex; align-items: center; gap: 10px; padding: 4px 0; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	@container panel (max-width: 600px) { .fields { grid-template-columns: minmax(0, 1fr); } }
</style>