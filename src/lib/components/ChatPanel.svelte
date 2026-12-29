<script lang="ts">
	import { onMount } from 'svelte';
	import { ListTree, Plus, RotateCcw, SendHorizontal, Sparkles, Square } from '@lucide/svelte';
	import { project } from '#lib/state/project.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import { chat } from './chat/chat.svelte.ts';
	import Options from './chat/Options.svelte';
	import Message from './chat/Message.svelte';
	import AcceptedNotice from './pages/AcceptedNotice.svelte';
	import ProposalCard from './pages/ProposalCard.svelte';

	const starters = [
		'Interview me to complete what is missing from the project.',
		'Which decision of the project convinces you least, and why?',
		'What is left to decide before building it?'
	];

	let list: HTMLDivElement;
	let input: HTMLTextAreaElement;
	let atBottom = true;
	let confirming = $state(false);
	let seconds = $state(0);

	const messages = $derived(chat.current?.messages ?? []);
	const parent = $derived(chat.sessions.find((s) => s.id === chat.current?.parentId));
	const proposals = $derived(chat.current ? review.proposals.filter((p) => p.session === chat.current!.id) : []);
	/** Only the last question is still waiting for an answer. */
	const options = $derived(chat.loading || chat.runningHere ? [] : (messages.at(-1)?.options ?? []));
	const empty = $derived(!chat.loading && !messages.length && !chat.runningHere);

	const measure = () => (atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40);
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

	function send(text: string) {
		if (chat.running || !text.trim()) return;
		if (text === chat.draft) chat.draft = '';
		pin();
		void chat.send(text);
		input.focus();
	}

	function show(action: () => unknown) {
		confirming = false;
		pin();
		void action();
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
		e.preventDefault();
		send(chat.draft);
	}
</script>

<section class="chat">
	<header>
		<div class="title">
			<Sparkles size={20} color="var(--accent)" aria-hidden="true" />
			<h2>Chat with AI</h2>
			{#if chat.model}<span class="model" title={`Model: ${chat.model}`}>{chat.model}</span>{/if}
		</div>
		<div class="tools">
			<select
				class="input" aria-label="Conversation" value={chat.current?.id ?? ''}
				onchange={(e) => { const id = e.currentTarget.value; show(() => (id ? chat.open(id) : chat.startNew())); }}
			>
				{#if !chat.current}<option value="">New conversation</option>{/if}
				{#each chat.tree as { session, depth } (session.id)}
					<option value={session.id}>{'\u00a0\u00a0\u00a0'.repeat(depth)}{depth ? '↳ ' : ''}{session.title}</option>
				{/each}
			</select>
			<button class="btn icon ghost" aria-label="New conversation" title="New conversation" disabled={!chat.current} onclick={() => show(() => { chat.startNew(); input.focus(); })}><Plus size={18} /></button>
			<button class="btn icon ghost" aria-label="New subsection" title="New subsection: continues apart with what has been talked about so far" disabled={!messages.length || chat.runningHere} onclick={() => show(chat.startSubsection)}><ListTree size={18} /></button>
			<button class="btn icon ghost" aria-label="Reset conversation" title="Reset conversation" disabled={!messages.length || chat.runningHere} onclick={() => (confirming = true)}><RotateCcw size={17} /></button>
		</div>
		{#if confirming}
			<div class="confirm" role="alertdialog" tabindex="-1" aria-label="Reset conversation" onkeydown={(e) => { if (e.key === 'Escape') confirming = false; }}>
				<p>The messages of this conversation will be deleted. This cannot be undone. Documents do not change.</p>
				<div>
					<button class="btn" {@attach (node) => node.focus()} onclick={() => (confirming = false)}>Cancel</button>
					<button class="btn danger" onclick={() => show(chat.reset)}>Delete messages</button>
				</div>
			</div>
		{/if}
		{#if chat.current?.parentId}
			<p class="origin">
				Subsection: the AI starts from what was talked about before creating it{#if parent}{' '}in
					<button title={parent.title} onclick={() => show(() => chat.open(parent.id))}>{parent.title}</button>{/if}
			</p>
		{/if}
	</header>

	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		class="messages" bind:this={list} role="log" aria-label="Messages" aria-busy={chat.runningHere} tabindex="0"
		onscroll={measure}
	>
		{#if chat.loading}
			<p class="muted">Loading conversations…</p>
		{:else if empty}
			<div class="empty">
				<p>Ask, request changes, or let it challenge your ideas. Nothing changes in {project.info?.name ?? 'the project'} until you accept it.</p>
				{#each starters as text (text)}
					<button class="starter" disabled={!!chat.running} onclick={() => send(text)}>{text}</button>
				{/each}
			</div>
		{/if}
		{#each messages as message (message.id)}<Message {message} />{/each}
		{#if chat.running && chat.runningHere}
			<Message message={chat.running.message} doing={chat.running.doing} {seconds} />
		{/if}
		{#if review.accepted?.inChat && review.accepted.proposal.session === chat.current?.id}<AcceptedNotice />{/if}
		{#if proposals.length && !chat.runningHere}
			<section class="proposals" aria-label="Proposed changes">
				{#each proposals as p (p.id)}<ProposalCard proposal={p} compact talk={false} />{/each}
			</section>
		{/if}
	</div>

	{#if chat.error}
		<div class="failure" role="alert">
			<p>{chat.error}</p>
			<button class="btn" disabled={!!chat.running} onclick={() => chat.retry()}>Retry</button>
		</div>
	{/if}
	{#if chat.running && !chat.runningHere}
		<p class="busy" role="status">The AI is answering in another conversation. <button onclick={() => show(() => chat.open(chat.running!.sessionId))}>Go to it</button></p>
	{/if}

	{#if options.length}
		<div class="answers"><Options {options} disabled={!!chat.running} choose={send} /></div>
	{/if}
	<form onsubmit={(e) => { e.preventDefault(); send(chat.draft); }}>
		<textarea bind:this={input} bind:value={chat.draft} {onkeydown} rows="1" placeholder={options.length ? 'Or write your own answer…' : 'Write a message…'} aria-label="Message"></textarea>
		{#if chat.running}
			<button type="button" class="btn icon" aria-label="Stop answer" title="Stop answer" onclick={() => chat.stop()}><Square size={15} fill="currentColor" /></button>
		{:else}
			<button class="btn icon primary" aria-label="Send" title="Send (Enter)" disabled={!chat.draft.trim()}><SendHorizontal size={17} /></button>
		{/if}
	</form>
</section>

<style>
	.chat { display: flex; flex-direction: column; height: 100%; min-height: 0; }
	header { padding: 14px 14px 10px; border-bottom: 1px solid var(--border); }
	.title { display: flex; align-items: center; gap: 10px; min-width: 0; }
	h2 { margin: 0; font-size: 18px; white-space: nowrap; }
	.model { margin-left: auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--text-faint); }
	.tools { display: flex; align-items: center; gap: 2px; margin-top: 10px; }
	select { flex: 1; min-width: 0; margin-right: 4px; padding-block: 5px; font-size: 14px; text-overflow: ellipsis; }
	.confirm { margin-top: 10px; padding: 12px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); font-size: 14px; }
	.confirm p { margin: 0 0 10px; }
	.confirm div { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
	.danger { color: var(--danger); border-color: var(--danger); }
	.origin { margin: 10px 0 0; font-size: 13px; color: var(--text-dim); }
	.origin button, .busy button { padding: 0; border: 0; background: none; color: var(--accent-text); text-decoration: underline; cursor: pointer; text-align: left; }
	.origin button { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.messages { flex: 1; min-height: 0; overflow-y: auto; padding: 16px 14px; display: flex; flex-direction: column; gap: 16px; }
	.messages:focus-visible { outline-offset: -2px; }
	.empty { display: flex; flex-direction: column; gap: 10px; font-size: 14px; }
	.empty p { margin: 0 0 6px; color: var(--text-dim); }
	.starter { padding: 10px 12px; text-align: left; cursor: pointer; background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius); }
	.starter:hover:not(:disabled) { background: var(--bg-hover); }
	.starter:disabled { opacity: 0.5; cursor: default; }
	.failure { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-top: 1px solid var(--danger); font-size: 13px; }
	.failure p { flex: 1; min-width: 0; margin: 0; overflow-wrap: anywhere; }
	.proposals { display: grid; gap: 10px; }
	.busy { margin: 0; padding: 10px 14px; border-top: 1px solid var(--border); font-size: 13px; color: var(--text-dim); }
	.answers { flex: none; max-height: 40%; overflow-y: auto; padding: 10px 12px; border-top: 1px solid var(--border); }
	form {
		display: flex; align-items: flex-end; gap: 8px; margin: 0 12px 12px; padding: 7px;
		background: var(--bg); border: 1px solid var(--border-strong); border-radius: var(--radius);
	}
	form:focus-within { border-color: var(--accent); }
	textarea {
		flex: 1; min-width: 0; field-sizing: content; min-height: 36px; max-height: 180px; padding: 6px 6px; resize: none;
		border: 0; background: none; outline: none; font-size: 14px;
	}
	textarea::placeholder { color: var(--text-faint); }
</style>