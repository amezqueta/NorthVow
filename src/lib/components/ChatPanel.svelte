<script lang="ts">
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { onMount, tick, untrack } from 'svelte';
	import { ArrowLeft, Paperclip, Plus, SendHorizontal, Sparkles, Square, Upload, X } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import { panes } from '#lib/state/panes.svelte.ts';
	import { pointAt } from '#lib/point.ts';
	import { PERSONALITIES, STANDARD } from '#lib/personalities.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { editors } from '#lib/state/editors.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import { chat } from './chat/chat.svelte.ts';
	import Marked from './chat/Marked.svelte';
	import Message from './chat/Message.svelte';
	import Options from './chat/Options.svelte';
	import Origin from './chat/Origin.svelte';
	import Proposed from './chat/Proposed.svelte';
	import Queued from './chat/Queued.svelte';
	import Threads from './chat/Threads.svelte';
	import { parentOf } from './pages/util.ts';
	import { readyFor } from './pages/proposals.ts';

	const starters = [
		'What is missing or unfinished',
		'Where the documents contradict each other',
		'Which decisions fail a persona',
		'Propose a folder reordering that splits what can be split'
	];

	let panel: HTMLElement;
	let list: HTMLDivElement;
	let input: HTMLTextAreaElement;
	let atBottom = true;
	let width = $state(0);
	const narrow = $derived(width < 620);
	let seconds = $state(0);

	const messages = $derived(chat.current?.messages ?? []);
	const proposals = $derived(chat.current ? review.proposals.filter((p) => p.session === chat.current!.id) : []);
	/** The ones already accepted stay where they were, to be able to take them back. */
	const taken = $derived(chat.current ? review.accepted.filter((p) => p.session === chat.current!.id) : []);
	/** Each proposal goes with the answer that made it: the first one finished after it. A finding, with the message that tells it until talking changes it. */
	const placed = $derived(Map.groupBy([...proposals, ...taken], (p) => ((!p.talked && messages.find((m) => m.finding === p.id)) || messages.find((m) => m.role === 'assistant' && !m.finding && m.at >= p.at))?.id ?? ''));
	/** The ones of the answer in progress wait for it to finish. */
	const loose = $derived(chat.runningHere || chat.loading ? [] : (placed.get('') ?? []));
	/** Only the last question is still waiting for an answer. */
	const queued = $derived(chat.queuedIn(chat.tab));
	const asking = $derived(!chat.loading && !chat.runningHere && !queued.length && !!messages.at(-1)?.options?.length);
	/** null: what the thread starts with, which is its reviewer in one that comes from a review. */
	const personalities = $derived([
		...(chat.current?.by ? [{ id: null, name: chat.current.by.name, description: 'Who reviewed' }, STANDARD] : [{ ...STANDARD, id: null }]), ...PERSONALITIES
	]);
	const chosen = $derived(personalities.find((p) => p.id === chat.tab.personality) ?? personalities[0]);
	const effortName = (effort: string) => (effort === 'none' ? 'No reasoning' : `${effort === 'xhigh' ? 'Extra high' : effort[0].toUpperCase() + effort.slice(1)} effort`);
	const empty = $derived(!chat.loading && !messages.length && !chat.runningHere && !queued.length);

	/** The server names a thread with its first message: the list knows it before. */
	const title = $derived(chat.current ? (chat.sessions.find((s) => s.id === chat.current!.id) ?? chat.current).title : 'New thread');
	const waiting = $derived(chat.current ? chat.waitsIn(chat.current.id) : 0);
	const open = $derived(proposals.filter((p) => !p.later));
	const inEditor = $derived(waiting - open.length);
	/** The ones of the answer in progress cannot be seen yet: they count when it finishes. */
	const toDecide = $derived(chat.runningHere ? open.filter((p) => !placed.get('')?.includes(p)) : open);
	/** The first one and, each time it is pressed again, the one after it. */
	const goToNext = () => (chat.pointing = { id: toDecide[(toDecide.findIndex((p) => p.id === chat.pointing?.id) + 1) % toDecide.length].id });
	const nameOf = (tab: typeof chat.tab) => (tab.session ? (chat.sessions.find((s) => s.id === tab.id) ?? tab.session).title : 'New thread');

	const about = $derived(chat.aboutOf());
	/** The design they talk about, as its editor shows it. */
	const drawing = $derived(editors.of(chat.tab.design));

	/** What can be pressed to write it for the person, always above the composer: the answers to what the AI asked, what is usually asked about a finding or, in an empty thread, ways to start. */
	const offered = $derived.by(() => {
		if (chat.loading || chat.runningHere || queued.length) return null;
		if (asking) return { options: messages.at(-1)!.options!, label: 'Choose an answer', recommended: true };
		if (chat.draft) return null;
		if (about) return { options: readyFor(about), label: 'Ask about the finding', recommended: false };
		return empty && !drawing && !chat.marked.length ? { options: starters, label: 'Ways to start', recommended: false } : null;
	});
	function press(option: string) {
		if (about && !asking) chat.tab.about = about.id;
		send(option);
	}
	/** What the person answered to a message, if it was one of its answers. */
	const answerTo = (i: number) => (messages[i + 1]?.role === 'user' ? messages[i + 1].content : null);

	// A review with everything decided closes when the person leaves it.
	$effect(() => {
		void [review.proposals, review.loaded, chat.tabs, chat.tab, chat.listing, chat.running];
		untrack(() => chat.tidy());
	});

	/** The tab whose menu is open, and where. */
	let menu = $state.raw<{ tab: typeof chat.tab; x: number; y: number } | null>(null);
	const closing = $derived.by(() => {
		if (!menu) return [];
		const { tab } = menu;
		const [at, last] = [chat.tabs.indexOf(tab), chat.tabs.length - 1];
		return [
			{ label: 'Close', off: false, run: () => chat.close(tab) },
			{ label: 'Close the others', off: !last, run: () => chat.closeRest(tab, 'others') },
			{ label: 'Close the ones to the left', off: !at, run: () => chat.closeRest(tab, 'left') },
			{ label: 'Close the ones to the right', off: at === last, run: () => chat.closeRest(tab, 'right') }
		];
	});
	function openMenu(e: MouseEvent, tab: typeof chat.tab) {
		e.preventDefault();
		// With the keyboard there is no pointer: it opens under the tab.
		const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
		menu = { tab, x: Math.min(e.clientX || box.left, innerWidth - 230), y: e.clientY || box.bottom };
	}
	function onMenuKey(e: KeyboardEvent & { currentTarget: HTMLElement }) {
		const items = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)')];
		const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
		if (step) items.at((items.indexOf(document.activeElement as HTMLElement) + step) % items.length)?.focus();
		else if (e.key === 'Escape' || e.key === 'Tab') menu = null;
		else return;
		e.preventDefault();
	}
	/** The active tab is always in view, however many there are. */
	let strip = $state<HTMLElement>();
	$effect(() => {
		void [chat.tab, chat.tabs.length, chat.listing, review.proposals, review.designs];
		strip?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	});

	const measure = () => !chat.listing && (atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40);
	const pin = () => { list.scrollTop = list.scrollHeight; atBottom = true; };
	const follow = () => { if (atBottom) pin(); };

	onMount(() => {
		void chat.init();
		const observer = new ResizeObserver(follow);
		observer.observe(list);
		return () => { observer.disconnect(); chat.stop(); };
	});

	$effect(() => {
		const started = chat.running?.startedAt;
		if (!started) return;
		const tick = () => (seconds = Math.floor((Date.now() - started) / 1000));
		tick();
		const timer = setInterval(tick, 1000);
		return () => clearInterval(timer);
	});

	/** Any new content. */
	const changes = () => [messages.length, chat.running?.message.content, chat.running?.message.tools?.length, chat.running?.doing, proposals.length, queued.length];
	// Measured before painting the new content: text is only followed if the person was already at the end.
	$effect.pre(() => { changes(); if (list) measure(); });
	$effect(() => { changes(); follow(); });

	const written = $derived(!!chat.draft.trim() || chat.attached.length > 0 || chat.marked.length > 0);

	/** images: with what is attached. Without it, an answer that is pressed goes alone and what was being written stays. */
	function send(text: string, images = false) {
		const attached = images ? chat.attached : [];
		const passages = images ? chat.marked : [];
		if ((!text.trim() && !attached.length && !passages.length)) return;
		if (text === chat.draft) chat.draft = '';
		if (images) chat.attached = chat.marked = [];
		pin();
		void chat.send(text, attached, passages);
		input.focus();
	}

	// --- Images ---

	let files: HTMLInputElement;
	let choosing = $state(false);
	/** Images of the folders open in the panes. */
	const nearby = $derived.by(() => {
		const folders = new Set(panes.inView.map((at) => {
			const { searchParams } = new URL(at, 'http://projectbook');
			const path = searchParams.get('open') ?? searchParams.get('path') ?? '';
			return project.folder(path) ? path : parentOf(path);
		}).filter(Boolean));
		return [...folders].flatMap((f) => project.folder(f)?.files.filter((x) => x.type === 'image') ?? []);
	});
	const version = (path: string) => `${api.rawUrl(path)}&v=${project.revision}`;

	function pick() {
		if (nearby.length) choosing = !choosing;
		else files.click();
	}
	async function attachFile(path: string, name: string) {
		choosing = false;
		input.focus();
		const res = await fetch(version(path)).catch(() => null);
		if (res?.ok) await chat.attach([{ name, blob: await res.blob() }]);
		else chat.error = `${name} could not be read.`;
	}
	function onpaste(e: ClipboardEvent) {
		const pasted = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
		if (!pasted.length) return;
		e.preventDefault();
		void chat.attach(pasted.map((f) => ({ name: f.name, blob: f })));
	}

	/** The panel starts at the end of the conversation it opens; a review nobody has answered, at its beginning. */
	$effect(() => {
		void chat.tab;
		if (chat.listing) return;
		pin();
		if (untrack(() => messages.length && messages.every((m) => m.finding))) {
			list.scrollTop = 0;
			atBottom = false;
		}
	});
	$effect(() => {
		// Opening the thread again later starts at its end, not where it pointed before.
		if (chat.listing) chat.pointing = null;
		const id = chat.pointing?.id;
		if (id) return pointAt(list, () => list.querySelector(`[data-point="${CSS.escape(id)}"]`));
	});

	$effect(() => {
		if (chat.writing) void tick().then(() => input.focus());
	});

	function talk(id: string) {
		chat.tab.about = id;
		input.focus();
	}
	async function startNew() {
		chat.startNew();
		await tick();
		input.focus();
	}

	async function back() {
		chat.listing = true;
		await tick();
		panel.querySelector<HTMLElement>('.thread[aria-current]')?.focus();
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
		e.preventDefault();
		send(chat.draft, true);
	}
</script>

{#snippet server()}
	{#if chat.url}{const name = $derived(`${chat.url}${chat.model ? ` · ${chat.model}` : ''}`)}<span class="server" title={name}>{name}</span>{/if}
{/snippet}

<svelte:window onpointerdown={(e) => { if (menu && !(e.target as Element).closest?.('.menu')) menu = null; }} onblur={() => (menu = null)} onbeforeunload={(e) => { if (chat.queue.length) e.preventDefault(); }} />

<section class={['chat', { narrow, listing: chat.listing }]} bind:this={panel} bind:clientWidth={width}>
	{#if chat.listing}
		<header>
			<Sparkles size={20} color="var(--accent)" aria-hidden="true" />
			<h2>AI chat</h2>
			{@render server()}
			<button class="btn new" onclick={startNew}><Plus size={16} /> New thread</button>
		</header>
		<Threads />
	{:else}
		<header>
			<button class="btn icon back" aria-label="Back to the threads" title="Back to the threads" onclick={back}><ArrowLeft size={16} /></button>
			<h2 {title}>{title}</h2>
			{@render server()}
			<select class={['personality', { own: chosen.name !== STANDARD.name }]} aria-label="Personality" title={`${chosen.description}. Personality of this thread, from the next message on`} bind:value={() => chosen.id, (id) => (chat.tab.personality = id)}>
				{#each personalities as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
			</select>
			{#if chat.efforts.length}
				<select class="effort" aria-label="Reasoning effort" title="Reasoning effort of this thread, from the next message on" bind:value={() => (chat.efforts.includes(chat.tab.effort ?? '') ? chat.tab.effort : null), (effort) => (chat.tab.effort = effort)}>
					<option value={null}>Default effort</option>
					{#each chat.efforts as effort (effort)}<option value={effort}>{effortName(effort)}</option>{/each}
				</select>
			{/if}
		</header>
		{#if chat.tabs.length}
			<ul class="tabs" aria-label="Open threads" bind:this={strip} onwheel={(e) => { if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY; }}>
				{#each chat.tabs as tab (tab)}
					{const name = $derived(nameOf(tab))}
					{const count = $derived(tab.id ? chat.waitsIn(tab.id) : 0)}
					{const session = $derived(tab.session && (chat.sessions.find((s) => s.id === tab.id) ?? tab.session))}
					<!-- svelte-ignore a11y_no_noninteractive_element_interactions (the menu key opens it from the tab) -->
					<li class={{ on: tab === chat.tab }} oncontextmenu={(e) => openMenu(e, tab)}>
						<button class="tab" aria-current={tab === chat.tab ? 'true' : undefined} title={name} onclick={() => chat.show(tab)}><Origin {session} done={chat.resolved(session)} /><span class="name">{name}</span>{#if count}<i class="dot" title={`${count} ${count === 1 ? 'decision' : 'decisions'} waiting`}></i><span class="sr">, {count} waiting</span>{:else if chat.resolved(session)}<span class="sr">, resolved</span>{/if}</button>
						<button class="shut" aria-label={`Close the tab "${name}"`} title="Close tab" onclick={() => chat.close(tab)}><X size={13} /></button>
					</li>
				{/each}
				<li class="more"><button aria-label="New thread" title="New thread" onclick={startNew}><Plus size={15} /></button></li>
			</ul>
		{/if}
	{/if}

	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		class="messages" bind:this={list} role="log" aria-label="Messages" aria-busy={chat.runningHere} tabindex="0"
		onscroll={measure}
	>
		{#if chat.loading}
			<Skeleton shape="text" count={2} label="Loading conversations" />
		{:else if empty}
			<div class="empty">
				<p>The thread starts with all the documents of {project.info?.name ?? 'the project'}. Ask anything, or start with one of the options below.</p>
			</div>
		{/if}
		{#each messages as message, i (message.id)}
			<Message {message} session={chat.current?.id} proposals={placed.get(message.id)} {talk} pending={asking && i === messages.length - 1} chosen={answerTo(i)} />
		{/each}
		{#if chat.running && chat.runningHere}
			<Message message={chat.running.message} doing={chat.running.doing} {seconds} />
		{/if}
		{#each queued as message (message.id)}<Queued {message} />{/each}
		{#each loose as p (p.id)}<Proposed proposal={p} {talk} />{/each}
	</div>

	{#if chat.error}
		<div class="failure" role="alert">
			<p>{chat.error}</p>
			<button class="btn" disabled={!!chat.running} onclick={() => chat.retry()}>Retry</button>
		</div>
	{/if}
	{#if chat.running || queued.length || waiting}
		<ul class="strip" aria-label="What this thread waits for" role="status">
			{#if chat.runningHere}<li><i class="pulse"></i> The AI is answering</li>
			{:else if chat.running}<li><i class="pulse"></i> The AI is answering in another thread <button onclick={() => chat.show(chat.running!.tab)}>Go to it</button></li>{/if}
			{#if queued.length}<li>{queued.length} {queued.length === 1 ? 'message' : 'messages'} queued</li>{/if}
			{#if toDecide.length}<li class="yours"><button title={toDecide.length === 1 ? 'Go to it' : 'Go to the next one'} onclick={goToNext}>{toDecide.length} {toDecide.length === 1 ? 'decision' : 'decisions'} waiting for you</button></li>{/if}
			{#if inEditor}<li class="yours">{inEditor} {inEditor === 1 ? 'design' : 'designs'} to decide in the editor</li>{/if}
		</ul>
	{/if}

	<form onsubmit={(e) => { e.preventDefault(); send(chat.draft, true); }}>
		{#if about}
			<div class="about">
				<p>About <b title={about.title}>{about.title}</b> <button type="button" aria-label="Talk about the whole review" title="Talk about the whole review" onclick={() => { chat.tab.about = null; input.focus(); }}><X size={13} /></button></p>
			</div>
		{/if}
		{#if drawing}
			{const { path, part } = $derived(drawing.screen)}
			{const what = $derived(`${path.split('/').at(-1)}${part ? ` · Only: ${part.name}` : ''}${drawing.proposal ? ` · “${drawing.proposal}”` : ''}`)}
			<div class="about design"><p>Design <b title={`${path}: ${what}`}>{what}</b> <button type="button" aria-label="Stop talking about this design" title="Stop talking about this design" onclick={() => { chat.tab.design = null; input.focus(); }}><X size={13} /></button></p></div>
		{/if}
		{#if offered?.options.length}
			<div class="offered"><Options {...offered} choose={press} /></div>
		{/if}
		{#if chat.marked.length}<div class="passages"><Marked passages={chat.marked} remove={(id) => { chat.unmark(id); input.focus(); }} /></div>{/if}
		{#if chat.attached.length}
			<ul class="attached" aria-label="Images of the message">
				{#each chat.attached as i (i.id)}<li><img src={i.url} alt={i.name} title={i.name} /><button type="button" aria-label={`Take out ${i.name}`} title="Take out" onclick={() => chat.detach(i.id)}><X size={12} /></button></li>{/each}
			</ul>
		{/if}
		{#if choosing && nearby.length}
			<div class="choose" role="group" aria-label="Attach an image">
				<button type="button" class="btn" onclick={() => { choosing = false; files.click(); }}><Upload size={15} /> From this computer</button>
				{#each nearby as f (f.path)}<button type="button" class="near" title={f.path} onclick={() => attachFile(f.path, f.name)}><img src={version(f.path)} alt="" loading="lazy" /><span>{f.name}</span></button>{/each}
			</div>
		{/if}
		<input bind:this={files} type="file" accept="image/*" multiple hidden onchange={(e) => { void chat.attach([...(e.currentTarget.files ?? [])].map((f) => ({ name: f.name, blob: f }))); e.currentTarget.value = ''; input.focus(); }} />
		<textarea bind:this={input} bind:value={chat.draft} {onkeydown} {onpaste} rows="1" placeholder={asking ? 'Write another answer…' : !drawing ? (empty ? 'Ask anything…' : 'Write a message…') : drawing.screen.html ? 'What to change, or ask about it…' : 'What you want to see…'} aria-label="Message"></textarea>
		<button type="button" class="btn icon" aria-label="Attach an image" title="Attach an image" aria-expanded={nearby.length ? choosing : undefined} onclick={pick}><Paperclip size={17} /></button>
		{#if chat.running}
			<div class="busy-send">
				<button type="button" class="btn icon" aria-label="Stop answer" title="Stop answer" onclick={() => chat.stop()}><Square size={15} fill="currentColor" /></button>
				{#if written}<button class="btn icon primary" aria-label="Queue" title="Queue (Enter): it is sent when the AI is free"><SendHorizontal size={17} /></button>
				{:else}<span class="spin" role="status" aria-label="The AI is answering" title="The AI is answering"></span>{/if}
			</div>
		{:else}
			<button class="btn icon primary" aria-label="Send" title="Send (Enter)" disabled={!written}><SendHorizontal size={17} /></button>
		{/if}
	</form>
</section>

{#if menu}
	<div class="menu" role="menu" tabindex="-1" aria-label="Tab" style:left={`${menu.x}px`} style:top={`${menu.y}px`} {@attach (node) => node.querySelector('button')?.focus()} onkeydown={onMenuKey}>
		{#each closing as c (c.label)}<button role="menuitem" disabled={c.off} onclick={() => { menu = null; c.run(); }}>{c.label}</button>{/each}
	</div>
{/if}

<style>
	.chat {
		container: chat / inline-size; display: grid; height: 100%; min-height: 0; background: var(--bg);
		grid-template: auto auto minmax(0, 1fr) auto auto auto / minmax(0, 1fr);
		grid-template-areas: 'head' 'tabs' 'messages' 'failure' 'strip' 'form';
	}
	/* The conversation stays mounted: an answer in progress goes on. */
	.listing > :is(.messages, .strip, form) { display: none; }
	header { grid-area: head; display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 49px; padding: 10px 20px; border-bottom: 1px solid var(--border); }
	header :global(svg) { flex: none; }
	h2 { flex: 0 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 16px; font-weight: 600; }
	header .btn { flex: none; min-height: 32px; background: var(--bg-panel); border-color: var(--border); border-radius: var(--radius); }
	header .btn:hover { background: var(--bg-hover); }
	.back { width: 32px; }
	.new { padding: 4px 12px; font-size: 14px; }
	.server { flex: 0 100 auto; min-width: 60px; margin-left: auto; padding-left: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--text-dim); }
	.personality, .effort { flex: 0 1 auto; min-width: 72px; padding: 4px 8px; font: inherit; font-size: 13px; color: var(--text); background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm); }
	.tabs { grid-area: tabs; display: flex; gap: 6px; min-width: 0; margin: 0; padding: 8px 20px 0; list-style: none; background: var(--bg-raised); border-bottom: 1px solid var(--border); }
	.tabs { overflow-x: auto; scrollbar-width: none; }
	.tabs li { display: flex; flex: 0 0 auto; align-items: center; min-width: 0; max-width: 200px; font-size: 13px; color: var(--text-dim); background: var(--bg); border: 1px solid var(--border); border-bottom: 0; border-radius: var(--radius-sm) var(--radius-sm) 0 0; }
	.tabs .on { color: var(--text); background: var(--bg-panel); border-color: var(--accent); }
	.tabs button { padding: 0; font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
	.tabs button:hover { color: var(--text); }
	.tabs button:focus-visible { outline-offset: -2px; }
	.tabs .tab { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 7px 0 7px 12px; }
	.tab .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.tab .dot { flex: none; width: 6px; height: 6px; background: var(--accent); border-radius: 50%; }
	.tabs .shut { flex: none; display: grid; place-items: center; width: 26px; height: 28px; }
	/* Always at hand, however many tabs there are. */
	.tabs .more { position: sticky; right: 0; align-self: center; margin-bottom: 5px; background: var(--bg-raised); border: 0; }
	.more button { display: grid; place-items: center; width: 28px; height: 26px; border: 1px solid var(--border); border-radius: var(--radius-sm); }
	.more button:hover { background: var(--bg-hover); }
	.menu { position: fixed; z-index: 30; display: grid; width: 220px; padding: 5px; background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius); box-shadow: 0 8px 24px rgb(0 0 0 / 0.45); }
	.menu button { padding: 7px 10px; font: inherit; font-size: 14px; text-align: left; color: var(--text); background: none; border: 0; border-radius: var(--radius-sm); cursor: pointer; }
	.menu button:is(:hover, :focus-visible):not(:disabled) { background: var(--bg-hover); outline: none; }
	.menu button:disabled { color: var(--text-faint); cursor: default; }
	.offered { grid-column: 1 / -1; min-width: 0; max-height: 30cqh; overflow-y: auto; }
	.passages { grid-column: 1 / -1; min-width: 0; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	.about { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; font-size: 13px; }
	.about p { display: flex; align-items: center; gap: 6px; flex: 1 0 100%; min-width: 0; margin: 0; color: var(--text-dim); }
	.about b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; color: var(--accent-text); }
	.about p button { flex: none; display: grid; place-items: center; width: 22px; height: 22px; padding: 0; color: inherit; background: none; border: 0; cursor: pointer; }
	.personality.own { color: var(--accent-text); border-color: var(--accent-strong); }
	.strip button { padding: 0; font: inherit; border: 0; background: none; color: var(--accent-text); text-decoration: underline; cursor: pointer; text-align: left; }
	.messages { grid-area: messages; min-height: 0; overflow-y: auto; padding: 16px 20px; display: flex; flex-direction: column; gap: 12px; }
	.narrow > header { padding-inline: 14px; }
	.narrow > header select { padding-inline: 4px; font-size: 12px; }
	.narrow .messages { padding-inline: 14px; }
	.narrow > :global(ul) { padding-inline: 14px; }
	.narrow .tabs { gap: 4px; }
	.messages:focus-visible { outline-offset: -2px; }
	.empty { display: flex; flex-direction: column; gap: 10px; font-size: 14px; }
	.empty p { margin: 0 0 6px; color: var(--text-dim); }
	.failure { grid-area: failure; display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-top: 1px solid var(--danger); font-size: 13px; }
	.failure p { flex: 1; min-width: 0; margin: 0; overflow-wrap: anywhere; }
	.strip { grid-area: strip; display: flex; flex-wrap: wrap; gap: 4px 20px; margin: 0; padding: 9px 20px; list-style: none; border-top: 1px solid var(--border); font-size: 13px; color: var(--text-dim); background: var(--bg-raised); }
	.strip .yours { color: var(--accent-text); }
	.pulse { display: inline-block; width: 8px; height: 8px; margin-right: 4px; border-radius: 50%; background: var(--accent); animation: pulse 1.2s ease-in-out infinite; }
	@keyframes pulse { 50% { opacity: 0.25; } }
	form { grid-area: form; display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: end; gap: 8px 10px; padding: 12px 20px 16px; border-top: 1px solid var(--border); }
	.narrow form { padding: 10px 14px 14px; }
	.attached { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
	.attached li { position: relative; }
	.attached img { display: block; height: 58px; max-width: 120px; object-fit: cover; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); }
	.attached button { position: absolute; top: -6px; right: -6px; display: grid; place-items: center; width: 20px; height: 20px; padding: 0; color: var(--text); background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: 50%; cursor: pointer; }
	.choose { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: stretch; gap: 8px; max-height: 180px; padding: 10px; overflow-y: auto; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius); }
	.choose .btn { width: auto; padding: 4px 12px; font-size: 13px; }
	.near { display: grid; gap: 4px; width: 96px; padding: 5px; font-size: 11px; color: var(--text-dim); background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm); cursor: pointer; }
	.near:hover { border-color: var(--accent); }
	.near img { width: 100%; height: 48px; object-fit: contain; }
	.near span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	textarea {
		min-width: 0; field-sizing: content; min-height: 62px; max-height: 180px; padding: 10px 12px; resize: none;
		background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius); outline: none; font-size: 15px;
	}
	textarea:focus { border-color: var(--accent); }
	form .btn { width: 45px; min-height: 38px; border-radius: var(--radius); }
	.busy-send { display: flex; align-items: center; gap: 10px; }
	.spin { width: 17px; height: 17px; margin: 0 14px; border: 2px solid var(--border-strong); border-top-color: var(--accent); border-radius: 50%; animation: spin 1s linear infinite; }
	@keyframes spin { to { transform: rotate(360deg); } }
	form .primary { background: var(--accent); border-color: var(--accent); color: var(--bg); }
	form .primary:hover:not(:disabled) { background: var(--accent-text); }
	textarea::placeholder { color: var(--text-faint); }
</style>