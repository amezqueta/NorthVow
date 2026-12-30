<script lang="ts">
	import { untrack } from 'svelte';
	import { Check, Circle } from '@lucide/svelte';
	import { chat } from '#lib/components/chat/chat.svelte.ts';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { sketching } from '#lib/state/sketch.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';

	let open = $state(false);
	let now = $state(Date.now());
	let failed = $state<string | null>(null);

	const s = $derived(review.state);
	const ALL = 'the whole project';
	const subject = $derived(!s?.subject ? '' : s.subject === ALL ? `${ALL}${s.by ? ` (${s.by})` : ''}` : `the change in ${s.subject}`);
	/** The AI does one thing at a time: first, what the person is waiting for. */
	const busy = $derived(
		chat.running ? { doing: `${chat.running.doing ?? 'Writing'}, in the chat`, since: chat.running.startedAt, review: false }
		: sketching.since ? { doing: sketching.doing, since: sketching.since, review: false }
		: s?.status === 'thinking' ? { doing: `${s.doing}${s.subject !== ALL && !s.doing.includes(s.subject) ? ` for ${subject}` : ''}${s.by ? ` (${s.by})` : ''}`, since: s.startedAt ?? now, review: true }
		: null
	);
	const seconds = $derived(busy ? Math.max(0, Math.floor((now - busy.since) / 1000)) : 0);

	const reviewing = $derived(s?.status === 'thinking');
	/** What it thought can still be read when it finishes. */
	const readable = $derived(reviewing || !!s?.thinking);
	let box = $state<HTMLElement>();
	/** New text pulls down only while the person is at the end. */
	let atEnd = true;

	$effect.pre(() => {
		// Measured before the new text goes in.
		const el = untrack(() => box);
		if (s && el) atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 20;
	});
	$effect(() => {
		if (s && box && atEnd) box.scrollTop = box.scrollHeight;
	});

	function toggle() {
		open = !open;
		atEnd = true;
	}

	$effect(() => {
		// Every second while it thinks; otherwise it is enough for "2 min ago".
		const timer = setInterval(() => (now = Date.now()), busy ? 1000 : 20_000);
		now = Date.now();
		return () => clearInterval(timer);
	});

	const conflicts = $derived(review.conflicts.length);
	const others = $derived(review.waiting.length - conflicts);
	const pending = $derived([
		conflicts ? (conflicts === 1 ? '1 conflict' : `${conflicts} conflicts`) : '',
		others ? (others === 1 ? '1 proposal' : `${others} proposals`) : ''
	].filter(Boolean).join(' and '));

	function ago(at: number): string {
		const min = Math.floor((now - at) / 60_000);
		return min < 1 ? 'just now' : min < 60 ? `${min} min ago` : `${Math.floor(min / 60)} h ago`;
	}

	async function run(action: 'retry' | 'stop') {
		failed = null;
		try {
			await review.run(action);
		} catch (e) {
			failed = errorMessage(e);
		}
	}

	/** Straight to the thread if it is all in one; if not, to the list, where the ones that wait are marked. */
	function toDecide() {
		chat.visible = true;
		const [first, ...more] = review.waiting;
		if (first && more.every((p) => p.session === first.session)) void chat.reveal(first);
		else chat.listing = true;
	}

	function stop() {
		if (chat.running) chat.stop();
		else if (sketching.since) sketching.stop();
		else void run('stop');
	}
</script>

<div class="wrap">
	{#if open && readable && s}
		<section class="detail" aria-label="What the AI is doing">
			<div>
				<h3>{reviewing ? 'Reviewing' : s.status === 'idle' ? 'Reviewed' : 'Review of'} {subject}</h3>
				<ul>
					{#each s.steps as step, i (i)}
						<li class={step.state.replace(' ', '-')}>
							{#if step.state === 'done'}<Check size={15} color="var(--ok)" />{:else if step.state === 'running'}<span class="spin"></span>{:else}<Circle size={14} />{/if}
							<span>{step.text}</span>
						</li>
					{:else}<li><span class="spin"></span> <span>Finding what it affects</span></li>{/each}
				</ul>
			</div>
			<div>
				<h3>{reviewing ? 'What it is thinking' : 'What it thought'}</h3>
				<p class="thinking" bind:this={box}>{s.thinking || 'Reading the documents. The model may take a little while to start.'}</p>
				{#if reviewing}<button class="btn" onclick={() => run('stop')}>Stop</button>{/if}
			</div>
		</section>
	{/if}

	<footer aria-label="AI state">
		<div class="state" role="status">
			{#if busy}
				<span class="spin"></span><b>Thinking</b><span class="text">{busy.doing}</span>
			{:else if !s}
				<span class="dot off"></span><b>No connection to Projectbook</b><span class="text">Check that the web is still running.</span>
			{:else if s.status === 'offline'}
				<span class="dot off"></span><b>AI disconnected</b>
				<span class="text" title={s.error}>{s.error} {s.waiting ? 'Your changes are saved and will be reviewed when it returns.' : 'What you change is saved and will be reviewed when it returns.'}</span>
			{:else if s.status === 'error'}
				<span class="dot off"></span><b>The review failed</b><span class="text" title={s.error}>{s.error}</span>
			{:else if s.status === 'stopped'}
				<span class="dot"></span><b>AI idle</b><span class="text">You stopped the review</span>
			{:else}
				<span class={['dot', { ok: !pending }]}></span><b>AI idle</b>
				<span class="text">
					{#if s.waiting}There are changes to review{:else if s.finishedAt}It reviewed {subject} {ago(s.finishedAt)}{:else}It will review every change you make{/if}
				</span>
			{/if}
		</div>
		{#if busy}<span class="time" aria-hidden="true">{seconds} s</span>{/if}
		<div class="right">
			{#if failed}<span class="error-text">{failed}</span>{/if}
			{#if readable}<button aria-expanded={open} onclick={toggle}>{open ? 'Hide' : reviewing ? 'See what it is thinking' : 'See what it thought'}</button>{/if}
			{#if busy}
				{#if !busy.review}<button onclick={stop}>Stop</button>{/if}
			{:else if s && s.status !== 'idle'}
				<button onclick={() => run('retry')}>{s.status === 'stopped' ? 'Review now' : 'Retry'}</button>
			{/if}
			{#if pending}<button class={{ bad: conflicts }} title="Open the threads of the chat" onclick={toDecide}>{pending} to review</button>
			{:else if s?.status === 'idle' && !busy}<span>No pending proposals</span>{/if}
		</div>
	</footer>
</div>

<style>
	.wrap { position: relative; min-width: 0; }
	footer {
		display: flex; align-items: center; gap: 12px; height: 40px; padding: 0 16px; font-size: 13px; white-space: nowrap;
		color: var(--text-dim); background: var(--bg-panel); border-top: 1px solid var(--border);
	}
	.state { display: flex; align-items: center; gap: 12px; min-width: 0; }
	b { color: var(--text); font-weight: 600; }
	.text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
	.time { color: var(--text-faint); font-variant-numeric: tabular-nums; }
	.right { display: flex; align-items: center; gap: 14px; margin-left: auto; }
	button:not(.btn) { padding: 0; border: 0; background: none; color: var(--accent-text); text-decoration: underline; cursor: pointer; }
	.right button.bad:not(.btn) { color: var(--warn); }
	.dot { flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--accent); }
	.dot.ok { background: var(--ok); }
	.dot.off { background: var(--danger); }
	.spin {
		flex: none; width: 15px; height: 15px; border: 2px solid var(--border-strong); border-top-color: var(--accent-text);
		border-radius: 50%; animation: spin 1s linear infinite;
	}
	@keyframes spin { to { transform: rotate(360deg); } }
	.detail {
		position: absolute; inset: auto 0 100% 0; z-index: 15; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr)); gap: 16px 40px;
		max-height: 50vh; overflow-y: auto; padding: 16px 20px; background: var(--bg-raised); border-top: 1px solid var(--border-strong);
	}
	h3 { margin: 0 0 6px; font-size: 16px; }
	ul { margin: 0; padding: 0; list-style: none; font-size: 14px; color: var(--text-dim); }
	li { display: flex; align-items: center; gap: 10px; min-height: 30px; }
	li > :global(svg) { flex: none; }
	.running { color: var(--text); }
	.pending { color: var(--text-faint); }
	.thinking {
		max-height: min(260px, 30vh); margin: 0 0 12px; padding-right: 12px; overflow-y: auto; scrollbar-width: auto; scrollbar-color: var(--text-faint) transparent;
		font-size: 14px; color: var(--text-dim); white-space: pre-wrap; overflow-wrap: anywhere;
	}
	@media (max-width: 700px) { .text { display: none; } }
</style>