<script lang="ts">
	import { Check, TriangleAlert, Wrench } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import { renderAnswer } from '#lib/markdown.ts';
	import { isDesign } from '#lib/design.ts';
	import { withoutOptions } from '#lib/options.ts';
	import type { ChatMessage, Proposal } from '#lib/types.ts';
	import { describeTool } from './activity.ts';
	import Marked from './Marked.svelte';
	import Drawn from './Drawn.svelte';
	import Options from './Options.svelte';
	import Proposed from './Proposed.svelte';

	/** pending: its answers still wait for one, above the composer. chosen: what the person answered. talk: starts talking about a finding. */
	let { message, session = '', doing = null, seconds = 0, proposals = [], busy = false, talk, pending = false, chosen = null }: {
		message: ChatMessage; session?: string; doing?: string | null; seconds?: number; proposals?: Proposal[]; busy?: boolean; talk?: (id: string) => void; pending?: boolean; chosen?: string | null;
	} = $props();

	/** While it is being written it may carry the options, which are shown apart. */
	const content = $derived(message.role === 'user' ? message.content : withoutOptions(message.content));
	const html = $derived(renderAnswer(content));
	const time = $derived(message.at ? new Date(message.at).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' }) : '');
	const tools = $derived(message.tools ?? []);
	const designs = $derived([...new Set(tools.filter((t) => t.ok && /^(?:(?:write|edit)_file|draw_design)$/.test(t.name) && isDesign(String(t.args.path))).map((t) => String(t.args.path).replace(/\\/g, '/').replace(/^\/+/, '')))]);
	const label = (t: (typeof tools)[number]) => describeTool(t.name, t.args, t.ok ? 'did' : 'failed');
</script>

{#if message.role === 'user'}
	<article class="user" data-point={message.id} aria-label="Your message">
		<div class="bubble" title={time}>
			{#if message.images?.length}
				<div class="images">{#each message.images as i (i.id)}{const url = $derived(i.url ?? api.chatImageUrl(session, i.id))}<a href={url} target="_blank" rel="noopener" title={i.name}><img src={url} alt={i.name} /></a>{/each}</div>
			{/if}
			{#if message.passages?.length}<Marked passages={message.passages} />{/if}
			{#if message.content}<span class="text">{message.content}</span>{/if}
		</div>
	</article>
{:else}
	<article class="assistant" data-point={message.id} aria-label="AI answer">
		<div class={['bubble', { flowing: doing }]} title={time}>
			{#if tools.length}
				<details class="activity">
					<summary><Wrench size={13} aria-hidden="true" /> <span>{label(tools[tools.length - 1])}{tools.length > 1 ? ` and ${tools.length - 1} more` : ''}</span></summary>
					<ul>
						{#each tools as t (t.id)}
							<li>
								<details>
									<summary>
										{#if t.ok}<Check size={13} color="var(--ok)" aria-hidden="true" />{:else}<TriangleAlert size={13} color="var(--warn)" aria-hidden="true" />{/if}
										<span>{label(t)}</span>
									</summary>
									<pre>{t.result}</pre>
								</details>
							</li>
						{/each}
					</ul>
				</details>
			{/if}
			{#if content}
				<div class="prose">{@html html}</div>
			{/if}
			{#if doing}
				<p class="doing"><span class="dot" aria-hidden="true"></span> {doing}… <span aria-hidden="true">{seconds} s</span></p>
				{#if seconds >= 20 && !message.content && !tools.length}
					<p class="hint">The model may take a minute or more to start if it is busy.</p>
				{/if}
			{/if}
			{#if message.unproposed}<p class="problem">This answer left no change to accept. If you expected one, ask for it again.</p>{/if}
			{#if message.error}<p class="problem">{message.error}</p>{/if}
			{#if message.options?.length && !doing && !pending}<Options options={message.options} {chosen} />{/if}
			{#if !doing}{#each designs as path (path)}<Drawn {path} />{/each}{/if}
			{#each proposals as p (p.id)}<Proposed proposal={p} disabled={busy} {talk} />{/each}
		</div>
	</article>
{/if}

<style>
	article { display: flex; }
	.user { justify-content: flex-end; }
	.bubble {
		display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; max-width: 74%; padding: 12px 14px; overflow-wrap: anywhere;
		background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius);
	}
	.user .bubble { border-color: var(--accent); }
	.text { white-space: pre-wrap; }
	.images { display: flex; flex-wrap: wrap; gap: 8px; }
	.images a { display: block; border-radius: var(--radius-sm); }
	.images img { display: block; max-width: min(260px, 100%); max-height: 180px; border: 1px solid var(--border); border-radius: var(--radius-sm); }
	/* In a narrow chat the text needs the width more than the margin. */
	@container chat (max-width: 620px) { .bubble { max-width: 94%; } }
	.prose :global(:is(h1, h2, h3, h4)) { margin: 14px 0 6px; font-size: 15px; }
	.prose :global(:is(p, ul, ol, pre)) { margin: 8px 0; }
	.prose :global(:is(ul, ol)) { padding-left: 20px; }
	.prose > :global(:first-child) { margin-top: 0; }
	.prose > :global(:last-child) { margin-bottom: 0; }
	.activity { max-width: 100%; font-size: 13px; color: var(--text-dim); }
	summary { display: flex; align-items: center; gap: 7px; min-height: 26px; cursor: pointer; border-radius: 4px; }
	summary :global(svg) { flex: none; }
	summary span { overflow-wrap: anywhere; }
	summary:hover { color: var(--text); }
	.activity ul { list-style: none; margin: 2px 0 4px 6px; padding: 0 0 0 10px; border-left: 1px solid var(--border-strong); }
	pre {
		max-height: 220px; overflow: auto; margin: 4px 0 8px; padding: 8px; white-space: pre-wrap; overflow-wrap: anywhere;
		font: 12px/1.5 var(--mono); background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm);
	}
	.doing, .hint, .problem { margin: 0; font-size: 13px; }
	.doing { display: flex; align-items: center; gap: 8px; min-height: 28px; color: var(--text-dim); font-variant-numeric: tabular-nums; }
	.hint { color: var(--text-faint); }
	.problem { color: var(--warn); }
	.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); animation: pulse 1.2s ease-in-out infinite; }
	@keyframes pulse { 50% { opacity: 0.25; } }
</style>