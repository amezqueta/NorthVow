<script lang="ts">
	import { ChevronDown, PanelsTopLeft } from '@lucide/svelte';
	import type { NamedBlock } from '#lib/design.ts';
	import { pageOf } from '#lib/doc.ts';

	/** The named blocks, with the designs that hold each one, and the name of what is chosen. */
	let { blocks, path, chosen, name }: {
		blocks: NamedBlock[];
		/** The design that is open. */
		path: string;
		/** What is chosen in it and can be given a name. */
		chosen: { label: string; block: string } | null;
		/** Gives it a name or, empty, takes it off. */
		name: (to: string) => void;
	} = $props();

	const id = $props.id();
	let open = $state(false);
	let control: HTMLElement;
	/** The block whose designs are in view. */
	let seen = $state<string | null>(null);
	let typed = $derived(chosen?.block ?? '');

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!chosen) return;
		const to = typed.replace(/\s+/g, ' ').trim();
		if (to !== chosen.block) name(to);
		open = false;
	}
</script>

<svelte:window onpointerdown={(e) => { if (open && !control.contains(e.target as Node)) open = false; }} />

<!-- svelte-ignore a11y_no_static_element_interactions (Escape closes what its button opens) -->
<div class="blocks" bind:this={control} onkeydown={(e) => { if (e.key === 'Escape' && open) { open = false; e.stopPropagation(); } }}>
	<button class="top" aria-expanded={open} aria-controls={`${id}-menu`} title="Blocks with a shared-block name, and where they are used" onclick={() => (open = !open)}>
		<PanelsTopLeft size={14} aria-hidden="true" /> <span>{blocks.length} shared-block</span> <ChevronDown size={13} aria-hidden="true" />
	</button>
	{#if open}
		<div class="menu" id={`${id}-menu`}>
			{#if blocks.length}
				<ul>
					{#each blocks as b (b.name)}
						<li>
							<button class="row" aria-expanded={seen === b.name} onclick={() => (seen = seen === b.name ? null : b.name)}><b>{b.name}</b> <span>{b.designs.length} {b.designs.length === 1 ? 'design' : 'designs'}</span></button>
							{#if seen === b.name}
								<ul class="where">
									{#each b.designs as p (p)}<li>{#if p === path}<span>{p.split('/').at(-1)}, this one</span>{:else}<a href={pageOf(p)} title={p} data-beside>{p.split('/').at(-1)}</a>{/if}</li>{/each}
								</ul>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			<form onsubmit={submit}>
				<label for={`${id}-name`}>{chosen ? `Name of ${chosen.label}` : 'Choose an element of the design to give it a name.'}</label>
				<input id={`${id}-name`} bind:value={typed} disabled={!chosen} placeholder="New name…" list={`${id}-names`} autocomplete="off" title="Enter keeps it. Empty, the element has no name" />
				<datalist id={`${id}-names`}>{#each blocks as b (b.name)}<option value={b.name}></option>{/each}</datalist>
			</form>
		</div>
	{/if}
</div>

<style>
	.blocks { position: relative; }
	button { color: var(--text); background: none; border: 0; cursor: pointer; }
	.top { display: inline-flex; align-items: center; gap: 7px; min-height: 32px; padding: 0 9px; font: 12px var(--mono); white-space: nowrap; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); }
	.top:hover { border-color: var(--border-strong); }
	.top > :global(svg) { flex: none; color: var(--text-dim); }
	.menu { position: absolute; top: calc(100% + 6px); right: 0; z-index: 12; width: 250px; max-width: calc(100vw - 28px); padding: 5px; background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius); box-shadow: 0 10px 26px rgb(0 0 0 / 0.45); }
	ul { margin: 0; padding: 0; list-style: none; }
	.menu > ul { max-height: 260px; overflow-y: auto; }
	.row { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 30px; padding: 4px 9px; font-size: 13px; text-align: left; border-radius: var(--radius-sm); }
	.row:hover { background: var(--bg-hover); }
	.row[aria-expanded='true'] { background: var(--bg-hover); }
	.row b { min-width: 0; font-weight: 400; overflow-wrap: anywhere; color: var(--shared); }
	.row span { margin-left: auto; font: 12px var(--mono); white-space: nowrap; color: var(--text-dim); }
	.where { padding: 3px 9px 6px 18px; font-size: 13px; line-height: 1.7; }
	.where span { color: var(--text-dim); }
	form { display: grid; gap: 4px; padding: 6px 9px 7px; font-size: 12px; }
	.menu > ul + form { margin-top: 4px; border-top: 1px solid var(--border); }
	label { overflow-wrap: anywhere; color: var(--text-dim); }
	input { min-width: 0; padding: 6px 9px; font: inherit; color: var(--text); background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm); }
	input:disabled { opacity: 0.5; }
</style>
