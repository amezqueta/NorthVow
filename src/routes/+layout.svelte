<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { MessageSquare } from '@lucide/svelte';
	import ChatPanel from '#lib/components/ChatPanel.svelte';
	import { homeOf, SECTIONS, TOOLS } from '#lib/components/sections.ts';
	import Logo from '#lib/components/Logo.svelte';
	import ProjectMenu from '#lib/components/ProjectMenu.svelte';
	import StatusBar from '#lib/components/StatusBar.svelte';
	import { api } from '#lib/api.ts';
	import { sectionOf } from '#lib/panes.ts';
	import { motion } from '#lib/state/motion.svelte.ts';
	import { redoing } from '#lib/state/redoing.svelte.ts';
	import { designing } from '#lib/state/designing.svelte.ts';
	import { panes } from '#lib/state/panes.svelte.ts';
	import { chat } from '#lib/components/chat/chat.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	/** The menu changes the first pane; the others carry their own icons. */
	const current = $derived(homeOf(sectionOf(panes.main.at)));
	const counts = $derived<Record<string, number>>({ '/review': review.waiting.length + review.drawn.length + review.blocks.length, '/questions': project.questions.length });

	// When a document changes, a notice may stop fitting.
	$effect(() => {
		// A question that is not asked takes its finding back to what waits.
		void project.questions.length;
		if (project.revision) void review.load();
	});

	$effect(() => { document.documentElement.dataset.motion = motion.on ? 'on' : 'off'; });
	// A design that waits its turn to be redone.
	$effect(() => { if (!designing.since) void redoing.next(); });

	// --- Width of the chat, remembered in this browser ---

	const CHAT = { key: 'projectbook:chat-width', start: 480, min: 340 };
	let chatWidth = $state(CHAT.start);
	let app: HTMLDivElement;
	/** The menu and something of the section always stay in view. */
	const room = () => Math.max(CHAT.min, innerWidth - (innerWidth < 1100 ? 56 : 208 + 320));
	function widen(width: number) {
		chatWidth = Math.round(Math.min(room(), Math.max(CHAT.min, width)));
		try {
			localStorage.setItem(CHAT.key, String(chatWidth));
		} catch {
			// It is only a convenience.
		}
	}
	function dragChat(e: PointerEvent & { currentTarget: HTMLElement }) {
		if (e.currentTarget.hasPointerCapture(e.pointerId)) widen(app.getBoundingClientRect().right - e.clientX);
	}
	function onChatKey(e: KeyboardEvent) {
		const step = { ArrowLeft: 24, ArrowRight: -24 }[e.key];
		if (!step) return;
		e.preventDefault();
		widen(chatWidth + step);
	}

	onMount(() => {
		try {
			chatWidth = Math.max(CHAT.min, Number(localStorage.getItem(CHAT.key)) || CHAT.start);
		} catch {
			// The usual width.
		}
		void motion.load();
		const disconnect = review.connect(() => void chat.refresh());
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
	<title>{project.info?.name ?? 'Projectbook'}</title>
</svelte:head>

<div class={['app', { 'chat-open': chat.visible }]} bind:this={app} style:--chat={`${chatWidth}px`}>
	<header>
		<a class="brand" href="/" data-menu aria-label="Go to the map"><Logo /></a>
		<ProjectMenu />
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
	<aside aria-label="Chat with AI" hidden={!chat.visible}>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (a separator that moves is a control) -->
		<div class="edge" role="separator" aria-orientation="vertical" aria-label="Width of the chat" aria-valuenow={chatWidth} aria-valuemin={CHAT.min} tabindex="0" title="Drag to change the width. Double click for the usual one"
			onpointerdown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }} onpointermove={dragChat} ondblclick={() => widen(CHAT.start)} onkeydown={onChatKey}></div>
		<ChatPanel />
	</aside>
	<div class="status"><StatusBar /></div>
</div>

<style>
	.app {
		display: grid; height: 100dvh; overflow: hidden;
		grid-template: 52px minmax(0, 1fr) auto / 208px minmax(0, 1fr);
		grid-template-areas: 'head head' 'nav main' 'status status';
	}
	.app.chat-open {
		grid-template-columns: 208px minmax(320px, 1fr) minmax(340px, var(--chat));
		grid-template-areas: 'head head head' 'nav main chat' 'status status status';
	}
	header { grid-area: head; display: flex; align-items: center; gap: 12px; padding: 0 16px; border-bottom: 1px solid var(--border); }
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
	aside { grid-area: chat; position: relative; min-width: 0; min-height: 0; border-left: 1px solid var(--border); background: var(--bg-panel); }
	aside[hidden] { display: none; }
	.edge { position: absolute; inset: 0 auto 0 -5px; z-index: 5; width: 9px; cursor: col-resize; touch-action: none; }
	.edge:hover, .edge:focus-visible { outline: none; background: linear-gradient(to right, transparent 3px, var(--accent) 3px 6px, transparent 6px); }

	@media (max-width: 1099px) {
		.app, .app.chat-open { grid-template-columns: 56px minmax(0, 1fr); grid-template-areas: 'head head' 'nav main' 'status status'; }
		nav a { position: relative; justify-content: center; padding: 0; }
		nav a > span { display: none; }
		nav b { position: absolute; top: 2px; right: 0; margin: 0; min-width: 16px; padding: 0 3px; font-size: 11px; line-height: 16px; }
		aside { position: fixed; inset: 52px 0 40px auto; width: min(var(--chat), 100vw); z-index: 20; }
	}
	/* Without room for a column, the menu is a row of icons under the header. */
	@media (max-width: 860px) {
		.app, .app.chat-open { grid-template: 52px auto minmax(0, 1fr) auto / minmax(0, 1fr); grid-template-areas: 'head' 'nav' 'main' 'status'; }
		header { gap: 8px; padding: 0 12px; }
		.meta { display: none; }
		nav { flex-direction: row; align-items: center; gap: 2px; padding: 8px 10px; overflow: auto hidden; border-right: 0; border-bottom: 1px solid var(--border); }
		nav a { flex: none; gap: 6px; min-width: 44px; padding: 0 10px; }
		nav b { position: static; }
		nav hr { display: none; }
	}
</style>