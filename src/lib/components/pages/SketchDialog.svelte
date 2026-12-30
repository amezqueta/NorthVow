<script lang="ts">
	import './pages.css';
	import { api } from '#lib/api.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { sketching } from '#lib/state/sketch.svelte.ts';
	import { errorMessage } from './util.ts';

	let { doc, folder, title }: { doc: string; folder: string; title: string } = $props();

	let dialog: HTMLDialogElement;
	let text = $state('');
	let svg = $state<string | null>(null);
	let error = $state<string | null>(null);
	let drawing = $state(false);
	let saving = $state(false);

	export function open() {
		text = '';
		svg = error = null;
		dialog.showModal();
	}

	async function draw(e: SubmitEvent) {
		e.preventDefault();
		if (drawing || sketching.since) return;
		drawing = true;
		error = null;
		const signal = sketching.start();
		try {
			svg = (await api.sketch(doc, text, signal)).svg;
		} catch (err) {
			if (!signal.aborted) error = errorMessage(err);
		} finally {
			sketching.end();
			drawing = false;
		}
	}

	async function save() {
		if (!svg) return;
		saving = true;
		error = null;
		try {
			const words = text.trim().split(/\s+/).slice(0, 5).join(' ');
			await api.addImage(folder, `${words.replace(/[\\/:*?"<>|.]/g, '') || 'sketch'}.svg`, `${text.trim()} (AI sketch)`, new Blob([svg], { type: 'image/svg+xml' }));
			await project.refresh();
			dialog.close();
		} catch (err) {
			error = errorMessage(err);
		} finally {
			saving = false;
		}
	}
</script>

<dialog bind:this={dialog} class="panel pg-dialog" aria-labelledby="sketch-title" onclose={() => { if (drawing) sketching.stop(); }}>
	<form class="pg-form" onsubmit={draw}>
		<h2 id="sketch-title">Draw a sketch of {title}</h2>
		<label class="pg-field">
			<span>What you want to see</span>
			<!-- svelte-ignore a11y_autofocus -->
			<textarea class="input" rows="2" bind:value={text} required autofocus placeholder="The game screen with the lighthouse, the energy bar and a boat"></textarea>
		</label>
		{#if svg}<img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} alt="Proposed sketch" />{/if}
		{#if drawing}<p class="muted wait flowing" role="status">Drawing… It may take a couple of minutes.</p>{/if}
		{#if error}<p class="error-text" role="alert">{error}</p>{/if}
		<div class="pg-actions end">
			<button type="button" class="btn" onclick={() => dialog.close()}>{svg ? 'Discard' : 'Cancel'}</button>
			<button class={['btn', { primary: !svg }]} disabled={drawing || saving || !text.trim()}>{svg ? 'Draw another' : 'Draw'}</button>
			{#if svg}<button type="button" class="btn primary" disabled={drawing || saving} onclick={save}>{saving ? 'Saving…' : 'Save to the folder'}</button>{/if}
		</div>
	</form>
</dialog>

<style>
dialog { width: min(720px, calc(100vw - 32px)); }
p.wait { padding: 28px 16px; text-align: center; border: 1px solid var(--accent); border-radius: var(--radius-sm); }
img { width: 100%; border: 1px solid var(--border); border-radius: var(--radius-sm); background: #fff; }
</style>