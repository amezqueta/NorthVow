<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { ChevronDown } from '@lucide/svelte';
	import { cleanCss, STYLE_PATH, type Look } from '#lib/design.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { elementAt, linesOf } from '#lib/markup.ts';
	import { tidy } from './dom.ts';

	let { look, path, editable, way, onpick, onchange, onclose }: {
		look: Look;
		path: string;
		/** false: it is only read. */
		editable: boolean;
		/** What is chosen in the design. */
		way: number[] | null;
		onpick: (way: number[]) => void;
		onchange: (look: Look) => void;
		onclose: () => void;
	} = $props();

	/** Each pause while writing is a step that can be undone. */
	const PAUSE = 500;
	const LINE = 20;

	// --- Height, remembered for each project in this browser ---

	const LEAST = 90;
	const key = $derived(`projectbook:code:${project.info?.name}`);
	let drawer: HTMLElement;
	/** null: the person has not chosen it. */
	let tall = $state<number | null>(null);
	$effect.pre(() => {
		try {
			tall = Number(localStorage.getItem(key)) || null;
		} catch {
			// It is only a convenience.
		}
	});
	function keep() {
		try {
			localStorage.setItem(key, String(tall));
		} catch {
			// It is only a convenience.
		}
	}
	/** What is seen, not what was asked for: with little room it is less. */
	const stretch = (from: number, by: number) => (tall = Math.max(LEAST, Math.min(Math.round(from + by), drawer.parentElement!.clientHeight - 160)));
	function ongrip(e: PointerEvent) {
		if (e.button) return;
		e.preventDefault();
		const grip = e.currentTarget as HTMLElement;
		grip.setPointerCapture(e.pointerId);
		const [from, start] = [e.clientY, drawer.offsetHeight];
		const move = (m: PointerEvent) => void stretch(start, from - m.clientY);
		grip.addEventListener('pointermove', move);
		grip.addEventListener('lostpointercapture', () => {
			grip.removeEventListener('pointermove', move);
			keep();
		}, { once: true });
	}
	function ongripkey(e: KeyboardEvent) {
		const by = { ArrowUp: 1, ArrowDown: -1 }[e.key];
		if (!by) return;
		e.preventDefault();
		stretch(drawer.offsetHeight, by * (e.shiftKey ? 100 : 20));
		keep();
	}

	let tab = $state<'html' | 'css'>('html');
	const says = $derived(look[tab]);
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
		sent = tab === 'css' ? cleanCss(text) : tidy(text, path).html;
		if (sent !== says) onchange({ ...look, [tab]: sent });
	}
	function settle() {
		flush();
		writing = false;
		text = look[tab];
	}
	function turn(to: typeof tab) {
		settle();
		tab = to;
	}
	onDestroy(flush);

	const lines = $derived(text.split('\n'));
	const widest = $derived(lines.reduce((n, l) => Math.max(n, l.length + (l.match(/\t/g)?.length ?? 0)), 0));
	const chosen = $derived(tab === 'html' && way ? linesOf(text, way) : null);

	let box = $state<HTMLElement>();
	/** The person is choosing from here: the code stays where it is. */
	let mine = false;
	$effect(() => {
		const at = chosen;
		if (!at || !box) return;
		if (mine) {
			mine = false;
			return;
		}
		const [top, bottom] = [at.from * LINE, (at.to + 1) * LINE];
		if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - LINE * 2) box.scrollTop = Math.max(0, bottom - top < box.clientHeight ? (top + bottom - box.clientHeight) / 2 : top - LINE);
	});

	function choose(e: Event & { currentTarget: HTMLTextAreaElement }) {
		if (tab !== 'html' || waiting) return;
		const found = elementAt(text, e.currentTarget.selectionStart);
		if (!found || found.join() === way?.join()) return;
		mine = true;
		onpick(found);
	}
</script>

<section class="drawer" aria-label="Code of the design" bind:this={drawer} style:height={tall ? `min(${tall}px, calc(100% - 160px))` : null}>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (a movable separator is a control) -->
	<div class="grip" role="separator" tabindex="0" aria-orientation="horizontal" aria-label="Height of the code bar" title="Drag to change the height of the code bar" onpointerdown={ongrip} onkeydown={ongripkey}></div>
	<div class="head">
		<button class="fold" aria-expanded="true" aria-label="Fold the code bar" title="Fold" onclick={onclose}><ChevronDown size={14} /></button>
		<span class="file">{tab === 'css' ? STYLE_PATH : path.split('/').at(-1)}</span>
		<small>{!editable ? 'Read only for now: what is in view is not the design you are changing' : tab === 'css' ? 'Shared by all the designs' : ''}</small>
		<div class="tabs" role="group" aria-label="Which code">
			<button aria-pressed={tab === 'html'} onclick={() => turn('html')}>HTML</button>
			<button aria-pressed={tab === 'css'} onclick={() => turn('css')}>CSS</button>
		</div>
	</div>
	<div class="code" bind:this={box}>
		<div class="sheet" style:height={`${lines.length * LINE}px`}>
			{#if chosen}<div class="chosen" style:top={`${chosen.from * LINE}px`} style:height={`${(chosen.to - chosen.from + 1) * LINE}px`}></div>{/if}
			<pre class="numbers" aria-hidden="true">{lines.map((_, i) => i + 1).join('\n')}</pre>
			<textarea
				bind:value={text} {oninput} onclick={choose} onblur={settle} readonly={!editable} wrap="off" spellcheck="false" autocapitalize="off" autocomplete="off"
				onkeyup={(e) => { if (/^(?:Arrow|Page|Home|End)/.test(e.key)) choose(e); }}
				aria-label={tab === 'css' ? 'CSS shared by all the designs' : 'HTML of the design'} style:width={`calc(${widest + 2}ch + 24px)`}
			></textarea>
		</div>
	</div>
</section>

<style>
	.grip { position: absolute; top: -5px; left: 0; right: 0; z-index: 5; height: 10px; cursor: ns-resize; touch-action: none; }
	.grip::after { content: ''; position: absolute; top: 3px; left: calc(50% - 24px); width: 48px; height: 4px; background: var(--border-strong); border-radius: 2px; }
	.grip:is(:hover, :active, :focus-visible)::after { background: var(--accent); }
	.grip:focus-visible { outline: none; }
	.drawer { position: relative; flex: none; display: flex; flex-direction: column; height: min(224px, 45%); min-height: 90px; min-width: 0; background: var(--bg-panel); border-top: 1px solid var(--border-strong); }
	.head { flex: none; display: flex; align-items: center; gap: 8px; min-height: 37px; padding: 4px 14px; font-size: 12px; border-bottom: 1px solid var(--border); }
	.file { font-family: var(--mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	small { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-dim); }
	button { color: var(--text-dim); background: none; border: 1px solid transparent; border-radius: var(--radius-sm); cursor: pointer; }
	button:hover { color: var(--text); background: var(--bg-hover); }
	.fold { flex: none; display: grid; place-items: center; width: 24px; height: 24px; padding: 0; }
	.tabs { flex: none; display: flex; gap: 4px; }
	.tabs button { min-height: 26px; padding: 2px 10px; font: 12px var(--mono); }
	.tabs button[aria-pressed='true'] { color: var(--accent-text); background: var(--accent-soft); border-color: var(--border-strong); }
	.code { flex: 1; min-height: 0; overflow: auto; background: var(--bg); }
	.sheet { position: relative; display: flex; width: max-content; min-width: 100%; margin: 6px 0; font: 12px/20px var(--mono); }
	.numbers { position: sticky; left: 0; z-index: 1; flex: none; min-width: 48px; margin: 0; padding: 0 10px; font: inherit; text-align: right; color: var(--text-faint); background: var(--bg); user-select: none; }
	textarea { position: relative; flex: 1 0 auto; height: 100%; margin: 0; padding: 0 12px; overflow: hidden; resize: none; font: inherit; tab-size: 2; white-space: pre; color: var(--text); background: none; border: 0; outline: none; }
	.code:focus-within { box-shadow: inset 0 0 0 1px var(--accent-strong); }
	.chosen { position: absolute; left: 0; right: 0; background: var(--accent-soft); box-shadow: inset 3px 0 0 var(--accent); }
	.chosen ~ .numbers { box-shadow: none; }
</style>
