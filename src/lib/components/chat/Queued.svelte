<script lang="ts">
	import { X } from '@lucide/svelte';
	import { chat, type Outgoing } from './chat.svelte.ts';
	import Marked from './Marked.svelte';

	/** A message that waits for the AI to be free. */
	let { message }: { message: Outgoing } = $props();
	const place = $derived(chat.queue.indexOf(message) + 1);
</script>

<article aria-label="Queued message">
	<div>
		{#if message.passages.length}<Marked passages={message.passages} />{/if}
		{#if message.images.length}<p class="images">{#each message.images as i (i.id)}<img src={i.url} alt={i.name} />{/each}</p>{/if}
		{#if message.text}<p class="text">{message.text}</p>{/if}
		<p class="foot">
			<span title="It is sent when the AI is free, in order">Queued{chat.queue.length > 1 ? ` · ${place} of ${chat.queue.length}` : ''}</span>
			<button onclick={() => chat.unqueue(message.id)} title="It is not sent: what it says goes back to the composer"><X size={13} aria-hidden="true" /> Do not send</button>
		</p>
	</div>
</article>

<style>
	article { display: flex; justify-content: flex-end; }
	div { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; max-width: 74%; padding: 12px 14px; overflow-wrap: anywhere; background: var(--bg-panel); border: 1px dashed var(--accent); border-radius: var(--radius); }
	@container chat (max-width: 620px) { div { max-width: 94%; } }
	p { margin: 0; }
	.text { white-space: pre-wrap; color: var(--text-dim); }
	.images { display: flex; flex-wrap: wrap; gap: 8px; }
	img { max-height: 90px; max-width: 160px; border: 1px solid var(--border); border-radius: var(--radius-sm); }
	.foot { display: flex; align-items: center; justify-content: space-between; gap: 16px; font-size: 12px; color: var(--accent-text); }
	button { display: inline-flex; align-items: center; gap: 4px; padding: 0; font: inherit; color: var(--text-dim); background: none; border: 0; cursor: pointer; }
	button:hover { color: var(--text); }
</style>
