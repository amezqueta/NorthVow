<script lang="ts">
	import './pages.css';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { onMount } from 'svelte';
	import { api } from '#lib/api.ts';
	import type { ReadsInfo, ReadScope } from '#lib/code.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import { errorMessage } from './util.ts';

	const id = $props.id();
	const CHOICES: { scope: ReadScope; name: string; help: string }[] = [
		{ scope: 'book', name: 'Only the project book', help: 'The documents of _projectbook. How every project starts.' },
		{ scope: 'folders', name: 'Also these folders', help: 'The ones you choose, from the first two levels. Recommended to compare the documents with the code.' },
		{ scope: 'project', name: 'The whole project', help: 'Every folder.' }
	];

	let info = $state.raw<ReadsInfo | null>(null);
	let scope = $state<ReadScope>('book');
	let folders = $state.raw<string[]>([]);
	let saving = $state(false);
	let saved = $state(false);
	let error = $state<string | null>(null);
	let dialog: HTMLDialogElement;

	const inside = (path: string, list: string[]) => list.some((f) => path.startsWith(`${f}/`));
	/** A folder chosen before may be gone: it still shows, to be able to remove it. */
	const options = $derived([
		...(info?.options ?? []),
		...(info?.folders ?? []).filter((f) => !info?.options.some((o) => o.path === f)).map((path) => ({ path, files: 0 }))
	]);
	const changed = $derived(!!info && (scope !== info.scope || (scope === 'folders' && [...folders].sort().join('\n') !== [...info.folders].sort().join('\n'))));
	/** Reading less needs no confirmation. */
	const wider = $derived(!!info && scope !== 'book' && (info.paused || (scope === 'project' ? info.scope !== 'project'
		: info.scope === 'book' || (info.scope === 'folders' && folders.some((f) => !info!.folders.includes(f) && !inside(f, info!.folders))))));

	function show(next: ReadsInfo) {
		info = next;
		scope = next.scope;
		folders = next.folders;
	}

	async function load() {
		error = null;
		try {
			show(await api.reads());
		} catch (e) {
			error = `What the AI can read could not be loaded: ${errorMessage(e)}`;
		}
	}
	onMount(load);

	function toggle(path: string, on: boolean) {
		saved = false;
		// The folder already includes what is inside it.
		folders = on ? [...folders.filter((f) => !f.startsWith(`${path}/`)), path] : folders.filter((f) => f !== path);
	}

	async function save() {
		dialog.close();
		saving = true;
		saved = false;
		error = null;
		try {
			show(await api.saveReads({ scope, folders }, info!.server.local ? null : info!.server.host));
			saved = true;
			void review.load();
		} catch (e) {
			error = `It was not saved: ${errorMessage(e)}`;
		}
		saving = false;
	}
</script>

<p class="lead">It only reads the code, never changes it.</p>
{#if info}
	{#if info.paused}
		<div class="pg-notice warn" role="status">
			<p>The AI now runs at {info.server.host}, not where you agreed to send your code. Until you agree again, it only reads the project book.</p>
			<button class="btn" disabled={saving || changed} onclick={() => dialog.showModal()}>Review and agree</button>
		</div>
	{/if}
	<fieldset disabled={saving}>
		<legend class="sr">What the AI can read</legend>
		{#each CHOICES as c (c.scope)}
			<label class={['choice', { on: scope === c.scope }]}>
				<input type="radio" name={`${id}-scope`} value={c.scope} bind:group={scope} onchange={() => (saved = false)} />
				<span><b>{c.name}</b><small>{c.help}</small></span>
			</label>
			{#if c.scope === 'folders' && scope === 'folders'}
				<ul aria-label="Folders">
					{#each options as o (o.path)}
						<li style:padding-left={`${o.path.split('/').length * 22}px`}>
							<label>
								<input type="checkbox" checked={inside(o.path, folders) || folders.includes(o.path)} disabled={inside(o.path, folders)} onchange={(e) => toggle(o.path, e.currentTarget.checked)} />
								<span>{o.path.split('/').at(-1)} <small class="count">{o.files === 1 ? '1 file' : `${o.files} files`}</small></span>
							</label>
						</li>
					{:else}<li class="muted">There are no folders with code to read.</li>{/each}
				</ul>
			{/if}
		{/each}
	</fieldset>
	<p class="help">It never reads <code>.env</code>, files of keys, dependencies or what is generated, and it hides the lines that look like a password or a key.</p>
	<div class="pg-actions save">
		<button class="btn primary" disabled={saving || !changed || (scope === 'folders' && !folders.length)} onclick={() => (wider ? dialog.showModal() : save())}>{saving ? 'Saving…' : 'Save'}</button>
		<span class="saved" role="status">{saved ? (info.scope === 'book' ? 'Saved. It only reads the project book.' : `Saved. It can read ${info.files === 1 ? '1 file' : `${info.files} files`} of your code.`) : ''}</span>
	</div>
{:else if !error}<Skeleton shape="rows" count={3} />{/if}
{#if error}
	<p class="error-text" role="alert">{error}</p>
	{#if !info}<button class="btn" onclick={load}>Retry</button>{/if}
{/if}

<dialog bind:this={dialog} class="panel pg-dialog" aria-labelledby={`${id}-title`}>
	{#if info}
		<div class="pg-form">
			<h2 id={`${id}-title`}>Let the AI read your code?</h2>
			{#if info.server.local}<p><b>Privacy:</b> the AI runs on this computer ({info.server.host}), so your code does not leave it.</p>
			{:else}<div class="pg-notice warn"><p><b>Privacy:</b> your code will be sent to <b>{info.server.host}</b>, which is outside this computer.</p></div>{/if}
			<p><b>Time and cost:</b> reviews of the whole project take longer{info.server.local ? '' : ' and, if the service charges, cost more'}.</p>
			<p><b>Quality:</b> a small model makes more mistakes with code, so expect more wrong notes.</p>
			<div class="pg-actions end">
				<button class="btn" onclick={() => dialog.close()}>Cancel</button>
				<button class="btn primary" onclick={save}>{info.server.local ? 'Let it read' : `Send it to ${info.server.host}`}</button>
			</div>
		</div>
	{/if}
</dialog>

<style>
	.lead { margin: 0 0 14px; color: var(--text-dim); }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	.choice { padding: 10px; border: 1px solid var(--border); border-radius: var(--radius-sm); }
	.choice.on { background: var(--accent-soft); border-color: var(--accent); }
	fieldset { display: grid; gap: 8px; min-width: 0; margin: 0; padding: 0; border: 0; }
	label { display: flex; align-items: flex-start; gap: 10px; cursor: pointer; }
	input { flex: none; margin: 4px 0 0; accent-color: var(--accent); }
	b { font-weight: 600; }
	label small { display: block; font-size: 14px; color: var(--text-dim); }
	label small.count { display: inline; font-size: 13px; }
	ul { display: grid; gap: 6px; max-width: 520px; max-height: 320px; margin: 0; padding: 0; overflow-y: auto; list-style: none; }
	.help { max-width: 60ch; margin: 14px 0; font-size: 14px; color: var(--text-dim); }
	.saved { font-size: 14px; color: var(--ok); }
	.pg-dialog p { overflow-wrap: anywhere; }
	.pg-dialog .pg-notice { margin: 0; }
</style>
