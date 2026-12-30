<script lang="ts">
	import '#lib/components/pages/pages.css';
	import { onDestroy, tick, untrack } from 'svelte';
	import { ChevronRight, Code, Copy, CornerLeftUp, ListTree, Move, Palette, Redo2, Save, Sparkles, Trash2, Undo2, X } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import DesignCanvas, { type Picked } from '#lib/components/design/DesignCanvas.svelte';
	import { isBlank, markPart, replacePart, tidy, withSize, type Part } from '#lib/components/design/dom.ts';
	import { guardUnsaved } from '#lib/components/pages/unsaved.ts';
	import { docUrl, errorMessage, parentOf } from '#lib/components/pages/util.ts';
	import { cleanCss, hexColor, readTokens, setToken, sizeOf, SIZES, STARTER_CSS, tokenLabel, type DesignDraft, type Look } from '#lib/design.ts';
	import { mapPage } from '#lib/doc.ts';
	import { getHere } from '#lib/state/panes.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { sketching } from '#lib/state/sketch.svelte.ts';

	const here = getHere();
	const path = $derived(here.url.searchParams.get('path') ?? '');
	const folder = $derived(project.folder(parentOf(path)));
	const title = $derived(folder?.title ?? path);

	let loaded = $state(false);
	let error = $state<string | null>(null);
	let problem = $state<string | null>(null);
	/** What the files said the last time they were read or written. */
	let disk = $state.raw<{ html: string | null; css: string }>({ html: null, css: '' });
	/** The file has parts that are not shown and would be lost when saving. */
	let lossy = $state(false);

	/** Every step by hand or accepted, to go back and forward. Empty: there is no design yet. */
	let steps = $state.raw<Look[]>([]);
	let at = $state(-1);
	/** The step that is on disk. */
	let kept = $state.raw<Look | null>(null);
	const now = $derived<Look | null>(steps[at] ?? null);
	const dirty = $derived(!!now && (now.html !== kept?.html || now.css !== kept?.css));
	guardUnsaved(() => dirty);

	let proposal = $state.raw<DesignDraft | null>(null);
	/** The last proposal shown here: decided or not, it is not brought back. */
	let seen: string | undefined;
	let before = $state(false);
	const shown = $derived<Look | null>(proposal && !(before && now) ? proposal : now);

	let sizeId = $state(SIZES[0].id);
	const size = $derived(sizeOf(sizeId));
	let picked = $state<Picked | null>(null);
	let canvas = $state<DesignCanvas>();
	let styling = $state(false);
	let width = $state(0);
	let parts = $state.raw<Part[]>([]);
	/** null: the person has not said, so it is there if it fits. */
	let listing = $state<boolean | null>(null);
	const listed = $derived(listing ?? width >= 760);
	let saving = $state(false);
	let asking = $state(false);
	let request = $state('');
	let textInput = $state<HTMLInputElement>();
	const tokens = $derived(readTokens(now?.css ?? ''));

	// --- Reading ---

	let turn = 0;
	let current: string | null = null;
	$effect(() => {
		void project.revision;
		const target = path;
		// The chat may draw it while it is open.
		void review.designs.find((d) => d.path === target)?.at;
		untrack(() => load(target));
	});

	async function load(target: string) {
		const id = ++turn;
		if (target !== current) {
			current = target;
			loaded = lossy = before = false;
			steps = [];
			at = -1;
			kept = proposal = picked = null;
			disk = { html: null, css: '' };
			error = problem = null;
			request = '';
			seen = undefined;
		}
		if (!target) return;
		try {
			const file = await api.design(target);
			if (id !== turn) return;
			error = null;
			// A draft is never replaced by what is on disk: when saving, it asks.
			if (!loaded || (!dirty && !saving && (file.html !== disk.html || file.css !== disk.css))) {
				disk = { html: file.html, css: file.css };
				if (file.html) {
					const clean = tidy(file.html, target);
					lossy = clean.lost;
					sizeId = sizeOf(clean.size).id;
					kept = { html: clean.html, css: file.css };
					steps = [kept];
					at = 0;
				}
			}
			if (file.draft && !asking && !saving && (!loaded || file.draft.at !== seen)) {
				proposal = file.draft;
				seen = file.draft.at;
				before = false;
				sizeId = sizeOf(tidy(file.draft.html, target).size).id;
			}
			loaded = true;
		} catch (e) {
			if (id === turn) error = errorMessage(e);
		}
	}
	onDestroy(() => {
		turn++;
		if (asking) sketching.stop();
	});

	// --- Changing by hand ---

	function step(look: Look) {
		steps = [...steps.slice(0, at + 1), look].slice(-60);
		at = steps.length - 1;
	}
	const undo = () => { if (at > 0 && !proposal) at--; };
	const redo = () => { if (at < steps.length - 1 && !proposal) at++; };

	function changeSize(id: string) {
		sizeId = id;
		if (now && !proposal) step({ ...now, html: withSize(now.html, id, path) });
	}

	function token(name: string, value: string, keep: boolean) {
		if (!now) return;
		const css = setToken(now.css, name, cleanCss(value));
		if (keep) {
			if (css !== now.css) step({ ...now, css });
		} else canvas?.tryCss(css);
	}

	async function save(): Promise<boolean> {
		if (!now || saving) return false;
		const target = path;
		const look = now;
		saving = true;
		problem = null;
		try {
			const file = await api.design(target);
			const styled = look.css !== kept?.css;
			const clash = file.html !== disk.html || (styled && file.css !== disk.css);
			if (clash && !confirm('This design changed on disk while you were editing it. Save your version over it?')) return false;
			if (lossy && !confirm('This file has parts that a design cannot have, such as scripts or addresses to other sites. If you save, they will be removed. Save it?')) return false;
			const next = await api.saveDesign(target, { html: look.html, css: styled ? look.css : file.css });
			if (path !== target) return true;
			turn++; // Discards reads from before the save.
			disk = { html: next.html, css: next.css };
			kept = look;
			lossy = false;
		} catch (e) {
			problem = `It could not be saved: ${errorMessage(e)}`;
			return false;
		} finally {
			saving = false;
		}
		await project.refresh();
		return true;
	}

	// --- Asking the AI ---

	async function ask(e: SubmitEvent) {
		e.preventDefault();
		const text = request.trim();
		if (!text || asking || sketching.since) return;
		const target = path;
		// With a proposal in view, the next request goes on from it.
		const base = proposal ?? now;
		const way = proposal ? null : (picked?.way ?? null);
		asking = true;
		problem = null;
		const signal = sketching.start(`Designing ${title}`);
		try {
			const css = base?.css ?? disk.css;
			const answer = await api.askDesign(target, {
				html: base ? (way ? markPart(base.html, way, target) : base.html) : '', css, request: text, size: sizeId, part: !!way
			}, signal);
			const whole = way && base ? replacePart(base.html, way, answer.html, target) : withSize(answer.html, sizeId, target);
			if (!whole || isBlank(whole)) throw new Error('The model did not return a design. Try describing it another way.');
			const draft: DesignDraft = { html: whole, css: cleanCss(answer.css ?? (css || STARTER_CSS)), request: text, session: proposal?.session, at: new Date().toISOString() };
			seen = draft.at;
			void api.saveDesignDraft(target, draft).then(() => review.load(), () => {});
			if (path !== target) return;
			proposal = draft;
			before = false;
			request = '';
		} catch (err) {
			if (!signal.aborted && path === target) problem = errorMessage(err);
		} finally {
			sketching.end();
			asking = false;
		}
	}

	async function accept() {
		if (!proposal) return;
		step({ html: tidy(proposal.html, path).html, css: proposal.css });
		proposal = null;
		if (await save()) void review.load();
	}

	function reject() {
		proposal = null;
		before = false;
		void api.saveDesignDraft(path, null).then(() => review.load(), (e) => (problem = errorMessage(e)));
	}

	// --- Keyboard ---

	const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

	function onkeydown(e: KeyboardEvent) {
		if (!here.active || e.defaultPrevented || document.querySelector('dialog[open]')) return;
		const key = e.key.toLowerCase();
		const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
		if (ctrl && key === 's') {
			e.preventDefault();
			if (dirty) void save();
			return;
		}
		if ((e.target as HTMLElement).closest?.('input, textarea, select, [role="separator"]')) return;
		if (ctrl && (key === 'z' || key === 'y')) {
			e.preventDefault();
			if (key === 'y' || e.shiftKey) redo();
			else undo();
		} else if (picked && !ctrl && !e.altKey) {
			if (ARROWS[e.key]) canvas?.nudge(...ARROWS[e.key], e.shiftKey);
			else if (e.key === 'Delete' || e.key === 'Backspace') canvas?.remove();
			else if (e.key === 'Escape') canvas?.clear();
			else return;
			e.preventDefault();
		}
	}

	async function editText() {
		await tick();
		textInput?.focus();
		textInput?.select();
	}
</script>

<svelte:window {onkeydown} />

<div class="design" bind:clientWidth={width}>
	<header>
		<nav aria-label="Location">
			<a href={mapPage(parentOf(path))}>{title}</a><ChevronRight size={14} aria-hidden="true" /><span>{path.split('/').at(-1)}</span>
		</nav>
		<div class="sizes" role="group" aria-label="Screen">
			{#each SIZES as s (s.id)}<button class="btn ghost" aria-pressed={sizeId === s.id} disabled={!!proposal || asking} onclick={() => changeSize(s.id)}>{s.label}</button>{/each}
		</div>
		{#if shown}<button class="btn icon ghost" aria-label="Hierarchy" title="Hierarchy: the sections and blocks of the design" aria-pressed={listed} onclick={() => (listing = !listed)}><ListTree size={16} /></button>{/if}
		{#if now}
			<button class="btn icon ghost" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={at < 1 || !!proposal} onclick={undo}><Undo2 size={16} /></button>
			<button class="btn icon ghost" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={at >= steps.length - 1 || !!proposal} onclick={redo}><Redo2 size={16} /></button>
			<button class="btn icon ghost" aria-label="Shared look" title="Shared look: colors and type of all designs" aria-pressed={styling} onclick={() => (styling = !styling)}><Palette size={16} /></button>
			{#if disk.html}<a class="btn icon ghost" href={docUrl(path)} data-beside aria-label="See the HTML" title="See the HTML"><Code size={16} /></a>{/if}
			<button class="btn primary" disabled={!dirty || saving || !!proposal} title="Ctrl+S" onclick={save}><Save size={16} /> {saving ? 'Saving…' : dirty ? 'Save' : 'Saved'}</button>
		{/if}
	</header>

	{#if error}<div class="pg-notice danger" role="alert"><p>The design could not be opened: {error}</p><button class="btn" onclick={() => load(path)}>Retry</button></div>{/if}
	{#if problem}<div class="pg-notice danger" role="alert"><p>{problem}</p></div>{/if}
	{#if lossy}<div class="pg-notice warn"><p>This file has parts that are not shown here, such as scripts. Saving it from here would remove them.</p></div>{/if}

	{#if picked && !proposal}
		<div class="tools" role="toolbar" aria-label="Chosen element">
			{#if picked.text !== null}
				<input
					class="input" bind:this={textInput} value={picked.text} aria-label="Text" oninput={(e) => canvas?.write(e.currentTarget.value, false)}
					onchange={(e) => canvas?.write(e.currentTarget.value, true)} onkeydown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
				/>
			{:else}<span class="name">{picked.name}</span>{/if}
			{#if picked.nested}<button class="btn ghost" title="Choose the box that contains it" onclick={() => canvas?.outer()}><CornerLeftUp size={15} /> Box around</button>{/if}
			<button class="btn ghost" aria-pressed={picked.free} title="Free: it goes exactly where you drop it. If not, it takes its place among the others" onclick={() => canvas?.toggleFree()}><Move size={15} /> Free</button>
			<button class="btn icon ghost" aria-label="Duplicate" title="Duplicate" onclick={() => canvas?.duplicate()}><Copy size={15} /></button>
			<button class="btn icon ghost" aria-label="Remove" title="Remove (Del)" onclick={() => canvas?.remove()}><Trash2 size={15} /></button>
		</div>
	{:else if proposal}
		<div class="tools" role="status">
			<Sparkles size={15} aria-hidden="true" /><span class="name">{proposal.request}</span>
			{#if now}
				<div class="sizes" role="group" aria-label="Compare">
					<button class="btn ghost" aria-pressed={before} onclick={() => (before = true)}>Before</button>
					<button class="btn ghost" aria-pressed={!before} onclick={() => (before = false)}>After</button>
				</div>
			{/if}
			<button class="btn" disabled={asking} onclick={reject}>Reject</button>
			<button class="btn primary" disabled={asking || saving} onclick={accept}>Accept</button>
		</div>
		{#if disk.css && proposal.css !== (now?.css ?? disk.css)}<p class="hint">It also changes the shared look, which all the designs use.</p>{/if}
	{:else if now}
		<p class="hint">Click something to choose it and drag it to another place. Double click changes its text.</p>
	{/if}

	<div class="middle">
		{#if shown && listed}
			<aside class="parts" aria-label="Hierarchy">
				<div class="side-head"><h2>Hierarchy</h2><button class="btn icon ghost" aria-label="Close" onclick={() => (listing = false)}><X size={16} /></button></div>
				<ul>
					{#each parts as part (part.way.join())}
						<li><button style:padding-left={`${8 + part.depth * 12}px`} title={part.name} aria-current={picked?.way.join() === part.way.join() ? 'true' : undefined} onclick={() => canvas?.show(part.way)}>{part.name}</button></li>
					{:else}<li>There is nothing in it yet.</li>{/each}
				</ul>
			</aside>
		{/if}
		{#if shown}
			<DesignCanvas bind:this={canvas} look={shown} {path} {size} editable={!proposal && !asking} bind:picked bind:parts onchange={(html) => now && step({ ...now, html })} ontext={editText} />
		{:else if loaded}
			<div class="blank"><Sparkles size={26} aria-hidden="true" /><h1>Design {title}</h1><p>Say what you want to see. The AI already knows what the project and this folder say.</p></div>
		{:else}<div class="blank">{#if !error}<p role="status">Loading…</p>{/if}</div>{/if}

		{#if styling && now && !proposal}
			<aside aria-label="Shared look">
				<div class="side-head"><h2>Shared look</h2><button class="btn icon ghost" aria-label="Close" onclick={() => (styling = false)}><X size={16} /></button></div>
				<p>All the designs of the project use it.</p>
				{#each tokens as t (t.name)}
					{const color = $derived(hexColor(t.value))}
					<label>
						<span>{tokenLabel(t.name)}</span>
						{#if color}<input type="color" value={color} oninput={(e) => token(t.name, e.currentTarget.value, false)} onchange={(e) => token(t.name, e.currentTarget.value, true)} />
						{:else}<input class="input" value={t.value} onchange={(e) => token(t.name, e.currentTarget.value, true)} />{/if}
					</label>
				{:else}<p>design.css has no variables in ":root".</p>{/each}
			</aside>
		{/if}
	</div>

	{#if loaded}
		<form onsubmit={ask}>
			{#if picked && !proposal}<span class="only">Only: {picked.name}<button type="button" aria-label="Change the whole design" title="Change the whole design" onclick={() => canvas?.clear()}><X size={13} /></button></span>{/if}
			<textarea
				class="input" rows="1" bind:value={request} disabled={asking} aria-label="What you want"
				placeholder={shown ? 'What do you want to change?' : 'The main screen, with the list on the left and the detail on the right'}
				onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
			></textarea>
			{#if asking}<button type="button" class="btn" onclick={() => sketching.stop()}>Stop</button>
			{:else}<button class="btn primary" disabled={!request.trim() || sketching.since !== null}><Sparkles size={16} /> {shown ? 'Change' : 'Design'}</button>{/if}
		</form>
		{#if asking}<p class="hint" role="status">Designing… It may take a couple of minutes.</p>{/if}
	{/if}
</div>

<style>
	.design { display: flex; flex-direction: column; height: 100%; }
	.design > :global(.pg-notice) { margin: 8px 12px 0; }
	header, .tools, form { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 8px 12px; border-bottom: 1px solid var(--border); }
	nav { flex: 1; display: flex; align-items: center; gap: 4px; min-width: 120px; font-size: 14px; color: var(--text-dim); }
	nav span, .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.sizes { display: flex; }
	.btn { min-height: 32px; padding: 4px 10px; font-size: 14px; }
	.btn.icon { width: 32px; padding: 0; }
	.btn[aria-pressed='true'] { background: var(--accent-soft); border-color: var(--accent-strong); }
	.tools .name { flex: 1; min-width: 80px; font-size: 14px; }
	.tools .input { flex: 1 1 160px; width: auto; min-width: 120px; min-height: 32px; padding: 4px 10px; }
	.hint { flex: none; margin: 0; padding: 8px 14px; font-size: 13px; color: var(--text-dim); }
	.middle { flex: 1; min-height: 0; display: flex; }
	.blank { flex: 1; display: grid; place-content: center; justify-items: center; gap: 8px; padding: 20px; text-align: center; color: var(--text-dim); }
	.blank h1 { margin: 0; font-size: 22px; color: var(--text); }
	.blank p { margin: 0; max-width: 46ch; }
	aside { flex: none; width: 230px; overflow-y: auto; padding: 10px 14px; border-left: 1px solid var(--border); background: var(--bg-panel); }
	.side-head { display: flex; align-items: center; justify-content: space-between; }
	aside h2 { margin: 0; font-size: 15px; }
	aside p { margin: 2px 0 10px; font-size: 13px; color: var(--text-dim); }
	aside label { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 38px; font-size: 14px; }
	aside .input { width: 116px; min-height: 30px; padding: 3px 8px; font-size: 13px; }
	aside input[type='color'] { width: 44px; height: 28px; padding: 2px; background: none; border: 1px solid var(--border-strong); border-radius: 6px; cursor: pointer; }
	.parts { width: 220px; padding-inline: 8px; border-left: 0; border-right: 1px solid var(--border); }
	.parts .side-head { padding-left: 8px; }
	.parts ul { margin: 0; padding: 0; list-style: none; font-size: 13px; }
	.parts li button { display: block; width: 100%; min-height: 28px; padding: 3px 8px; overflow: hidden; text-align: left; text-overflow: ellipsis; white-space: nowrap; color: var(--text-dim); background: none; border: 0; border-radius: var(--radius-sm); cursor: pointer; }
	.parts li button:hover { background: var(--bg-hover); }
	.parts li button[aria-current] { color: var(--text); background: var(--accent-soft); }
	form { border: 0; border-top: 1px solid var(--border); }
	form textarea { flex: 1 1 200px; width: auto; min-height: 38px; resize: none; field-sizing: content; max-height: 140px; }
	.only { display: inline-flex; align-items: center; gap: 4px; max-width: 240px; padding: 3px 4px 3px 10px; overflow: hidden; font-size: 13px; white-space: nowrap; background: var(--accent-soft); border-radius: 14px; }
	.only button { display: grid; place-items: center; width: 22px; height: 22px; padding: 0; background: none; border: 0; cursor: pointer; }
</style>
