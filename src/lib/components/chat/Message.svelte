<script lang="ts">
	import { Check, Sparkles, TriangleAlert, Wrench } from '@lucide/svelte';
	import { renderAnswer } from '#lib/markdown.ts';
	import { withoutOptions } from '#lib/options.ts';
	import type { ChatMessage } from '#lib/types.ts';
	import { describeTool } from './activity.ts';

	let { message, doing = null, seconds = 0 }: { message: ChatMessage; doing?: string | null; seconds?: number } = $props();

	/** While it is being written it may carry the options, which are shown apart. */
	const content = $derived(message.role === 'user' ? message.content : withoutOptions(message.content));
	const html = $derived(renderAnswer(content));
	const time = $derived(message.at ? new Date(message.at).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' }) : '');
	const tools = $derived(message.tools ?? []);
	const label = (t: (typeof tools)[number]) => describeTool(t.name, t.args, t.ok ? 'did' : 'failed');
</script>

{#if message.role === 'user'}
	<article class="user" aria-label="Your message">
		<div class="bubble">{message.content}</div>
		<time datetime={message.at}>{time}</time>
	</article>
{:else}
	<article class="assistant" aria-label="AI answer">
		<span class="avatar" aria-hidden="true"><Sparkles size={15} /></span>
		<div class="body">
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
				<div class="bubble prose">{@html html}</div>
			{/if}
			{#if doing}
				<p class="doing"><span class="dot" aria-hidden="true"></span> {doing}… <span aria-hidden="true">{seconds} s</span></p>
				{#if seconds >= 20 && !message.content && !tools.length}
					<p class="hint">The model may take a minute or more to start if it is busy.</p>
				{/if}
			{/if}
			{#if message.error}<p class="problem">{message.error}</p>{/if}
			{#if time}<time datetime={message.at}>{time}</time>{/if}
		</div>
	</article>
{/if}

<style>
	article { display: flex; }
	.user { flex-direction: column; align-items: flex-end; }
	.user .bubble { max-width: 86%; background: var(--accent-soft); border-color: var(--accent-strong); white-space: pre-wrap; }
	.assistant { gap: 10px; }
	.avatar {
		flex: none; display: grid; place-items: center; width: 28px; height: 28px;
		border-radius: 50%; background: var(--accent-soft); color: var(--accent-text);
	}
	.body { min-width: 0; flex: 1; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
	.bubble {
		max-width: 100%; padding: 9px 12px; font-size: 14px; overflow-wrap: anywhere;
		background: var(--bg-raised); border: 1px solid var(--border); border-radius: var(--radius);
	}
	.prose :global(:is(h1, h2, h3, h4)) { margin: 14px 0 6px; font-size: 15px; }
	.prose :global(:is(p, ul, ol, pre)) { margin: 8px 0; }
	.prose :global(:is(ul, ol)) { padding-left: 20px; }
	.prose > :global(:first-child) { margin-top: 0; }
	.prose > :global(:last-child) { margin-bottom: 0; }
	time { font-size: 12px; color: var(--text-faint); margin-top: 3px; }
	.body time { margin-top: 0; align-self: flex-end; }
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