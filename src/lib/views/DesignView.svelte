<script lang="ts">
	import '#lib/components/pages/pages.css';
	import { onDestroy, untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { AArrowDown, AArrowUp, Bold, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Code, Copy, CornerLeftUp, GripVertical, Italic, List, ListTree, MoveHorizontal, Palette, Redo2, Sparkles, TextAlignCenter, TextAlignEnd, TextAlignStart, Trash2, TriangleAlert, Undo2, X } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import DesignCanvas, { type Picked } from '#lib/components/design/DesignCanvas.svelte';
	import ProposalCard from '#lib/components/design/ProposalCard.svelte';
	import { applied, isBlank, markPart, partOf, replacePart, takeAsked, tidy, withSize, type Part } from '#lib/components/design/dom.ts';
	import { guardUnsaved } from '#lib/components/pages/unsaved.ts';
	import { docUrl, errorMessage, parentOf } from '#lib/components/pages/util.ts';
	import { cleanCss, hexColor, readTokens, setToken, sizeFor, sizeOf, STARTER_CSS, WIDTHS, tokenLabel, type DesignAnswer, type DesignDraft, type DesignNote, type Look } from '#lib/design.ts';
	import { mapPage } from '#lib/doc.ts';
	import { appear } from '#lib/state/motion.svelte.ts';
	import { getHere } from '#lib/state/panes.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { redoing as answers } from '#lib/state/redoing.svelte.ts';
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

	/** What waits to be decided, the newest first. */
	let drafts = $state.raw<DesignDraft[]>([]);
	/** The proposal in view. null: the design itself, which can be changed by hand. */
	let current = $state<string | null>(null);
	const looks = $derived(new Map(drafts.map((d) => [d.id, applied(now, d, path)])));
	const viewed = $derived(drafts.find((d) => d.id === current) ?? null);
	const proposal = $derived(viewed && looks.get(viewed.id)!);
	/** Versions already shown here: only a new one comes into view by itself. */
	const seen = new Set<string>();
	/** Decided here: they leave getting small. */
	const settled = new Set<string>();
	const versionOf = (d: DesignDraft) => `${d.id} ${d.at}`;
	let before = $state(false);
	/** What the files say now, if they changed while something here was not saved. */
	let clash = $state.raw<{ html: string | null; css: string } | null>(null);
	/** Looking at what is on disk instead of what is being changed. */
	let theirs = $state(false);
	const shown = $derived<Look | null>(theirs && clash?.html ? { html: clash.html, css: clash.css } : proposal && !(before && now) ? proposal : now);

	/** Pixels wide it is seen at, with a proposal in view too. Looking does not change the design. */
	let wide = $state(sizeOf(null).w);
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
	/** What the proposal being prepared changes. */
	let asked = $state('');
	/** The proposal that is being redone with an answer. */
	let redoing = $state<string | null>(null);
	/** An answer given in Questions is redoing it. */
	const answered = $derived(answers.list.some((r) => r.path === path && r.state === 'working'));
	const busy = $derived(asking || redoing !== null || saving || sketching.since !== null);
	let request = $state('');
	const tokens = $derived(readTokens(now?.css ?? ''));

	// --- Reading ---

	/** Changes when what waits for this design does. */
	const waitingHere = $derived(review.designs.filter((d) => d.path === path).map((d) => `${d.id} ${d.at} ${d.talk}`).join());
	let turn = 0;
	let opened: string | null = null;
	$effect(() => {
		void project.revision;
		const target = path;
		// The chat may draw it while it is open.
		void waitingHere;
		untrack(() => load(target));
	});

	async function load(target: string) {
		const id = ++turn;
		if (target !== opened) {
			opened = target;
			loaded = lossy = before = theirs = false;
			clash = null;
			closed.clear();
			wide = sizeOf(null).w;
			steps = [];
			at = -1;
			kept = picked = null;
			drafts = [];
			current = null;
			disk = { html: null, css: '' };
			error = problem = null;
			request = '';
			seen.clear();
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
					if (!loaded) wide = sizeOf(clean.size).w;
					kept = { html: clean.html, css: file.css };
					steps = [kept];
					at = 0;
				}
			}
			const differs = file.html !== disk.html || file.css !== disk.css;
			clash = differs && dirty && !saving ? { html: file.html, css: file.css } : null;
			if (!clash?.html) theirs = false;
			if (!saving) {
				drafts = file.drafts.toReversed();
				const fresh = drafts.find((d) => !seen.has(versionOf(d)));
				drafts.forEach((d) => seen.add(versionOf(d)));
				if (fresh) {
					view(fresh.id);
					// A design that is only a proposal yet.
					if (!loaded && !file.html) wide = sizeOf(tidy(fresh.html, target).size).w;
				} else if (!drafts.some((d) => d.id === current)) current = null;
			}
			loaded = true;
		} catch (e) {
			if (id === turn) error = errorMessage(e);
		}
	}
	onDestroy(() => {
		turn++;
		if (asking || redoing) sketching.stop();
	});

	function view(id: string | null) {
		current = id;
		before = false;
	}

	// --- Changing by hand ---

	function step(look: Look) {
		steps = [...steps.slice(0, at + 1), look].slice(-60);
		at = steps.length - 1;
	}
	const undo = () => { if (at > 0 && !proposal) at--; };
	const redo = () => { if (at < steps.length - 1 && !proposal) at++; };

	function token(name: string, value: string, keep: boolean) {
		if (!now) return;
		const css = setToken(now.css, name, cleanCss(value));
		if (keep) {
			if (css !== now.css) step({ ...now, css });
		} else canvas?.tryCss(css);
	}

	/** accepted: the proposal that is decided with it. */
	async function save(accepted?: string): Promise<boolean> {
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
			const next = await api.saveDesign(target, { html: look.html, css: styled ? look.css : file.css }, accepted);
			if (path !== target) return true;
			turn++; // Discards reads from before the save.
			disk = { html: next.html, css: next.css };
			drafts = next.drafts.toReversed();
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

	/** Puts what the model answered in its place and leaves it waiting. */
	async function keep(target: string, base: Look | null, only: { way: number[]; name: string; before?: string } | null, answer: DesignAnswer, draft: Omit<DesignDraft, 'html' | 'css' | 'at' | 'part' | 'note'>) {
		const whole = only && base ? replacePart(base.html, only.way, answer.html, target) : withSize(answer.html, (base && tidy(base.html, target).size) ?? sizeFor(wide).id, target);
		if (!whole || isBlank(whole)) throw new Error('The model did not return a design. Try describing it another way.');
		const { html, way: about } = takeAsked(whole, target);
		const part = only && base ? partOf(base.html, html, only.way, only.name) : null;
		const note: DesignNote | undefined = answer.note && { ...answer.note, ...(about ? { way: about } : {}) };
		const next: DesignDraft = {
			...draft, html, css: cleanCss(answer.css ?? (base?.css || disk.css || STARTER_CSS)), at: new Date().toISOString(), ...(part ? { part: { ...part, before: only?.before ?? part.before } } : {}), ...(note ? { note } : {})
		};
		await api.saveDesignDraft(target, next);
		void review.load();
		if (path !== target) return;
		seen.add(versionOf(next));
		drafts = drafts.some((d) => d.id === next.id) ? drafts.map((d) => (d.id === next.id ? next : d)) : [next, ...drafts];
		view(next.id);
	}

	/** A new proposal, made from the design as it is now. */
	async function ask(e: SubmitEvent) {
		e.preventDefault();
		const text = request.trim();
		if (!text || busy) return;
		const target = path;
		const base = now;
		const only = proposal ? null : picked;
		const way = only?.way ?? null;
		asking = true;
		asked = only?.name ?? 'Whole design';
		problem = null;
		const signal = sketching.start(`Designing ${title}`);
		try {
			const answer = await api.askDesign(target, {
				html: base ? (way ? markPart(base.html, way, target) : base.html) : '', css: base?.css ?? disk.css, request: text, width: wide, part: !!way
			}, signal);
			await keep(target, base, only, answer, { id: crypto.randomUUID(), request: text });
			if (path === target && request.trim() === text) request = '';
		} catch (err) {
			if (!signal.aborted && path === target) problem = errorMessage(err);
		} finally {
			sketching.end();
			asking = false;
		}
	}

	/** What the person answers or asks about a proposal: it is redone in its place. */
	async function answerTo(draft: DesignDraft, text: string): Promise<boolean> {
		if (busy) return false;
		const target = path;
		const base = looks.get(draft.id)!;
		// If its element is no longer there, it goes on as a whole design.
		const part = base.whole ? undefined : draft.part;
		redoing = draft.id;
		problem = null;
		view(draft.id);
		const signal = sketching.start(`Designing ${title}`);
		try {
			const answer = await api.askDesign(target, {
				html: part ? markPart(base.html, base.way, target) : base.html, css: base.css, request: text, width: wide, part: !!part,
				follows: { request: draft.request, question: draft.note?.question }
			}, signal);
			const { id, request: first, session, talk } = draft;
			// Its element is still the one of the design, not the one proposed before.
			await keep(target, base, part ? { ...part, way: base.way } : null, answer, { id, request: first, ...(session ? { session } : {}), ...(talk ? { talk } : {}) });
			return true;
		} catch (err) {
			if (!signal.aborted && path === target) problem = errorMessage(err);
			return false;
		} finally {
			sketching.end();
			redoing = null;
		}
	}

	async function accept(draft: DesignDraft) {
		if (busy) return;
		const { html, css } = looks.get(draft.id)!;
		const back = { steps, at };
		view(null);
		step({ html, css });
		settled.add(draft.id);
		if (await save(draft.id)) {
			void review.load();
			if (draft.note) void project.loadQuestions();
		} else if (opened === path) {
			// Not saved: the design and the proposal stay as they were.
			({ steps, at } = back);
			settled.delete(draft.id);
			view(draft.id);
		}
	}

	async function discard(draft: DesignDraft) {
		try {
			await api.dropDesignDraft(path, draft.id);
			settled.add(draft.id);
			drafts = drafts.filter((d) => d.id !== draft.id);
			if (current === draft.id) view(null);
			void review.load();
		} catch (e) {
			problem = errorMessage(e);
		}
	}

	// --- Keyboard ---

	const ALIGNS = [['left', 'Align left', TextAlignStart], ['center', 'Align center', TextAlignCenter], ['right', 'Align right', TextAlignEnd]] as const;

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
		{#if drafts.length}<span class="chip">{drafts.length} {drafts.length === 1 ? 'proposal' : 'proposals'} waiting</span>{/if}
		{#if shown}
			<div class="width" role="slider" tabindex="0" aria-label="Width of the design" aria-valuenow={wide} aria-valuemin={WIDTHS.min} aria-valuemax={WIDTHS.max} aria-valuetext={`${wide} pixels`} title="Drag the edge to change the width. The arrows change it too" onkeydown={(e) => canvas?.widthKey(e)}>
				<MoveHorizontal size={14} aria-hidden="true" /> {wide} px
				<!-- svelte-ignore a11y_no_static_element_interactions (the keys of the slider do the same) -->
				<span class="grip" onpointerdown={(e) => canvas?.dragWidth(e)}><GripVertical size={13} aria-hidden="true" /></span>
			</div>
		{/if}
		{#if shown}<button class="btn" title="The sections and blocks of the design" aria-pressed={listed} onclick={() => (listing = !listed)}><ListTree size={15} /> Hierarchy</button>{/if}
		{#if now}
			<button class="btn icon" aria-label={at > 0 ? `Undo, ${at} left` : 'Undo'} title="Undo (Ctrl+Z)" disabled={at < 1 || !!proposal} onclick={undo}><Undo2 size={15} />{#if at > 0}<small>{at}</small>{/if}</button>
			<button class="btn icon" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={at >= steps.length - 1 || !!proposal} onclick={redo}><Redo2 size={15} /></button>
			<button class="btn icon" aria-label="Shared look" title="Shared look: colors and type of all designs" aria-pressed={styling} onclick={() => (styling = !styling)}><Palette size={15} /></button>
			{#if disk.html}<a class="btn icon" href={docUrl(path)} data-beside aria-label="See the HTML" title="See the HTML"><Code size={15} /></a>{/if}
			<button class="btn primary" disabled={!dirty || saving || !!proposal} title="Ctrl+S" onclick={() => save()}>{saving ? 'Saving…' : dirty ? 'Save' : 'Saved'}</button>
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
					{:else if proposal}<p class="hint">{before && now ? 'This is how it is now.' : 'This is how it would be.'} {#if now}<button class="link" onclick={() => view(null)}>Back to the design</button>{/if}</p>
					{:else if picked}
						<div class="tools" role="toolbar" aria-label="Chosen element">
							<span class="name">{picked.name}</span>
							<button aria-label="Move left" title="Move left" onclick={() => canvas?.nudge(-1, 0, false)}><ChevronLeft size={15} /></button>
							<button aria-label="Move up" title="Move up" onclick={() => canvas?.nudge(0, -1, false)}><ChevronUp size={15} /></button>
							<button aria-label="Move down" title="Move down" onclick={() => canvas?.nudge(0, 1, false)}><ChevronDown size={15} /></button>
							<button aria-label="Move right" title="Move right" onclick={() => canvas?.nudge(1, 0, false)}><ChevronRight size={15} /></button>
							<i></i>
							{#each ALIGNS as [to, label, Icon] (to)}<button aria-label={label} title={label} aria-pressed={picked.look.align === to} onclick={() => canvas?.align(to)}><Icon size={14} /></button>{/each}
							{#if picked.look.size !== null}
								<i></i>
								<button aria-label="Bold" title="Bold" aria-pressed={picked.look.bold} onclick={() => canvas?.bold(!picked!.look.bold)}><Bold size={14} /></button>
								<button aria-label="Italic" title="Italic" aria-pressed={picked.look.italic} onclick={() => canvas?.italic(!picked!.look.italic)}><Italic size={14} /></button>
								<i></i>
								<div class="stepper" role="group" aria-label="Size of the text">
									<button aria-label="Smaller text" title="Smaller text" onclick={() => canvas?.grow(-1)}><AArrowDown size={15} /></button>
									<span>{picked.look.size}</span>
									<button aria-label="Larger text" title="Larger text" onclick={() => canvas?.grow(1)}><AArrowUp size={15} /></button>
								</div>
							{/if}
							{#if picked.look.list !== null}<i></i><button aria-label="Bullet list" title="Bullet list" aria-pressed={picked.look.list} onclick={() => canvas?.list()}><List size={14} /></button>{/if}
							<i></i>
							{#if picked.nested}<button aria-label="Box around" title="Choose the box that contains it" onclick={() => canvas?.outer()}><CornerLeftUp size={14} /></button>{/if}
							<button aria-label="Duplicate" title="Duplicate" onclick={() => canvas?.duplicate()}><Copy size={14} /></button>
							<button class="danger" aria-label="Remove" title="Remove (Del)" onclick={() => canvas?.remove()}><Trash2 size={14} /></button>
							<i></i>
							<span class="name">Drop:</span><button class="free" aria-pressed={picked.free} title="Free: it goes exactly where you drop it. If not, it takes its place among the others" onclick={() => canvas?.toggleFree()}>Free</button>
						</div>
					{/if}
				</div>
				<DesignCanvas bind:this={canvas} look={shown} {path} bind:wide editable={!proposal && !asking && !theirs} marked={proposal && !before ? viewed?.note?.way : null} bind:picked bind:parts bind:dragging onchange={(html) => now && step({ ...now, html })} />
				{#if !proposal && !theirs}<p class="hint">Drag to move · edges resize · double click edits text · arrows move · Del removes</p>{/if}
			{:else if loaded}
				<div class="blank"><Sparkles size={26} aria-hidden="true" /><h2>Design {title}</h2><p>Say what you want to see. The AI already knows what the project and this folder say.</p></div>
			{:else}<div class="blank">{#if !error}<p role="status">Loading…</p>{/if}</div>{/if}
		</div>

		<aside class="pane" aria-label={styling && now && !proposal ? 'Shared look' : 'AI proposals'}>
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
				<div class="side-head quiet"><h2>AI proposals</h2></div>
				<div class="proposals">
					{#if asking || answered}<div class="preparing flowing" role="status" in:appear><div><span class="src">{asking ? 'Editor' : 'Questions'}</span> <span class="scope">{asking ? asked : 'Whole design'}</span></div><p>Preparing… It may take a couple of minutes.</p></div>{/if}
					{#each drafts as d (d.id)}
						<ProposalCard
							draft={d} look={looks.get(d.id)!} {now} {path} {wide} settled={() => settled.has(d.id)} current={current === d.id} comparing={before} {busy} answering={redoing === d.id}
							onview={() => view(current === d.id ? null : d.id)} onaccept={() => accept(d)} ondiscard={() => discard(d)}
							oncompare={() => { if (current !== d.id) view(d.id); else before = !before; }}
							onanswer={(text) => answerTo(d, text)} onstop={() => sketching.stop()}
						/>
					{/each}
					{#if !drafts.length && !asking && !answered}<p class="quiet">Nothing is waiting. What you ask for appears here before it is saved.</p>{/if}
				</div>
			{/if}
			{#if lossy}<div class="note"><TriangleAlert size={14} aria-hidden="true" /><span>{path.split('/').at(-1)} has parts that a design cannot have, such as scripts. They are not shown, and saving removes them.</span></div>{/if}
			{#if problem}<p class="error-text" role="alert">{problem}</p>{/if}
			{#if loaded}
				<form onsubmit={ask}>
					{#if picked && !proposal}<span class="only"><span>Only: {picked.name}</span><button type="button" aria-label="Change the whole design" title="Change the whole design" onclick={() => canvas?.clear()}><X size={13} /></button></span>{/if}
					<textarea
						class="input" rows="1" bind:value={request} disabled={asking} aria-label="What you want"
						placeholder={drafts.length ? 'Ask for another change…' : shown ? 'Ask for a change…' : 'The main screen, with the list on the left and the detail on the right'}
						onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
					></textarea>
					{#if asking}<button type="button" class="btn" onclick={() => sketching.stop()}>Stop</button>
					{:else}<button class="btn" disabled={!request.trim() || busy}>Send</button>{/if}
				</form>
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
	.width { display: inline-flex; align-items: center; gap: 8px; min-height: 32px; padding: 0 4px 0 10px; font: 12px var(--mono); font-variant-numeric: tabular-nums; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); }
	.width :global(svg) { color: var(--text-dim); }
	.grip { display: grid; place-items: center; height: 20px; padding: 0 3px 0 5px; border-left: 1px solid var(--border); cursor: ew-resize; touch-action: none; }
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
	.tools button { flex: none; display: grid; place-items: center; width: 26px; height: 26px; padding: 0; color: var(--text-dim); background: none; border: 1px solid transparent; border-radius: var(--radius-sm); cursor: pointer; }
	.tools button:hover { color: var(--text); background: var(--bg-hover); }
	.tools .danger:hover { color: var(--danger); }
	.tools .free { width: auto; padding: 0 9px; border-color: var(--border); font-size: 12px; color: var(--text-dim); border-radius: 999px; }
	.tools .free[aria-pressed='true'] { color: var(--accent-text); background: var(--accent-soft); border-color: var(--border-strong); }
	.tools button[aria-pressed='true'] { color: var(--accent-text); background: var(--accent-soft); border-color: var(--border-strong); }
	.stepper { display: flex; align-items: center; overflow: hidden; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius-sm); }
	.stepper button { width: 24px; height: 24px; color: var(--text-dim); border: 0; border-radius: 0; }
	.stepper span { min-width: 22px; text-align: center; font: 12px var(--mono); }
	.tools i { width: 1px; height: 18px; background: var(--border); }
	.link { padding: 0; color: var(--accent-text); text-decoration: underline; background: none; border: 0; cursor: pointer; }
	.hint { flex: none; padding: 6px 10px; font-size: 12px; text-align: center; color: var(--text-dim); }
	.blank { flex: 1; display: grid; place-content: center; justify-items: center; gap: 8px; padding: 20px; text-align: center; color: var(--text-dim); }
	.blank h2 { font-size: 22px; letter-spacing: 0; text-transform: none; color: var(--text); }
	.blank p { max-width: 46ch; }

	.pane { flex: none; display: flex; flex-direction: column; gap: 11px; width: 330px; overflow-y: auto; padding: 13px; font-size: 13px; background: var(--bg-panel); border-left: 1px solid var(--border); }
	.pane p.quiet { color: var(--text-dim); }
	.preparing { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--accent); border-radius: var(--radius); }
	.preparing > div { display: flex; align-items: center; gap: 7px; min-width: 0; }
	.src { flex: none; padding: 1px 7px; font: 11px/1.5 var(--mono); color: var(--text-dim); border: 1px solid var(--border-strong); border-radius: 999px; }
	.scope { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--text-dim); }
	.proposals { flex: 1 1 auto; min-height: 0; display: grid; align-content: start; gap: 9px; overflow-y: auto; }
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
