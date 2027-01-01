<script lang="ts">
	import '#lib/components/pages/pages.css';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { tick, untrack } from 'svelte';
	import { ChevronRight, Eye, FilePlus, Pencil, Save } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import NewDocumentDialog from '#lib/components/pages/NewDocumentDialog.svelte';
	import Suggest from '#lib/components/pages/Suggest.svelte';
	import { guardUnsaved } from '#lib/components/pages/unsaved.ts';
	import { errorMessage, parentOf } from '#lib/components/pages/util.ts';
	import { mapPage } from '#lib/doc.ts';
	import { renderMarkdown } from '#lib/markdown.ts';
	import { getHere } from '#lib/state/panes.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import type { FileContent } from '#lib/types.ts';

	const here = getHere();
	const path = $derived(here.url.searchParams.get('path') ?? '');

	let file = $state.raw<FileContent | null>(null);
	let error = $state<string | null>(null);
	let editing = $state(false);
	let preview = $state(false);
	let draft = $state('');
	/** Text on disk from which the draft starts. */
	let base = $state('');
	let diskChanged = $state(false);
	let saving = $state(false);
	let saved = $state(false);
	let saveError = $state<string | null>(null);

	let scroller: HTMLElement;
	let textarea = $state<HTMLTextAreaElement>();
	let newDialog: NewDocumentDialog;

	// A textarea only handles \n; on save, the server restores the file's line ending.
	const lf = (s: string) => s.replace(/\r\n/g, '\n');

	const dirty = $derived(editing && draft !== base);
	const isMarkdown = $derived(file?.type === 'markdown');
	/** The server returns empty for binaries;  indicates a non-UTF-8 encoding that would be lost on save. */
	const isBinary = $derived(
		file !== null && file.type !== 'image' && (file.raw.includes('\uFFFD') || (!file.raw && file.size > 0))
	);
	const canEdit = $derived(file !== null && file.type !== 'image' && !isBinary);
	const folders = $derived(
		parentOf(path).split('/').filter(Boolean).map((name, i, all) => ({ name, path: all.slice(0, i + 1).join('/') }))
	);

	guardUnsaved(() => dirty);

	let request = 0;
	let currentPath: string | null = null;

	$effect(() => {
		void project.revision;
		const target = path;
		untrack(() => load(target));
	});

	async function load(target: string) {
		const id = ++request;
		if (target !== currentPath) {
			currentPath = target;
			file = null;
			error = saveError = null;
			editing = preview = diskChanged = saved = false;
			draft = base = '';
			scroller?.scrollTo(0, 0);
		}
		if (!target) return;
		try {
			const loaded = await api.file(target);
			if (id !== request) return;
			const first = file === null;
			file = loaded;
			error = null;
			if (editing) mergeDisk(lf(loaded.raw));
			else if (first && canEdit && here.url.searchParams.has('editar')) startEdit();
		} catch (e) {
			if (id !== request) return;
			error = errorMessage(e);
			if (!editing) file = null;
		}
	}

	/** The file was re-read during editing: never overwrite a draft with changes. */
	function mergeDisk(text: string) {
		if (!dirty || text === draft) {
			draft = base = text;
			diskChanged = false;
		} else diskChanged = text !== base;
	}

	async function startEdit() {
		if (!file) return;
		draft = base = lf(file.raw);
		editing = true;
		preview = diskChanged = saved = false;
		saveError = null;
		await tick();
		textarea?.focus();
	}

	function stopEdit() {
		if (dirty && !confirm('There are unsaved changes. Discard them?')) return;
		editing = false;
		saveError = null;
	}

	function loadFromDisk() {
		if (!file || !confirm('Your draft will be lost. Load the version from disk?')) return;
		draft = base = lf(file.raw);
		diskChanged = false;
	}

	async function save() {
		if (!file || !dirty || saving) return;
		const target = path;
		const sent = draft;
		saving = true;
		saveError = null;
		try {
			const result = await api.saveFile(target, sent);
			if (path === target) {
				request++; // Discards reads from before the save.
				file = result;
				const text = lf(result.raw);
				if (draft === sent) draft = text;
				base = text;
				diskChanged = false;
				error = null;
				saved = true;
			}
		} catch (e) {
			if (path === target) saveError = errorMessage(e);
			return;
		} finally {
			saving = false;
		}
		await project.refresh();
	}

	function onkeydown(event: KeyboardEvent) {
		if (here.active && editing && (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
			event.preventDefault();
			save();
		}
	}
</script>

<svelte:window {onkeydown} />

<div class="page" bind:this={scroller}>
	<div class="page-head">
		{#if path}
			<nav aria-label="Location">
				<a href="/">{project.info?.name ?? '_projectbook'}</a>
				{#each folders as f (f.path)}
					<ChevronRight size={14} aria-hidden="true" />
					<a href={mapPage(f.path)}>{project.folder(f.path)?.title ?? f.name}</a>
				{/each}
			</nav>
		{/if}
		<div class="pg-head">
			<div>
				<h1>{path ? path.split('/').at(-1) : 'Document'}</h1>
				{#if file?.description}<p>{file.description}</p>{/if}
			</div>
			<div class="pg-actions">
				{#if editing}
					<span class="muted" role="status">{saving ? 'Saving…' : dirty ? 'Unsaved' : saved ? 'Saved' : ''}</span>
					{#if isMarkdown}
						<button class="btn" aria-pressed={preview} onclick={() => (preview = !preview)}>
							{#if preview}<Pencil size={16} /> Keep editing{:else}<Eye size={16} /> Preview{/if}
						</button>
					{/if}
					<button class="btn" onclick={stopEdit}>{dirty ? 'Cancel' : 'Close editing'}</button>
					<button class="btn primary" disabled={!dirty || saving} title="Ctrl+S" onclick={save}><Save size={16} /> Save</button>
				{:else}
					{#if file?.type !== 'image'}
						<button class="btn" disabled={!project.info} onclick={() => newDialog.open(parentOf(path))}>
							<FilePlus size={16} /> New document
						</button>
					{/if}
					{#if canEdit}
						<button class="btn primary" onclick={startEdit}><Pencil size={16} /> Edit</button>
					{/if}
				{/if}
			</div>
		</div>
	</div>

	{#if error}
		<div class="pg-notice danger" role="alert">
			<p>{editing ? 'The file could not be re-read; your draft is still here.' : 'The file could not be opened.'} {error}</p>
			<button class="btn" onclick={() => load(path)}>Retry</button>
		</div>
	{/if}
	{#if saveError}
		<div class="pg-notice danger" role="alert"><p>It could not be saved: {saveError}</p></div>
	{/if}
	{#if editing && diskChanged}
		<div class="pg-notice warn" role="alert">
			<p>The file changed on disk while you were editing it. If you save, your version will replace those changes.</p>
			<button class="btn" onclick={loadFromDisk}>Load the version from disk</button>
		</div>
	{/if}

	{#if !path}
		<div class="panel pg-empty">
			<h2>No document open</h2>
			<p>Pick one on the <a href="/">map</a>, <a href="/search">search for it</a>, or create a new one.</p>
		</div>
	{:else if file}
		{#if editing}
			{#snippet editor()}
				<textarea
					bind:this={textarea} bind:value={draft} hidden={preview} class="input editor"
					aria-label={`Content of ${file?.name}`} spellcheck={isMarkdown}
				></textarea>
			{/snippet}
			{#if isMarkdown}<Suggest from={file.path}>{@render editor()}</Suggest>{:else}{@render editor()}{/if}
			{#if preview}
				{#if draft.includes('{{')}<p class="muted hint">References to variables are replaced by their value on save.</p>{/if}
				<div class="panel prose body">{@html renderMarkdown(draft, file.path)}</div>
			{/if}
		{:else if file.type === 'image'}
			<img class="image" src={`${api.rawUrl(file.path)}&v=${file.mtime}`} alt={file.description || file.name} />
		{:else if isBinary}
			<div class="panel pg-empty">
				<h2>This file cannot be shown</h2>
				<p>It is not UTF-8 text. Open it from the file explorer.</p>
			</div>
		{:else if !file.raw.trim()}
			<p class="muted">The file is empty.</p>
		{:else if isMarkdown}
			<article class="panel prose body" data-text={file.path}>{@html renderMarkdown(file.resolved, file.path)}</article>
		{:else}
			{#if file.type === 'variables'}<p class="muted hint">You can also edit the variables in <a href="/variables">Variables</a>.</p>{/if}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (allows scrolling it with the keyboard) -->
			<pre class="panel body" tabindex="0" data-text={file.path}>{file.raw}</pre>
		{/if}
	{:else if !error}
		<Skeleton shape="text" count={3} />
	{/if}
</div>

<NewDocumentDialog bind:this={newDialog} />

<style>
	nav { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-bottom: 10px; font-size: 14px; color: var(--text-faint); }
	h1 { overflow-wrap: anywhere; }
	.body { margin: 0; padding: 22px 26px; }
	pre.body { overflow-x: auto; font: 13px/1.6 var(--mono); tab-size: 4; }
	.editor { min-height: max(320px, calc(100cqh - 200px)); padding: 16px 18px; font: 14px/1.6 var(--mono); tab-size: 4; }
	.editor[hidden] { display: none; }
	.hint { margin: 0 0 12px; font-size: 14px; }
	.image { display: block; max-width: 100%; height: auto; border: 1px solid var(--border); border-radius: var(--radius); }
	@container panel (max-width: 480px) { .body { padding: 16px; } }
</style>