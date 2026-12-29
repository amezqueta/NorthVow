<script lang="ts">
	import '#lib/components/pages/pages.css';
	import { untrack } from 'svelte';
	import { Network, Pencil } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { INDEX, splitFront, withoutSections } from '#lib/doc.ts';
	import { renderMarkdown } from '#lib/markdown.ts';
	import { resolveRefs } from '#lib/refs.ts';
	import { project } from '#lib/state/project.svelte.ts';

	let texts = $state.raw<Map<string, string> | null>(null);
	let error = $state<string | null>(null);
	let query = $state('');

	let request = 0;
	$effect(() => {
		void project.revision;
		untrack(load);
	});
	async function load() {
		const id = ++request;
		try {
			const list = await api.texts();
			if (id !== request) return;
			texts = new Map(list.map((t) => [t.path, t.text]));
			error = null;
		} catch (e) {
			if (id === request) error = errorMessage(e);
		}
	}

	const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	/** In map order: each folder and, behind it, what it carries inside. */
	const docs = $derived.by(() => {
		const walk = (n: NonNullable<typeof project.tree>): (typeof n)[] => [n, ...n.children.flatMap(walk)];
		if (!project.tree || !texts) return [];
		const terms = fold(query).split(/\s+/).filter(Boolean);
		return walk(project.tree).flatMap((n) => {
			if (!n.doc) return [];
			const raw = resolveRefs(splitFront(texts!.get(n.doc.path) ?? '').body, project.variables);
			const body = withoutSections(raw, [INDEX]).replace(/^\s*#\s.*(\n|$)/, '').trim();
			const all = fold(`${n.title} ${n.description} ${body}`);
			return terms.every((t) => all.includes(t)) ? [{ node: n, path: n.doc.path, body }] : [];
		});
	});
</script>

<div class="page">
	<div class="page-head">
		<h1>Read everything</h1>
		<p>The whole project, in sequence, as the AI that builds it will read it.</p>
	</div>
	{#if error}<div class="pg-notice danger" role="alert"><p>It could not be read: {error}</p><button class="btn" onclick={load}>Retry</button></div>{/if}
	{#if texts}
		<div class="cols">
			<nav aria-label="Content">
				<input class="input" type="search" placeholder="Filter" aria-label="Filter documents by text" bind:value={query} />
				<ul>
					{#each docs as d (d.path)}<li style:padding-left={`${Math.max(0, d.node.depth - 1) * 14}px`}><a class={{ top: d.node.depth < 2 }} href={`#${encodeURIComponent(`doc-${d.path}`)}`}>{d.node.title}</a></li>{/each}
				</ul>
			</nav>
			<div class="docs">
				{#each docs as d (d.path)}
					<article id={`doc-${d.path}`} class={{ sub: d.node.depth > 1 }}>
						<div class="head">
							<h2>{d.node.title}</h2>
							<a class="btn icon ghost" href={d.node.href} aria-label={`View ${d.node.title} on the map`} title="View on the map"><Network size={16} /></a>
							{#if d.path === 'rules.md' || !d.node.id}<a class="btn icon ghost" href={d.node.id ? '/rules' : '/project'} aria-label={`Edit ${d.node.title}`} title="Edit"><Pencil size={16} /></a>{/if}
						</div>
						{#if d.node.description}<p class="muted">{d.node.description}</p>{/if}
						{#if d.body}<div class="prose" data-text>{@html renderMarkdown(d.body, d.path)}</div>{/if}
					</article>
				{:else}<p class="muted">No document contains that text.</p>{/each}
			</div>
		</div>
	{:else if !error}<p class="muted" role="status">Loading…</p>{/if}
</div>

<style>
	.page > * { max-width: 1100px; }
	.cols { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 40px; align-items: start; }
	nav { position: sticky; top: 0; max-height: calc(100cqh - 40px); overflow-y: auto; }
	ul { margin: 0; padding: 0; list-style: none; }
	nav ul { margin-top: 10px; }
	nav a { display: block; padding: 4px 6px; font-size: 14px; color: var(--text-dim); text-decoration: none; border-radius: 6px; overflow-wrap: anywhere; }
	nav a.top { font-weight: 600; color: var(--text); }
	nav a:hover { background: var(--bg-hover); }
	.docs { max-width: 760px; }
	article { padding: 0 0 26px; scroll-margin-top: 0; overflow-wrap: anywhere; }
	article + article:not(.sub) { padding-top: 26px; border-top: 1px solid var(--border-strong); }
	.head { display: flex; align-items: center; gap: 4px; }
	h2 { margin: 0 auto 0 0; font-size: 24px; }
	.sub h2 { font-size: 19px; }
	article > p { margin: 2px 0 0; }
	.prose { margin-top: 12px; }
	.prose :global(h2) { font-size: 16px; }
	.prose :global(img) { max-height: 360px; width: auto; }
	@container panel (max-width: 720px) {
		.cols { grid-template-columns: minmax(0, 1fr); gap: 16px; }
		nav { position: static; }
		nav ul { display: none; }
	}
</style>