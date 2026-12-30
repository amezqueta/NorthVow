<script lang="ts">
	/**
	 * What can be pressed to write it for the person, the same everywhere.
	 * recommended: the first one is the one the AI recommends. choose: without it they are only shown, already answered with chosen.
	 */
	let { options, label = 'Choose an answer', recommended = true, disabled = false, chosen = null, choose }: {
		options: string[]; label?: string; recommended?: boolean; disabled?: boolean; chosen?: string | null; choose?: (option: string) => void;
	} = $props();

	/** Some models also write it in the answer itself. */
	const clean = (option: string) => option.replace(/\s*[([](?:recommended|recomendad[oa]|recomanad[oa]|recommandée?|empfohlen)[)\]]\s*$/i, '') || option;
	const own = (option: string) => chosen !== null && clean(option) === chosen;
</script>

<div class="options" role="group" aria-label={choose ? label : 'Answers offered'}>
	{#each options as option, i (option)}
		{#snippet body()}<span>{clean(option)}</span>{#if own(option)}<small>You chose it</small>{:else if recommended && !i}<small>Recommended</small>{/if}{/snippet}
		{#if choose}<button type="button" class={['option', { first: recommended && !i }]} {disabled} onclick={() => choose(clean(option))}>{@render body()}</button>
		{:else}<div class={['option', { first: own(option) }]}>{@render body()}</div>{/if}
	{/each}
</div>

<style>
	.options { display: flex; flex-wrap: wrap; gap: 8px; min-width: 0; }
	.option {
		display: flex; flex-wrap: wrap; align-items: center; gap: 0 8px; max-width: 100%; min-height: 32px; padding: 5px 13px; font-size: 13px; line-height: 1.4;
		text-align: left; overflow-wrap: anywhere; color: var(--text); background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: 17px;
	}
	.option span { min-width: 0; }
	.first { border-color: var(--accent); }
	small { font-size: 12px; color: var(--accent-text); }
	button { cursor: pointer; }
	button.first { background: var(--bg-hover); }
	button:hover:not(:disabled) { border-color: var(--accent); background: var(--bg-hover); }
	button:disabled { opacity: 0.5; cursor: default; }
	div.option { color: var(--text-dim); background: none; border-color: var(--border); }
	div.first { color: var(--text); border-color: var(--accent); }
</style>
