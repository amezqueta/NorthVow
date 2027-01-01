<script lang="ts">
	import { ChevronDown } from '@lucide/svelte';
	import { cleanCss, STYLE_PATH, type Look } from '#lib/design.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { blocksOf } from '#lib/blocks.ts';
	import { elementAt, joinStyle, linesOf, splitStyle } from '#lib/markup.ts';
	import CodeText from './CodeText.svelte';
	import { elementOf, rulesFor, tidy } from './dom.ts';

	let { look, path, editable, way, name, onpick, onchange, onclose }: {
		look: Look;
		path: string;
		/** false: it is only read. */
		editable: boolean;
		/** What is chosen in the design. */
		way: number[] | null;
		/** How it is called. */
		name: string;
		onpick: (way: number[]) => void;
		onchange: (look: Look) => void;
		onclose: () => void;
	} = $props();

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

	// --- The two columns: the markup, and the styles of this design and of all of them ---

	const own = $derived(splitStyle(look.html));
	const write = (html: string, css: string) => tidy(joinStyle(html, css), path).html;
	const send = (html: string) => onchange({ ...look, html });

	let texts = $state<Record<string, CodeText>>({});
	/** Takes in what is written without waiting for the pause. */
	export function flush() {
		for (const t of Object.values(texts)) t?.flush();
	}

	const lines = $derived(way ? linesOf(own.html, way) : null);
	/** The blocks that repeat in other designs, without the ones inside another. */
	const blocks = $derived(blocksOf(own.html).filter((b, _, all) => !all.some((o) => o !== b && o.start <= b.start && o.end >= b.end)));
	const shared = $derived(blocks.flatMap((b) => linesOf(own.html, b.way) ?? []));
	/** The ones around what is chosen or, if there are none, all of them. */
	const names = $derived.by(() => {
		const all = blocksOf(own.html);
		const around = way ? all.filter((b) => b.way.every((n, i) => way[i] === n)) : [];
		return [...new Set((around.length ? around.slice(-1) : all).map((b) => b.name))];
	});
	const element = $derived(way ? elementOf(look.html, way) : null);
	const ownRules = $derived(element ? rulesFor(element, own.css) : []);
	const sharedRules = $derived(element ? rulesFor(element, look.css) : []);

	function choose(text: string, offset: number): boolean {
		const found = elementAt(text, offset);
		if (!found || found.join() === way?.join()) return false;
		onpick(found);
		return true;
	}
</script>

<section class="drawer" aria-label="Code of the design" bind:this={drawer} style:height={tall ? `min(${tall}px, calc(100% - 160px))` : null}>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (a movable separator is a control) -->
	<div class="grip" role="separator" tabindex="0" aria-orientation="horizontal" aria-label="Height of the code bar" title="Drag to change the height of the code bar" onpointerdown={ongrip} onkeydown={ongripkey}></div>
	<div class="head">
		<button class="fold" aria-expanded="true" aria-label="Fold the code bar" title="Fold" onclick={onclose}><ChevronDown size={14} /></button>
		<span class="file">{path.split('/').at(-1)}</span>
		{#if !editable}<small>Read only for now: what is in view is not the design you are changing</small>{/if}
	</div>
	<div class="columns">
		<div class="column">
			<p class="title">HTML {#if names.length}<span class="key">{names.length === 1 ? 'shared block' : 'shared blocks'} {names.map((n) => `«${n}»`).join(' ')}</span>{/if}</p>
			<div class="code">
				<CodeText bind:this={texts.html} says={own.html} label="HTML of the design" {editable} marked={lines ? [lines] : []} {shared} clean={(t) => splitStyle(write(t, own.css)).html} onchange={(t) => send(joinStyle(t, own.css))} onchoose={choose} />
			</div>
		</div>
		<div class="column">
			<p class="title">CSS {#if element}<span role="status">{ownRules.length + sharedRules.length ? 'Rules for' : 'No rule styles'} {name}</span>{/if}</p>
			<div class="code">
				<p class="of">Only in this design</p>
				<CodeText bind:this={texts.own} says={own.css} label="CSS of this design" {editable} marked={ownRules} clean={(t) => splitStyle(write(own.html, t)).css} onchange={(t) => send(write(own.html, t))} />
				<p class="of">{STYLE_PATH}, shared by all the designs</p>
				<CodeText bind:this={texts.shared} says={look.css} label="CSS shared by all the designs" {editable} marked={sharedRules} lead={!ownRules.length} clean={cleanCss} onchange={(css) => onchange({ ...look, css })} />
			</div>
		</div>
	</div>
</section>

<style>
	.grip { position: absolute; top: -5px; left: 0; right: 0; z-index: 5; height: 10px; cursor: ns-resize; touch-action: none; }
	/* Only the edge itself: it lights up when it can be dragged. */
	.grip::after { content: ''; position: absolute; top: 4px; left: 0; right: 0; height: 2px; }
	.grip:is(:hover, :active, :focus-visible)::after { background: var(--accent); }
	.grip:focus-visible { outline: none; }
	.drawer { position: relative; flex: none; display: flex; flex-direction: column; height: min(224px, 45%); min-height: 90px; min-width: 0; background: var(--bg-panel); border-top: 1px solid var(--border-strong); }
	.head { flex: none; display: flex; align-items: center; gap: 8px; min-height: 37px; padding: 4px 14px; font-size: 12px; border-bottom: 1px solid var(--border); }
	.file { font-family: var(--mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	small { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-dim); }
	button { color: var(--text-dim); background: none; border: 1px solid transparent; border-radius: var(--radius-sm); cursor: pointer; }
	button:hover { color: var(--text); background: var(--bg-hover); }
	.fold { flex: none; display: grid; place-items: center; width: 24px; height: 24px; padding: 0; }
	.columns { flex: 1; min-height: 0; display: flex; }
	.column { flex: 1 1 0; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
	.column + .column { border-left: 1px solid var(--border); }
	p { margin: 0; }
	.title { flex: none; display: flex; gap: 8px; padding: 4px 14px; font: 11px/18px var(--mono); white-space: nowrap; color: var(--text-faint); background: var(--bg); border-bottom: 1px solid var(--border); }
	.title span { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--accent-text); }
	.title .key { margin-left: auto; color: var(--shared); }
	.code { flex: 1; min-height: 0; overflow: auto; background: var(--bg); }
	.code:focus-within { box-shadow: inset 0 0 0 1px var(--accent-strong); }
	.of { position: sticky; top: 0; left: 0; z-index: 2; width: fit-content; min-width: 100%; box-sizing: border-box; padding: 2px 14px; font-size: 11px; color: var(--text-dim); background: var(--bg-panel); }
</style>
