<script lang="ts">
	import { untrack } from 'svelte';
	import { api } from '#lib/api.ts';
	import { BRIEF_PATH } from '#lib/brief.ts';
	import { ENTRY_DOCS } from '#lib/entries.ts';
	import { pointTo } from '#lib/doc.ts';
	import { citeValue, linkName, looseValues, mentionsOf, type Mention, type Text } from '#lib/mentions.ts';
	import { project } from '#lib/state/project.svelte.ts';

	/** act: runs a change, shows its error and reads the project again. */
	let { path, title, act }: { path: string; title: string; act: (fn: () => Promise<unknown>) => Promise<void> } = $props();

	let texts = $state.raw<Text[]>([]);
	let busy = $state(false);

	let request = 0;
	$effect(() => {
		void project.revision;
		untrack(async () => {
			const id = ++request;
			// If it fails, the document itself already says so.
			const loaded = await api.texts().catch(() => []);
			if (id === request) texts = loaded;
		});
	});

	/** AGENTS.md copies their text: a link relative to them would lead nowhere there. */
	const COPIED = [BRIEF_PATH, ENTRY_DOCS.rules.path];

	const loose = $derived(texts.filter((t) => t.path === path).flatMap((t) => looseValues(t, project.variables)));
	// The project is named everywhere: only what links to it says something.
	const mentions = $derived.by(() => {
		const all = mentionsOf(path, title, texts);
		return path === BRIEF_PATH ? { ...all, named: [] } : all;
	});

	/** Part of the freshly read file, so as not to overwrite what changed meanwhile. */
	async function change(file: string, edit: (text: string) => string) {
		if (busy) return;
		busy = true;
		await act(async () => {
			const text = (await api.file(file)).raw.replace(/\r\n?/g, '\n');
			const next = edit(text);
			if (next !== text) await api.saveFile(file, next);
		});
		busy = false;
	}

	function cite(key: string) {
		const variable = project.variables.find((v) => v.key === key);
		if (variable) void change(path, (text) => citeValue(text, variable));
	}

	const show = (line: string) => project.show(line.replace(/^\s*(?:[-*+>]|#+|\d+\.)\s+/, ''));
</script>

{#snippet source(m: Mention)}
	<a href={pointTo(m.path, m.line)} data-beside><b>{project.titleOf(m.path)}</b><small>{show(m.line)}</small></a>
{/snippet}

{#if loose.length}
	<h2>Written by hand</h2>
	<ul>
		{#each loose as l (l.key)}
			<li>
				<p><b>{l.written}</b><small>It is already the variable <code>{l.key}</code></small></p>
				<button class="btn" disabled={busy} onclick={() => cite(l.key)}>Use the variable</button>
			</li>
		{/each}
	</ul>
{/if}

{#if mentions.linked.length}
	<h2>Linked from</h2>
	<ul>{#each mentions.linked as m (m.path)}<li>{@render source(m)}</li>{/each}</ul>
{/if}

{#if mentions.named.length}
	<h2>Named without a link</h2>
	<ul>
		{#each mentions.named as m (m.path)}
			<li>
				{@render source(m)}
				{#if !COPIED.includes(m.path)}<button class="btn" disabled={busy} aria-label={`Link it in ${project.titleOf(m.path)}`} onclick={() => change(m.path, (text) => linkName(m.path, text, path, title))}>Link it</button>{/if}
			</li>
		{/each}
	</ul>
{/if}

<style>
	h2 { margin: 26px 0 10px; font-size: 17px; }
	ul { margin: 0; padding: 0; list-style: none; }
	li { display: flex; align-items: center; gap: 10px; }
	a, p { flex: 1; min-width: 0; margin: 0; padding: 8px; color: var(--text); text-decoration: none; border-radius: var(--radius-sm); }
	a:hover { background: var(--bg-hover); }
	b { font-weight: 600; }
	small { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; font-size: 13px; color: var(--text-dim); }
	code { font-family: var(--mono); }
</style>
