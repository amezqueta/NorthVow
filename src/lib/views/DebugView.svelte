<script lang="ts">
	import More from '#lib/components/More.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { onMount } from 'svelte';
	import { ChevronRight, RefreshCw } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import type { DebugRecord } from '#lib/types.ts';

	let calls = $state.raw<DebugRecord[] | null>(null);
	let error = $state<string | null>(null);
	let loading = $state(false);
	let open = $state<string | null>(null);

	const purposes = { chat: 'Chat', review: 'Revision', proposal: 'Question about a proposal', question: 'Answers to a question', sketch: 'Sketch', design: 'Design' };
	const roles: Record<string, string> = { system: 'Instructions', user: 'Person', assistant: 'AI', tool: 'Tool result' };
	const number = new Intl.NumberFormat('en');
	const count = (n: number | null) => (n === null ? '—' : number.format(n));
	const secs = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toLocaleString('en', { maximumFractionDigits: 1 })} s`);
	const when = (iso: string) => new Date(iso).toLocaleString('en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });

	type Entry = { role?: string; content?: unknown; tool_calls?: { function: { name: string; arguments: string } }[] };

	async function load() {
		loading = true;
		try {
			calls = await api.debug();
			error = null;
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
		loading = false;
	}
	onMount(load);

	const STEP = 30;
	let limit = $state(STEP);
</script>

<div class="page">
	<div class="page-head">
		<div>
			<h1>Debug</h1>
			<p>Last 200 calls to the AI. They are saved only on this computer, in {project.info?.root.name ?? '_projectbook'}/.cache, outside Git.</p>
		</div>
		<button class="btn" onclick={load} disabled={loading}><RefreshCw size={16} /> Refresh</button>
	</div>

	{#if error}
		<p class="error-text" role="alert">The log could not be read: {error}</p>
	{/if}
	{#if calls === null}
		{#if loading}<Skeleton shape="rows" count={6} />{/if}
	{:else if !calls.length}
		<p class="muted">There are no calls yet. They will appear here when you use the chat or the AI reviews a change.</p>
	{:else}
		<ul class="panel">
			{#each calls.slice(0, limit) as call (call.id)}
				<li>
					<button class="row" aria-expanded={open === call.id} onclick={() => (open = open === call.id ? null : call.id)}>
						<span class={['chevron', { expanded: open === call.id }]}><ChevronRight size={16} /></span>
						<span class="main">
							<span class="line">
								<strong>{purposes[call.purpose]}</strong>
								<span class="muted">{when(call.at)}</span>
								<span class={call.ok ? 'ok' : 'error-text'}>{call.ok ? 'Completed' : call.error}</span>
							</span>
							<span class="path">{call.model}</span>
							<span class="line figures">
								<span>Input <b>{count(call.promptTokens)}</b> tokens</span>
								<span>Output <b>{count(call.completionTokens)}</b> tokens</span>
								<span>First token <b>{secs(call.firstTokenMs)}</b></span>
								<span>Total <b>{secs(call.latencyMs)}</b></span>
							</span>
						</span>
					</button>
					{#if open === call.id}
						<div class="detail">
							<h2>Context sent</h2>
							{#each call.context as Entry[] as m, i (i)}
								<h3>{roles[m.role ?? ''] ?? m.role}</h3>
								{#if m.content}<pre>{typeof m.content === 'string' ? m.content : JSON.stringify(m.content, null, 2)}</pre>{/if}
								{#each m.tool_calls ?? [] as t, j (j)}<pre>{t.function.name} {t.function.arguments}</pre>{/each}
							{/each}
							{#if call.toolCalls.length}
								<h2>Tools requested</h2>
								{#each call.toolCalls as t, i (i)}<pre>{t.name} {t.args}</pre>{/each}
							{/if}
							<h2>Response</h2>
							{#if call.response}<pre>{call.response}</pre>{:else}<p class="muted">No text.</p>{/if}
						</div>
					{/if}
				</li>
			{/each}
			{#if limit < calls.length}<li><More bind:limit step={STEP} /></li>{/if}
		</ul>
	{/if}
</div>

<style>
	.page-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px 20px; }
	.page-head > div { flex: 1 1 260px; }
	ul { list-style: none; margin: 0; padding: 0; overflow: hidden; }
	li + li { border-top: 1px solid var(--border); }
	.row { display: flex; gap: 10px; width: 100%; padding: 12px 14px; border: 0; background: none; text-align: left; cursor: pointer; }
	.row:hover { background: var(--bg-raised); }
	.row:focus-visible { outline-offset: -2px; }
	.chevron { flex: none; margin-top: 3px; color: var(--text-dim); transition: transform 0.15s; }
	.chevron.expanded { transform: rotate(90deg); }
	.main { display: flex; flex-direction: column; gap: 3px; min-width: 0; overflow-wrap: anywhere; }
	.line { display: flex; flex-wrap: wrap; gap: 2px 14px; }
	.figures { font-size: 14px; color: var(--text-dim); font-variant-numeric: tabular-nums; }
	.figures b { color: var(--text); font-weight: 600; }
	.ok { color: var(--ok); }
	.detail { padding: 0 14px 16px 40px; }
	h2 { margin: 18px 0 8px; font-size: 16px; }
	h3 { margin: 12px 0 4px; font-size: 13px; font-weight: 600; color: var(--text-dim); }
	pre {
		max-height: 340px; overflow: auto; margin: 0 0 6px; padding: 10px; white-space: pre-wrap; overflow-wrap: anywhere;
		font: 12.5px/1.5 var(--mono); background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm);
	}
	@container panel (max-width: 480px) { .page { padding-inline: 14px; } .detail { padding-left: 14px; } }
</style>