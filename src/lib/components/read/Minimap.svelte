<script lang="ts">
	import { onMount } from 'svelte';

	/** The whole text in miniature. scroller is what moves; content, what is drawn; active, the id of the part being read. */
	let { scroller, content, active }: { scroller: HTMLElement; content: HTMLElement; active: string } = $props();

	interface Mark { x: number; y: number; w: number; h: number; kind: Kind }
	interface Part { id: string; title: string; top: number; bottom: number }
	type Kind = 'text' | 'title' | 'link' | 'code';
	const PAD = 10;
	/** Both are fixed: making the pane wider or narrower never makes the miniature larger or smaller. */
	const WIDTH = 116;
	const WIDEST = 1100;

	let canvas: HTMLCanvasElement;
	let width = $state(0);
	let height = $state(0);
	/** Sizes in pixels of the page. */
	let page = $state.raw({ height: 1, view: 1 });
	let scroll = $state(0);
	let marks = $state.raw<Mark[]>([]);
	let images = $state.raw<{ img: HTMLImageElement; x: number; y: number; w: number; h: number }[]>([]);
	let parts = $state.raw<Part[]>([]);
	let colors: Record<Kind | 'soft' | 'accent', string>;

	const scale = (WIDTH - PAD * 2) / WIDEST;
	const total = $derived(page.height * scale);
	const max = $derived(Math.max(0, page.height - page.view));
	/** If the miniature does not fit either, it moves with the page. */
	const shift = $derived(max ? (scroll / max) * Math.max(0, total - height) : 0);
	const lens = $derived({ top: scroll * scale - shift, height: Math.min(page.view * scale, height) });

	function measure() {
		if (!width) return;
		const base = scroller.getBoundingClientRect();
		const body = content.getBoundingClientRect();
		const [dx, dy] = [body.left, base.top - scroller.scrollTop];
		const found: Mark[] = [];
		const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
		const range = document.createRange();
		for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
			if (!node.data.trim()) continue;
			const el = node.parentElement!;
			const kind: Kind = el.closest('h1, h2, h3, h4, h5, h6') ? 'title' : el.closest('a') ? 'link' : el.closest('code') ? 'code' : 'text';
			// What a folded prompt hides is not on the page.
			const end = el.closest('.fold:not(.open) .fold-body')?.getBoundingClientRect().bottom ?? Infinity;
			for (const word of node.data.matchAll(/\S+/g)) {
				range.setStart(node, word.index);
				range.setEnd(node, word.index + word[0].length);
				for (const r of range.getClientRects()) if (r.bottom <= end) found.push({ x: r.left - dx, y: r.top - dy, w: r.width, h: r.height, kind });
			}
		}
		marks = found.sort((a, b) => a.y - b.y);
		images = [...content.querySelectorAll('img')].map((img) => {
			const r = img.getBoundingClientRect();
			return { img, x: r.left - dx, y: r.top - dy, w: r.width, h: r.height };
		});
		parts = [...content.querySelectorAll<HTMLElement>('article')].map((a) => {
			const r = a.getBoundingClientRect();
			return { id: a.id, title: a.querySelector('h2')?.textContent ?? '', top: r.top - dy, bottom: r.bottom - dy };
		});
		page = { height: scroller.scrollHeight, view: scroller.clientHeight };
		scroll = scroller.scrollTop;
	}

	function draw() {
		const ctx = canvas.getContext('2d');
		if (!ctx || !width || !height) return;
		const dpr = devicePixelRatio || 1;
		const [w, h] = [Math.round(width * dpr), Math.round(height * dpr)];
		if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, width, height);
		const y = (at: number) => at * scale - shift;
		const here = parts.find((p) => p.id === active);
		if (here) {
			ctx.fillStyle = colors.accent;
			ctx.fillRect(2, y(here.top), 2, Math.max(4, (here.bottom - here.top) * scale));
		}
		for (const i of images) {
			if (y(i.y + i.h) < 0 || y(i.y) > height || !i.img.complete || !i.img.naturalWidth) continue;
			ctx.globalAlpha = 0.75;
			ctx.drawImage(i.img, PAD + i.x * scale, y(i.y), i.w * scale, i.h * scale);
		}
		// Only what is in view: the first one by halves, and from there on.
		let [from, to] = [0, marks.length];
		while (from < to) {
			const mid = (from + to) >> 1;
			if (y(marks[mid].y) < -20) from = mid + 1;
			else to = mid;
		}
		for (let n = from; n < marks.length; n++) {
			const m = marks[n];
			const top = y(m.y);
			if (top > height) break;
			const tall = Math.max(1, m.h * scale * (m.kind === 'title' ? 0.7 : 0.5));
			ctx.globalAlpha = m.kind === 'text' ? 0.5 : 0.9;
			ctx.fillStyle = colors[m.kind];
			ctx.fillRect(PAD + m.x * scale, top + (m.h * scale - tall) / 2, Math.max(0.6, m.w * scale), tall);
		}
		ctx.globalAlpha = 1;
	}

	onMount(() => {
		const css = getComputedStyle(canvas);
		const v = (name: string) => css.getPropertyValue(name).trim();
		colors = { text: v('--text-dim'), title: v('--text'), link: v('--accent'), code: v('--ok'), soft: v('--accent-soft'), accent: v('--accent') };
		let frame = 0;
		const later = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(measure);
		};
		const onscroll = () => (scroll = scroller.scrollTop);
		const sizes = new ResizeObserver(later);
		for (const el of [scroller, content, canvas]) sizes.observe(el);
		// A change that leaves the same height also has to be drawn.
		const changes = new MutationObserver(later);
		changes.observe(content, { childList: true, subtree: true, characterData: true });
		content.addEventListener('load', later, true);
		scroller.addEventListener('scroll', onscroll, { passive: true });
		return () => {
			cancelAnimationFrame(frame);
			sizes.disconnect();
			changes.disconnect();
			content.removeEventListener('load', later, true);
			scroller.removeEventListener('scroll', onscroll);
		};
	});

	$effect(() => {
		void [marks, images, parts, scale, shift, active, width, height];
		draw();
	});

	// --- Moving through it ---

	let hover = $state<number | null>(null);
	let dragging = $state(false);
	let grab = 0;
	const label = $derived.by(() => {
		if (hover === null || !scale) return '';
		const at = (hover + shift) / scale;
		return parts.findLast((p) => p.top <= at)?.title ?? '';
	});
	const offset = (e: PointerEvent) => e.clientY - canvas.getBoundingClientRect().top;

	function onpointerdown(e: PointerEvent & { currentTarget: HTMLElement }) {
		if (e.button) return;
		e.preventDefault();
		e.currentTarget.setPointerCapture(e.pointerId);
		const y = offset(e);
		// Outside the lens, the page goes there first.
		if (y < lens.top || y > lens.top + lens.height) scroller.scrollTop = scroll = (y + shift) / scale - page.view / 2;
		grab = y - lens.top;
		dragging = true;
	}
	function onpointermove(e: PointerEvent) {
		hover = offset(e);
		const room = Math.min(total, height) - lens.height;
		if (dragging && room > 0) scroller.scrollTop = ((hover - grab) / room) * max;
	}
</script>

<!-- Only for the mouse: the keyboard and the screen reader have the page itself and its index. -->
<div
	class={['map', { dragging }]} aria-hidden="true" style:width={`${WIDTH}px`} bind:clientWidth={width} bind:clientHeight={height}
	{onpointerdown} {onpointermove} onpointerleave={() => (hover = null)} onlostpointercapture={() => (dragging = false)}
	onwheel={(e) => scroller.scrollBy({ top: e.deltaMode ? e.deltaY * 40 : e.deltaY })}
>
	<canvas bind:this={canvas}></canvas>
	{#if max}<div class="lens" style:top={`${lens.top}px`} style:height={`${lens.height}px`}></div>{/if}
	{#if label && hover !== null}<span class="label" style:top={`${Math.min(height - 16, Math.max(16, hover))}px`}>{label}</span>{/if}
</div>

<style>
	.map { position: relative; flex: none; height: 100%; border-left: 1px solid var(--border); background: var(--bg-panel); cursor: pointer; touch-action: none; user-select: none; }
	canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
	.lens { position: absolute; inset-inline: 0; background: color-mix(in srgb, var(--accent) 13%, transparent); border-block: 1px solid color-mix(in srgb, var(--accent) 35%, transparent); transition: background-color 0.15s; }
	.map:hover .lens { background: color-mix(in srgb, var(--accent) 20%, transparent); }
	.map.dragging .lens { background: color-mix(in srgb, var(--accent) 28%, transparent); }
	.label { position: absolute; right: calc(100% + 8px); max-width: 240px; padding: 4px 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius-sm); translate: 0 -50%; pointer-events: none; }
	@container panel (max-width: 620px) { .map { display: none; } }
</style>
