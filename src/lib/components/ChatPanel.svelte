<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { ArrowLeft, Paperclip, Plus, SendHorizontal, Sparkles, Square, Upload, X } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import { belongs } from '#lib/design.ts';
	import { panes } from '#lib/state/panes.svelte.ts';
	import { PERSONALITIES, personalityOf, STANDARD } from '#lib/personalities.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import { chat } from './chat/chat.svelte.ts';
	import Message from './chat/Message.svelte';
	import Proposed from './chat/Proposed.svelte';
	import Threads from './chat/Threads.svelte';
	import { parentOf } from './pages/util.ts';
	import AcceptedNotice from './pages/AcceptedNotice.svelte';

	const starters = [
		'Interview me to complete what is missing from the project.',
		'Which decision of the project convinces you least, and why?',
		'What is left to decide before building it?'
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
	/** Each proposal goes with the answer that made it: the first one finished after it. */
	const placed = $derived(Map.groupBy(proposals, (p) => messages.find((m) => m.role === 'assistant' && m.at >= p.at)?.id ?? ''));
	/** The ones of the answer in progress wait for it to finish. */
	const loose = $derived(chat.runningHere || chat.loading ? [] : (placed.get('') ?? []));
	/** Only the last question is still waiting for an answer. */
	const asking = $derived(!chat.loading && !chat.runningHere && !!messages.at(-1)?.options?.length);
	const personality = $derived(personalityOf(chat.current ? chat.current.personality : chat.personality) ?? STANDARD);
	const empty = $derived(!chat.loading && !messages.length && !chat.runningHere);

	/** The server names a thread with its first message: the list knows it before. */
	const title = $derived(chat.current ? (chat.sessions.find((s) => s.id === chat.current!.id) ?? chat.current).title : 'New thread');
	const drawn = $derived(chat.current ? review.designs.filter((d) => belongs(d, chat.current!.id)) : []);
	const waiting = $derived(proposals.length + drawn.length);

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
	const changes = () => [messages.length, chat.running?.message.content, chat.running?.message.tools?.length, chat.running?.doing, proposals.length];
	// Measured before painting the new content: text is only followed if the person was already at the end.
	$effect.pre(() => { changes(); if (list) measure(); });
	$effect(() => { changes(); follow(); });

	/** images: false, an answer that is pressed goes alone and what was being written stays. */
	function send(text: string, images = false) {
		const attached = images ? chat.attached : [];
		if (chat.running || (!text.trim() && !attached.length)) return;
		if (text === chat.draft) chat.draft = '';
		if (images) chat.attached = [];
		pin();
		void chat.send(text, attached);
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

	/** The panel starts at the end of the conversation it opens. */
	$effect(() => { void chat.current?.id; if (!chat.listing) pin(); });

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
			{#if chat.current && personality !== STANDARD}<span class="personality" title="Personality of this thread">{personality.name}</span>{/if}
			{@render server()}
		</header>
	{/if}

	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		class="messages" bind:this={list} role="log" aria-label="Messages" aria-busy={chat.runningHere} tabindex="0"
		onscroll={measure}
	>
		{#if chat.loading}
			<p class="muted">Loading conversations…</p>
		{:else if empty}
			<div class="empty">
				{#if !chat.current}
					<fieldset>
						<legend>Personality of this thread</legend>
						{#each [{ id: null, ...STANDARD }, ...PERSONALITIES] as p (p.id)}
							<label><input type="radio" name="personality" value={p.id} bind:group={chat.personality} /> <span><b>{p.name}</b> <small>{p.description}</small></span></label>
						{/each}
					</fieldset>
				{/if}
				<p>Ask, request changes, or let it challenge your ideas. Nothing changes in {project.info?.name ?? 'the project'} until you accept it.</p>
				{#each starters as text (text)}
					<button class="starter" disabled={!!chat.running} onclick={() => send(text)}>{text}</button>
				{/each}
			</div>
		{/if}
		{#each messages as message, i (message.id)}
			<Message {message} session={chat.current?.id} proposals={placed.get(message.id)} busy={!!chat.running} choose={asking && i === messages.length - 1 ? (option) => send(option) : undefined} />
		{/each}
		{#if chat.running && chat.runningHere}
			<Message message={chat.running.message} doing={chat.running.doing} {seconds} />
		{/if}
		{#each loose as p (p.id)}<Proposed proposal={p} disabled={!!chat.running} />{/each}
		{#if review.accepted?.inChat && review.accepted.proposal.session === chat.current?.id}<AcceptedNotice />{/if}
	</div>

	{#if chat.error}
		<div class="failure" role="alert">
			<p>{chat.error}</p>
			<button class="btn" disabled={!!chat.running} onclick={() => chat.retry()}>Retry</button>
		</div>
	{/if}
	{#if chat.running && !chat.runningHere}
		<p class="busy" role="status">The AI is answering in another conversation. <button onclick={() => chat.open(chat.running!.sessionId)}>Go to it</button></p>
	{/if}

	<form onsubmit={(e) => { e.preventDefault(); send(chat.draft, true); }}>
		{#if waiting}
			<p class="waiting"><span role="status">{waiting} {waiting === 1 ? 'decision' : 'decisions'} waiting</span>{#if proposals.length} <span>Accepted here or in <a href="/review">Review</a></span>{/if}{#if drawn.length} <span>Designs, in their editor</span>{/if}</p>
		{/if}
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
		<textarea bind:this={input} bind:value={chat.draft} {onkeydown} {onpaste} rows="1" placeholder={asking ? 'Write another answer…' : 'Write a message…'} aria-label="Message"></textarea>
		<button type="button" class="btn icon" aria-label="Attach an image" title="Attach an image" aria-expanded={nearby.length ? choosing : undefined} onclick={pick}><Paperclip size={17} /></button>
		{#if chat.running}
			<div class="busy-send">
				<button type="button" class="btn icon" aria-label="Stop answer" title="Stop answer" onclick={() => chat.stop()}><Square size={15} fill="currentColor" /></button>
				<span class="spin" role="status" aria-label="The AI is answering" title="The AI is answering"></span>
			</div>
		{:else}
			<button class="btn icon primary" aria-label="Send" title="Send (Enter)" disabled={!chat.draft.trim() && !chat.attached.length}><SendHorizontal size={17} /></button>
		{/if}
	</form>
</section>

<style>
	.chat {
		container: chat / inline-size; display: grid; height: 100%; min-height: 0; background: var(--bg);
		grid-template: auto minmax(0, 1fr) auto auto auto / minmax(0, 1fr);
		grid-template-areas: 'head' 'messages' 'failure' 'busy' 'form';
	}
	/* The conversation stays mounted: an answer in progress goes on. */
	.listing > :is(.messages, .busy, form) { display: none; }
	header { grid-area: head; display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 49px; padding: 10px 20px; border-bottom: 1px solid var(--border); }
	header :global(svg) { flex: none; }
	h2 { flex: 0 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 16px; font-weight: 600; }
	header .btn { flex: none; min-height: 32px; background: var(--bg-panel); border-color: var(--border); border-radius: var(--radius); }
	header .btn:hover { background: var(--bg-hover); }
	.back { width: 32px; }
	.new { padding: 4px 12px; font-size: 14px; }
	.personality { padding: 1px 8px; font-size: 12px; white-space: nowrap; color: var(--accent-text); border: 1px solid var(--accent-strong); border-radius: 999px; }
	.server { flex: 0 100 auto; min-width: 60px; margin-left: auto; padding-left: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--text-dim); }
	small { font-size: 13px; color: var(--text-dim); }
	fieldset { display: grid; gap: 8px; min-width: 0; margin: 0 0 10px; padding: 0; border: 0; }
	legend { margin-bottom: 8px; padding: 0; font-size: 13px; color: var(--text-dim); }
	fieldset label { display: flex; align-items: baseline; gap: 8px; cursor: pointer; }
	fieldset input { accent-color: var(--accent); }
	fieldset small { display: block; }
	.busy button { padding: 0; border: 0; background: none; color: var(--accent-text); text-decoration: underline; cursor: pointer; text-align: left; }
	.messages { grid-area: messages; min-height: 0; overflow-y: auto; padding: 16px 20px; display: flex; flex-direction: column; gap: 12px; }
	.narrow > header { padding-inline: 14px; }
	.narrow .messages { padding-inline: 14px; }
	.narrow > :global(ul) { padding-inline: 14px; }
	.messages:focus-visible { outline-offset: -2px; }
	.empty { display: flex; flex-direction: column; gap: 10px; font-size: 14px; }
	.empty p { margin: 0 0 6px; color: var(--text-dim); }
	.starter { padding: 10px 12px; text-align: left; cursor: pointer; background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius); }
	.starter:hover:not(:disabled) { background: var(--bg-hover); }
	.starter:disabled { opacity: 0.5; cursor: default; }
	.failure { grid-area: failure; display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-top: 1px solid var(--danger); font-size: 13px; }
	.failure p { flex: 1; min-width: 0; margin: 0; overflow-wrap: anywhere; }
	.busy { grid-area: busy; margin: 0; padding: 10px 14px; border-top: 1px solid var(--border); font-size: 13px; color: var(--text-dim); }
	form { grid-area: form; display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: end; gap: 8px 10px; padding: 12px 20px 16px; border-top: 1px solid var(--border); }
	.narrow form { padding: 10px 14px 14px; }
	.waiting { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 2px 12px; margin: 0; font-size: 12px; color: var(--text-dim); }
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