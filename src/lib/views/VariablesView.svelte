<script lang="ts">
	import '#lib/components/pages/pages.css';
	import { tick, untrack } from 'svelte';
	import { ChevronDown, Plus, Search, Trash2, TriangleAlert, X } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import { chat } from '#lib/components/chat/chat.svelte.ts';
	import More from '#lib/components/More.svelte';
	import Places from '#lib/components/pages/Places.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { isEmpty, parseValue, valueText } from '#lib/components/pages/variables.ts';
	import type { Place } from '#lib/mentions.ts';
	import { getHere } from '#lib/state/panes.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import type { Variable } from '#lib/types.ts';

	type Field = 'key' | 'value' | 'unit' | 'description';
	const FILTERS = [
		{ id: 'all', label: 'All' }, { id: 'empty', label: 'No value' }, { id: 'conflict', label: 'In conflict' }, { id: 'unused', label: 'Unused' }
	] as const;

	let screen: HTMLElement;
	let list = $state.raw<Variable[] | null>(null);
	let loadError = $state<string | null>(null);
	let error = $state<string | null>(null);
	let query = $state('');
	let filter = $state<(typeof FILTERS)[number]['id']>('all');
	let editing = $state<{ id: string; field: Field } | null>(null);
	let draft = $state('');
	let saving = false;
	/** Row with its uses expanded. */
	let open = $state<string | null>(null);
	let adding = $state(false);
	let fresh = $state({ key: '', value: '', unit: '', description: '', env: false });

	let request = 0;
	$effect(() => {
		void project.revision;
		const id = ++request;
		api.variables().then((v) => { if (id === request) { list = v; loadError = null; } }, (e) => { if (id === request) loadError = errorMessage(e); });
	});

	const here = getHere();
	/** How many rows are written: the rest come as the person scrolls. What a link points to is always there. */
	const STEP = 60;
	let limit = $state(STEP);
	$effect(() => {
		void [query, filter];
		limit = STEP;
	});

	const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

	const rows = $derived((list ?? []).map((v) => {
		const uses = (project.info?.docs ?? []).filter((d) => d.variables.includes(v.key));
		// The folder comes from the key ("lighthouse.battery") or, failing that, from where it is used.
		const first = fold(v.key.split('.')[0]);
		const home = project.nodes.find((n) => n.depth > 0 && fold(n.id.split('/').at(-1)!) === first) ?? project.nodes.find((n) => n.doc && uses.some((u) => u.path === n.doc!.path));
		const top = home && project.nodes.find((n) => n.depth === 1 && (home.id === n.id || home.id.startsWith(`${n.id}/`)));
		const bad = review.conflicts.some((p) => [p.title, p.why, ...p.quotes.map((q) => q.text), ...p.edits.map((e) => e.before ?? '')].some((t) => t.includes(v.key)));
		return { v, uses, folder: top?.title ?? 'General', bad };
	}).sort((a, b) => a.folder.localeCompare(b.folder, 'en') || a.v.key.localeCompare(b.v.key, 'en')));

	const is = {
		all: () => true,
		empty: (r: (typeof rows)[number]) => isEmpty(r.v),
		conflict: (r: (typeof rows)[number]) => r.bad,
		unused: (r: (typeof rows)[number]) => !r.uses.length && r.v.type !== 'env'
	};
	const shown = $derived(rows.filter((r) => is[filter](r) && fold(query).split(/\s+/).every((t) => fold(`${r.v.key} ${r.v.description} ${r.folder} ${valueText(r.v)}`).includes(t))));

	const pointed = $derived(here.url.searchParams.get('quote'));
	const visible = $derived(shown.slice(0, Math.max(limit, shown.findIndex((r) => r.v.key === pointed) + 1)));

	async function run(fn: () => Promise<Variable[]>): Promise<boolean> {
		error = null;
		try {
			list = await fn();
			request++;
			await project.refresh();
			return true;
		} catch (e) {
			error = errorMessage(e);
			return false;
		}
	}

	// --- Where it is: looked for only when its row is opened, or when the person asks ---

	let places = $state.raw<{ value: Place[]; key: Place[] } | null>(null);
	let placesError = $state<string | null>(null);
	/** The places chosen, to write the key and to write the value. */
	let toKey = $state.raw<Place[]>([]);
	let toValue = $state.raw<Place[]>([]);
	let proposing = $state(false);
	const free = (list: Place[]) => list.filter((p) => !p.prompt);
	const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
	/** Only a text or a number is written in the middle of a sentence. */
	const word = (v: Pick<Variable, 'type' | 'value'>) => (v.type === 'string' || v.type === 'number' ? valueText(v).trim() : '');

	let looking = 0;
	async function look(v: Variable) {
		const id = ++looking;
		places = null;
		placesError = null;
		try {
			const found = await api.variablePlaces(v.id);
			if (id !== looking) return;
			places = found;
			[toKey, toValue] = [free(found.value), free(found.key)];
		} catch (e) {
			if (id === looking) placesError = errorMessage(e);
		}
	}
	function toggle(v: Variable) {
		open = open === v.id ? null : v.id;
		if (open) void look(v);
	}
	// What is open follows what the documents say, and what the variable says.
	let seen = '';
	$effect(() => {
		const v = list?.find((x) => x.id === open);
		const now = `${project.revision} ${v?.key} ${v && valueText(v)}`;
		if (v && seen && seen !== now && !proposing) untrack(() => void look(v));
		seen = now;
	});

	async function replace(id: string, to: 'key' | 'value', chosen: Place[]) {
		proposing = true;
		placesError = null;
		try {
			const { thread } = await api.replacePlaces(id, to, chosen);
			await chat.bring(thread);
			return true;
		} catch (e) {
			placesError = errorMessage(e);
			return false;
		} finally {
			proposing = false;
		}
	}

	/** Where the value of the new one is already written. null: it has not been looked for. */
	let found = $state.raw<Place[] | null>(null);
	let foundFor = $state('');
	let picked = $state.raw<Place[]>([]);
	const wanted = $derived(fresh.env ? '' : word(parseValue(fresh.value)));
	const ready = $derived(found && foundFor === wanted ? picked : []);
	async function find() {
		placesError = null;
		const value = wanted;
		try {
			const { value: there } = await api.valuePlaces(value);
			if (value !== wanted) return;
			[found, foundFor, picked] = [there, value, free(there)];
		} catch (e) {
			placesError = errorMessage(e);
		}
	}

	const current = (v: Variable, field: Field) => (field === 'value' ? valueText(v) : field === 'unit' ? (v.unit ?? '') : v[field]);

	async function start(v: Variable, field: Field) {
		if (field === 'value' && v.type === 'env') return;
		editing = { id: v.id, field };
		draft = current(v, field);
		await tick();
		screen.querySelector<HTMLInputElement>('.cell-input')?.select();
	}

	async function commit(v: Variable) {
		if (!editing || saving) return;
		const { field } = editing;
		if (draft.trim() === current(v, field)) {
			editing = null;
			return;
		}
		saving = true;
		const ok = await run(() => api.editVariable(v.id, field === 'value' ? parseValue(draft, v) : { [field]: draft.trim() }));
		saving = false;
		// If it fails, what was typed stays in the cell.
		if (ok) editing = null;
	}

	function onkeydown(e: KeyboardEvent, v: Variable) {
		if (e.key === 'Enter') void commit(v);
		else if (e.key === 'Escape') editing = null;
	}

	async function add(e: SubmitEvent) {
		e.preventDefault();
		const { key, value, unit, description, env } = fresh;
		const ok = await run(() => api.addVariable({ key: key.trim(), unit: unit.trim(), description: description.trim(), ...(env ? { type: 'env', value: null } : parseValue(value)) }));
		if (ok) {
			const chosen = ready;
			found = null;
			const made = chosen.length && list?.find((v) => v.key === key.trim());
			// If it fails, its row is left open to try again.
			if (made && !(await replace(made.id, 'key', chosen))) open = made.id;
			fresh = { key: '', value: '', unit: '', description: '', env: false };
			await tick();
			screen.querySelector<HTMLInputElement>('.new input')?.focus();
		}
	}

	async function remove(v: Variable, uses: number) {
		const warning = uses ? ` Used in ${uses === 1 ? '1 place' : `${uses} places`}, which will lose their value.` : '';
		if (confirm(`Remove ${v.key}?${warning}`)) await run(() => api.removeVariable(v.id));
	}
</script>

{#snippet cell(v: Variable, field: Field, label: string)}
	{#if editing?.id === v.id && editing.field === field}
		<!-- svelte-ignore a11y_autofocus -->
		<input class="cell-input" autofocus aria-label={`${label} of ${v.key}`} bind:value={draft} onblur={() => commit(v)} onkeydown={(e) => onkeydown(e, v)} />
	{:else if field === 'value' && v.type === 'env'}
		<span class="muted env" title="Defined on each machine; here only the name goes">from the environment</span>
	{:else}
		<button aria-label={`Change ${label.toLowerCase()} of ${v.key}: ${current(v, field) || 'empty'}`} onclick={() => start(v, field)}>
			{#if field === 'value' && isEmpty(v)}<span class="missing">No value</span>{:else}{current(v, field)}{/if}
		</button>
	{/if}
{/snippet}

<div class="screen" bind:this={screen}>
	<div class="top">
		<div class="pg-head">
			<h1>Variables</h1>
			<button class="btn primary" onclick={() => (adding = !adding)}>{#if adding}<X size={17} /> Close{:else}<Plus size={17} /> New variable{/if}</button>
		</div>
		<div class="filters">
			<input class="input" type="search" aria-label="Search variable" placeholder="Search by key or use" bind:value={query} />
			<div class="pg-chips">
				{#each FILTERS as f (f.id)}
					<button class="pg-chip" aria-pressed={filter === f.id} onclick={() => (filter = f.id)}>{f.label}, {rows.filter(is[f.id]).length}</button>
				{/each}
			</div>
		</div>
		{#if adding}
			<form class="panel new" onsubmit={add}>
				<label class="pg-field"><span>Key</span><!-- svelte-ignore a11y_autofocus --><input class="input mono" bind:value={fresh.key} required autofocus autocomplete="off" spellcheck="false" placeholder="lighthouse.battery" /></label>
				<label class="pg-field"><span>Value</span><input class="input" bind:value={fresh.value} disabled={fresh.env} autocomplete="off" placeholder={fresh.env ? 'Defined on each machine' : '60'} /></label>
				<label class="pg-field"><span>Unit</span><input class="input" bind:value={fresh.unit} disabled={fresh.env} autocomplete="off" placeholder="seconds" /></label>
				<label class="pg-field"><span>What it is for</span><input class="input" bind:value={fresh.description} autocomplete="off" placeholder="How long the light lasts with a full battery" /></label>
				<button class="btn primary" disabled={proposing}>{ready.length ? `Add and replace ${count(ready.length, 'match', 'matches')}` : 'Add'}</button>
				<label class="check"><input type="checkbox" bind:checked={fresh.env} /> <span>It is a password or an environment variable: save only the name</span></label>
				<div class="seek">
					{#if found && foundFor === wanted}
						<p role="status">{#if found.length}"{wanted}" appears in {count(found.length, 'place', 'places')}, {free(found).length} replaceable. What you choose arrives as proposals in the chat.{:else}No document says "{wanted}".{/if}</p>
						<Places places={found} bind:chosen={picked} label="Replace" />
					{:else}<button type="button" class="btn" disabled={!wanted} title={wanted ? 'Look for its value in the documents, to cite the variable there' : 'Write its value first'} onclick={find}><Search size={15} /> Find {wanted ? `"${wanted}"` : 'its value'} in the documents</button>{/if}
				</div>
			</form>
			{#if placesError && !open}<p class="error-text" role="alert">{placesError}</p>{/if}
		{/if}
		{#if error}<div class="pg-notice danger" role="alert"><p>It could not be saved: {error}</p></div>{/if}
		{#if loadError}<div class="pg-notice danger" role="alert"><p>The variables could not be read: {loadError}</p><button class="btn" onclick={() => project.refresh()}>Retry</button></div>{/if}
	</div>

	{#if list}
		<div class="table">
			<table>
				<thead><tr><th class="c1">Folder</th><th class="c2">Key</th><th class="c3 num">Value</th><th class="c4">Unit</th><th>What it is for</th><th class="c6 num">Used in</th></tr></thead>
				<tbody>
					{#each visible as r, i (r.v.id)}
						<tr class={{ bad: r.bad }} data-point={r.v.key}>
							<td class="folder">{i === 0 || shown[i - 1].folder !== r.folder ? r.folder : ''}</td>
							<th scope="row" class="mono">{#if r.bad}<TriangleAlert size={14} aria-label="In conflict" />{/if}{@render cell(r.v, 'key', 'Key')}</th>
							<td class="num strong">{@render cell(r.v, 'value', 'Value')}</td>
							<td class="dim">{@render cell(r.v, 'unit', 'Unit')}</td>
							<td>{@render cell(r.v, 'description', 'What it is for')}</td>
							<td class="num dim">
								<button class="places" aria-expanded={open === r.v.id} onclick={() => toggle(r.v)}>{r.uses.length === 1 ? '1 place' : `${r.uses.length} places`} <ChevronDown size={13} aria-hidden="true" /></button>
							</td>
						</tr>
						{#if open === r.v.id}
							<tr class="uses"><td colspan="6">
								<div class="peek">
									{#if !places}{#if !placesError}<Skeleton shape="lines" count={3} />{/if}
									{:else}
										{const says = $derived(word(r.v))}
										<p class="peek-head"><span class="mono">{r.v.key}</span> {places.key.length ? `is cited in ${count(places.key.length, 'place', 'places')}` : 'is not cited in any document'}</p>
										{#if places.key.length}<Places places={places.key} bind:chosen={toValue} label={`Write "${says}" in`} fixed={!says} show={(t) => project.show(t)} />
										{:else}<p class="muted">To use it, write <code>{`{{${r.v.key}}}`}</code>.</p>{/if}
										{#if says}
											<p class="peek-head">"{says}" {places.value.length ? `appears in ${count(places.value.length, 'place', 'places')}, ${free(places.value).length} replaceable` : 'is not written by hand in any document'}</p>
											<Places places={places.value} bind:chosen={toKey} label="Replace in" />
										{/if}
									{/if}
									{#if placesError}<p class="error-text" role="alert">{placesError}</p>{/if}
									<div class="peek-actions">
										{#if toKey.length && places}<button class="btn primary" disabled={proposing} title="Each document gets a proposal that cites the variable" onclick={() => replace(r.v.id, 'key', toKey)}>Replace {count(toKey.length, 'match', 'matches')}</button>{/if}
										{#if toValue.length && places && word(r.v)}<button class="btn" disabled={proposing} title={`Each document gets a proposal that says "${word(r.v)}" instead of citing the variable`} onclick={() => replace(r.v.id, 'value', toValue)}>Put the word back</button>{/if}
										<button class="btn ghost" onclick={() => remove(r.v, r.uses.length)}><Trash2 size={15} /> Remove</button>
									</div>
								</div>
							</td></tr>
						{/if}
					{/each}
				</tbody>
			</table>
			{#if visible.length < shown.length}<More bind:limit step={STEP} />{/if}
			{#if !shown.length}<p class="muted none">{list.length ? 'No variable matches.' : 'Save here every piece of data that repeats, like a price or a duration, and cite it in the documents by its key.'}</p>{/if}
		</div>
		<p class="foot muted">{shown.length} of {list.length} shown. Click a cell to change it: on save, the AI reviews the places where it is used.</p>
	{:else if !loadError}<Skeleton shape="table" count={8} />{/if}
</div>

<style>
	.screen { display: flex; flex-direction: column; height: 100%; padding: 18px 24px 10px; }
	h1 { margin: 0; font-size: 26px; }
	.pg-head { align-items: center; }
	.filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 12px 0; }
	.filters .input { width: 300px; min-height: 36px; }
	.new { display: grid; grid-template-columns: 1.2fr 0.8fr 0.7fr 2fr auto; align-items: end; gap: 10px; margin-bottom: 12px; padding: 12px 14px; }
	.check { grid-column: 1 / -1; display: flex; align-items: baseline; gap: 8px; font-size: 14px; }
	.check input { accent-color: var(--accent); }
	.table { container-type: inline-size; flex: 0 1 auto; min-height: 0; overflow: auto; border: 1px solid var(--border); border-radius: 10px; background: var(--bg-panel); }
	table { width: 100%; min-width: 860px; table-layout: fixed; border-collapse: separate; border-spacing: 0; font-size: 14px; }
	thead th { position: sticky; top: 0; z-index: 1; height: 34px; padding: 0 12px; font-size: 13px; text-align: left; color: var(--text-dim); background: var(--bg-raised); }
	.c1 { width: 13%; } .c2 { width: 21%; } .c3 { width: 13%; } .c4 { width: 11%; } .c6 { width: 100px; }
	td, tbody th { height: 33px; padding: 0 4px; border-top: 1px solid var(--border); font-weight: 400; text-align: left; }
	tbody tr:first-child > * { border-top: 0; }
	.folder { padding: 0 12px; color: var(--accent-text); font-weight: 600; }
	.mono { font-family: var(--mono); font-size: 13px; }
	tbody th > :global(svg) { float: left; margin: 9px 0 0 6px; color: var(--danger); }
	.num, thead .num { text-align: right; }
	.strong button { font-weight: 600; }
	.dim button { color: var(--text-dim); }
	td button:not(.btn), th button {
		display: block; width: 100%; min-height: 30px; padding: 0 8px; border: 1px solid transparent; border-radius: 5px; background: none;
		overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: inherit; cursor: text; font-variant-numeric: tabular-nums;
	}
	td:last-child button:not(.btn) { cursor: pointer; }
	td button:not(.btn):hover, th button:hover { border-color: var(--border-strong); background: var(--bg-hover); }
	.cell-input { width: 100%; height: 30px; padding: 0 8px; border: 1px solid var(--accent); border-radius: 5px; background: var(--bg); text-align: inherit; }
	.env { padding: 0 8px; }
	.missing { color: var(--warn); font-weight: 600; }
	.bad > * { background: #2a1722; }
	td .places:not(.btn) { display: flex; align-items: center; justify-content: flex-end; gap: 6px; color: var(--accent-text); }
	.places > :global(svg) { flex: none; transition: transform 0.15s; }
	.places[aria-expanded='true'] > :global(svg) { transform: rotate(180deg); }
	.uses td { height: auto; padding: 2px 12px 10px; }
	/* In view even when the table scrolls sideways. */
	.peek { position: sticky; left: 12px; box-sizing: border-box; max-width: calc(100cqw - 24px); display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 10px 12px 12px; background: var(--bg-raised); border-left: 2px solid var(--accent); border-radius: 0 8px 8px 8px; }
	.peek p, .seek p { margin: 0; font-size: 13px; }
	.peek-head, .seek { color: var(--text-dim); }
	.peek-head .mono { color: var(--text); }
	.peek-actions { display: flex; flex-wrap: wrap; gap: 8px; }
	.peek-actions .ghost { margin-left: auto; }
	.seek { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; max-height: 40vh; overflow-y: auto; }
	.seek .btn { justify-self: start; }
	.none { margin: 0; padding: 24px; text-align: center; }
	.foot { margin: 8px 0 0; font-size: 13px; }
	@container panel (max-width: 760px) { .new { grid-template-columns: 1fr 1fr; } }
</style>