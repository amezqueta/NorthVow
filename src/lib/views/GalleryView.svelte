<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { ChevronDown } from '@lucide/svelte';
	import DesignThumb from '#lib/components/design/DesignThumb.svelte';
	import { designTree, type DesignFolder } from '#lib/design.ts';
	import { pageOf } from '#lib/doc.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';

	const tree = $derived(project.info ? designTree(project.info.root, review.designs.map((d) => d.path)) : null);
	const waiting = $derived(new Set(review.designs.map((d) => d.path)));

	// --- Folded folders, remembered in this browser ---

	const closed = new SvelteSet<string>();
	const key = $derived(project.info && `projectbook:gallery:${project.info.name}`);
	$effect.pre(() => {
		if (!key) return;
		closed.clear();
		try {
			for (const path of JSON.parse(localStorage.getItem(key) ?? '[]')) closed.add(path);
		} catch {
			// It is only a convenience.
		}
	});
	function toggle(path: string) {
		if (!closed.delete(path)) closed.add(path);
		try {
			localStorage.setItem(key!, JSON.stringify([...closed]));
		} catch {
			// It is only a convenience.
		}
	}
</script>

{#snippet group(f: DesignFolder)}
	{const open = $derived(!closed.has(f.path))}
	<li>
		<button class="folder" aria-expanded={open} onclick={() => toggle(f.path)}>
			<ChevronDown size={16} aria-hidden="true" /> <b>{f.title}</b>
			{#if !open}<span class="count">{f.count === 1 ? '1 design' : `${f.count} designs`}</span>{/if}
		</button>
		{#if open}
			<div class="inside">
				{#if f.designs.length}
					<ul class="grid">
						{#each f.designs as path (path)}
							<li>
								<a class={['card', { waits: waiting.has(path) }]} href={pageOf(path)} data-beside>
									<DesignThumb {path} version={`${project.revision} ${review.designs.filter((d) => d.path === path).map((d) => d.at)}`} />
									<span class="text"><b>{path.split('/').at(-1)}</b><small>{f.path}</small></span>
									{#if waiting.has(path)}<span class="state">Proposal waiting</span>{/if}
								</a>
							</li>
						{/each}
					</ul>
				{/if}
				{#if f.children.length}<ul>{#each f.children as child (child.path)}{@render group(child)}{/each}</ul>{/if}
			</div>
		{/if}
	</li>
{/snippet}

<div class="page">
	<div class="page-head">
		<h1>Gallery</h1>
		<p>All the designs of the project. Open one to change it.</p>
	</div>
	{#if tree?.count}<ul class="tree">{#each tree.children as f (f.path)}{@render group(f)}{/each}</ul>
	{:else if tree}<p class="muted">There are no designs yet. The first one is drawn from the card of a folder, in the <a href="/">map</a>.</p>
	{:else}<p class="muted">Loading…</p>{/if}
</div>

<style>
	.page > * { max-width: none; }
	ul { margin: 0; padding: 0; list-style: none; }
	.tree, .inside, .inside > ul:not(.grid) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
	.inside { margin: 8px 0 6px 7px; padding-left: 17px; border-left: 1px solid var(--border); }
	.folder { display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 2px 8px 2px 0; background: none; border: 0; border-radius: var(--radius-sm); cursor: pointer; }
	.folder:hover { background: var(--bg-hover); }
	.folder > :global(svg) { flex: none; color: var(--text-dim); }
	.folder[aria-expanded='false'] > :global(svg) { transform: rotate(-90deg); }
	.count { font-size: 13px; color: var(--text-dim); }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(220px, 100%), 1fr)); gap: 14px; }
	.card { position: relative; display: block; overflow: hidden; color: var(--text); text-decoration: none; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); }
	.card:hover { border-color: var(--border-strong); }
	.card.waits { border-color: var(--accent); }
	.text { display: grid; padding: 10px 12px; border-top: 1px solid var(--border); }
	.text b, .text small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.text b { font-size: 14px; font-weight: 500; }
	.text small { font-size: 12px; color: var(--text-dim); }
	.state { position: absolute; top: 8px; right: 8px; padding: 2px 9px; font-size: 12px; color: var(--accent-text); background: var(--bg-panel); border: 1px solid var(--accent-strong); border-radius: 999px; }
</style>
