<script lang="ts">
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { Check, CircleQuestionMark, ListTree, Pencil, Plus, Search, TriangleAlert, X } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import NewProject from '#lib/components/pages/NewProject.svelte';
	import FolderDialog from '#lib/components/pages/FolderDialog.svelte';
	import FolderList from '#lib/components/map/FolderList.svelte';
	import MapCanvas from '#lib/components/map/MapCanvas.svelte';
	import NodeView from '#lib/components/map/NodeView.svelte';
	import { setMapView } from '#lib/components/map/view.svelte.ts';
	import { above, inConflict, nodeFor, statesOf, VARIABLES, type MapNode } from '#lib/components/map/tree.ts';
	import { valueText } from '#lib/components/pages/variables.ts';
	import { mapPage, pageOf, pointTo } from '#lib/doc.ts';
	import { getHere } from '#lib/state/panes.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import type { SearchHit } from '#lib/types.ts';

	const here = getHere();
	const mapView = setMapView();
	let dialog = $state<FolderDialog>();
	let canvas = $state<MapCanvas>();
	let width = $state(0);

	const root = $derived(project.tree);
	const conflicts = $derived(inConflict(project.nodes, review.proposals, mapView.closed));
	const states = $derived(statesOf(project.nodes, conflicts, project.variables.length));
	const count = $derived.by(() => {
		const kinds = [...states.values()].map((s) => s.kind);
		return { written: kinds.filter((k) => k === 'written').length, empty: kinds.filter((k) => k === 'empty').length, conflict: review.conflicts.length };
	});
	const FILTERS = $derived([
		{ kind: 'written' as const, icon: Check, text: 'written' },
		{ kind: 'empty' as const, icon: Pencil, text: 'empty' },
		{ kind: 'conflict' as const, icon: TriangleAlert, text: count.conflict === 1 ? 'conflict' : 'conflicts' }
	]);
	/** What is open goes in the direction: back and forward walk what has been read. */
	const asked = $derived(here.url.searchParams.get('open'));
	const selected = $derived(asked === null ? null : nodeFor(project.nodes, asked));
	const side = $derived(!selected ? 0 : mapView.wide || width < 760 ? width : Math.min(520, Math.round(width * 0.46)));

	$effect.pre(() => {
		if (project.info && !project.info.missing) mapView.open(project.info.name);
	});
	// What opens from a link may be in a folded folder.
	$effect(() => {
		if (selected) for (const id of above(project.nodes, selected.id)) mapView.closed.delete(id);
	});

	const open = (node: MapNode) => here.goto(node.href);

	function toggle(node: MapNode) {
		mapView.toggle(node.id);
		mapView.save();
	}

	// --- Search ---

	let query = $state('');
	let hits = $state.raw<SearchHit[] | null>(null);
	let searchError = $state(false);
	let input = $state<HTMLInputElement>();

	$effect(() => {
		const text = query.trim();
		void project.revision;
		if (!text) {
			hits = null;
			return;
		}
		let stale = false;
		const timer = setTimeout(async () => {
			try {
				const list = await api.search(text);
				if (!stale) [hits, searchError] = [list, false];
			} catch {
				if (!stale) [hits, searchError] = [[], true];
			}
		}, 150);
		return () => {
			stale = true;
			clearTimeout(timer);
		};
	});

	/** One result per card, with the first matching line. */
	const results = $derived.by(() => {
		const out = new Map<string, { node: MapNode | null; hit: SearchHit; href: string }>();
		for (const hit of hits ?? []) {
			const node = nodeFor(project.nodes, hit.path);
			const key = node?.id ?? hit.path;
			const old = out.get(key);
			const href = node?.id === VARIABLES ? node.href : hit.kind === 'content' ? pointTo(hit.path, hit.snippet) : (node?.href ?? pageOf(hit.path));
			if (!old) out.set(key, { node, hit, href });
			else if (old.hit.kind !== 'content' && hit.kind === 'content') Object.assign(old, { hit, href });
		}
		return [...out.values()];
	});
	const found = $derived(
		hits ? new Set(results.flatMap((r) => r.node?.id ?? []))
		: mapView.only ? new Set([...states].filter(([, s]) => s.kind === mapView.only).map(([id]) => id))
		: null
	);
	const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	function excerpt(node: MapNode | null, hit: SearchHit): string {
		if (node?.id === VARIABLES) {
			const terms = fold(query).split(/\s+/);
			const keys = project.variables.filter((v) => terms.every((t) => fold(`${v.key} ${v.description} ${valueText(v)}`).includes(t)));
			return keys.map((v) => `${v.key} = ${valueText(v) || 'no value'}${v.unit ? ` ${v.unit}` : ''}`).join(', ') || node.description;
		}
		return hit.kind === 'content' ? project.show(hit.snippet.replace(/^\s*(?:[-*+]|#+|\d+\.)\s+/, '')) : (node?.description ?? '');
	}
	/** When searching everything is visible, including folded. */
	const NONE: ReadonlySet<string> = new Set();
	const closed = $derived(found ? NONE : mapView.closed);

	function onkeydown(e: KeyboardEvent) {
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && side !== width && here.active && root && !document.querySelector('dialog[open]')) {
			e.preventDefault();
			input?.focus();
			input?.select();
		}
	}

	function clear() {
		query = '';
		input?.focus();
	}
</script>

<svelte:window {onkeydown} />

{#if project.info?.missing}
	<NewProject />
{:else if root}
	<div class="view" bind:clientWidth={width}>
		<MapCanvas
			bind:this={canvas} {root} {closed} {states} {found} selected={selected?.id ?? null} covered={side ? side + 12 : 0}
			onselect={open} ontoggle={toggle} onadd={(n) => dialog?.create(n.id)}
		/>

		<div class="top" hidden={side === width} style:right={`${side ? side + 24 : 14}px`}>
		<div class="row">
			<div class="search">
				<div class="box panel">
					<Search size={17} aria-hidden="true" />
					<input
						bind:this={input} bind:value={query} type="text" placeholder="Search the whole project" aria-label="Search the whole project" title="Ctrl+F" autocomplete="off" spellcheck="false"
						onkeydown={(e) => {
							if (e.key === 'Escape' && query) { e.preventDefault(); clear(); }
							if (e.key === 'Enter' && results[0]) void here.goto(results[0].href);
						}}
					/>
					{#if query}<button class="btn icon ghost" aria-label="Clear the search" onclick={clear}><X size={15} /></button>{/if}
				</div>
				{#if hits}
					<div class="hits panel">
						<p role="status">{searchError ? 'The search could not be run. Try again.' : results.length ? `${results.length === 1 ? '1 place' : `${results.length} places`}` : 'It does not appear in the project.'}</p>
						{#if results.length}
							<ul>
								{#each results as r (r.href)}
									<li><a href={r.href} aria-current={!!r.node && r.node.id === selected?.id}><b>{r.node?.title ?? r.hit.title}</b><small>{excerpt(r.node, r.hit)}</small></a></li>
								{/each}
							</ul>
						{/if}
					</div>
				{/if}
			</div>
			<button class="btn" aria-pressed={mapView.list} title="Folder list" onclick={() => { mapView.list = !mapView.list; mapView.save(); }}><ListTree size={17} /> <span>List</span></button>
			{#if !hits}
				<div class="counts" role="group" aria-label="Project state">
					{#each FILTERS as { kind, icon: Icon, text } (kind)}
						<button class={['count', kind]} aria-pressed={mapView.only === kind} disabled={!count[kind] && mapView.only !== kind} aria-label={`${count[kind]} ${text}`} title={`Show only ${text}`} onclick={() => (mapView.only = mapView.only === kind ? null : kind)}><Icon size={15} /> <b>{count[kind]}</b> <span>{text}</span></button>
					{/each}
					<a class="count question" href="/questions" title="Unanswered questions"><CircleQuestionMark size={15} /> <b>{project.questions.length}</b> <span>{project.questions.length === 1 ? 'question' : 'questions'}</span></a>
				</div>
			{/if}
			<button class="btn primary" onclick={() => dialog?.create()}><Plus size={17} /> <span>New folder</span></button>
		</div>
		</div>

		{#if mapView.list && !hits}
			<div class="list">
				<FolderList {root} closed={mapView.closed} {conflicts} selected={selected?.id ?? null} ontoggle={toggle} onselect={open} />
			</div>
		{/if}
		{#if !root.children.some((c) => c.folder)}
			<p class="hint">There are no folders yet. Create the first one to start shaping the project.</p>
		{/if}
		{#if selected}
			<div class={['side', { full: side === width }]} style:width={`${side}px`}>{#key selected.id}<NodeView node={selected} />{/key}</div>
		{:else if asked !== null}
			<div class="gone panel" role="status"><p>"{asked}" no longer exists.</p><a class="btn" href="/">Got it</a></div>
		{/if}
	</div>
	<FolderDialog bind:this={dialog} ondone={(p) => here.goto(mapPage(p))} />
{:else if !project.error}
	<Skeleton shape="map" count={6} label="Loading the map" />
{/if}

<style>
	.view { position: relative; height: 100%; overflow: hidden; }
	.top { position: absolute; z-index: 2; top: 12px; left: 14px; display: grid; gap: 8px; pointer-events: none; container: barra / inline-size; }
	.top[hidden] { display: none; }
	.row { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
	.row > * { pointer-events: auto; }
	.row > .btn, .counts { flex: none; }
	.search { position: relative; flex: 0 1 340px; min-width: 130px; }
	.row > .primary { margin-left: auto; }
	.box { display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 4px 0 12px; border-color: var(--border-strong); color: var(--text-dim); }
	.box:focus-within { border-color: var(--accent); }
	.box > :global(svg) { flex: none; }
	.box input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: none; color: var(--text); }
	.box input::placeholder { color: var(--text-faint); }
	.box .btn { width: 28px; min-height: 28px; }
	.top .btn[aria-pressed='true'] { background: var(--accent-soft); border-color: var(--accent); }
	.hits { position: absolute; top: 44px; left: 0; width: max(100%, 280px); max-height: min(420px, 60vh); overflow-y: auto; border-color: var(--border-strong); box-shadow: 0 12px 30px rgb(0 0 0 / 0.4); }
	.hits p { margin: 0; padding: 9px 14px; font-size: 13px; color: var(--text-dim); }
	.hits ul { margin: 0; padding: 0 6px 6px; list-style: none; }
	.hits a { display: block; padding: 7px 8px; color: var(--text); text-decoration: none; border-radius: var(--radius-sm); overflow-wrap: anywhere; }
	.hits a:hover { background: var(--bg-hover); }
	.hits a[aria-current='true'] { background: var(--accent-soft); }
	.hits b { font-weight: 600; }
	.hits small { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; font-size: 13px; color: var(--text-dim); }
	/* A thin line separates them from what changes the view. */
	.counts { display: flex; gap: 6px; margin-left: 4px; padding-left: 12px; border-left: 1px solid var(--border-strong); }
	.count { display: inline-flex; align-items: center; gap: 7px; min-height: 38px; padding: 0 11px; font-size: 14px; color: var(--text); text-decoration: none; background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius-sm); cursor: pointer; }
	.count:hover:not(:disabled) { background: var(--bg-hover); }
	.count:disabled { color: var(--text-dim); cursor: default; }
	.count > :global(svg) { color: var(--c); }
	.count[aria-pressed='true'] { border-color: var(--c); box-shadow: inset 0 0 0 1px var(--c); }
	.written { --c: var(--ok); } .empty { --c: var(--warn); } .conflict { --c: var(--danger); } .question { --c: var(--accent-text); }
	.list { position: absolute; z-index: 1; top: 62px; bottom: 66px; left: 14px; width: 240px; }
	.side { position: absolute; top: 0; right: 0; bottom: 0; max-width: 100%; padding: 12px 12px 12px 0; }
	.side.full { padding-left: 12px; }
	.hint { position: absolute; left: 50%; top: 60%; translate: -50% 0; margin: 0; color: var(--text-dim); text-align: center; pointer-events: none; }
	.gone { position: absolute; left: 50%; bottom: 20px; translate: -50% 0; display: flex; align-items: center; gap: 14px; padding: 10px 14px; }
	.gone p { margin: 0; }
	@container panel (max-width: 760px) {
		.box .btn { width: 28px; min-height: 28px; }
	}
	@container barra (max-width: 1080px) {
		.count { gap: 5px; padding: 0 9px; }
		.count > span { display: none; }
	}
	@container barra (max-width: 860px) {
		.top .row > .btn { width: 38px; min-height: 38px; padding: 0; }
		.top .btn > span { display: none; }
	}
	@container barra (max-width: 480px) {
		.row { flex-wrap: wrap; }
		.search { flex: 1 1 0; }
		.counts { order: 1; width: 100%; margin: 0; padding: 0; border: 0; }
		.count { min-height: 32px; }
	}
</style>