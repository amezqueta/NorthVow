<script lang="ts">
	import './pages.css';
	import { GENERAL, personasFolder, personasOf, SKEPTIC, TECHNICAL } from '#lib/reviewers.ts';
	import { project } from '#lib/state/project.svelte.ts';

	/** choose: receives the id of who reviews. */
	let { choose }: { choose: (by: string) => void } = $props();

	let dialog: HTMLDialogElement;
	export const open = () => dialog.showModal();

	const id = $props.id();
	const personas = $derived(project.info ? personasOf(project.info) : []);
	const folder = $derived(project.info && personasFolder(project.info.root));
	const FIXED = [
		{ ...GENERAL, description: 'Contradictions, what was left behind and points of friction' },
		{ ...TECHNICAL, description: 'What is hard to build, what can fail and what is left to define' },
		{ ...SKEPTIC, description: 'Why it would fail and what is superfluous' }
	];

	function pick(by: string) {
		dialog.close();
		choose(by);
	}
</script>

{#snippet option(by: string, name: string, help: string, disabled = false)}
	<li>
		<button {disabled} onclick={() => pick(by)}><b>{name}</b><small>{help}</small></button>
	</li>
{/snippet}

<dialog bind:this={dialog} class="panel pg-dialog" aria-labelledby={`${id}-title`}>
	<div class="pg-form">
		<h2 id={`${id}-title`}>Who reviews it?</h2>
		<ul>
			{#each FIXED as r (r.id)}{@render option(r.id, r.name, r.description)}{/each}
		</ul>
		<h3>As one of your personas</h3>
		{#if personas.length}
			<ul>
				{#each personas as p (p.id)}{@render option(p.id, p.name, p.empty ? 'Write first who they are, in their folder' : p.description, p.empty)}{/each}
			</ul>
		{:else}
			<p class="muted">
				{#if folder}There is nobody inside {folder.title} yet. Create a folder there for each persona and they will appear here.
				{:else}Create a folder called Personas on the map, with one folder inside for each persona, and they will appear here.{/if}
			</p>
		{/if}
		<div class="pg-actions end"><button class="btn" onclick={() => dialog.close()}>Cancel</button></div>
	</div>
</dialog>

<style>
	ul { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
	h3 { margin: 4px 0 -6px; font-size: 14px; font-weight: 600; color: var(--text-dim); }
	li button {
		display: grid; gap: 2px; width: 100%; padding: 10px 14px; text-align: left; color: var(--text); cursor: pointer;
		background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius-sm); overflow-wrap: anywhere;
	}
	li button:hover:not(:disabled) { background: var(--bg-hover); border-color: var(--accent); }
	li button:disabled { opacity: 0.6; cursor: default; }
	small { font-size: 13px; color: var(--text-dim); }
</style>
