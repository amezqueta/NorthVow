<script lang="ts" module>
	export const LINE = 20;
</script>

<script lang="ts">
	import { onDestroy, untrack } from 'svelte';

	/**
	 * A text of code with its line numbers, inside something that scrolls.
	 * clean: how Projectbook writes what the person wrote. marked: the lines that go with what is chosen. lead: the view goes to them.
	 */
	let { says, label, editable, marked = [], shared = [], lead = true, clean, onchange, onchoose }: {
		says: string;
		label: string;
		editable: boolean;
		marked?: { from: number; to: number }[];
		/** The lines of the blocks that repeat in other designs, in their own color. */
		shared?: { from: number; to: number }[];
		lead?: boolean;
		clean: (text: string) => string;
		onchange: (text: string) => void;
		onchoose?: (text: string, offset: number) => boolean;
	} = $props();

	/** Each pause while writing is a step that can be undone. */
	const PAUSE = 500;

	/** What is seen: while it is being written, not yet as Projectbook writes it. */
	let text = $state('');
	let sent: string | null = null;
	let writing = false;
	$effect.pre(() => {
		if (says !== sent || !writing) untrack(() => (text = says));
	});

	let timer: ReturnType<typeof setTimeout> | undefined;
	let waiting = false;
	function oninput() {
		writing = waiting = true;
		clearTimeout(timer);
		timer = setTimeout(flush, PAUSE);
	}
	/** Takes in what is written without waiting for the pause. */
	export function flush() {
		clearTimeout(timer);
		if (!waiting) return;
		waiting = false;
		sent = clean(text);
		if (sent !== says) onchange(sent);
	}
	function settle() {
		flush();
		writing = false;
		text = says;
	}
	onDestroy(flush);

	const lines = $derived(text.split('\n'));
	const widest = $derived(lines.reduce((n, l) => Math.max(n, l.length + (l.match(/\t/g)?.length ?? 0)), 0));

	/** The text in pieces, each one all shared or all not. Empty: nothing to color. While it is written, the lines that move keep their color until the pause. */
	const pieces = $derived.by(() => {
		if (!shared.length) return [];
		const out: { text: string; shared: boolean }[] = [];
		lines.forEach((line, i) => {
			const on = shared.some((s) => i >= s.from && i <= s.to);
			if (out.at(-1)?.shared === on) out.at(-1)!.text += `\n${line}`;
			else out.push({ text: `${i ? '\n' : ''}${line}`, shared: on });
		});
		return out;
	});

	let sheet: HTMLElement;
	/** The person is choosing from here: the code stays where it is. */
	let mine = false;
	$effect(() => {
		const at = marked[0];
		if (!at || !lead) return;
		if (mine) {
			mine = false;
			return;
		}
		const box = sheet.closest<HTMLElement>('.code')!;
		const start = sheet.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
		const [top, bottom] = [start + at.from * LINE, start + (at.to + 1) * LINE];
		if (top < box.scrollTop + LINE || top > box.scrollTop + box.clientHeight - LINE * 2) box.scrollTop = Math.max(0, bottom - top < box.clientHeight ? (top + bottom - box.clientHeight) / 2 : top - LINE);
	});

	function choose(e: Event & { currentTarget: HTMLTextAreaElement }) {
		if (waiting || !onchoose) return;
		mine = true;
		if (!onchoose(text, e.currentTarget.selectionStart)) mine = false;
	}
</script>

<div class="sheet" bind:this={sheet} style:height={`${lines.length * LINE}px`}>
	{#each marked as m (m.from)}<div class="chosen" style:top={`${m.from * LINE}px`} style:height={`${(m.to - m.from + 1) * LINE}px`}></div>{/each}
	{#each shared as s (s.from)}<div class="block" style:top={`${s.from * LINE}px`} style:height={`${(s.to - s.from + 1) * LINE}px`}></div>{/each}
	<pre class="numbers" aria-hidden="true">{lines.map((_, i) => i + 1).join('\n')}</pre>
	{#if pieces.length}<pre class="paint" aria-hidden="true">{#each pieces as p}<span class={{ on: p.shared }}>{p.text}</span>{/each}</pre>{/if}
	<textarea
		class={{ over: pieces.length }}
		bind:value={text} {oninput} onclick={choose} onblur={settle} readonly={!editable} wrap="off" spellcheck="false" autocapitalize="off" autocomplete="off"
		onkeyup={(e) => { if (/^(?:Arrow|Page|Home|End)/.test(e.key)) choose(e); }}
		aria-label={label} style:width={`calc(${widest + 2}ch + 24px)`}
	></textarea>
</div>

<style>
	.sheet { position: relative; display: flex; width: max-content; min-width: 100%; margin: 6px 0; font: 12px/20px var(--mono); }
	.numbers { position: sticky; left: 0; z-index: 1; flex: none; min-width: 48px; margin: 0; padding: 0 10px; font: inherit; text-align: right; color: var(--text-faint); background: var(--bg); user-select: none; }
	textarea { position: relative; flex: 1 0 auto; height: 100%; margin: 0; padding: 0 12px; overflow: hidden; resize: none; font: inherit; tab-size: 2; white-space: pre; color: var(--text); background: none; border: 0; outline: none; }
	.chosen { position: absolute; left: 0; right: 0; background: var(--accent-soft); box-shadow: inset 3px 0 0 var(--accent); }
	/* Under the text that is written, which lets it through: a field has a single color. */
	.paint { position: absolute; top: 0; left: 48px; margin: 0; padding: 0 12px; font: inherit; tab-size: 2; white-space: pre; pointer-events: none; }
	.paint .on { color: var(--shared); }
	.over { color: transparent; caret-color: var(--text); }
	.over::selection { color: transparent; background: color-mix(in srgb, var(--accent) 45%, transparent); }
	.block { position: absolute; left: 0; right: 0; pointer-events: none; }
	.block::before { content: ''; position: absolute; inset: 0 auto 0 0; z-index: 2; width: 2px; background: var(--shared); }
	.chosen ~ .numbers { box-shadow: none; }
</style>
