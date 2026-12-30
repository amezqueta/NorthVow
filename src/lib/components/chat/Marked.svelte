<script lang="ts">
	import { TextQuote, X } from '@lucide/svelte';
	import { pageOf, pointTo } from '#lib/doc.ts';
	import type { Passage } from '#lib/types.ts';

	/** What the person marked, with its place. remove: it is not sent yet. */
	let { passages, remove }: { passages: Passage[]; remove?: (id: string) => void } = $props();
	const nameOf = (p: Passage) => p.path.split('/').at(-1);
</script>

<ul aria-label="Marked passages">
	{#each passages as p (p.id)}
		<li title={`${p.path}\n\n${p.text.slice(0, 600)}`}>
			<TextQuote size={13} aria-hidden="true" />
			<a href={p.part ? pageOf(p.path) : pointTo(p.path, p.text.split('\n')[0].slice(0, 200))} data-beside><code>{nameOf(p)}</code> <span>{p.part ?? `“${p.text}”`}</span></a>
			{#if remove}<button type="button" aria-label={`Take out the passage of ${nameOf(p)}`} title="Take out" onclick={() => remove(p.id)}><X size={12} /></button>{/if}
		</li>
	{/each}
</ul>

<style>
	ul { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; margin: 0; padding: 0; list-style: none; }
	li { display: flex; align-items: center; gap: 7px; min-width: 0; max-width: 100%; padding: 4px 9px; font-size: 13px; background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius-sm); }
	li > :global(svg) { flex: none; color: var(--accent-text); }
	a { display: flex; align-items: baseline; gap: 7px; min-width: 0; color: var(--text); text-decoration: none; }
	a:hover span { text-decoration: underline; }
	code { flex: none; font: 12px/1.5 var(--mono); color: var(--text-dim); }
	span { max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	button { flex: none; display: grid; place-items: center; width: 20px; height: 20px; padding: 0; color: var(--text-dim); background: none; border: 0; cursor: pointer; }
	button:hover { color: var(--text); }
</style>
