<script lang="ts">
	import './pages.css';
	import { getHere } from '#lib/state/panes.svelte.ts';
	import { api } from '#lib/api.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { allFiles, docUrl, errorMessage } from './util.ts';

	const here = getHere();
	let dialog: HTMLDialogElement;
	let folder = $state('');
	let name = $state('');
	let error = $state<string | null>(null);
	let saving = $state(false);

	const fileName = $derived.by(() => {
		const n = name.trim();
		return !n || /\.md$/i.test(n) ? n : `${n}.md`;
	});
	const path = $derived(folder ? `${folder}/${fileName}` : fileName);

	export function open(inFolder = '') {
		folder = project.folder(inFolder) ? inFolder : '';
		name = '';
		error = null;
		dialog.showModal();
	}

	async function create(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		error = null;
		if (/[\\/:*?"<>|]/.test(fileName) || /^\.+md$/i.test(fileName)) {
			error = 'The name cannot be empty or contain \\ / : * ? " < > |';
			return;
		}
		const target = path;
		saving = true;
		try {
			// The project is re-read so as not to overwrite a file created a moment ago.
			await project.refresh();
			if (project.error) throw new Error(project.error);
			// Windows does not distinguish uppercase in names.
			if (allFiles(project.folders()).some((f) => f.path.toLowerCase() === target.toLowerCase())) {
				throw new Error(`Already exists: ${target}. Choose another name.`);
			}
			const words = fileName.replace(/\.md$/i, '').replace(/[-_]+/g, ' ');
			const title = (words.charAt(0).toUpperCase() + words.slice(1)).replace(/projectbook/gi, 'Projectbook');
			await api.saveFile(target, `# ${title}\n\n`);
			await project.refresh();
			dialog.close();
			await here.goto(`${docUrl(target)}&editar=1`);
		} catch (e) {
			error = errorMessage(e);
		} finally {
			saving = false;
		}
	}
</script>

<dialog bind:this={dialog} class="panel" aria-labelledby="new-doc-title">
	<form class="pg-form" onsubmit={create}>
		<h2 id="new-doc-title">New document</h2>
		<label class="pg-field">
			<span>Folder</span>
			<select class="input" bind:value={folder}>
				{#each project.folders() as f (f.path)}
					<option value={f.path}>{f.path || `${f.name} (root)`}</option>
				{/each}
			</select>
		</label>
		<label class="pg-field">
			<span>File name</span>
			<input class="input" bind:value={name} required placeholder="sound.md" autocomplete="off" spellcheck="false" />
		</label>
		{#if fileName}<p class="path target">{path} will be created</p>{/if}
		{#if error}<p class="error-text" role="alert">{error}</p>{/if}
		<div class="pg-actions end">
			<button type="button" class="btn" onclick={() => dialog.close()}>Cancel</button>
			<button class="btn primary" disabled={saving}>{saving ? 'Creating…' : 'Create document'}</button>
		</div>
	</form>
</dialog>

<style>
	dialog { width: min(460px, calc(100vw - 32px)); padding: 22px; color: var(--text); }
	dialog::backdrop { background: rgb(5 5 12 / 0.7); }
	h2 { margin: 0; font-size: 20px; }
	.target { overflow-wrap: anywhere; }
	.end { justify-content: flex-end; }
</style>