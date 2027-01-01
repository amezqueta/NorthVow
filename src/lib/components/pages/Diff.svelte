<script module lang="ts">
	/** A variables.json line rendered as "lighthouse.battery = 60 seconds". */
	export function variable(line: string): string {
		try {
			const v = JSON.parse(line.trim().replace(/,$/, ''));
			return `${v.key} = ${valueText(v) || 'no value'}${v.unit ? ` ${v.unit}` : ''}${v.description ? ` (${v.description})` : ''}`;
		} catch {
			return line;
		}
	}

	/** What changes, line by line: in a whole file, what does not change is noise. */
	export function rowsOf(edit: Edit): Row[] {
		const split = (s: string) => s.split('\n').filter((l) => l.trim()).map((l) => (edit.path === 'variables.json' ? variable(l) : l));
		return compare(split(edit.before ?? ''), split(edit.before === null ? splitFront(edit.after).body : edit.after));
	}
</script>

<script lang="ts">
	import { compare, type Row } from '#lib/diff.ts';
	import { pointTo, splitFront } from '#lib/doc.ts';
	import type { Edit } from '#lib/types.ts';
	import { valueText } from './variables.ts';

	let { edits, compact = false }: { edits: Edit[]; compact?: boolean } = $props();

	/** What is removed: the document still has it that way. */
	function place(edit: Edit): string {
		const line = (edit.before ?? '').split('\n').find((l) => l.trim() && !edit.after.split('\n').includes(l)) ?? edit.before ?? '';
		if (edit.path !== 'variables.json') return line;
		try {
			return JSON.parse(line.trim().replace(/,$/, '')).key ?? '';
		} catch {
			return '';
		}
	}
</script>

{#each edits as edit, i (i)}
	<div class={['diff', { compact }]}>
		<div class="file">
			{#if edit.before === null}{edit.path} (new){:else}<a href={pointTo(edit.path, place(edit))} data-beside title="See side by side, where it changes">{edit.path}</a>{/if}
		</div>
		<div class="lines">
			{#each rowsOf(edit) as row, n (n)}
				{#if row.kind === 'same'}<p>⋯ {row.lines} unchanged {row.lines === 1 ? 'line' : 'lines'}</p>
				{:else}<div class={row.kind}><span aria-label={row.kind === 'add' ? 'Added' : 'Removed'}>{row.kind === 'add' ? '+' : '−'}</span> {#each row.parts as part, k (k)}{#if part.changed}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</div>{/if}
			{/each}
		</div>
	</div>
{/each}

<style>
	.diff { min-width: 0; border: 1px solid var(--border); border-radius: 8px; overflow: hidden; font: 13px/20px var(--mono); }
	.file { padding: 5px 12px; color: var(--text-dim); background: var(--bg-raised); overflow-wrap: anywhere; }
	.file a { color: inherit; }
	.lines { max-height: 260px; overflow-y: auto; }
	.lines > div { padding: 3px 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
	.lines > p { margin: 0; padding: 2px 12px; font-size: 12px; text-align: center; color: var(--text-faint); background: var(--bg-raised); }
	.del { background: var(--danger-soft); }
	.add { background: var(--ok-soft); }
	mark { color: inherit; border-radius: 3px; }
	.del mark { background: rgb(255 122 134 / 0.28); }
	.add mark { background: rgb(79 208 138 / 0.32); }
	.compact .lines { max-height: 150px; }
</style>