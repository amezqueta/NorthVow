<script lang="ts">
	import './pages.css';
	import { api } from '#lib/api.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import type { FolderNode } from '#lib/types.ts';
	import { errorMessage } from './util.ts';

	let { ondone }: { ondone: (path: string) => void } = $props();

	let dialog: HTMLDialogElement;
	let editing = $state<FolderNode | null>(null);
	let parent = $state('');
	let title = $state('');
	let description = $state('');
	let error = $state<string | null>(null);
	let saving = $state(false);

	const folders = $derived(project.folders().filter((f) => !editing || !`${f.path}/`.startsWith(`${editing.path}/`)));

	export function create(inside = '') {
		editing = null;
		parent = inside;
		title = description = '';
		show();
	}

	export function edit(folder: FolderNode) {
		editing = folder;
		parent = folder.path.split('/').slice(0, -1).join('/');
		({ title, description } = folder);
		show();
	}

	function show() {
		error = null;
		dialog.showModal();
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (saving) return;
		saving = true;
		error = null;
		// When the open folder is renamed, this dialog disappears with the refresh.
		const [done, open] = [ondone, dialog];
		try {
			const { path } = editing
				? await api.updateFolder(editing.path, { title, description, parent })
				: await api.createFolder(parent, title, description);
			await project.refresh();
			open.close();
			done(path);
		} catch (err) {
			error = errorMessage(err);
		} finally {
			saving = false;
		}
	}
</script>

<dialog bind:this={dialog} class="panel pg-dialog" aria-labelledby="folder-title">
	<form class="pg-form" onsubmit={submit}>
		<h2 id="folder-title">{editing ? 'Edit folder' : 'New folder'}</h2>
		<label class="pg-field">
			<span>Name</span>
			<!-- svelte-ignore a11y_autofocus -->
			<input class="input" bind:value={title} required autofocus autocomplete="off" placeholder="The lighthouse" />
		</label>
		<label class="pg-field">
			<span>What it contains, in one sentence</span>
			<input class="input" bind:value={description} required autocomplete="off" placeholder="The light is your only tool" />
		</label>
		<label class="pg-field">
			<span>Inside</span>
			<select class="input" bind:value={parent}>
				{#each folders as f (f.path)}<option value={f.path}>{f.path ? `${'\u00a0\u00a0'.repeat(f.path.split('/').length)}${f.title}` : f.title}</option>{/each}
			</select>
		</label>
		{#if editing}<p class="muted">Links pointing to this folder are fixed automatically.</p>{/if}
		{#if error}<p class="error-text" role="alert">{error}</p>{/if}
		<div class="pg-actions end">
			<button type="button" class="btn" onclick={() => dialog.close()}>Cancel</button>
			<button class="btn primary" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save' : 'Create folder'}</button>
		</div>
	</form>
</dialog>