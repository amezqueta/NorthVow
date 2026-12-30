<script lang="ts">
	/** The first one is the one the AI recommends. choose: without it they are only shown, already answered. */
	let { options, disabled = false, choose }: { options: string[]; disabled?: boolean; choose?: (option: string) => void } = $props();

	/** Some models also write it in the answer itself. */
	const clean = (option: string) => option.replace(/\s*[([](?:recommended|recomendad[oa]|recomanad[oa]|recommandée?|empfohlen)[)\]]\s*$/i, '') || option;
</script>

<div class="options" role="group" aria-label={choose ? 'Choose an answer' : 'Answers offered'}>
	{#each options as option, i (option)}
		{#snippet body()}<span>{clean(option)}</span>{#if !i}<small>Recommended</small>{/if}{/snippet}
		{#if choose}<button type="button" class={['option', { first: !i }]} {disabled} onclick={() => choose(clean(option))}>{@render body()}</button>
		{:else}<div class={['option', { first: !i }]}>{@render body()}</div>{/if}
	{/each}
</div>

<style>
	.options { display: grid; gap: 6px; min-width: 0; }
	.option {
		display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px; width: 100%; min-height: 36px; padding: 7px 11px; font-size: 14px; line-height: 1.4;
		text-align: left; overflow-wrap: anywhere; color: var(--text); background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius);
	}
	.option span { min-width: 0; }
	.first { border-color: var(--accent); }
	small { font-size: 13px; color: var(--accent-text); }
	button { cursor: pointer; }
	button:hover:not(:disabled) { border-color: var(--accent); background: var(--bg-hover); }
	button:disabled { opacity: 0.5; cursor: default; }
	div.option { color: var(--text-dim); }
</style>
