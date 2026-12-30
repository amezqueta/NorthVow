<script lang="ts">
	import { CircleQuestionMark, RefreshCw } from '@lucide/svelte';
	import type { ChatSessionMeta } from '#lib/types.ts';

	/** Section a thread comes from, with its icon of the menu. One created in the chat has none. */
	let { session, size = 13 }: { session: Pick<ChatSessionMeta, 'by' | 'from'> | null | undefined; size?: number } = $props();
</script>

{#if session?.by}<span class="review" title="From Review"><RefreshCw {size} aria-label="From Review" /></span>
{:else if session?.from === 'questions'}<span title="From Questions"><CircleQuestionMark {size} aria-label="From Questions" /></span>{/if}

<style>
	span { flex: none; display: grid; place-items: center; color: var(--text-dim); }
	.review { color: var(--accent); }
</style>
