<script lang="ts">
	import { onMount } from 'svelte';
	import { Network } from '@lucide/svelte';
	import { project } from '#lib/state/project.svelte.ts';

	/** On resting over a link to another document, offers to see it on the map. */
	let { content }: { content: HTMLElement } = $props();

	const DELAY = { show: 300, hide: 250 };
	let card: HTMLDivElement;
	let link = $state.raw<HTMLAnchorElement | null>(null);
	const node = $derived(link && project.nodeOf(link.dataset.doc ?? ''));
	let timer = 0;

	const wait = (ms: number, fn: () => void) => {
		clearTimeout(timer);
		timer = window.setTimeout(fn, ms);
	};
	const hide = () => {
		clearTimeout(timer);
		link = null;
	};

	$effect(() => {
		if (!link || !node) return void (card.matches(':popover-open') && card.hidePopover());
		card.showPopover();
		// A link split in two lines: below its last piece.
		const at = [...link.getClientRects()].at(-1);
		if (!at) return;
		const [w, h] = [card.offsetWidth, card.offsetHeight];
		card.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, at.left))}px`;
		card.style.top = `${at.bottom + h + 14 > innerHeight ? at.top - h - 6 : at.bottom + 6}px`;
	});

	onMount(() => {
		const over = (e: PointerEvent) => {
			const a = e.pointerType === 'touch' ? null : (e.target as Element).closest<HTMLAnchorElement>('a[data-doc]');
			if (a && a === link) clearTimeout(timer);
			else if (a) wait(DELAY.show, () => (link = a));
			else wait(DELAY.hide, hide);
		};
		const leave = () => wait(DELAY.hide, hide);
		const key = (e: KeyboardEvent) => e.key === 'Escape' && hide();
		content.addEventListener('pointerover', over);
		content.addEventListener('pointerleave', leave);
		content.addEventListener('click', hide);
		window.addEventListener('keydown', key);
		window.addEventListener('scroll', hide, { capture: true, passive: true });
		return () => {
			clearTimeout(timer);
			content.removeEventListener('pointerover', over);
			content.removeEventListener('pointerleave', leave);
			content.removeEventListener('click', hide);
			window.removeEventListener('keydown', key);
			window.removeEventListener('scroll', hide, { capture: true });
		};
	});
</script>

<div class="panel card" popover="manual" role="group" aria-label="Linked document" bind:this={card} onpointerenter={() => clearTimeout(timer)} onpointerleave={() => wait(DELAY.hide, hide)}>
	{#if node}
		<strong>{node.title}</strong>
		{#if node.description}<p>{node.description}</p>{/if}
		<a class="btn" href={node.href} onclick={hide}><Network size={15} /> View on the map</a>
	{/if}
</div>

<style>
	.card { position: fixed; inset: auto; margin: 0; width: max-content; max-width: 300px; padding: 12px 14px; color: var(--text); background: var(--bg-raised); border-color: var(--border-strong); box-shadow: 0 10px 30px rgb(0 0 0 / 0.45); }
	p { margin: 2px 0 0; font-size: 14px; color: var(--text-dim); }
	.btn { min-height: 32px; margin-top: 10px; padding: 4px 12px; font-size: 14px; }
</style>
