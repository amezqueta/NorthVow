<script lang="ts">
	import { pointTo } from '#lib/doc.ts';
	import type { Place } from '#lib/mentions.ts';
	import More from '../More.svelte';

	/** Places of the documents, each one with its context, to choose some. fixed: they are only looked at. show: how the text around is read. */
	let { places, chosen = $bindable(), label, fixed = false, show = (text) => text }: { places: Place[]; chosen: Place[]; label: string; fixed?: boolean; show?: (text: string) => string } = $props();

	const STEP = 20;
	let limit = $state(STEP);
	const toggle = (p: Place, on: boolean) => (chosen = on ? places.filter((x) => x === p || chosen.includes(x)) : chosen.filter((x) => x !== p));
	/** Without the marks of the format, but with the spaces that separate it from the rest. */
	const read = (text: string) => (text.trim() ? /^\s*/.exec(text)![0] + show(text) + /\s*$/.exec(text)![0] : text);
	/** The whole line finds it in the document. */
	const line = (p: Place) => `${p.before}${p.match}${p.after}`.replaceAll('…', '').trim();
</script>

{#if places.length}
	<ul>
		{#each places.slice(0, limit) as p (`${p.path} ${p.at}`)}
			<li class={{ excluded: p.prompt }} title={p.prompt ? 'Text of a prompt: it stays word for word' : undefined}>
				{#if !fixed}<input type="checkbox" checked={!p.prompt && chosen.includes(p)} disabled={p.prompt} aria-label={p.prompt ? `Prompt in ${p.path}, left untouched` : `${label} ${p.path}: ${show(line(p))}`} onchange={(e) => toggle(p, e.currentTarget.checked)} />{/if}
				<a href={pointTo(p.path, line(p))} data-beside>{p.path}</a>
				<span class="quote">{read(p.before)}<mark>{read(p.match)}</mark>{read(p.after)}</span>
			</li>
		{/each}
		{#if limit < places.length}<li><More bind:limit step={STEP} /></li>{/if}
	</ul>
{/if}

<style>
	ul { display: flex; flex-direction: column; gap: 6px; max-height: 260px; margin: 0; padding: 0; overflow-y: auto; list-style: none; font-size: 13px; }
	li { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
	input { flex: none; align-self: center; margin: 0; accent-color: var(--accent); }
	a { flex: none; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 12px var(--mono); color: var(--accent-text); }
	.quote { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-dim); }
	mark { color: var(--text); background: none; font-weight: 600; }
	.excluded { opacity: 0.5; }
	.excluded .quote { text-decoration: line-through; }
</style>
