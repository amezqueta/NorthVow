<script lang="ts">
	let { options, disabled = false, choose }: { options: string[]; disabled?: boolean; choose: (option: string) => void } = $props();
</script>

<div class="options" role="group" aria-label="Choose an answer">
	{#each options as option (option)}<button type="button" {disabled} onclick={() => choose(option)}>{option}</button>{/each}
</div>

<style>
	.options { display: flex; flex-wrap: wrap; gap: 8px; min-width: 0; }
	button {
		max-width: 100%; min-height: 34px; padding: 6px 12px; font-size: 14px; line-height: 1.35; text-align: left; overflow-wrap: anywhere;
		color: var(--text); background: var(--accent-soft); border: 1px solid var(--accent-strong); border-radius: var(--radius); cursor: pointer;
	}
	button:hover:not(:disabled) { border-color: var(--accent); background: var(--bg-hover); }
	button:disabled { opacity: 0.5; cursor: default; }
</style>
