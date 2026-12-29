<script lang="ts">
	import '#lib/components/pages/pages.css';
	import { onDestroy, untrack } from 'svelte';
	import { api } from '#lib/api.ts';
	import Highlight from '#lib/components/pages/Highlight.svelte';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { mapPage, pageOf, pointTo } from '#lib/doc.ts';
	import { getHere } from '#lib/state/panes.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import type { SearchHit } from '#lib/types.ts';

	const GROUPS = [
		{ kind: 'folder', label: 'Folders' },
		{ kind: 'document', label: 'Documents' },
		{ kind: 'content', label: 'Content' }
	] as const;

	const here = getHere();
	// The URL rules: the field updates it with a delay and the search comes from it.
	const urlQuery = $derived(here.url.searchParams.get('q') ?? '');
	let query = $state(untrack(() => urlQuery));
	let pushed = untrack(() => urlQuery);
	let timer: ReturnType<typeof setTimeout> | undefined;

	let hits = $state.raw<SearchHit[]>([]);
	/** The search that the visible results belong to. */
	let shown = $state('');
	let searching = $state(false);
	let error = $state<string | null>(null);

	$effect(() => {
		if (urlQuery !== pushed) query = pushed = urlQuery;
	});

	function apply() {
		clearTimeout(timer);
		const next = query.trim();
		if (next === pushed) return;
		pushed = next;
		void here.goto(next ? `/search?q=${encodeURIComponent(next)}` : '/search', { replace: true });
	}

	function oninput() {
		clearTimeout(timer);
		timer = setTimeout(apply, 250);
	}

	onDestroy(() => clearTimeout(timer));

	function hrefOf(hit: SearchHit): string {
		if (hit.kind === 'folder') return mapPage(hit.path);
		if (hit.kind === 'document') return pageOf(hit.path);
		const key = hit.path === 'variables.json' ? project.variables.find((v) => hit.snippet.includes(`"${v.key}"`))?.key : undefined;
		return pointTo(hit.path, key ?? (hit.path === 'variables.json' ? '' : hit.snippet));
	}

	let request = 0;
	$effect(() => {
		void project.revision;
		const q = urlQuery.trim();
		untrack(() => search(q));
	});

	async function search(q: string) {
		const id = ++request;
		error = null;
		if (!q) {
			hits = [];
			shown = '';
			searching = false;
			return;
		}
		searching = true;
		try {
			const result = await api.search(q);
			if (id !== request) return;
			hits = result;
			shown = q;
		} catch (e) {
			if (id !== request) return;
			hits = [];
			shown = '';
			error = errorMessage(e);
		}
		searching = false;
	}
</script>

<div class="page">
<div class="page-head">
	<h1>Search</h1>
	<p>Find folders, documents and text inside the files.</p>
</div>

<section class="pg-section" aria-label="Search">
	<form role="search" onsubmit={(e) => { e.preventDefault(); apply(); }}>
		<!-- svelte-ignore a11y_autofocus (it is the main action of the page) -->
		<input class="input" type="search" aria-label="Search in the project" placeholder="Search in the project"
			autocomplete="off" autofocus bind:value={query} {oninput} />
	</form>
	<p class="muted summary" role="status">
		{#if searching && !shown}Searching…{:else if shown}{hits.length === 0
			? `Nothing matches "${shown}".`
			: hits.length === 1 ? '1 result' : `${hits.length} results`}{/if}
	</p>
	{#if error}
		<div class="pg-notice danger" role="alert">
			<p>The search could not be run: {error}</p>
			<button class="btn" onclick={() => search(urlQuery.trim())}>Retry</button>
		</div>
	{/if}

	{#each GROUPS as group (group.kind)}
		{const items = $derived(hits.filter((h) => h.kind === group.kind))}
		{#if items.length}
			<h2 class="group">{group.label} <span class="muted">{items.length}</span></h2>
			<ul class="results panel">
				{#each items as hit, i (i)}
					<li>
						<a href={hrefOf(hit)}>
							<strong><Highlight text={hit.title} query={shown} /></strong>
							<span class="path"><Highlight text={hit.path || '.northvow'} query={shown} />{hit.line ? `, line ${hit.line}` : ''}</span>
							{#if hit.snippet}<span class="snippet"><Highlight text={hit.snippet} query={shown} /></span>{/if}
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	{/each}
</section>
</div>

<style>
	.summary { min-height: 1.5em; margin: 8px 0 0; font-size: 14px; }
	.group { margin: 18px 0 8px; font-size: 16px; }
	.group span { font-weight: 400; }
	.results { margin: 0; padding: 0; list-style: none; overflow: hidden; }
	.results li + li { border-top: 1px solid var(--border); }
	.results a { display: grid; gap: 2px; padding: 11px 16px; color: inherit; text-decoration: none; overflow-wrap: anywhere; }
	.results a:hover { background: var(--bg-hover); }
	.results a:focus-visible { outline-offset: -2px; }
	.snippet { color: var(--text-dim); font-size: 14px; }
</style>