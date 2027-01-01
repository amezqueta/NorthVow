<script lang="ts">
	import '#lib/components/pages/pages.css';
	import More from '#lib/components/More.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { onDestroy, untrack } from 'svelte';
	import { api } from '#lib/api.ts';
	import Highlight from '#lib/components/pages/Highlight.svelte';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { AlignLeft, CircleQuestionMark, FileText, Folder, Search, Table } from '@lucide/svelte';
	import { mapPage, pageOf, pointTo } from '#lib/doc.ts';
	import { leaves } from '#lib/panes.ts';
	import { getHere, panes } from '#lib/state/panes.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import type { SearchHit } from '#lib/types.ts';

	const GROUPS = {
		folder: { label: 'Folders', icon: Folder },
		document: { label: 'Documents', icon: FileText },
		variable: { label: 'Variables', icon: Table },
		question: { label: 'Questions', icon: CircleQuestionMark },
		content: { label: 'Content', icon: AlignLeft }
	} as const;

	const id = $props.id();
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

	/** The type with the best result goes first: they already come by relevance. */
	const groups = $derived([...Map.groupBy(hits, (h) => h.kind)]);
	const opened = $derived(new Set(leaves(panes.tree).map((l) => l.at)));

	function hrefOf(hit: SearchHit): string {
		if (hit.kind === 'folder') return mapPage(hit.path);
		if (hit.kind === 'document') return pageOf(hit.path);
		if (hit.kind === 'question') return `/questions?quote=${encodeURIComponent(hit.title)}`;
		return pointTo(hit.path, hit.kind === 'variable' ? hit.title : hit.snippet);
	}

	/** A line without its list or title mark. */
	const lineOf = (hit: SearchHit) => project.show(hit.snippet.replace(/^(?:[-*]|#{1,6})\s+/, ''));

	/** Where it is: the file and, inside it, the section or the line. */
	const placeOf = (hit: SearchHit) => [
		hit.path || (hit.kind === 'question' ? '' : project.info?.root.name),
		(hit.section && !hit.snippet.endsWith(hit.section) ? hit.section : '') || (hit.line ? `line ${hit.line}` : hit.kind === 'document' && hit.path === 'project.md' ? project.info?.type : '')
	].filter(Boolean).join(' · ');

	/** How many of each type are written. */
	const STEP = 25;
	let limits = $state<Record<string, number>>({});
	$effect(() => {
		void shown;
		limits = {};
	});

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
	<h1 class="sr">Search</h1>
	<form class="panel bar" role="search" onsubmit={(e) => { e.preventDefault(); apply(); }}>
		<Search size={18} aria-hidden="true" />
		<!-- svelte-ignore a11y_autofocus (it is the main action of the page) -->
		<input type="search" aria-label="Search in the project" placeholder="Search in the project"
			autocomplete="off" spellcheck="false" autofocus bind:value={query} {oninput} />
	</form>
	<p class="hint">Search ignores accents and case. A result opens beside, at the phrase found.</p>
	{#if searching && !shown}<Skeleton shape="rows" count={5} label="Searching" />{/if}
	<p class="hint" role="status">
		{#if shown && !hits.length}Nothing matches "{shown}".{:else if shown}<span class="sr">{hits.length === 1 ? '1 result' : `${hits.length} results`}</span>{/if}
	</p>
	{#if error}
		<div class="pg-notice danger" role="alert">
			<p>The search could not be run: {error}</p>
			<button class="btn" onclick={() => search(urlQuery.trim())}>Retry</button>
		</div>
	{/if}

	{#each groups as [kind, items] (kind)}
		{const Icon = $derived(GROUPS[kind].icon)}
		<section aria-labelledby={`${id}-${kind}`}>
			<div class="group"><h2 id={`${id}-${kind}`}>{GROUPS[kind].label}</h2><span>{items.length}</span></div>
			<ul>
				{#each items.slice(0, limits[kind] ?? STEP) as hit, i (i)}
					{const href = $derived(hrefOf(hit))}
					<li>
						<a class={['panel', { open: opened.has(href) }]} {href} aria-current={opened.has(href) ? 'true' : undefined}>
							<Icon size={16} aria-hidden="true" />
							<span class="body">
								{#if kind !== 'content'}<strong><Highlight text={hit.title} query={shown} /></strong>{/if}
								{#if hit.snippet}<span><Highlight text={kind === 'content' ? lineOf(hit) : hit.snippet} query={shown} /></span>{/if}
								{#if placeOf(hit)}<span class="place">{placeOf(hit)}</span>{/if}
							</span>
						</a>
					</li>
				{/each}
				{#if items.length > (limits[kind] ?? STEP)}<li><More bind:limit={() => limits[kind] ?? STEP, (n) => (limits[kind] = n)} step={STEP} /></li>{/if}
			</ul>
		</section>
	{/each}
</div>

<style>
	.page { display: flex; flex-direction: column; align-items: center; gap: 20px; padding-top: clamp(20px, 9cqh, 88px); }
	.page > * { flex: none; width: 100%; max-width: 760px; }
	.bar { display: flex; align-items: center; gap: 12px; padding: 14px 16px; }
	.bar > :global(svg) { flex: none; color: var(--text-dim); }
	.bar:focus-within { border-color: var(--accent); }
	.bar:focus-within > :global(svg) { color: var(--accent); }
	input { flex: 1; min-width: 0; padding: 0; font-size: 17px; background: none; border: 0; outline: none; }
	input::placeholder { color: var(--text-faint); }
	.hint { margin: 0; font-size: 13px; color: var(--text-dim); }
	.hint:empty { display: none; }
	section { display: flex; flex-direction: column; gap: 6px; }
	.group { display: flex; align-items: baseline; gap: 8px; padding: 0 4px; font-size: 12px; color: var(--text-dim); }
	h2 { margin: 0; font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
	ul { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
	a { display: flex; align-items: flex-start; gap: 12px; padding: 12px; font-size: 14px; color: inherit; text-decoration: none; }
	a:hover { background: var(--bg-hover); }
	a > :global(svg) { flex: none; margin-top: 2px; color: var(--text-dim); }
	.open { border-color: var(--accent); }
	.open > :global(svg) { color: var(--accent); }
	.body { display: flex; flex-direction: column; gap: 4px; min-width: 0; overflow-wrap: anywhere; }
	.place { font-size: 13px; color: var(--text-dim); }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
