<script lang="ts">
	import './pages.css';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { ArrowDown, ArrowUp, Plus, Trash2 } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { api } from '#lib/api.ts';
	import { ENTRY_DOCS, type Entry, type EntryKind } from '#lib/entries.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import Suggest from './Suggest.svelte';
	import { guardUnsaved } from './unsaved.ts';
	import { errorMessage } from './util.ts';

	let { kind, titleLabel, titleHint, addLabel, empty }: {
		kind: EntryKind;
		titleLabel: string;
		titleHint: string;
		addLabel: string;
		empty: string;
	} = $props();

	type Row = Entry & { id: number };

	const fields = $derived(ENTRY_DOCS[kind].fields);
	let rows = $state<Row[]>([]);
	/** What was read from disk over what is being edited. */
	let base = $state.raw<Entry[] | null>(null);
	let latest: Entry[] = [];
	let nextId = 0;
	let diskChanged = $state(false);
	let error = $state<string | null>(null);
	let saveError = $state<string | null>(null);
	let saving = $state(false);
	let saved = $state(false);
	let list = $state<HTMLElement>();

	const plain = (list: Entry[]) => list.map(({ title, fields, notes }) => ({ title, fields, notes }));
	const same = (a: Entry[] | null, b: Entry[] | null) => JSON.stringify(a && plain(a)) === JSON.stringify(b && plain(b));
	const dirty = $derived(base !== null && !same(rows, base));

	guardUnsaved(() => dirty);

	let request = 0;
	$effect(() => {
		void project.revision;
		untrack(load);
	});

	function reset(entries: Entry[]) {
		base = latest = entries;
		rows = entries.map((e) => ({ ...e, fields: { ...e.fields }, id: nextId++ }));
		diskChanged = false;
		saveError = null;
	}

	async function load() {
		const id = ++request;
		try {
			const entries = await api.entries(kind);
			if (id !== request || saving) return;
			error = null;
			latest = entries;
			if (!dirty) {
				if (!same(entries, base)) reset(entries);
			} else diskChanged = !same(entries, base);
		} catch (e) {
			if (id === request) error = errorMessage(e);
		}
	}

	function add() {
		rows.push({ id: nextId++, title: '', fields: Object.fromEntries(fields.map((f) => [f.key, ''])), notes: '' });
		saved = false;
		requestAnimationFrame(() => list?.querySelector<HTMLInputElement>('li:last-child input')?.focus());
	}

	function move(i: number, by: number) {
		const [row] = rows.splice(i, 1);
		rows.splice(i + by, 0, row);
	}

	function discard() {
		if (confirm('Discard the unsaved changes?')) reset(latest);
	}

	async function save() {
		if (saving || !dirty) return;
		saved = false;
		saving = true;
		saveError = null;
		try {
			reset(await api.saveEntries(kind, plain(rows)));
			request++;
			saved = true;
		} catch (e) {
			saveError = errorMessage(e);
			return;
		} finally {
			saving = false;
		}
		await project.refresh();
	}
</script>

{#if error}
	<div class="pg-notice danger" role="alert">
		<p>Could not read {ENTRY_DOCS[kind].path}: {error}</p>
		<button class="btn" onclick={load}>Retry</button>
	</div>
{/if}
{#if diskChanged}
	<div class="pg-notice warn" role="alert">
		<p>The file changed on disk while you were editing it. If you save, your version will replace those changes.</p>
		<button class="btn" onclick={discard}>Load the disk version</button>
	</div>
{/if}

{#if base}
	{#if rows.length}
		<ul class="pg-list" bind:this={list}>
			{#each rows as row, i (row.id)}
				{const name = $derived(row.title.trim() || `Card ${i + 1}`)}
				<li class="panel" data-point={row.title}>
					<fieldset disabled={saving}>
						<legend class="sr">{name}</legend>
						<label class="pg-field wide">
							<span>{titleLabel}</span>
							<input class="input" bind:value={row.title} placeholder={titleHint} autocomplete="off" />
						</label>
						{#each fields as field (field.key)}
							<label class="pg-field">
								<span>{field.label}</span>
								<input class="input" bind:value={row.fields[field.key]} placeholder={field.hint} autocomplete="off" />
							</label>
						{/each}
						{#if row.notes}
							<Suggest>
								<label class="pg-field wide">
									<span>Notes</span>
									<textarea class="input" rows="3" bind:value={row.notes}></textarea>
								</label>
							</Suggest>
						{/if}
						<div class="foot wide">
							<button type="button" class="btn icon ghost" disabled={i === 0} aria-label={`Move ${name} up`} title="Move up" onclick={() => move(i, -1)}><ArrowUp size={16} /></button>
							<button type="button" class="btn icon ghost" disabled={i === rows.length - 1} aria-label={`Move ${name} down`} title="Move down" onclick={() => move(i, 1)}><ArrowDown size={16} /></button>
							<button type="button" class="btn ghost remove" aria-label={`Remove ${name}`} onclick={() => { rows.splice(i, 1); saved = false; }}>
								<Trash2 size={16} /> Remove
							</button>
						</div>
					</fieldset>
				</li>
			{/each}
		</ul>
	{:else}
		<div class="panel pg-empty"><p>{empty}</p></div>
	{/if}

	<div class="bar">
		{#if saveError}<p class="error-text" role="alert">{saveError}</p>{/if}
		<div class="pg-actions">
			<button class="btn" disabled={saving} onclick={add}><Plus size={16} /> {addLabel}</button>
			<span class="muted status" role="status">{saving ? 'Saving…' : dirty ? 'Unsaved changes' : saved ? 'Saved' : ''}</span>
			{#if dirty}<button class="btn" disabled={saving} onclick={discard}>Discard</button>{/if}
			<button class="btn primary" disabled={!dirty || saving} onclick={save}>Save changes</button>
		</div>
	</div>
{:else if !error}
	<Skeleton shape="cards" count={3} />
{/if}

<style>
	fieldset {
		display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 10px 12px;
		min-width: 0; margin: 0; padding: 14px 16px 8px; border: 0;
	}
	.wide { grid-column: 1 / -1; }
	.foot { display: flex; align-items: center; gap: 4px; }
	.remove { margin-left: auto; }
	.bar { position: sticky; bottom: -48px; margin-top: 12px; padding: 12px 0; background: var(--bg); border-top: 1px solid var(--border); }
	.bar p { margin: 0 0 8px; }
	.status { margin-left: auto; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>