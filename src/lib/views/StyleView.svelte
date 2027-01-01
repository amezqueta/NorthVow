<script lang="ts">
	import More from '#lib/components/More.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { ChevronDown, SlidersHorizontal, Undo2 } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import { bringToLook } from '#lib/components/chat/chat.svelte.ts';
	import DesignThumb from '#lib/components/design/DesignThumb.svelte';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { designSections, hexColor, readTokens, setToken, tokenLabel, type Style } from '#lib/design.ts';
	import { pageOf } from '#lib/doc.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';

	const sections = $derived(project.info ? designSections(project.info.root, review.designs.map((d) => d.path)) : null);
	const waiting = $derived(new Set(review.designs.map((d) => d.path)));

	// --- The shared look ---

	let style = $state.raw<Style | null>(null);
	/** The look while something in it is being chosen: the previews follow it before it is saved. */
	let trying = $state<string | null>(null);
	let editing = $state(false);
	let saving = $state(false);
	let error = $state<string | null>(null);
	/** What it said before each change made here. */
	let back = $state.raw<string[]>([]);
	const tokens = $derived(readTokens(trying ?? style?.css ?? ''));

	let turn = 0;
	$effect(() => {
		void project.revision;
		void load();
	});
	async function load() {
		const id = ++turn;
		try {
			const next = await api.style();
			if (id !== turn) return;
			// Changed outside: what was here before is no longer what comes before it.
			if (style && next.css !== style.css) back = [];
			style = next;
		} catch (e) {
			if (id === turn) error = errorMessage(e);
		}
	}

	/** The ones that say most about the look, if it has them. The rest are seen when changing them. */
	const MAIN = ['--bg', '--bg-panel', '--surface', '--accent', '--text', '--text-dim', '--ok'];
	const swatches = $derived.by(() => {
		const colors = tokens.filter((t) => hexColor(t.value));
		const main = MAIN.flatMap((name) => colors.find((t) => t.name === name) ?? []);
		return [...new Set([...main, ...colors])].slice(0, 6);
	});

	async function save(css: string, undoing = false) {
		if (!style || saving) return;
		const was = style.css;
		if (css === was) return void (trying = null);
		saving = true;
		error = null;
		trying = css;
		try {
			const next = await api.saveStyle(css, was);
			turn++;
			style = next;
			back = undoing ? back.slice(0, -1) : [...back, was].slice(-60);
			await project.refresh();
		} catch (e) {
			error = errorMessage(e);
			await load();
		} finally {
			saving = false;
			trying = null;
		}
	}
	const change = (name: string, value: string) => setToken(style!.css, name, value);

	// --- Folded sections, remembered in this browser ---

	const closed = new SvelteSet<string>();
	/** How many designs of each section are written. */
	const STEP = 24;
	let limits = $state<Record<string, number>>({});
	const key = $derived(project.info && `projectbook:style:${project.info.name}`);
	$effect.pre(() => {
		if (!key) return;
		closed.clear();
		try {
			for (const path of JSON.parse(localStorage.getItem(key) ?? '[]')) closed.add(path);
		} catch {
			// It is only a convenience.
		}
	});
	function toggle(path: string) {
		if (!closed.delete(path)) closed.add(path);
		try {
			localStorage.setItem(key!, JSON.stringify([...closed]));
		} catch {
			// It is only a convenience.
		}
	}
</script>

<div class="page">
	<div class="page-head">
		<h1>Style</h1>
		<p>All the designs of the project, with the colors and type they share. Open one to change it.</p>
	</div>

	{#if tokens.length}
		<section class="look" aria-label="Colors and type">
			<div class="top">
				<ul class="swatches">
					{#each swatches as t (t.name)}<li><i style:background={t.value}></i><b>{tokenLabel(t.name)}</b><span>{t.value}</span></li>{/each}
				</ul>
				{#if back.length}<button class="btn" disabled={saving} title="The look goes back to what it was before the last change" onclick={() => save(back.at(-1)!, true)}><Undo2 size={15} /> Undo</button>{/if}
				<button class="btn" aria-expanded={editing} onclick={() => (editing = !editing)}><SlidersHorizontal size={15} /> Colors and type</button>
			</div>
			{#if editing}
				<div class="tokens">
					{#each tokens as t (t.name)}
						{const color = $derived(hexColor(t.value))}
						<label title={t.name}>
							<span>{tokenLabel(t.name)}</span>
							{#if color}<input type="color" value={color} disabled={saving} oninput={(e) => (trying = change(t.name, e.currentTarget.value))} onchange={(e) => save(change(t.name, e.currentTarget.value))} />
							{:else}<input class="input" value={t.value} disabled={saving} onchange={(e) => save(change(t.name, e.currentTarget.value))} />{/if}
						</label>
					{/each}
				</div>
			{/if}
		</section>
	{:else if style?.css}<p class="muted">design.css has no variables in ":root", so there is no shared look to change here.</p>{/if}
	{#if error}<p class="error-text" role="alert">{error}</p>{/if}

	{#each sections ?? [] as f (f.path)}
		{const open = $derived(!closed.has(f.path))}
		<section class="section">
			<h2><button aria-expanded={open} onclick={() => toggle(f.path)}><ChevronDown size={16} aria-hidden="true" /> {f.title} <span>{f.designs.length === 1 ? '1 design' : `${f.designs.length} designs`}</span></button></h2>
			{#if open}
				<ul class="grid">
					{#each f.designs.slice(0, limits[f.path] ?? STEP) as path (path)}
						{const off = $derived(style?.off[path])}
						<li class={['card', { off }]}>
							<a href={pageOf(path)} data-beside>
								<DesignThumb {path} css={trying} version={`${project.revision} ${review.designs.filter((d) => d.path === path).map((d) => d.at)}`} />
								<span class="text">
									<b>{path.split('/').at(-1)}</b><small>{path.split('/').slice(0, -1).join('/')}</small>
								</span>
							</a>
							{#if off || waiting.has(path)}
								<p class="states">
									{#if waiting.has(path)}<span class="state">Proposal waiting</span>{/if}
									{#if off}<button class="state own" title={`${off}. Ask the AI to bring it to the shared look`} onclick={() => bringToLook(path, off)}>Off-look</button>{/if}
								</p>
							{/if}
						</li>
					{/each}
				</ul>
				{#if f.designs.length > (limits[f.path] ?? STEP)}<More bind:limit={() => limits[f.path] ?? STEP, (n) => (limits[f.path] = n)} step={STEP} />{/if}
			{/if}
		</section>
	{:else}
		{#if sections}<p class="muted">There are no designs yet. The first one is drawn from the card of a folder, in the <a href="/">map</a>.</p>
		{:else}<Skeleton shape="designs" count={6} />{/if}
	{/each}
</div>

<style>
	.page > * { max-width: none; }
	ul { margin: 0; padding: 0; list-style: none; }
	.look { margin-bottom: 26px; padding: 16px; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); }
	.top { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
	.swatches { flex: 1; display: flex; flex-wrap: wrap; gap: 16px; min-width: 200px; }
	.swatches li { display: grid; gap: 4px; }
	.swatches i { width: 46px; height: 26px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); }
	.swatches b { font-size: 12px; font-weight: 500; color: var(--text-dim); }
	.swatches span { font: 12px var(--mono); }
	.tokens { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(250px, 100%), 1fr)); gap: 4px 28px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--border); }
	label { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 38px; font-size: 13px; }
	.input { width: 130px; min-height: 30px; padding: 3px 8px; }
	input[type='color'] { width: 44px; height: 28px; padding: 2px; background: none; border: 1px solid var(--border-strong); border-radius: 6px; cursor: pointer; }
	.section { padding-bottom: 20px; }
	.section + .section { padding-top: 14px; border-top: 1px solid var(--border); }
	h2 { margin: 0; font-size: 16px; }
	h2 button { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 34px; padding: 2px 8px 2px 0; font: inherit; text-align: left; color: var(--text); background: none; border: 0; border-radius: var(--radius-sm); cursor: pointer; }
	h2 button:hover { background: var(--bg-hover); }
	h2 button > :global(svg) { flex: none; color: var(--text-dim); }
	h2 button[aria-expanded='false'] > :global(svg) { transform: rotate(-90deg); }
	h2 span { font-size: 13px; font-weight: 400; color: var(--text-dim); }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(220px, 100%), 1fr)); gap: 14px; margin-top: 12px; }
	.card a { display: block; color: var(--text); text-decoration: none; }
	.card { overflow: hidden; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); }
	.card:hover { border-color: var(--border-strong); background: var(--bg-hover); }
	.card.off { border-color: var(--danger); }
	.text { display: grid; padding: 10px 12px; border-top: 1px solid var(--border); }
	.text b, .text small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.text b { font-size: 14px; font-weight: 500; }
	.text small { font: 12px/1.6 var(--mono); color: var(--text-dim); }
	.states { display: flex; flex-wrap: wrap; gap: 6px; margin: -4px 0 0; padding: 0 12px 10px; }
	.state { padding: 2px 9px; font-size: 12px; color: var(--accent-text); border: 1px solid var(--accent-strong); border-radius: 999px; }
	.state.own { font-family: inherit; line-height: inherit; color: var(--danger); background: none; border-color: var(--danger); cursor: pointer; }
	.state.own:hover { background: var(--danger-soft); }
</style>
