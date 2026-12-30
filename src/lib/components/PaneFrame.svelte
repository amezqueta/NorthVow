<script lang="ts">
	import type { Component } from 'svelte';
	import { Columns2, Rows2, X } from '@lucide/svelte';
	import { MAX_PANES, type Leaf } from '#lib/panes.ts';
	import { findText, phrases, pointAt } from '#lib/point.ts';
	import { Here, panes, setHere } from '#lib/state/panes.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import ReviewView from '#lib/views/ReviewView.svelte';
	import SearchView from '#lib/views/SearchView.svelte';
	import DebugView from '#lib/views/DebugView.svelte';
	import DesignView from '#lib/views/DesignView.svelte';
	import DocumentView from '#lib/views/DocumentView.svelte';
	import GalleryView from '#lib/views/GalleryView.svelte';
	import HandoffView from '#lib/views/HandoffView.svelte';
	import ReadView from '#lib/views/ReadView.svelte';
	import MapView from '#lib/views/MapView.svelte';
	import QuestionsView from '#lib/views/QuestionsView.svelte';
	import ProjectView from '#lib/views/ProjectView.svelte';
	import RulesView from '#lib/views/RulesView.svelte';
	import SettingsView from '#lib/views/SettingsView.svelte';
	import VariablesView from '#lib/views/VariablesView.svelte';
	import MarkButton from './MarkButton.svelte';
	import { homeOf, SECTIONS, TOOLS } from './sections.ts';

	let { leaf, main, count }: { leaf: Leaf; main: boolean; count: number } = $props();

	const VIEWS: Record<string, Component> = {
		'/': MapView, '/read': ReadView, '/gallery': GalleryView, '/variables': VariablesView, '/review': ReviewView, '/questions': QuestionsView, '/search': SearchView,
		'/handoff': HandoffView, '/debug': DebugView, '/settings': SettingsView, '/document': DocumentView, '/design': DesignView, '/project': ProjectView, '/rules': RulesView
	};
	const ALL = [...SECTIONS, ...TOOLS];

	// svelte-ignore state_referenced_locally (each pane keeps its id)
	const here = new Here(leaf.id, () => leaf.at);
	setHere(here);

	const View = $derived(VIEWS[here.section]);
	const current = $derived(homeOf(here.section));
	const label = $derived(ALL.find((s) => s.href === current)?.label ?? 'Pane');
	let content = $state<HTMLElement>()!;

	// The exact point a link points to: something named, a phrase, or a title.
	$effect(() => {
		void panes.calls[leaf.id];
		const url = new URL(leaf.at, 'http://x');
		const quote = url.searchParams.get('quote');
		if (quote) return pointAt(content, () => named(quote) ?? quoted(quote));
		if (url.hash) return pointAt(content, () => anchor(url.hash));
	});

	const named = (name: string) => content.querySelector(`[data-point="${CSS.escape(name)}"]`);
	const anchor = (hash: string) => content.querySelector(`#${CSS.escape(decodeURIComponent(hash.slice(1)))}`);
	function quoted(quote: string) {
		const places = [...content.querySelectorAll('[data-text]')];
		for (const phrase of phrases(quote, (l) => project.show(l))) {
			for (const place of places) {
				const range = findText(place, phrase);
				if (range) return range;
			}
		}
		return null;
	}

	let stop: (() => void) | undefined;
	export function toAnchor(hash: string) {
		stop?.();
		stop = pointAt(content, () => anchor(hash));
	}
	$effect(() => () => stop?.());
</script>

<div class="strip">
	{#if main}<span class="label">{label}</span>
	{:else}
		<nav aria-label="Section of this pane">
			{#each ALL as { href, label, icon: Icon } (href)}
				<button class="tool" aria-label={label} title={label} aria-current={current === href ? 'page' : undefined} onclick={() => panes.go(leaf.id, href)}><Icon size={16} /></button>
			{/each}
		</nav>
	{/if}
	{#if count < MAX_PANES}
		<button class="tool" aria-label="Split side by side" title="Split side by side" onclick={() => panes.split(leaf.id, 'row')}><Columns2 size={16} /></button>
		<button class="tool" aria-label="Split top and bottom" title="Split top and bottom" onclick={() => panes.split(leaf.id, 'column')}><Rows2 size={16} /></button>
	{/if}
	{#if count > 1}<button class="tool" aria-label="Close this pane" title="Close this pane" onclick={() => panes.close(leaf.id)}><X size={16} /></button>{/if}
</div>
{#if project.info?.missing && here.section !== '/'}
	<div class="missing"><p>This project has not been created yet.</p><a class="btn" href="/">Create it</a></div>
{/if}
<MarkButton area={content} />
<div class="content" bind:this={content}>
	{#if View}<View />
	{:else}<div class="page"><div class="page-head"><h1>This page does not exist</h1></div><a class="btn" href="/">Go to the map</a></div>{/if}
</div>

<style>
	.strip { flex: none; display: flex; align-items: center; gap: 2px; height: 36px; padding: 0 6px 0 14px; border-bottom: 1px solid var(--border); background: var(--bg-panel); }
	.label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; color: var(--text-dim); }
	nav { flex: 1; display: flex; gap: 2px; min-width: 0; margin-left: -8px; overflow-x: auto; scrollbar-width: none; }
	.tool { flex: none; display: grid; place-items: center; width: 30px; height: 28px; padding: 0; color: var(--text-dim); background: none; border: 1px solid transparent; border-radius: 6px; cursor: pointer; }
	.tool:hover { color: var(--text); background: var(--bg-hover); }
	.tool:focus-visible { outline-offset: -2px; }
	.tool[aria-current] { color: var(--text); background: var(--accent-soft); border-color: var(--accent-strong); }
	.content { flex: 1; min-height: 0; container: panel / size; }
	.missing { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 20px; border-bottom: 1px solid var(--warn); }
	.missing p { margin: 0; }
</style>