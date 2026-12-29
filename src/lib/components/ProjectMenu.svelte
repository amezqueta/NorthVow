<script lang="ts">
	import './pages/pages.css';
	import { onMount } from 'svelte';
	import { ChevronDown, FolderOpen, X } from '@lucide/svelte';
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
	async function open(path: string, label: string): Promise<void> {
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
			const { url } = await api.openProject(path);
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
		<p class="here"><span class="muted">Open here</span> <span class="path" title={list.current.path}>{list.current.path}</span></p>
		{#if list.recent.length}
			<h2>Recent</h2>
			<ul>
				{#each list.recent as { path, name } (path)}
					<li>
						<button class="project" disabled={!!opening} onclick={() => openRecent(path, name)}><span>{name}</span> <span class="path" title={path}>{path}</span></button>
						<button class="btn ghost icon" aria-label={`Remove ${name} from the list`} title="Remove from the list. The project stays as it is" onclick={() => forget(path)}><X size={16} /></button>
					</li>
				{/each}
			</ul>
		{/if}
	{:else if !error}<p class="muted">Loading…</p>{/if}
	<p class="state" role="status">
		{#if opening}Opening {opening}…{:else if blocked}The browser did not allow a new tab. <a href={blocked.url} target="_blank" rel="noopener">Open {blocked.name}</a>{/if}
	</p>
	{#if error}<p class="error-text" role="alert">{error}</p>{/if}
	<button class="btn folder" disabled={!!opening} onclick={() => { menu.hidePopover(); dialog.show(); }}><FolderOpen size={17} /> Open folder…</button>
</div>

<OpenFolderDialog bind:this={dialog} {open} {blocked} />

<style>
	.name {
		display: flex; align-items: center; gap: 6px; min-width: 0; min-height: 36px; margin-left: -8px; padding: 0 8px; cursor: pointer;
		background: none; border: 1px solid transparent; border-radius: var(--radius-sm);
	}
	.name:hover, .name:has(+ :popover-open) { background: var(--bg-hover); }
	.name strong { font-size: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.name > :global(svg) { flex: none; color: var(--text-dim); }
	#projects {
		position: fixed; inset: 50px auto auto 48px; width: min(420px, calc(100vw - 64px)); max-height: calc(100dvh - 66px); padding: 12px;
		overflow-y: auto; color: var(--text); border-color: var(--border-strong); box-shadow: 0 12px 32px rgb(0 0 0 / 0.5);
	}
	p { margin: 0; }
	#projects > p { padding: 0 8px; overflow-wrap: anywhere; }
	.here { display: grid; }
	.here .muted, h2 { font-size: 13px; }
	h2 { margin: 14px 8px 4px; font-weight: 400; color: var(--text-dim); }
	ul { margin: 0; padding: 0; list-style: none; }
	li { display: flex; align-items: center; gap: 4px; }
	.project {
		display: grid; flex: 1; min-width: 0; padding: 6px 8px; text-align: left; cursor: pointer;
		background: none; border: 0; border-radius: var(--radius-sm);
	}
	.project:hover:not(:disabled) { background: var(--bg-hover); }
	.project:disabled { opacity: 0.5; cursor: default; }
	.project span, .here .path { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.state:not(:empty) { margin-top: 8px; }
	.folder { width: 100%; margin-top: 12px; }
</style>
