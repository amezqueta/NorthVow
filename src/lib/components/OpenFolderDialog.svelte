<script lang="ts">
	import More from '#lib/components/More.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { ArrowUp, Folder } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import type { FolderList } from '#lib/projects.ts';
	import Logo from './Logo.svelte';
	import { errorMessage } from './pages/util.ts';

	interface Props {
		/** Opens the project in a new tab. create: for a new one, the folder made inside. Throws if it cannot. */
		open: (path: string, label: string, create?: string) => Promise<void>;
		blocked: { name: string; url: string } | null;
	}
	let { open, blocked }: Props = $props();

	let dialog: HTMLDialogElement;
	let box = $state<HTMLUListElement>();
	let list = $state.raw<FolderList | null>(null);
	const STEP = 60;
	let limit = $state(STEP);
	$effect(() => {
		void list;
		limit = STEP;
	});
	/** What the field says: the folder that is going to be opened. */
	let path = $state('');
	/** It is for a new project, in a folder of its own inside that one unless its name is empty. */
	let creating = $state(false);
	let name = $state('');
	let error = $state<string | null>(null);
	let busy = $state(false);
	/** Only the last folder asked for is shown. */
	let turn = 0;

	export function show(create = false) {
		error = null;
		creating = create;
		name = '';
		dialog.showModal();
		void go(list?.path);
	}

	async function go(to?: string) {
		const mine = ++turn;
		error = null;
		try {
			const next = await api.folders(to);
			if (mine !== turn) return;
			list = next;
			path = next.path;
			box?.scrollTo(0, 0);
		} catch (e) {
			if (mine === turn) error = errorMessage(e);
		}
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		turn++;
		busy = true;
		error = null;
		try {
			const folder = creating ? name.trim() : '';
			await open(path, folder || path.trim().replace(/["\\/]+$/, '').split(/[\\/]/).pop() || path, creating ? folder : undefined);
			if (!blocked) dialog.close();
		} catch (err) {
			error = errorMessage(err);
		} finally {
			busy = false;
		}
	}
</script>

<dialog bind:this={dialog} class="panel pg-dialog" aria-labelledby="open-title">
	<form class="pg-form" onsubmit={submit}>
		<h2 id="open-title">{creating ? 'New project' : 'Open folder'}</h2>
		<p class="muted">{#if creating}Choose where it goes. It opens in a new tab, where you say what you are going to create.{:else}Choose the folder of your project. If it has no <code>_projectbook</code> yet, Projectbook helps you create it.{/if}</p>
		<label class="pg-field">
			<span>{creating ? 'Where' : 'Folder'}</span>
			<!-- svelte-ignore a11y_autofocus -->
			<input class="input" bind:value={path} required autofocus autocomplete="off" spellcheck="false" placeholder="Paste a path or choose below" onchange={() => path.trim() && go(path)} />
		</label>
		{#if list}
			<div class="folders">
				<button type="button" class="row up" disabled={list.parent === null} onclick={() => go(list?.parent ?? undefined)}><ArrowUp size={16} /> <span>Up one folder</span></button>
				<ul bind:this={box} aria-label={list.path ? `Folders in ${list.path}` : 'Drives'}>
					{#each list.folders.slice(0, limit) as f (f.path)}
						<li><button type="button" class="row" onclick={() => go(f.path)}><Folder size={16} /> <span>{f.name}</span>{#if f.hasProject}<span class="mark" title="It already has a project"><Logo size={16} /> Projectbook</span>{/if}</button></li>
					{:else}<li class="muted none">No folders inside</li>{/each}
					{#if limit < list.folders.length}<li><More bind:limit step={STEP} /></li>{/if}
				</ul>
			</div>
		{:else if !error}<Skeleton shape="lines" count={6} />{/if}
		{#if creating}
			<label class="pg-field">
				<span>Name of its folder</span>
				<input class="input" bind:value={name} autocomplete="off" spellcheck="false" placeholder="Empty to use the folder chosen above" />
			</label>
		{/if}
		{#if blocked}<p role="status">The browser did not allow a new tab. <a href={blocked.url} target="_blank" rel="noopener">Open {blocked.name}</a></p>{/if}
		{#if error}<p class="error-text" role="alert">{error}</p>{/if}
		<div class="pg-actions end">
			<button type="button" class="btn" onclick={() => dialog.close()}>Cancel</button>
			<button class="btn primary" disabled={busy || !path.trim()}>{busy ? 'Opening…' : creating ? 'Create in a new tab' : 'Open in a new tab'}</button>
		</div>
	</form>
</dialog>

<style>
	.pg-dialog { width: min(560px, calc(100vw - 32px)); }
	p { overflow-wrap: anywhere; }
	.folders { min-width: 0; border: 1px solid var(--border); border-radius: var(--radius-sm); }
	ul { height: min(300px, 34dvh); margin: 0; padding: 4px; overflow-y: auto; list-style: none; }
	.row {
		display: flex; align-items: center; gap: 10px; width: 100%; min-height: 34px; padding: 0 10px; text-align: left; cursor: pointer;
		background: none; border: 0; border-radius: var(--radius-sm);
	}
	.row:hover:not(:disabled) { background: var(--bg-hover); }
	.row:disabled { opacity: 0.5; cursor: default; }
	.row > :global(svg) { flex: none; color: var(--text-dim); }
	.row > span:first-of-type { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.up { border-bottom: 1px solid var(--border); border-radius: 0; }
	.mark { display: flex; flex: none; align-items: center; gap: 5px; margin-left: auto; font-size: 13px; color: var(--accent-text); }
	.none { padding: 6px 10px; }
</style>
