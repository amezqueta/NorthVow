<script lang="ts">
	import { MessageSquareQuote } from '@lucide/svelte';
	import { chat } from './chat/chat.svelte.ts';

	/** Appears next to what is selected in a document, to take it to the chat. area: where it looks. */
	let { area }: { area: HTMLElement | undefined } = $props();
	let spot = $state.raw<{ x: number; y: number; path: string; text: string } | null>(null);

	function look() {
		const selection = getSelection();
		spot = null;
		if (!area || !selection || selection.isCollapsed || !selection.rangeCount) return;
		const range = selection.getRangeAt(0);
		const at = range.commonAncestorContainer;
		const place = (at instanceof Element ? at : at.parentElement)?.closest<HTMLElement>('[data-text]');
		const text = selection.toString().trim();
		if (!place?.dataset.text || !area.contains(place) || !text) return;
		const [box, inside] = [range.getBoundingClientRect(), area.getBoundingClientRect()];
		// Always inside what is seen, below what is selected if it fits.
		const y = box.bottom + 40 < inside.bottom ? box.bottom + 6 : Math.max(inside.top + 6, box.top - 38);
		spot = { x: Math.min(Math.max(box.left, inside.left + 6), inside.right - 150), y, path: place.dataset.text, text };
	}
	function add() {
		if (!spot) return;
		chat.mark({ path: spot.path, text: spot.text });
		getSelection()?.removeAllRanges();
		spot = null;
	}
</script>

<!-- After the click that ends the selection: before, it still says the old one. -->
<svelte:document onpointerup={() => setTimeout(look)} onkeyup={(e) => { if (e.shiftKey || e.key === 'Shift' || spot) look(); }} onscrollcapture={() => (spot = null)} />

{#if spot}
	<button class="btn" style:left={`${spot.x}px`} style:top={`${spot.y}px`} title="It goes with your next message" onpointerdown={(e) => e.preventDefault()} onclick={add}><MessageSquareQuote size={14} /> Add to the chat</button>
{/if}

<style>
	button { position: fixed; z-index: 12; min-height: 32px; padding: 4px 11px; font-size: 13px; background: var(--bg-raised); border-color: var(--accent); border-radius: var(--radius); box-shadow: 0 6px 18px rgb(0 0 0 / 0.4); }
</style>
