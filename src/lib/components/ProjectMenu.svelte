<script lang="ts">
	import './pages/pages.css';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { onMount } from 'svelte';
	import { ChevronDown, Folder, FolderOpen, Plus, X } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import type { Projects } from '#lib/projects.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import OpenFolderDialog from './OpenFolderDialog.svelte';
	import { errorMessage } from './pages/util.ts';

	let list = $state.raw<Projects | null>(null);
	let error = $state<string | null>(null);
	/** Name of the project whose server is starting. */
	let opening = $state<string | null>(null);
	/** Open, but the browser did not allow the tab. */
	let blocked = $state<{ name: string; url: string } | null>(null);
	let menu: HTMLDivElement;
	let button: HTMLButtonElement;
	let dialog: OpenFolderDialog;

	const name = $derived(project.info?.name ?? 'Projectbook');

	/** Two projects with the same name are told apart by their folder. */
	const alike = (label: string) => [list!.current, ...list!.recent].filter((p) => p.name === label).length > 1;

	async function load() {
		try {
			list = await api.projects();
		} catch (e) {
			error = `The projects could not be read: ${errorMessage(e)}`;
		}
	}
	// From the start, so that this project is in the list of the others.
	onMount(load);

	function ontoggle(e: ToggleEvent) {
		if (e.newState !== 'open') return;
		error = blocked = null;
		void load();
	}

	/** Call it from a click: the browser only allows a new tab at that moment, before knowing its address. */
	async function open(path: string, label: string, create?: string): Promise<void> {
		const tab = window.open('about:blank', '_blank');
		if (tab) {
			tab.opener = null;
			tab.document.title = label;
			tab.document.body.style.cssText = 'margin:0;display:grid;place-items:center;height:100vh;background:#0b0b18;color:#b3afcb;font:15px system-ui,sans-serif';
			tab.document.body.textContent = `Opening ${label}…`;
		}
		opening = label;
		error = blocked = null;
		try {
			const { url } = await api.openProject(path, create);
			if (tab) tab.location.replace(url);
			else blocked = { name: label, url };
			void load();
		} catch (e) {
			tab?.close();
			throw e;
		} finally {
			opening = null;
		}
	}

	async function openRecent(path: string, label: string) {
		try {
			await open(path, label);
			if (!blocked) menu.hidePopover();
		} catch (e) {
			error = errorMessage(e);
		}
	}

	async function forget(path: string) {
		error = null;
		try {
			list = await api.forgetProject(path);
			button.focus();
		} catch (e) {
			error = `It was not removed from the list: ${errorMessage(e)}`;
		}
	}
</script>

<button bind:this={button} class="name" popovertarget="projects" title="Open another project"><strong>{name}</strong> <ChevronDown size={16} aria-hidden="true" /></button>

<div bind:this={menu} id="projects" class="panel" popover {ontoggle} role="group" aria-label="Projects">
	{#if list}
		<h2>Open</h2>
		<p class="here" title={list.current.path}><Folder size={16} color="var(--accent-text)" aria-hidden="true" /> <strong>{name}</strong> <span class="muted">this one</span></p>
		{#if list.recent.length}
			<h2>Recent</h2>
			<ul>
				{#each list.recent as { path, name } (path)}
					<li>
						<button class="project" title={path} disabled={!!opening} onclick={() => openRecent(path, name)}><span>{name}</span>{#if alike(name)} <span class="path">{path}</span>{/if}</button>
						<button class="btn ghost icon" aria-label={`Remove ${name} from the list`} title="Remove from the list. The project stays as it is" onclick={() => forget(path)}><X size={14} /></button>
					</li>
				{/each}
			</ul>
		{/if}
	{:else if !error}<Skeleton shape="lines" count={3} />{/if}
	<p class="state" role="status">
		{#if opening}Opening {opening}…{:else if blocked}The browser did not allow a new tab. <a href={blocked.url} target="_blank" rel="noopener">Open {blocked.name}</a>{/if}
	</p>
	{#if error}<p class="error-text" role="alert">{error}</p>{/if}
	<div class="more">
		<button class="folder" disabled={!!opening} onclick={() => { menu.hidePopover(); dialog.show(); }}><FolderOpen size={16} aria-hidden="true" /> Open folder…</button>
		<button class="folder" disabled={!!opening} onclick={() => { menu.hidePopover(); dialog.show(true); }}><Plus size={16} aria-hidden="true" /> New…</button>
	</div>
</div>

<OpenFolderDialog bind:this={dialog} {open} {blocked} />

<style>
	.name {
		display: flex; align-items: center; gap: 6px; min-width: 0; min-height: 36px; padding: 0 10px; cursor: pointer;
		background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius);
	}
	.name:hover, .name:has(+ :popover-open) { background: var(--bg-hover); }
	.name strong { font-size: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.name > :global(svg) { flex: none; color: var(--text-dim); }
	#projects {
		position: fixed; inset: 50px auto auto 48px; width: min(300px, calc(100vw - 64px)); max-height: calc(100dvh - 66px); padding: 0;
		overflow-y: auto; color: var(--text); border-color: var(--border-strong); box-shadow: 0 12px 32px rgb(0 0 0 / 0.5);
	}
	p { margin: 0; }
	#projects > p { padding: 10px 14px; overflow-wrap: anywhere; }
	#projects > .state { padding-block: 0; }
	#projects > .state:not(:empty) { padding-block: 8px; }
	h2 { margin: 0; padding: 10px 14px; font-size: 13px; font-weight: 400; text-transform: uppercase; color: var(--text-dim); }
	.here { display: flex; align-items: center; gap: 8px; font-size: 14px; background: var(--bg-raised); border-block: 1px solid var(--border); }
	.here > :global(svg) { flex: none; }
	.here strong { flex: 1; min-width: 0; }
	.here .muted { font-size: 12px; }
	ul { margin: 0; padding: 0 0 6px; list-style: none; }
	li { display: flex; align-items: center; padding-right: 6px; }
	li:hover { background: var(--bg-hover); }
	li .btn { width: 30px; min-height: 30px; color: var(--text-dim); }
	.project { display: grid; flex: 1; min-width: 0; padding: 8px 14px; font-size: 14px; text-align: left; cursor: pointer; background: none; border: 0; }
	.project:disabled, .folder:disabled { opacity: 0.5; cursor: default; }
	.project span, .here strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.folder {
		display: flex; align-items: center; gap: 8px; width: 100%; padding: 11px 14px; font-size: 14px; font-weight: 600; color: var(--accent-text); cursor: pointer;
		background: none; border: 0;
	}
	.more { padding: 4px 0; border-top: 1px solid var(--border); }
	.folder:hover:not(:disabled) { background: var(--bg-hover); }
	button:focus-visible { outline-offset: -2px; }
</style>
