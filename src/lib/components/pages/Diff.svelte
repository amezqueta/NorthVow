<script module lang="ts">
	/** A variables.json line rendered as "lighthouse.battery = 60 seconds". */
	function variable(line: string): string {
		try {
			const v = JSON.parse(line.trim().replace(/,$/, ''));
			return `${v.key} = ${valueText(v) || 'no value'}${v.unit ? ` ${v.unit}` : ''}${v.description ? ` (${v.description})` : ''}`;
		} catch {
			return line;
		}
	}

	/** Only the different lines: in a whole file, what does not change is noise. */
	export function changedLines(edit: Edit): { sign: '−' | '+'; text: string }[] {
		const split = (s: string) => s.split('\n').filter((l) => l.trim()).map((l) => (edit.path === 'variables.json' ? variable(l) : l));
		const before = split(edit.before ?? '');
		const after = split(edit.before === null ? splitFront(edit.after).body : edit.after);
		return [
			...before.filter((l) => !after.includes(l)).map((text) => ({ sign: '−' as const, text })),
			...after.filter((l) => !before.includes(l)).map((text) => ({ sign: '+' as const, text }))
		];
	}
</script>

<script lang="ts">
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
			{#each changedLines(edit) as l, n (n)}<div class={l.sign === '+' ? 'add' : 'del'}><span aria-label={l.sign === '+' ? 'Added' : 'Removed'}>{l.sign}</span> {l.text}</div>{/each}
		</div>
	</div>
{/each}

<style>
	.diff { min-width: 0; border: 1px solid var(--border); border-radius: 8px; overflow: hidden; font: 13px/20px var(--mono); }
	.file { padding: 5px 12px; color: var(--text-dim); background: var(--bg-raised); overflow-wrap: anywhere; }
	.file a { color: inherit; }
	.lines { max-height: 260px; overflow-y: auto; }
	.lines > div { padding: 3px 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
	.del { background: #321a26; color: #ffc2c8; }
	.add { background: #15301f; color: #b6f0cd; }
	.compact .lines { max-height: 150px; }
</style>