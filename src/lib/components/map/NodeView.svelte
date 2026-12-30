<script lang="ts">
	import '#lib/components/pages/pages.css';
	import { onDestroy, tick, untrack } from 'svelte';
	import { ChevronRight, FileText, FolderPen, Image, Maximize2, Minimize2, PenTool, Pencil, Plus, Save, Sparkles, Trash2, X } from '@lucide/svelte';
	import { api } from '#lib/api.ts';
	import { critique } from '#lib/components/chat/chat.svelte.ts';
	import DesignThumb from '#lib/components/design/DesignThumb.svelte';
	import FolderDialog from '#lib/components/pages/FolderDialog.svelte';
	import ProposalNotice from '#lib/components/pages/ProposalNotice.svelte';
	import SketchDialog from '#lib/components/pages/SketchDialog.svelte';
	import Suggest from '#lib/components/pages/Suggest.svelte';
	import { guardUnsaved } from '#lib/components/pages/unsaved.ts';
	import { errorMessage } from '#lib/components/pages/util.ts';
	import { valueText } from '#lib/components/pages/variables.ts';
	import { freeDesign, isDesign } from '#lib/design.ts';
	import { comparable, editable, getSection, INDEX, mapPage, pageOf, splitFront, VIEWS, withEditable, withMeta, withoutSections } from '#lib/doc.ts';
	import { renderMarkdown } from '#lib/markdown.ts';
	import { getHere } from '#lib/state/panes.svelte.ts';
	import { project } from '#lib/state/project.svelte.ts';
	import { review } from '#lib/state/review.svelte.ts';
	import type { FileContent } from '#lib/types.ts';
	import NodeMentions from './NodeMentions.svelte';
	import { colorFor, iconFor } from './looks.ts';
	import { above, VARIABLES, type MapNode } from './tree.ts';
	import { getMapView } from './view.svelte.ts';

	let { node }: { node: MapNode } = $props();
	const here = getHere();
	const mapView = getMapView();

	const folder = $derived(node.folder);
	const main = $derived(node.doc?.path ?? null);
	const crumbs = $derived(above(project.nodes, node.id).reverse().flatMap((id) => project.nodes.find((n) => n.id === id) ?? []));
	const branch = $derived(project.tree?.children.findIndex((c) => node.id === c.id || node.id.startsWith(`${c.id}/`)) ?? 0);
	const proposals = $derived(main ? review.about(main) : []);
	/** Has its own form: edited on its page. */
	const form = $derived(node.id === '' ? '/project' : node.id === 'rules.md' ? '/rules' : node.id === VARIABLES ? '/variables' : null);

	let file = $state.raw<FileContent | null>(null);
	let error = $state<string | null>(null);
	let actionError = $state<string | null>(null);
	let uploading = $state(false);
	let folderDialog = $state<FolderDialog>();
	let sketchDialog = $state<SketchDialog>();
	let picker = $state<HTMLInputElement>();
	let body = $state<HTMLElement>();

	// --- Reading ---

	let request = 0;
	$effect(() => {
		void project.revision;
		const target = main;
		untrack(() => load(target));
	});

	async function load(target: string | null) {
		const id = ++request;
		if (file?.path !== target) file = null;
		if (!target) return;
		try {
			const loaded = await api.file(target);
			if (id !== request) return;
			file = loaded;
			error = null;
		} catch (e) {
			if (id === request) error = errorMessage(e);
		}
	}

	const text = $derived(file ? splitFront(file.resolved.replace(/\r\n?/g, '\n')).body : '');
	const content = $derived(withoutSections(text, folder ? [VIEWS, INDEX] : []).replace(/^\s*#\s.*(\n|$)/, '').trim());
	/** The text written beside the images and designs: they are shown apart. */
	const viewNotes = $derived(folder ? getSection(text, VIEWS).replace(/^\s*(?:!\[[^\]]*\]\([^)]*\)|\[[^\]]*\]\([^)]*\.html?\))\s*$/gim, '').trim() : '');
	const images = $derived.by(() => {
		if (!folder || !file) return [];
		const shown = getSection(text, VIEWS);
		// An image already shown inside the text is not repeated here.
		return folder.files.filter((f) => f.type === 'image' && (shown.includes(`](${encodeURI(f.name)})`) || !content.includes(f.name)));
	});
	const designs = $derived(folder?.path ? folder.files.filter((f) => isDesign(f.path)) : []);
	const others = $derived(folder?.files.filter((f) => !designs.includes(f) && f.type !== 'image' && f.type !== 'markdown' && f.type !== 'variables') ?? []);

	// --- Editing ---

	let editing = $state(false);
	let saving = $state(false);
	let description = $state('');
	let draft = $state('');
	/** The disk text the draft starts from. */
	let base = '';
	let start = $state({ description: '', body: '' });
	let textarea = $state<HTMLTextAreaElement>();
	const dirty = $derived(editing && (draft !== start.body || description !== start.description));
	guardUnsaved(() => dirty);

	async function edit() {
		if (!file) return;
		base = file.raw;
		start = editable(file.raw);
		({ description, body: draft } = start);
		actionError = null;
		editing = true;
		await tick();
		textarea?.focus({ preventScroll: true });
		textarea?.setSelectionRange(0, 0);
	}

	function cancel() {
		if (dirty && !confirm('There are unsaved changes. Discard them?')) return;
		editing = false;
		actionError = null;
	}

	async function save() {
		if (!main || saving) return;
		if (!dirty) return void (editing = false);
		saving = true;
		await act(async () => {
			const now = await api.file(main);
			if (comparable(now.raw) !== comparable(base) && !confirm('This document changed on disk while you were editing it. Save your version over it?')) return;
			file = await api.saveFile(main, withEditable(now.raw, { description, body: draft }));
			editing = false;
		});
		saving = false;
	}

	// --- Actions ---

	async function act(fn: () => Promise<unknown>) {
		actionError = null;
		try {
			await fn();
			await project.refresh();
		} catch (e) {
			actionError = errorMessage(e);
			body?.scrollTo({ top: 0 });
		}
	}

	const setCover = (cover: string) => act(async () => {
		// Part of the freshly read file, so as not to overwrite what changed meanwhile.
		const now = await api.file(main!);
		await api.saveFile(main!, withMeta(now.raw.replace(/\r\n?/g, '\n'), { cover }));
	});

	async function upload(files: FileList | File[] | null) {
		if (!files?.length || !folder) return;
		uploading = true;
		await act(async () => {
			for (const f of files) await api.addImage(folder.path, f.name, f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '), f);
		});
		uploading = false;
		if (picker) picker.value = '';
	}

	function onpaste(e: ClipboardEvent) {
		if (!here.active) return;
		const pasted = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
		const typing = (e.target as HTMLElement).closest?.('input, textarea, dialog');
		if (pasted.length && folder && node.id && !typing) void upload(pasted);
	}

	async function remove(path: string, title: string) {
		if (!confirm(`Remove "${title}"${folder && path === folder.path ? ' and everything it contains' : ''}?\n\nA copy is saved in ${project.info?.root.name}/.cache/trash.`)) return;
		const parent = node.parent;
		const whole = path === node.id;
		editing = editing && !whole;
		await act(async () => {
			await api.removePath(path);
			if (whole) await here.goto(mapPage(parent ?? ''));
		});
	}

	function onkeydown(e: KeyboardEvent) {
		if (!here.active || document.querySelector('dialog[open]')) return;
		if (editing && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
			e.preventDefault();
			void save();
		} else if (e.key === 'Escape' && !e.defaultPrevented) {
			if (editing) cancel();
			else void here.goto('/');
		}
	}

	onDestroy(() => request++);
</script>

<svelte:window {onpaste} {onkeydown} />

<aside class="panel" aria-label={node.title}>
	<header>
		<nav aria-label="Location">
			{#each crumbs as c (c.id)}<a href={c.href}>{c.title}</a><ChevronRight size={13} aria-hidden="true" />{/each}
			<span>{node.title}</span>
		</nav>
		<button class="btn icon ghost" aria-label={mapView.wide ? 'Shrink' : 'Expand'} title={mapView.wide ? 'Shrink' : 'Expand'} onclick={() => (mapView.wide = !mapView.wide)}>
			{#if mapView.wide}<Minimize2 size={16} />{:else}<Maximize2 size={16} />{/if}
		</button>
		<a class="btn icon ghost" href="/" aria-label="Close" title="Close (Esc)"><X size={18} /></a>
	</header>

	<div class="body" bind:this={body}>
		{#if editing}
			<form class="editor" onsubmit={(e) => { e.preventDefault(); void save(); }}>
				{#if actionError}<div class="pg-notice danger" role="alert"><p>{actionError}</p></div>{/if}
				<label class="pg-field">
					<span>In one sentence. This is what is seen on the map</span>
					<input class="input" bind:value={description} autocomplete="off" />
				</label>
				<Suggest from={main}>
					<label class="pg-field grow">
						<span>Text, in Markdown. <code>[[</code> links a document and <code>{'{{'}</code> cites a variable</span>
						<textarea class="input" bind:this={textarea} bind:value={draft}></textarea>
					</label>
				</Suggest>
			</form>
		{:else}
			<div class="inner">
				<h1>{node.title}</h1>
				{#if node.description}<p class="lead" data-text>{node.description}</p>{/if}
				{#if error}<div class="pg-notice danger" role="alert"><p>Could not read the document: {error}</p><button class="btn" onclick={() => load(main)}>Retry</button></div>{/if}
				{#if actionError}<div class="pg-notice danger" role="alert"><p>{actionError}</p></div>{/if}
				{#each proposals as p (p.id)}<div class="proposal"><ProposalNotice proposal={p} /></div>{/each}

				{#if folder && !main}
					<div class="pg-notice warn">
						<p>This folder does not have its document yet.</p>
						<button class="btn" onclick={() => act(() => api.saveFile(`${folder.path}/${folder.name}.md`, `# ${folder.title}\n`))}>Create it</button>
					</div>
				{/if}

				{#if designs.length}
					<ul class="views">
						{#each designs as design (design.path)}
							<li>
								<a class="design" href={pageOf(design.path)} data-beside title="Open the design beside"><DesignThumb path={design.path} version={project.revision} /></a>
								<div class="caption">
									<a href={pageOf(design.path)} data-beside>Open the design</a><span>{designs.length > 1 ? design.name : ''}</span>
									<button class="btn icon ghost" aria-label={`Remove the design ${design.name}`} title="Remove" onclick={() => remove(design.path, design.name)}><Trash2 size={15} /></button>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
				{#if images.length}
					<ul class="views">
						{#each images as image (image.path)}
							<li>
								<a href={pageOf(image.path)} data-beside title="See it side by side"><img src={`${api.rawUrl(image.path)}&v=${image.mtime}`} alt={image.description || image.name} loading="lazy" /></a>
								<div class="caption">
									<span>{image.description || image.name}</span>
									{#if folder?.image === image.path}<small>Shown on the map</small>
									{:else}<button class="link" onclick={() => setCover(image.name)}>Use on the map</button>{/if}
									<button class="btn icon ghost" aria-label={`Remove the image ${image.name}`} title="Remove" onclick={() => remove(image.path, image.description || image.name)}><Trash2 size={15} /></button>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
				{#if viewNotes && main}<div class="prose" data-text={main}>{@html renderMarkdown(viewNotes, main)}</div>{/if}

				{#if content && main}<div class="prose text" data-text={main}>{@html renderMarkdown(content, main)}</div>
				{:else if file && node.id && !images.length && !designs.length}
					<div class="empty"><p>Nothing is written here yet.</p><button class="btn" onclick={edit}><Pencil size={16} /> Write</button></div>
				{/if}

				{#if node.id === VARIABLES}
					<dl>
						{#each project.variables as v (v.id)}
							<div><dt>{v.key}</dt><dd>{valueText(v) || (v.type === 'env' ? 'environment variable' : 'no value')}{v.unit ? ` ${v.unit}` : ''}{#if v.description}<small>{v.description}</small>{/if}</dd></div>
						{/each}
					</dl>
				{/if}

				{#if node.children.length || others.length}
					<h2>Inside</h2>
					<ul class="inside">
						{#each node.children as c, i (c.id)}
							{const Icon = $derived(iconFor(c.title))}
							<li><a href={c.href}>
								<span class="thumb" style:--c={colorFor(node.id ? branch : i)}>{#if c.image}<img src={api.rawUrl(c.image)} alt="" loading="lazy" />{:else}<Icon size={18} />{/if}</span>
								<span><b>{c.title}</b>{#if c.description}<small>{c.description}</small>{/if}</span>
							</a></li>
						{/each}
						{#each others as f (f.path)}<li><a href={pageOf(f.path)}><span class="thumb"><FileText size={18} /></span><span><b>{f.name}</b></span></a></li>{/each}
					</ul>
				{/if}

				{#if main}<NodeMentions path={main} title={node.title} {act} />{/if}

				{#if folder}
					<div class="more">
						<button class="btn ghost" onclick={() => folderDialog?.create(node.id)}><Plus size={16} /> Folder inside</button>
						{#if node.id && main}
							<input type="file" accept="image/*" multiple hidden bind:this={picker} onchange={() => upload(picker?.files ?? null)} />
							<button class="btn ghost" title="You can also paste it with Ctrl+V" disabled={uploading} onclick={() => picker?.click()}><Image size={16} /> {uploading ? 'Uploading…' : 'Add image'}</button>
							<a class="btn ghost" href={pageOf(freeDesign(folder.path, folder.files.map((f) => f.name)))} data-beside><PenTool size={16} /> {designs.length ? 'Another design' : 'Design it'}</a>
							<button class="btn ghost" onclick={() => sketchDialog?.open()}><Sparkles size={16} /> Draw a sketch</button>
							<button class="btn ghost" onclick={() => folderDialog?.edit(folder)}><FolderPen size={16} /> Rename or move</button>
						{/if}
						{#if node.id}<button class="btn ghost danger" onclick={() => remove(folder.path, folder.title)}><Trash2 size={16} /> Remove</button>{/if}
					</div>
				{:else if main && main !== 'rules.md'}
					<div class="more"><button class="btn ghost danger" onclick={() => remove(main, node.title)}><Trash2 size={16} /> Remove</button></div>
				{/if}
			</div>
		{/if}
	</div>

	<footer>
		{#if editing}
			<button class="btn primary" disabled={saving} title="Ctrl+S" onclick={save}><Save size={16} /> {saving ? 'Saving…' : 'Save'}</button>
			<button class="btn" disabled={saving} onclick={cancel}>Cancel</button>
		{:else}
			{#if form}<a class="btn primary" href={form}><Pencil size={16} /> Edit</a>
			{:else}<button class="btn primary" disabled={!file} onclick={edit}><Pencil size={16} /> Edit</button>{/if}
			<button class="btn" onclick={() => critique(node.title, main ?? (node.id || null))}><Sparkles size={16} /> Critique</button>
		{/if}
	</footer>
</aside>

<FolderDialog bind:this={folderDialog} ondone={(p) => here.goto(mapPage(p))} />
<SketchDialog bind:this={sketchDialog} doc={main ?? ''} folder={folder?.path ?? ''} title={node.title} />

<style>
	aside { display: flex; flex-direction: column; width: 100%; height: 100%; overflow: hidden; border-color: var(--border-strong); box-shadow: 0 12px 40px rgb(0 0 0 / 0.45); }
	header { display: flex; align-items: center; gap: 2px; padding: 6px 8px 6px 18px; border-bottom: 1px solid var(--border); }
	nav { flex: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 2px 5px; min-width: 0; font-size: 13px; color: var(--text-dim); }
	nav a { color: var(--text-dim); }
	nav a:hover { color: var(--text); }
	.body { flex: 1; min-height: 0; overflow-y: auto; }
	.inner { max-width: 820px; margin: 0 auto; padding: 18px 20px 22px; overflow-wrap: anywhere; }
	h1 { margin: 0; font-size: 25px; }
	.lead { margin: 4px 0 0; color: var(--text-dim); }
	h2 { margin: 26px 0 10px; font-size: 17px; }
	.inner > :global(.pg-notice), .proposal { margin: 14px 0 0; }
	.views { display: grid; gap: 14px; margin: 16px 0 0; padding: 0; list-style: none; }
	.views img { display: block; width: 100%; max-height: 440px; object-fit: contain; background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius); }
	.design { display: block; overflow: hidden; border: 1px solid var(--border); border-radius: var(--radius); }
	.caption { display: flex; align-items: center; gap: 10px; min-height: 34px; font-size: 13px; color: var(--text-dim); }
	.caption > span { flex: 1; min-width: 0; }
	.link { padding: 0; border: 0; background: none; color: var(--accent-text); text-decoration: underline; cursor: pointer; }
	.text, .inner > .prose { margin-top: 16px; }
	.prose :global(h2) { margin: 24px 0 8px; font-size: 17px; }
	.prose :global(ul), .prose :global(ol) { padding-left: 22px; }
	.prose :global(li + li) { margin-top: 5px; }
	.empty { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-top: 18px; padding: 14px 16px; border: 1px dashed var(--border-strong); border-radius: var(--radius); }
	.empty p { margin: 0; color: var(--text-dim); }
	dl { margin: 16px 0 0; }
	dl div { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 14px; padding: 8px 0; border-top: 1px solid var(--border); }
	dt { font: 13px/22px var(--mono); }
	dd { margin: 0; }
	small { display: block; font-size: 13px; color: var(--text-dim); }
	.inside { margin: 0; padding: 0; list-style: none; }
	.inside a { display: flex; align-items: center; gap: 12px; padding: 8px; color: var(--text); text-decoration: none; border-radius: var(--radius-sm); }
	.inside a:hover { background: var(--bg-hover); }
	.inside b { font-weight: 600; }
	.thumb { flex: none; display: grid; place-items: center; width: 52px; height: 38px; overflow: hidden; color: var(--c, var(--text-dim)); background: var(--bg-raised); border-radius: 6px; }
	.thumb img { width: 100%; height: 100%; object-fit: cover; }
	.more { display: flex; flex-wrap: wrap; gap: 2px 4px; margin: 26px -10px 0; padding: 10px 0 0; border-top: 1px solid var(--border); }
	.more .btn { padding: 6px 10px; font-size: 14px; color: var(--text-dim); }
	.more .danger { color: var(--danger); }
	footer { display: flex; gap: 8px; padding: 10px 20px; border-top: 1px solid var(--border); }
	.editor { display: flex; flex-direction: column; gap: 14px; height: 100%; max-width: 940px; margin: 0 auto; padding: 16px 20px; }
	.grow { flex: 1; grid-template-rows: auto minmax(0, 1fr); min-height: 260px; }
	textarea { resize: none; font: 14px/1.6 var(--mono); tab-size: 4; }
</style>