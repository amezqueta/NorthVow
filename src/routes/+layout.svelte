<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { MessageSquare } from '@lucide/svelte';
	import ChatPanel from '#lib/components/ChatPanel.svelte';
	import { homeOf, SECTIONS, TOOLS } from '#lib/components/sections.ts';
	import Logo from '#lib/components/Logo.svelte';
	import StatusBar from '#lib/components/StatusBar.svelte';
	import { api } from '#lib/api.ts';
	import { sectionOf } from '#lib/panes.ts';
	import { panes } from '#lib/state/panes.svelte.ts';
	import { chat } from '#lib/components/chat/chat.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	/** The menu changes the first pane; the others carry their own icons. */
	const current = $derived(homeOf(sectionOf(panes.main.at)));
	const counts = $derived<Record<string, number>>({ '/review': review.proposals.length, '/questions': project.questions.length });

	// When a document changes, a notice may stop fitting.
	$effect(() => {
		if (project.revision) void review.load();
	});

	onMount(() => {
		const disconnect = review.connect();
		project.refresh();
		// Picks up what was edited outside (editor, Git) when returning to the window.
		const onFocus = () => project.refresh();
		window.addEventListener('focus', onFocus);
		return () => {
			window.removeEventListener('focus', onFocus);
			disconnect();
		};
	});
</script>

<svelte:head>
	<title>{project.info?.name ?? 'NorthVow'}</title>
</svelte:head>

<div class={['app', { 'chat-open': chat.visible }]}>
	<header>
		<a class="brand" href="/" data-menu aria-label="Go to the map"><Logo /></a>
		<strong>{project.info?.name ?? 'NorthVow'}</strong>
		{#if project.info?.type}<span class="meta">{project.info.type}</span>{/if}
		<button class="btn toggle" aria-pressed={chat.visible} onclick={() => (chat.visible = !chat.visible)}><MessageSquare size={17} /> Chat</button>
	</header>

	<nav aria-label="Main" data-menu>
		{#each SECTIONS as { href, label, icon: Icon } (href)}
			{const count = $derived(counts[href] ?? 0)}
			<a {href} title={label} aria-current={current === href ? 'page' : undefined}>
				<Icon size={18} /> <span>{label}</span>
				{#if count}<b class={{ strong: href === '/review' }}>{count}<span class="sr"> pending</span></b>{/if}
			</a>
		{/each}
		<hr />
		{#each TOOLS as { href, label, icon: Icon } (href)}
			<a class="minor" {href} title={label} aria-current={current === href ? 'page' : undefined}><Icon size={17} /> <span>{label}</span></a>
		{/each}
	</nav>

	<main>
		{#if project.error}
			<div class="load-error" role="alert">
				<p>The project could not be read: {project.error}</p>
				<button class="btn" onclick={() => project.refresh()}>Retry</button>
			</div>
		{/if}
		<div class="content">{@render children()}</div>
	</main>

	<!-- Hidden without being unmounted so as not to cut off an answer in progress. -->
	<aside aria-label="Chat with AI" hidden={!chat.visible}><ChatPanel /></aside>
	<div class="status"><StatusBar /></div>
</div>

<style>
	.app {
		display: grid; height: 100dvh; overflow: hidden;
		grid-template: 52px minmax(0, 1fr) auto / 208px minmax(0, 1fr);
		grid-template-areas: 'head head' 'nav main' 'status status';
	}
	.app.chat-open {
		grid-template-columns: 208px minmax(0, 1fr) 360px;
		grid-template-areas: 'head head head' 'nav main chat' 'status status status';
	}
	header { grid-area: head; display: flex; align-items: center; gap: 12px; padding: 0 16px; border-bottom: 1px solid var(--border); }
	header strong { font-size: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.brand { display: flex; }
	.meta { color: var(--text-dim); font-size: 14px; white-space: nowrap; }
	.toggle { margin-left: auto; }
	.toggle[aria-pressed='true'] { background: var(--accent-soft); border-color: var(--accent-strong); }
	nav { grid-area: nav; display: flex; flex-direction: column; gap: 4px; padding: 12px 8px; overflow-y: auto; border-right: 1px solid var(--border); }
	nav a {
		display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 0 12px; color: var(--text);
		text-decoration: none; border: 1px solid transparent; border-radius: var(--radius-sm);
	}
	nav a > :global(svg) { flex: none; }
	nav a:hover { background: var(--bg-raised); }
	nav a[aria-current] { background: var(--accent-soft); border-color: var(--accent-strong); }
	nav b { min-width: 20px; margin-left: auto; padding: 0 5px; font-size: 12px; line-height: 20px; text-align: center; background: var(--border-strong); border-radius: 10px; }
	nav b.strong { background: var(--warn); color: var(--bg); }
	nav hr { flex: none; width: calc(100% - 16px); margin: auto 8px 8px; border: 0; border-top: 1px solid var(--border); }
	nav .minor { min-height: 36px; font-size: 14px; color: var(--text-dim); }
	.status { grid-area: status; min-width: 0; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	main { grid-area: main; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
	.content { flex: 1; min-height: 0; }
	.load-error { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 20px; border-bottom: 1px solid var(--danger); }
	.load-error p { margin: 0; }
	aside { grid-area: chat; min-height: 0; border-left: 1px solid var(--border); background: var(--bg-panel); }
	aside[hidden] { display: none; }

	@media (max-width: 1099px) {
		.app, .app.chat-open { grid-template-columns: 56px minmax(0, 1fr); grid-template-areas: 'head head' 'nav main' 'status status'; }
		nav a { position: relative; justify-content: center; padding: 0; }
		nav a > span { display: none; }
		nav b { position: absolute; top: 2px; right: 0; margin: 0; min-width: 16px; padding: 0 3px; font-size: 11px; line-height: 16px; }
		aside { position: fixed; inset: 52px 0 40px auto; width: min(360px, 100vw); z-index: 20; }
	}
</style>