<script lang="ts">
	/** What is being loaded, in gray and with the shape it will have. The gradient that flows is for the AI. */
	let { shape = 'lines', count = 3, label = 'Loading' }: { shape?: 'lines' | 'rows' | 'cards' | 'form' | 'text' | 'table' | 'designs' | 'map' | 'block'; count?: number; label?: string } = $props();

	const WIDTHS = [92, 78, 86, 64, 90, 71];
	const each = $derived(Array.from({ length: count }, (_, i) => WIDTHS[i % WIDTHS.length]));
</script>

<div class={['skeleton', shape]} role="status" aria-label={label}>
	{#each each as width, i (i)}
		{#if shape === 'rows' || shape === 'cards'}<span class="box"><i style:width={`${width * 0.5}%`}></i><i class="small" style:width={`${width * 0.3}%`}></i></span>
		{:else if shape === 'form'}<span class="field"><i class="small" style:width={`${width * 0.25}%`}></i><i class="input"></i></span>
		{:else if shape === 'text'}<span class="part"><i class="title" style:width={`${width * 0.35}%`}></i>{#each [100, 96, width] as w, n (n)}<i style:width={`${w}%`}></i>{/each}</span>
		{:else if shape === 'table'}<span class="row"><i></i><i></i><i></i><i></i><i></i></span>
		{:else if shape === 'designs'}<span class="box"><i class="picture"></i><i style:width="60%"></i></span>
		{:else if shape === 'map'}<span class={['node', { root: !i }]}><i style:width="70%"></i><i class="small" style:width="90%"></i></span>
		{:else if shape === 'block'}<i class="block"></i>
		{:else}<i style:width={`${width}%`}></i>{/if}
	{/each}
</div>

<style>
	.skeleton { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; min-width: 0; animation: breathe 1.8s ease-in-out infinite; }
	@keyframes breathe { 50% { opacity: 0.55; } }
	i { display: block; height: 12px; background: var(--bg-hover); border-radius: 4px; }
	.small { height: 9px; }
	.title { height: 20px; margin-bottom: 4px; }
	.box, .node { display: grid; align-content: start; gap: 8px; padding: 14px; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); }
	.cards .box { min-height: 110px; }
	.field { display: grid; gap: 8px; }
	.input { height: 40px; border-radius: var(--radius-sm); }
	.form { gap: 20px; }
	.part { display: grid; gap: 9px; }
	.text { gap: 30px; }
	.table { gap: 0; background: var(--bg-panel); border: 1px solid var(--border); border-radius: 10px; }
	.row { display: grid; grid-template-columns: 12fr 20fr 11fr 10fr 40fr; align-items: center; gap: 20px; height: 33px; padding: 0 12px; }
	.row + .row { border-top: 1px solid var(--border); }
	.designs { grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 16px; }
	.designs .box { padding: 0 0 14px; overflow: hidden; }
	.designs .box i:last-child { margin-left: 12px; }
	.picture { height: auto; aspect-ratio: 8 / 5; border-radius: 0; }
	.map { height: 100%; grid-template-columns: repeat(auto-fit, minmax(150px, 210px)); align-content: center; justify-content: center; gap: 36px 28px; padding: 24px; }
	.root { grid-column: 1 / -1; justify-self: center; width: 210px; }
	.node { min-height: 74px; }
	.block { height: 100%; min-height: 60px; border-radius: 0; }
	.skeleton.block { height: 100%; }
</style>
