<script lang="ts">
	import '#lib/components/pages/pages.css';
	import { onDestroy, untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Code, Copy, CornerLeftUp, GripVertical, ListTree, Palette, Redo2, Sparkles, Trash2, TriangleAlert, Undo2, X } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import DesignCanvas, { type Picked } from '#lib/components/design/DesignCanvas.svelte';
	import { changesOf, isBlank, markPart, replacePart, tidy, withSize, type Part } from '#lib/components/design/dom.ts';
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
	/** What the files say now, if they changed while something here was not saved. */
	let clash = $state.raw<{ html: string | null; css: string } | null>(null);
	/** Looking at what is on disk instead of what is being changed. */
	let theirs = $state(false);
	const shown = $derived<Look | null>(theirs && clash?.html ? { html: clash.html, css: clash.css } : proposal && !(before && now) ? proposal : now);
	const changes = $derived(proposal && now ? changesOf(now, proposal) : []);

	let sizeId = $state(SIZES[0].id);
	const size = $derived(sizeOf(sizeId));
	let picked = $state<Picked | null>(null);
	let canvas = $state<DesignCanvas>();
	let styling = $state(false);
	let width = $state(0);
	let parts = $state.raw<Part[]>([]);
	/** null: the person has not said, so it is there if it fits. */
	let listing = $state<boolean | null>(null);
	const listed = $derived(listing ?? width >= 940);
	/** The panel stays, without its list. */
	let folded = $state(false);
	let dragging = $state(false);
	/** Folded parts, by their way. */
	const closed = new SvelteSet<string>();
	const rows = $derived.by(() => {
		let under = Infinity;
		return parts.filter((p) => {
			if (p.depth > under) return false;
			under = p.kids && closed.has(p.way.join()) ? p.depth : Infinity;
			return true;
		});
	});
	const fold = (id: string) => closed.delete(id) || closed.add(id);
	let saving = $state(false);
	let asking = $state(false);
	let request = $state('');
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
			loaded = lossy = before = theirs = false;
			clash = null;
			closed.clear();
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
			const differs = file.html !== disk.html || file.css !== disk.css;
			clash = differs && dirty && !saving ? { html: file.html, css: file.css } : null;
			if (!clash?.html) theirs = false;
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
			const stale = file.html !== disk.html || (styled && file.css !== disk.css);
			if (stale && !confirm('This design changed on disk while you were editing it. Save your version over it?')) return false;
			if (lossy && !confirm('This file has parts that a design cannot have, such as scripts or addresses to other sites. If you save, they will be removed. Save it?')) return false;
			const next = await api.saveDesign(target, { html: look.html, css: styled ? look.css : file.css });
			if (path !== target) return true;
			turn++; // Discards reads from before the save.
			disk = { html: next.html, css: next.css };
			kept = look;
			lossy = theirs = false;
			clash = null;
		} catch (e) {
			problem = `It could not be saved: ${errorMessage(e)}`;
			return false;
		} finally {
			saving = false;
		}
		await project.refresh();
		return true;
	}

	/** The person has seen that the file changed and goes on with theirs: saving no longer asks. */
	function keepMine() {
		if (clash) disk = clash;
		clash = null;
		theirs = false;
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
			else if (e.key === 'Enter' && picked.text !== null && !(e.target as HTMLElement).closest?.('button, a')) canvas?.edit();
			else return;
			e.preventDefault();
		}
	}

</script>

<svelte:window {onkeydown} />

<div class="design" bind:clientWidth={width}>
	<header>
		<h1>Design</h1>
		<nav aria-label="Location">
			<a href={mapPage(parentOf(path))}>{title}</a><ChevronRight size={14} aria-hidden="true" /><span>{path.split('/').at(-1)}</span>
		</nav>
		{#if proposal}<span class="chip">1 proposal waiting</span>{/if}
		<div class="sizes" role="group" aria-label="Screen">
			{#each SIZES as s (s.id)}<button aria-pressed={sizeId === s.id} disabled={!!proposal || asking || theirs} onclick={() => changeSize(s.id)}>{s.label}</button>{/each}
		</div>
		{#if shown}<button class="btn" title="The sections and blocks of the design" aria-pressed={listed} onclick={() => (listing = !listed)}><ListTree size={15} /> Hierarchy</button>{/if}
		{#if now}
			<button class="btn icon" aria-label={at > 0 ? `Undo, ${at} left` : 'Undo'} title="Undo (Ctrl+Z)" disabled={at < 1 || !!proposal} onclick={undo}><Undo2 size={15} />{#if at > 0}<small>{at}</small>{/if}</button>
			<button class="btn icon" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={at >= steps.length - 1 || !!proposal} onclick={redo}><Redo2 size={15} /></button>
			<button class="btn icon" aria-label="Shared look" title="Shared look: colors and type of all designs" aria-pressed={styling} onclick={() => (styling = !styling)}><Palette size={15} /></button>
			{#if disk.html}<a class="btn icon" href={docUrl(path)} data-beside aria-label="See the HTML" title="See the HTML"><Code size={15} /></a>{/if}
			<button class="btn primary" disabled={!dirty || saving || !!proposal} title="Ctrl+S" onclick={save}>{saving ? 'Saving…' : dirty ? 'Save' : 'Saved'}</button>
		{/if}
	</header>

	{#if clash}
		<div class="clash" role="status">
			<TriangleAlert size={15} aria-hidden="true" />
			<p>{path.split('/').at(-1)} {clash.html ? 'changed' : 'was removed'} on disk while you edited. Saving replaces it; what you did stays here.</p>
			{#if clash.html}<button class="btn" aria-pressed={theirs} title="See what is on disk" onclick={() => (theirs = !theirs)}>Compare</button>{/if}
			<button class="btn" onclick={keepMine}>Keep mine</button>
		</div>
	{/if}
	{#if error}<div class="pg-notice danger" role="alert"><p>The design could not be opened: {error}</p><button class="btn" onclick={() => load(path)}>Retry</button></div>{/if}

	<div class="body">
		{#if shown && listed}
			<aside class={['parts', { folded }]} aria-label="Hierarchy">
				<div class="side-head">
					<button class="fold box" aria-expanded={!folded} aria-label="Fold the hierarchy panel" title={folded ? 'Unfold' : 'Fold'} onclick={() => (folded = !folded)}><ChevronDown size={13} /></button>
					{#if !folded}<h2>Hierarchy</h2>{/if}
				</div>
				{#if !folded}
					<ul>
						{#each rows as part (part.way.join())}
							{const id = $derived(part.way.join())}
							{const current = $derived(picked?.way.join() === id)}
							<li class={{ current, dragged: current && dragging }} style:padding-left={`${part.depth * 14}px`}>
								{#if part.kids}<button class="fold" aria-expanded={!closed.has(id)} aria-label={`Fold ${part.name}`} onclick={() => fold(id)}><ChevronDown size={12} /></button>
								{:else if current && dragging}<GripVertical size={13} aria-hidden="true" />{:else}<span class="gap"></span>{/if}
								<button class="part" title={part.name} aria-current={current ? 'true' : undefined} onclick={() => canvas?.show(part.way)}>{part.name}</button>
								{#if part.kids && closed.has(id)}<span class="badge">{part.kids}</span>{/if}
							</li>
						{:else}<li class="none">There is nothing in it yet.</li>{/each}
					</ul>
				{/if}
			</aside>
		{/if}

		<div class="stage">
			{#if shown}
				<div class="over">
					{#if theirs}<p class="hint">This is what is on disk.</p>
					{:else if picked && !proposal}
						<div class="tools" role="toolbar" aria-label="Chosen element">
							<span class="name">{picked.name}</span>
							<button aria-label="Move left" title="Move left" onclick={() => canvas?.nudge(-1, 0, false)}><ChevronLeft size={15} /></button>
							<button aria-label="Move up" title="Move up" onclick={() => canvas?.nudge(0, -1, false)}><ChevronUp size={15} /></button>
							<button aria-label="Move down" title="Move down" onclick={() => canvas?.nudge(0, 1, false)}><ChevronDown size={15} /></button>
							<button aria-label="Move right" title="Move right" onclick={() => canvas?.nudge(1, 0, false)}><ChevronRight size={15} /></button>
							<i></i>
							{#if picked.nested}<button aria-label="Box around" title="Choose the box that contains it" onclick={() => canvas?.outer()}><CornerLeftUp size={14} /></button>{/if}
							<button aria-label="Duplicate" title="Duplicate" onclick={() => canvas?.duplicate()}><Copy size={14} /></button>
							<button class="danger" aria-label="Remove" title="Remove (Del)" onclick={() => canvas?.remove()}><Trash2 size={14} /></button>
							<i></i>
							<button class="free" aria-pressed={picked.free} title="Free: it goes exactly where you drop it. If not, it takes its place among the others" onclick={() => canvas?.toggleFree()}>Free</button>
						</div>
					{/if}
				</div>
				<DesignCanvas bind:this={canvas} look={shown} {path} {size} editable={!proposal && !asking && !theirs} bind:picked bind:parts bind:dragging onchange={(html) => now && step({ ...now, html })} />
				{#if !proposal && !theirs}<p class="hint">Drag to move · edges resize · double click edits text · arrows move · Del removes</p>{/if}
			{:else if loaded}
				<div class="blank"><Sparkles size={26} aria-hidden="true" /><h2>Design {title}</h2><p>Say what you want to see. The AI already knows what the project and this folder say.</p></div>
			{:else}<div class="blank">{#if !error}<p role="status">Loading…</p>{/if}</div>{/if}
		</div>

		<aside class="pane" aria-label={styling && now && !proposal ? 'Shared look' : 'AI proposal'}>
			{#if styling && now && !proposal}
				<div class="side-head"><h2>Shared look</h2><button class="fold" aria-label="Close" onclick={() => (styling = false)}><X size={14} /></button></div>
				<div class="look">
					<p>All the designs of the project use it.</p>
					{#each tokens as t (t.name)}
						{const color = $derived(hexColor(t.value))}
						<label>
							<span>{tokenLabel(t.name)}</span>
							{#if color}<input type="color" value={color} oninput={(e) => token(t.name, e.currentTarget.value, false)} onchange={(e) => token(t.name, e.currentTarget.value, true)} />
							{:else}<input class="input" value={t.value} onchange={(e) => token(t.name, e.currentTarget.value, true)} />{/if}
						</label>
					{:else}<p>design.css has no variables in ":root".</p>{/each}
				</div>
			{:else}
				<div class="side-head quiet"><h2>AI proposal</h2></div>
				{#if proposal}
					<div class="proposal" role="status">
						<p><b>{proposal.request}</b></p>
						<p>Proposal ready. Nothing is saved until you accept.</p>
						{#if changes.length}<ul>{#each changes as c (c)}<li><ArrowRight size={13} aria-hidden="true" /> <span>{c}</span></li>{/each}</ul>{/if}
						<div class="pg-actions">
							<button class="btn primary" disabled={asking || saving} onclick={accept}>Accept</button>
							{#if now}<button class="btn" aria-pressed={before} title="See how it was" onclick={() => (before = !before)}>Compare</button>{/if}
							<button class="btn" disabled={asking} onclick={reject}>Discard</button>
						</div>
						{#if before && now}<p>You are looking at how it was.</p>{/if}
					</div>
				{:else if !asking}<p class="quiet">Nothing is waiting. What you ask for appears here before it is saved.</p>{/if}
			{/if}
			{#if lossy}<div class="note"><TriangleAlert size={14} aria-hidden="true" /><span>{path.split('/').at(-1)} has parts that a design cannot have, such as scripts. They are not shown, and saving removes them.</span></div>{/if}
			{#if problem}<p class="error-text" role="alert">{problem}</p>{/if}
			{#if loaded}
				<form onsubmit={ask}>
					{#if picked && !proposal}<span class="only"><span>Only: {picked.name}</span><button type="button" aria-label="Change the whole design" title="Change the whole design" onclick={() => canvas?.clear()}><X size={13} /></button></span>{/if}
					<textarea
						class="input" rows="1" bind:value={request} disabled={asking} aria-label="What you want"
						placeholder={shown ? 'Ask for a change…' : 'The main screen, with the list on the left and the detail on the right'}
						onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
					></textarea>
					{#if asking}<button type="button" class="btn" onclick={() => sketching.stop()}>Stop</button>
					{:else}<button class="btn" disabled={!request.trim() || sketching.since !== null}>Send</button>{/if}
				</form>
				{#if asking}<p class="hint" role="status">Designing… It may take a couple of minutes.</p>
				{:else}<p class="hint quiet">A still picture: no scripts, nothing loaded from outside.</p>{/if}
			{/if}
		</aside>
	</div>
</div>

<style>
	.design { display: flex; flex-direction: column; height: 100%; }
	.design > :global(.pg-notice) { margin: 8px 12px; }
	p, h1, h2 { margin: 0; }
	header { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 9px 14px; background: var(--bg-panel); border-bottom: 1px solid var(--border); }
	h1 { font-size: 15px; }
	nav { flex: 1; display: flex; align-items: center; gap: 4px; min-width: 120px; font: 13px var(--mono); color: var(--text-dim); }
	nav a, nav span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.chip { display: inline-flex; align-items: center; gap: 6px; padding: 2px 9px; font-size: 12px; white-space: nowrap; color: var(--accent-text); background: var(--accent-soft); border: 1px solid var(--border-strong); border-radius: 999px; }
	.chip::before { content: ''; width: 7px; height: 7px; background: var(--accent); border-radius: 50%; }
	.btn { min-height: 32px; padding: 4px 11px; gap: 7px; font-size: 13px; background: var(--bg-panel); border-color: var(--border); border-radius: var(--radius); }
	.btn.icon { width: auto; min-width: 32px; padding: 0 8px; gap: 5px; }
	.btn small { font: 11px var(--mono); color: var(--text-dim); }
	.btn.primary { background: var(--accent-strong); border-color: var(--accent-strong); }
	.btn[aria-pressed='true'] { background: var(--accent-soft); border-color: var(--accent-strong); }
	.sizes { display: flex; overflow: hidden; border: 1px solid var(--border); border-radius: var(--radius); }
	.sizes button { min-height: 30px; padding: 0 11px; font-size: 13px; color: var(--text-dim); background: none; border: 0; cursor: pointer; }
	.sizes button:hover:not(:disabled) { background: var(--bg-hover); }
	.sizes button:disabled { cursor: default; }
	.sizes button:focus-visible { outline-offset: -2px; }
	.sizes button[aria-pressed='true'] { color: var(--accent-text); background: var(--accent-soft); box-shadow: inset 0 -2px 0 var(--accent); }
	.clash { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; padding: 7px 14px; font-size: 13px; background: #6b4a12; border-bottom: 1px solid var(--border); }
	.clash > :global(svg) { flex: none; }
	.clash p { flex: 1 1 200px; }

	.body { flex: 1; min-height: 0; display: flex; }
	.side-head { display: flex; align-items: center; gap: 6px; }
	h2 { flex: 1; font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-dim); }
	.fold { flex: none; display: grid; place-items: center; width: 18px; height: 22px; padding: 0; color: var(--text-dim); background: none; border: 0; border-radius: var(--radius-sm); cursor: pointer; }
	.fold:hover { color: var(--text); background: var(--bg-hover); }
	.fold.box { width: 24px; height: 24px; border: 1px solid var(--border); }
	.fold[aria-expanded='false'] { color: var(--accent-text); }
	.fold[aria-expanded='false'] > :global(svg) { transform: rotate(-90deg); }

	.parts { flex: none; width: 212px; overflow-y: auto; padding: 12px 10px; font-size: 13px; background: var(--bg-panel); border-right: 1px solid var(--border); }
	.parts.folded { width: 45px; }
	.parts ul { margin: 10px 0 0; padding: 0; list-style: none; }
	.parts li { display: flex; align-items: center; gap: 4px; min-width: 0; padding-right: 6px; border: 1px solid transparent; border-radius: var(--radius-sm); }
	.parts li:hover { background: var(--bg-hover); }
	.parts li.current { background: var(--accent-soft); box-shadow: inset 2px 0 0 var(--accent); }
	.parts li.dragged { background: none; border: 1px dashed var(--border-strong); box-shadow: none; }
	.parts li > :global(svg), .gap { flex: none; width: 18px; }
	.part { flex: 1; min-width: 0; min-height: 28px; padding: 0; overflow: hidden; text-align: left; text-overflow: ellipsis; white-space: nowrap; color: var(--text-dim); background: none; border: 0; cursor: pointer; }
	.current .part { color: var(--accent-text); }
	.badge { padding: 0 6px; font: 11px/16px var(--mono); color: var(--text-dim); border: 1px solid var(--border); border-radius: 999px; }

	.stage { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
	/* Always the same height: choosing something does not move the design. */
	.over { flex: none; display: flex; align-items: center; justify-content: safe center; height: 54px; padding: 0 10px; overflow-x: auto; scrollbar-width: none; }
	.tools { display: flex; align-items: center; gap: 5px; padding: 5px 8px; background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius); box-shadow: 0 6px 18px rgb(0 0 0 / 0.4); }
	.tools .name { max-width: 170px; padding-right: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--text-dim); }
	.tools button { flex: none; display: grid; place-items: center; width: 28px; height: 26px; padding: 0; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius-sm); cursor: pointer; }
	.tools button:hover { background: var(--bg-hover); }
	.tools .danger { color: var(--danger); }
	.tools .free { width: auto; padding: 0 9px; font-size: 12px; color: var(--text-dim); border-radius: 999px; }
	.tools .free[aria-pressed='true'] { color: var(--accent-text); background: var(--accent-soft); border-color: var(--border-strong); }
	.tools i { width: 1px; height: 18px; background: var(--border); }
	.hint { flex: none; padding: 6px 10px; font-size: 12px; text-align: center; color: var(--text-dim); }
	.blank { flex: 1; display: grid; place-content: center; justify-items: center; gap: 8px; padding: 20px; text-align: center; color: var(--text-dim); }
	.blank h2 { font-size: 22px; letter-spacing: 0; text-transform: none; color: var(--text); }
	.blank p { max-width: 46ch; }

	.pane { flex: none; display: flex; flex-direction: column; gap: 11px; width: 318px; overflow-y: auto; padding: 13px; font-size: 13px; background: var(--bg-panel); border-left: 1px solid var(--border); }
	.pane p.quiet { color: var(--text-dim); }
	.pane .hint { padding: 0; text-align: left; }
	.proposal { display: grid; gap: 8px; padding: 14px; overflow-wrap: anywhere; background: var(--accent-soft); border: 1px solid var(--accent); border-radius: var(--radius); }
	.proposal ul { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
	.proposal li { display: flex; gap: 7px; }
	.proposal li > :global(svg) { flex: none; margin-top: 3px; color: var(--accent-text); }
	.proposal .pg-actions { gap: 8px; margin-top: 4px; }
	.note { display: flex; gap: 7px; padding: 8px 10px; font-size: 12px; color: var(--warn); background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm); }
	.note > :global(svg) { flex: none; margin-top: 2px; }
	.look p { margin-bottom: 8px; color: var(--text-dim); }
	.look label { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 38px; }
	.look .input { width: 130px; min-height: 30px; padding: 3px 8px; }
	.look input[type='color'] { width: 44px; height: 28px; padding: 2px; background: none; border: 1px solid var(--border-strong); border-radius: 6px; cursor: pointer; }
	form { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px; margin-top: auto; }
	textarea { flex: 1 1 160px; width: auto; min-width: 0; min-height: 36px; resize: none; field-sizing: content; max-height: 140px; }
	.only { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; padding: 2px 4px 2px 10px; background: var(--accent-soft); border-radius: 14px; }
	.only span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.only button { flex: none; display: grid; place-items: center; width: 22px; height: 22px; padding: 0; background: none; border: 0; cursor: pointer; }

	/* With little room, what is asked goes below the design. */
	@container panel (max-width: 939px) {
		h1 { display: none; }
		.body { display: grid; grid-template: minmax(0, 1fr) auto / auto minmax(0, 1fr); }
		.parts { width: 180px; }
		.stage { grid-column: 2; }
		.pane { grid-column: 1 / -1; width: auto; max-height: 45cqh; border-top: 1px solid var(--border); border-left: 0; }
		.pane .quiet { display: none; }
	}
	@container panel (max-width: 520px) { .parts { width: 130px; } }
</style>
