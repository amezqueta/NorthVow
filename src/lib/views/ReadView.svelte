<script lang="ts">
	import '#lib/components/pages/pages.css';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { tick, untrack } from 'svelte';
	import { Network, Pencil, Undo2 } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import type { MapNode } from '#lib/components/map/tree.ts';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import LinkCard from '#lib/components/read/LinkCard.svelte';
	import Minimap from '#lib/components/read/Minimap.svelte';
	import { INDEX, splitFront, withoutSections } from '#lib/doc.ts';
	import { renderMarkdown, type Together } from '#lib/markdown.ts';
	import { resolveRefs } from '#lib/refs.ts';
	import { motion } from '#lib/state/motion.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';

	let texts = $state.raw<Map<string, string> | null>(null);
	let error = $state<string | null>(null);
	let query = $state('');

	let request = 0;
	$effect(() => {
		void project.revision;
		untrack(load);
	});
	async function load() {
		const id = ++request;
		try {
			const list = await api.texts();
			if (id !== request) return;
			texts = new Map(list.map((t) => [t.path, t.text]));
			error = null;
		} catch (e) {
			if (id === request) error = errorMessage(e);
		}
	}

	const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	const idOf = (path: string, heading = '') => `doc-${path}${heading && `#${heading}`}`;
	const hrefOf = (id: string) => `#${encodeURIComponent(id)}`;

	/** In map order: each folder and, behind it, what it carries inside. */
	const all = $derived.by(() => {
		const walk = (n: MapNode, trail: string[]): { node: MapNode; trail: string[] }[] =>
			[{ node: n, trail }, ...n.children.flatMap((c) => walk(c, n.id ? [...trail, n.title] : trail))];
		if (!project.tree || !texts) return [];
		const nodes = walk(project.tree, []);
		const known = new Set(nodes.map(({ node }) => node.doc?.path));
		const together: Together = { id: idOf, has: (path) => known.has(path), variables: project.variables, fold: true };
		return nodes.flatMap(({ node, trail }) => {
			if (!node.doc) return [];
			const path = node.doc.path;
			const body = withoutSections(splitFront(texts!.get(path) ?? '').body, [INDEX]).replace(/^\s*#\s.*(\n|$)/, '').trim();
			const html = body && renderMarkdown(body, path, together);
			return [{ node, trail, path, html, search: fold(`${node.title} ${node.description} ${resolveRefs(body, project.variables)}`) }];
		});
	});
	const docs = $derived.by(() => {
		const terms = fold(query).split(/\s+/).filter(Boolean);
		return all.filter((d) => terms.every((t) => d.search.includes(t)));
	});

	let scroller = $state<HTMLElement>();
	let content = $state<HTMLElement>();
	let index = $state<HTMLElement>();

	// --- Where the person is ---

	let active = $state('');
	/** The part jumped to, which near the end may not reach the top. It holds until the person moves. */
	let held = '';
	const release = () => (held = '');

	function locate() {
		if (!scroller || !content) return;
		const { top, height } = scroller.getBoundingClientRect();
		const left = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
		// The reading line is near the top and goes down in the last screen, so the last parts are reached too.
		const line = top + 120 + (height - 120) * Math.max(0, 1 - left / height);
		const parts = [...content.querySelectorAll<HTMLElement>('article')];
		const now = parts.find((a) => a.id === held) ?? parts.findLast((a) => a.getBoundingClientRect().top <= line) ?? parts[0];
		active = now?.id ?? '';
	}
	$effect(() => {
		if (!scroller || !content) return;
		const el = scroller;
		let frame = 0;
		const later = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(locate);
		};
		const sizes = new ResizeObserver(later);
		sizes.observe(content);
		el.addEventListener('scroll', later, { passive: true });
		const moves = ['wheel', 'pointerdown', 'keydown'] as const;
		// Also from the minimap, which is outside the page.
		for (const m of moves) el.parentElement!.addEventListener(m, release, { passive: true, capture: true });
		return () => {
			cancelAnimationFrame(frame);
			sizes.disconnect();
			el.removeEventListener('scroll', later);
			for (const m of moves) el.parentElement?.removeEventListener(m, release, { capture: true });
		};
	});
	/** The index follows, without moving the page. */
	$effect(() => {
		if (!active || !index) return;
		const item = index.querySelector<HTMLElement>('[aria-current]');
		if (!item) return;
		const [a, b] = [item.getBoundingClientRect(), index.getBoundingClientRect()];
		if (a.top < b.top + 30 || a.bottom > b.bottom - 30) index.scrollTop += a.top - b.top - b.height / 2;
	});

	// --- Links inside the page ---

	/** Links the person left from, to go back to them. */
	let left = $state.raw<{ link: Element; top: number }[]>([]);
	const behavior = () => (motion.on ? 'smooth' : 'instant');

	async function jump(id: string) {
		const path = id.replace(/^doc-/, '').split('#')[0];
		if (!docs.some((d) => d.path === path)) {
			query = '';
			await tick();
		}
		const find = (x: string) => content?.querySelector<HTMLElement>(`#${CSS.escape(x)}`);
		const article = find(idOf(path));
		// A heading that no longer exists, or the index, which is not shown: its document.
		const target = find(id) ?? article;
		if (!scroller || !article || !target) return;
		const folded = target.closest<HTMLElement>('.fold:not(.open)');
		if (folded) unfold(folded, true);
		held = active = article.id;
		scroller.scrollTo({ top: scroller.scrollTop + target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24, behavior: behavior() });
		const title = target.matches('article') ? target.querySelector('h2')! : target;
		title.tabIndex = -1;
		title.focus({ preventScroll: true });
		title.animate([{ backgroundColor: 'rgb(165 107 255 / 0.35)' }, { backgroundColor: 'transparent' }], { duration: 2200, easing: 'ease-in' });
	}

	function unfold(fold: HTMLElement, open: boolean) {
		fold.classList.toggle('open', open);
		const button = fold.querySelector<HTMLElement>('.fold-head button')!;
		button.setAttribute('aria-expanded', String(open));
		button.textContent = open ? 'Show less' : 'Show it whole';
		// Closing it from far below: its beginning stays in view.
		if (!open && scroller && fold.getBoundingClientRect().top < scroller.getBoundingClientRect().top) fold.scrollIntoView({ block: 'start' });
	}

	function back() {
		const last = left.at(-1);
		left = left.slice(0, -1);
		release();
		if (!last?.link.isConnected || !scroller) return;
		scroller.scrollTo({ top: scroller.scrollTop + last.link.getBoundingClientRect().top - last.top, behavior: behavior() });
		(last.link as HTMLElement).focus({ preventScroll: true });
	}

	/** Before the panes, which would open it in their own way. */
	$effect(() => {
		if (!scroller) return;
		const el = scroller;
		const onclick = (e: MouseEvent) => {
			const a = (e.target as Element).closest('a');
			const prompt = a ? null : (e.target as Element).closest<HTMLElement>('.fold');
			// Folded, all of it opens; open, only its button closes it, so its text can be selected.
			if (prompt && (!prompt.classList.contains('open') || (e.target as Element).closest('.fold-head button'))) return unfold(prompt, !prompt.classList.contains('open'));
			const raw = a?.getAttribute('href');
			if (!a || !raw?.startsWith('#') || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
			e.preventDefault();
			left = a.dataset.doc ? [...left, { link: a, top: a.getBoundingClientRect().top }] : [];
			void jump(decodeURIComponent(raw.slice(1)));
		};
		el.addEventListener('click', onclick);
		return () => el.removeEventListener('click', onclick);
	});
</script>

<div class="read">
	<div class="page" bind:this={scroller}>
		<div class="page-head">
			<h1>Read everything</h1>
			<p>The whole project, in sequence, as the AI that builds it will read it.</p>
		</div>
		{#if error}<div class="pg-notice danger" role="alert"><p>It could not be read: {error}</p><button class="btn" onclick={load}>Retry</button></div>{/if}
		{#if texts}
			<div class="cols">
				<nav aria-label="Content">
					<input class="input" type="search" placeholder="Filter" aria-label="Filter documents by text" bind:value={query} />
					<ul bind:this={index}>
						{#each docs as d (d.path)}
							<li style:padding-left={`${Math.max(0, d.node.depth - 1) * 14}px`}><a class={{ top: d.node.depth < 2 }} href={hrefOf(idOf(d.path))} aria-current={active === idOf(d.path) ? 'location' : undefined}>{d.node.title}</a></li>
						{/each}
					</ul>
				</nav>
				<div class="docs" bind:this={content}>
					{#each docs as d (d.path)}
						<article id={idOf(d.path)} class={{ sub: d.node.depth > 1 }} style:--level={Math.max(0, d.node.depth - 1)}>
							{#if d.trail.length}<p class="trail">{d.trail.join(' / ')}</p>{/if}
							<div class="head">
								<h2>{d.node.title}</h2>
								<a class="btn icon ghost" href={d.node.href} aria-label={`View ${d.node.title} on the map`} title="View on the map"><Network size={16} /></a>
								{#if d.path === 'rules.md' || !d.node.id}<a class="btn icon ghost" href={d.node.id ? '/rules' : '/project'} aria-label={`Edit ${d.node.title}`} title="Edit"><Pencil size={16} /></a>{/if}
							</div>
							{#if d.node.description}<p class="lead">{d.node.description}</p>{/if}
							{#if d.html}<div class="prose" data-text={d.path}>{@html d.html}</div>{/if}
						</article>
					{:else}<p class="muted">No document contains that text.</p>{/each}
				</div>
			</div>
		{:else if !error}<Skeleton shape="text" count={4} />{/if}
	</div>
	{#if left.length}<button class="btn back" onclick={back}><Undo2 size={16} /> Back to where you were</button>{/if}
	{#if scroller && content}
		<Minimap {scroller} {content} {active} />
		<LinkCard {content} />
	{/if}
</div>

<style>
	.read { position: relative; display: flex; height: 100%; }
	.page { flex: 1; min-width: 0; }
	.page > * { max-width: 1320px; margin-inline: auto; }
	.cols { display: grid; grid-template-columns: 210px minmax(0, 1fr); gap: 56px; align-items: start; }
	nav { position: sticky; top: 0; display: flex; flex-direction: column; max-height: calc(100cqh - 40px); }
	ul { margin: 10px 0 0; padding: 0; overflow-y: auto; list-style: none; }
	nav a { display: block; padding: 4px 8px; font-size: 14px; color: var(--text-dim); text-decoration: none; border-radius: 6px; overflow-wrap: anywhere; transition: background-color 0.2s, color 0.2s; }
	nav a.top { font-weight: 600; color: var(--text); }
	nav a:hover { background: var(--bg-hover); }
	nav a:focus-visible { outline-offset: -2px; }
	nav a[aria-current] { color: var(--accent-text); background: color-mix(in srgb, var(--accent) 14%, transparent); }
	.back { position: absolute; bottom: 20px; left: 50%; z-index: 2; translate: -50% 0; box-shadow: 0 8px 24px rgb(0 0 0 / 0.45); }

	/* Typography for a long read */
	.docs { --step: 36px; max-width: 110ch; padding-bottom: 30cqh; font-size: 17px; line-height: 1.7; overflow-wrap: anywhere; }
	.prose :global(blockquote) { margin-left: 0; }
	/* What is inside something starts further in: a subfolder under its folder, a section under the title of its document. */
	article { margin-left: calc(var(--level) * var(--step)); }
	.prose > :global(h2), .prose > :global(h2 ~ *) { margin-left: var(--step); }
	article + article { margin-top: 56px; }
	article + article:not(.sub) { margin-top: 72px; padding-top: 56px; border-top: 1px solid var(--border-strong); }
	.trail { margin: 0 0 4px; font-size: 13px; line-height: 1.4; color: var(--text-faint); }
	.head { display: flex; align-items: center; gap: 4px; }
	h2 { margin: 0 auto 0 0; font: 650 34px/1.2 'Segoe UI Variable Display', var(--font); letter-spacing: -0.015em; border-radius: 6px; }
	.sub h2 { font-size: 25px; }
	h2:focus, .prose :global(:is(h2, h3, h4):focus) { outline: none; }
	.lead { margin: 8px 0 0; font-size: 19px; line-height: 1.5; color: var(--text-dim); text-wrap: pretty; }
	.prose { margin-top: 22px; color: color-mix(in srgb, var(--text) 88%, var(--bg)); }
	.prose :global(:is(p, ul, ol, blockquote, pre, table)) { margin-block: 0 1em; margin-right: 0; }
	.prose :global(p) { text-wrap: pretty; }
	.prose :global(:is(h2, h3, h4)) { margin-block: 1.9em 0.5em; color: var(--text); font-weight: 650; border-radius: 6px; }
	.prose :global(h2) { font-size: 20px; }
	.prose :global(h3) { font-size: 17.5px; }
	.prose :global(h4) { font-size: 16px; color: var(--text-dim); }
	.prose > :global(:first-child) { margin-top: 0; }
	.prose :global(strong) { color: var(--text); }
	.prose :global(:is(ul, ol)) { padding-left: 1.4em; }
	.prose :global(li + li) { margin-top: 0.4em; }
	.prose :global(li > :is(ul, ol)) { margin: 0.4em 0 0; }
	.prose :global(li::marker) { color: var(--accent); }
	.prose :global(a) { text-decoration-color: color-mix(in srgb, var(--accent) 50%, transparent); text-underline-offset: 3px; }
	.prose :global(a:hover) { text-decoration-color: currentColor; }
	/* A variable: its value, set apart from the text */
	.prose :global(.var) { padding: 1px 6px; font-family: var(--mono); font-size: 0.86em; color: var(--accent-text); background: color-mix(in srgb, var(--accent) 16%, transparent); border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent); border-radius: 5px; text-decoration: none; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
	.prose :global(a.var:hover) { background: color-mix(in srgb, var(--accent) 30%, transparent); border-color: var(--accent); }
	.prose :global(code .var) { font-size: 1em; }
	/* A prompt, folded */
	.prose :global(.fold) { margin-bottom: 1em; padding: 12px 18px; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); }
	.prose :global(.fold-head) { display: flex; align-items: center; justify-content: space-between; margin: 0 0 8px; font-size: 13px; color: var(--text-dim); }
	.prose :global(.fold-head button) { padding: 2px 4px; color: var(--accent-text); background: none; border: 0; text-decoration: underline; cursor: pointer; }
	.prose :global(.fold-body > :first-child) { margin-top: 0; }
	.prose :global(.fold-body > :last-child) { margin-bottom: 0; }
	.prose :global(.fold:not(.open)) { cursor: pointer; }
	.prose :global(.fold:not(.open) .fold-body) { max-height: 5.6em; overflow: hidden; mask-image: linear-gradient(#000 35%, transparent); }
	.prose :global(.fold:not(.open):hover) { border-color: var(--border-strong); }
	.prose :global(blockquote) { padding: 2px 0 2px 20px; color: var(--text-dim); border-left: 3px solid var(--accent-strong); }
	.prose :global(blockquote > :last-child) { margin-bottom: 0; }
	.prose :global(hr) { width: 64px; margin: 2.4em auto; border: 0; border-top: 2px solid var(--border-strong); }
	.prose :global(pre) { padding: 16px 18px; font-size: 15px; line-height: 1.55; background: var(--bg-panel); }
	.prose :global(table) { font-size: 15px; line-height: 1.5; }
	.prose :global(:is(th, td)) { padding: 9px 14px 9px 0; border: 0; border-bottom: 1px solid var(--border); vertical-align: top; }
	.prose :global(th) { color: var(--text-dim); font-weight: 600; border-bottom-color: var(--border-strong); }
	.prose :global(img) { display: block; width: auto; max-height: 420px; margin: 0.4em 0; }

	@container panel (max-width: 900px) { .cols { grid-template-columns: 170px minmax(0, 1fr); gap: 32px; } }
	@container panel (max-width: 720px) {
		.cols { grid-template-columns: minmax(0, 1fr); gap: 20px; }
		nav { position: static; }
		ul { display: none; }
		.docs { --step: 14px; font-size: 16px; }
		h2 { font-size: 28px; }
		.sub h2 { font-size: 22px; }
	}
</style>
