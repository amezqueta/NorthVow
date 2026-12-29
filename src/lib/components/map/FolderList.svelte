<script lang="ts">
	import { ChevronDown, ChevronRight, TriangleAlert } from '@lucide/svelte';
	import type { MapNode } from './tree.ts';

	let { root, closed, conflicts, selected, ontoggle, onselect }: {
		root: MapNode;
		closed: ReadonlySet<string>;
		conflicts: ReadonlySet<string>;
		selected: string | null;
		ontoggle: (node: MapNode) => void;
		onselect: (node: MapNode) => void;
	} = $props();
</script>

{#snippet items(nodes: MapNode[])}
	<ul>
		{#each nodes as node (node.id)}
			<li>
				<div class={['row', { top: node.depth === 1, selected: selected === node.id }]}>
					{#if node.children.length}
						<button class="chevron" aria-expanded={!closed.has(node.id)} aria-label={`${!closed.has(node.id) ? 'Close' : 'Open'} ${node.title}`} onclick={() => ontoggle(node)}>
							{#if !closed.has(node.id)}<ChevronDown size={14} />{:else}<ChevronRight size={14} />{/if}
						</button>
					{:else}<span class="chevron"></span>{/if}
					<button class={['name', { bad: conflicts.has(node.id) && node.depth > 1 }]} aria-current={selected === node.id} onclick={() => onselect(node)}>{node.title}</button>
					{#if conflicts.has(node.id) && node.depth === 1}<TriangleAlert size={14} color="var(--danger)" aria-label="Has a conflict" />{/if}
				</div>
				{#if node.children.length && !closed.has(node.id)}{@render items(node.children)}{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<section class="panel" aria-label="Folders">
	<div class="tree">{@render items(root.children)}</div>
</section>

<style>
	section { display: flex; flex-direction: column; min-height: 0; max-height: 100%; overflow: hidden; }
	.tree { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 8px 8px 6px; }
	ul { margin: 0; padding: 0; list-style: none; }
	ul ul { padding-left: 12px; }
	.row { display: flex; align-items: center; gap: 2px; min-height: 25px; padding-right: 6px; border-radius: 6px; }
	.row.top { min-height: 32px; }
	.row:hover { background: var(--bg-hover); }
	.row.selected { background: var(--accent-soft); }
	.row > :global(svg) { flex: none; }
	button { padding: 0; border: 0; background: none; cursor: pointer; text-align: left; }
	.chevron { flex: none; display: grid; place-items: center; width: 24px; height: 25px; color: var(--text-dim); }
	.name { flex: 1; min-width: 0; min-height: 25px; font-size: 14px; color: var(--text-dim); overflow-wrap: anywhere; }
	.top .name { font-size: 15px; font-weight: 600; color: var(--text); }
	.name.bad { color: var(--danger); }
	.selected .name { color: var(--text); }
</style>