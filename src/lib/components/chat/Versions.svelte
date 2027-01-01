<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { Pencil, Undo2 } from '@lucide/svelte';
	import { blocksOf, type Block } from '#lib/diff.ts';
	import { pointTo } from '#lib/doc.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import type { Edit, Proposal } from '#lib/types.ts';
	import Diff, { variable } from '../pages/Diff.svelte';
	import { errorMessage } from '../pages/util.ts';

	/** The text of a proposal in its three views. locked: it is only looked at. */
	let { proposal, edits, locked = false }: { proposal: Proposal; edits: Edit[]; locked?: boolean } = $props();

	const VIEWS = ['Result', 'Change', 'Before'] as const;
	const uid = $props.id();
	let view = $state<(typeof VIEWS)[number]>('Result');
	let error = $state<string | null>(null);
	let box = $state<HTMLElement>();

	/** The block being retouched, with the change as it was when the person started. */
	let editing = $state<{ edit: number; block: number; was: string; blocks: Block[]; text: string } | null>(null);
	const dirty = $derived(!!editing && editing.text !== editing.blocks[editing.block].after.join('\n'));

	const isData = (edit: Edit) => edit.path === 'variables.json';
	const shown = (edit: Edit, lines: string[]) => lines.map((l) => (isData(edit) ? variable(l) : l)).join('\n');
	/** A new document or a new rule has nothing to go back to: it is rejected. */
	const canKeep = (edit: Edit) => edit.before !== null && !proposal.rule;

	const write = (blocks: Block[], at: number, lines: string[]) => blocks.flatMap((b, i) => (i === at ? lines : b.after)).join('\n');

	/** Saving another block may have moved this one: it is looked for again in the text as it is now. */
	function again(edit: number, from: number, { before, after }: Block): { block: number; blocks: Block[] } | null {
		const id = (b: Block) => JSON.stringify([b.before, b.after]);
		const blocks = blocksOf(edits[edit].before, edits[edit].after);
		const found = blocks.flatMap((b, i) => (!b.same && id(b) === id({ same: false, before, after }) ? [i] : [])).sort((a, b) => Math.abs(a - from) - Math.abs(b - from));
		return found.length ? { block: found[0], blocks } : null;
	}

	async function start(edit: number, at: number, chosen: Block) {
		const here = (await keep()) && again(edit, at, chosen);
		if (!here) return;
		const { block, blocks } = here;
		editing = { edit, block, blocks, was: edits[edit].after, text: blocks[block].after.join('\n') };
		await tick();
		box?.querySelector('textarea')?.focus();
	}
	/** Saves what is being written, if it is anything. Throws if it cannot: the text stays in its field. */
	export async function save() {
		const now = editing;
		if (!now) return;
		if (dirty) await review.retouch(proposal.id, now.edit, now.was, write(now.blocks, now.block, now.text ? now.text.split('\n') : []));
		if (editing === now) editing = null;
	}
	export function cancel() {
		editing = null;
		error = null;
	}
	async function attempt(work: () => Promise<void>): Promise<boolean> {
		error = null;
		try {
			await work();
			return true;
		} catch (e) {
			error = errorMessage(e);
			return false;
		}
	}
	const keep = () => attempt(save);
	/** What changes in variables.json goes together: half of it could not be read. */
	async function leave(edit: number, at: number, chosen: Block) {
		const here = (await keep()) && again(edit, at, chosen);
		if (!here) return;
		const { block, blocks } = here;
		const { before, after } = edits[edit];
		await attempt(() => review.retouch(proposal.id, edit, after, isData(edits[edit]) ? before! : write(blocks, block, blocks[block].before)));
	}

	function onTab(e: KeyboardEvent) {
		const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
		if (!step) return;
		e.preventDefault();
		view = VIEWS[(VIEWS.indexOf(view) + step + VIEWS.length) % VIEWS.length];
		void tick().then(() => document.getElementById(`${uid}-${view}`)?.focus());
	}
	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape') cancel();
		else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void keep();
		else return;
		e.preventDefault();
	}
	/** In a long text, what changes is in view from the start. */
	const showFirst = (node: HTMLElement) => {
		const first = node.querySelector<HTMLElement>('.changed');
		if (first) node.scrollTop = Math.max(0, first.offsetTop - 30);
	};

	// Changing thread or closing the chat does not lose what was being written.
	onDestroy(() => void save().catch(() => {}));
</script>

<svelte:window onbeforeunload={(e) => { if (dirty) e.preventDefault(); }} />

<div class="versions" bind:this={box}>
	<div class="views" role="tablist" aria-label="Views of the text">
		{#each VIEWS as v (v)}<button id={`${uid}-${v}`} role="tab" aria-selected={view === v} tabindex={view === v ? 0 : -1} onkeydown={onTab} onclick={() => (view = v)}>{v}</button>{/each}
	</div>
	<div class="sheet" role="tabpanel" aria-labelledby={`${uid}-${view}`}>
		{#if view === 'Change'}<Diff {edits} compact />
		{:else}
			{#each edits as edit, n (n)}
				<div class="file">{#if edit.before === null}{edit.path} (new){:else}<a href={pointTo(edit.path, '')} data-beside>{edit.path}</a>{/if}</div>
				<div class="text" {@attach showFirst}>
					{#if view === 'Before'}
						{#if edit.before}<p>{shown(edit, edit.before.split('\n'))}</p>{:else}<p class="none">{edit.before === null ? 'The document did not exist.' : 'Nothing was written here.'}</p>{/if}
					{:else}
						{const blocks = $derived(editing?.edit === n ? editing.blocks : blocksOf(edit.before, edit.after))}
						{#each blocks as block, i (i)}
							{#if block.same}<p>{shown(edit, block.after)}</p>
							{:else if editing?.edit === n && editing.block === i}
								<div class="changed open">
									<textarea bind:value={editing.text} rows={Math.min(14, Math.max(3, Math.ceil(editing.text.length / 48)))} aria-label="Text of this block" onkeydown={onKey}></textarea>
									<div class="keys"><button class="btn" onclick={keep}>Done</button><button class="btn" onclick={cancel}>Cancel</button></div>
								</div>
							{:else}
								{const empty = $derived(!block.after.some((l) => l.trim()))}
								<div class={['changed', { empty }]}>
									{#if empty}<p class="none">{#if block.before.some((l) => l.trim())}{block.before.filter((l) => l.trim()).length} {block.before.filter((l) => l.trim()).length === 1 ? 'line' : 'lines'} removed{:else}Blank space changes{/if}</p>{:else}<p>{shown(edit, block.after)}</p>{/if}
									{#if !locked}
										<div class="control" role="group" aria-label="This block">
											{#if !isData(edit) && !empty}<button title="Edit this block" aria-label="Edit this block" onclick={() => start(n, i, block)}><Pencil size={14} /> Edit</button>{/if}
											{#if canKeep(edit)}<button title="Leave this block as it was" aria-label="Leave this block as it was" onclick={() => leave(n, i, block)}><Undo2 size={14} /> As it was</button>{/if}
										</div>
									{/if}
								</div>
							{/if}
						{/each}
					{/if}
				</div>
			{/each}
		{/if}
	</div>
	{#if proposal.proposed && !locked}<p class="mine">You changed this. <button onclick={() => { cancel(); void attempt(() => review.restore(proposal.id)); }}>Go back to what was proposed</button></p>{/if}
	{#if error}<p class="error-text" role="alert">It was not saved. {error}</p>{/if}
</div>

<style>
	.versions { min-width: 0; font-size: 13px; }
	.views { display: flex; align-items: flex-end; gap: 4px; padding: 4px 8px 0; }
	.views button { padding: 5px 12px; font: inherit; font-size: 12px; color: var(--text-dim); background: none; border: 1px solid var(--border); border-bottom: 0; border-radius: var(--radius-sm) var(--radius-sm) 0 0; cursor: pointer; }
	.views button:hover { color: var(--text); }
	/* The one in view is joined to its sheet. */
	.views [aria-selected='true'] { position: relative; z-index: 1; margin-bottom: -1px; padding: 6px 13px; color: var(--text); background: var(--bg-raised); border-color: var(--border-strong); }
	.sheet { min-width: 0; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); overflow: hidden; }
	.sheet > :global(.diff) { border: 0; border-radius: 0; }
	.file { padding: 5px 12px; font: 13px/20px var(--mono); color: var(--text-dim); background: var(--bg-raised); overflow-wrap: anywhere; }
	.file a { color: inherit; }
	.text { position: relative; max-height: 300px; overflow-y: auto; }
	.text:has(.open) { max-height: none; }
	p { margin: 0; }
	.text p { padding: 3px 12px; font: 13px/20px var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; }
	.text > p { color: var(--text-dim); }
	.text .none { font-family: inherit; color: var(--text-faint); }
	.changed { position: relative; background: var(--ok-soft); box-shadow: inset 3px 0 0 var(--ok); }
	.changed.empty { background: var(--danger-soft); box-shadow: inset 3px 0 0 var(--danger); }
	.control { position: absolute; top: 2px; right: 6px; display: flex; overflow: hidden; background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius-sm); opacity: 0; }
	.changed:is(:hover, :focus-within) .control { opacity: 1; }
	.control button { display: flex; align-items: center; gap: 5px; min-height: 24px; padding: 0 8px; font: inherit; font-size: 12px; color: var(--text); background: none; border: 0; cursor: pointer; }
	.control button:hover { background: var(--bg-hover); }
	.control button:focus-visible { outline-offset: -2px; }
	@media (hover: none) { .control { position: static; width: fit-content; margin: 0 0 4px 12px; opacity: 1; } }
	.open { padding: 8px; }
	textarea { display: block; width: 100%; min-height: 62px; padding: 8px 10px; resize: vertical; font: 13px/20px var(--mono); color: var(--text); background: var(--bg); border: 1px solid var(--accent); border-radius: var(--radius-sm); outline: none; }
	.keys { display: flex; gap: 8px; margin-top: 8px; }
	.keys .btn { min-height: 28px; padding: 2px 10px; font-size: 13px; }
	.mine { margin-top: 6px; color: var(--text-dim); }
	.mine button { padding: 0; font: inherit; color: var(--accent-text); text-decoration: underline; background: none; border: 0; cursor: pointer; }
	.error-text { margin-top: 6px; }
</style>
