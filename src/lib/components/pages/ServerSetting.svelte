<script lang="ts">
	import './pages.css';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { onMount } from 'svelte';
	import { api } from '#lib/api.ts';
	import { chat } from '#lib/components/chat/chat.svelte.ts';
	import type { ServerInfo } from '#lib/settings.ts';
	import { errorMessage } from './util.ts';

	/** onsaved: what else depends on where the AI is. */
	let { onsaved }: { onsaved: () => void } = $props();
	const id = $props.id();

	let info = $state.raw<ServerInfo | null>(null);
	let url = $state('');
	let model = $state('');
	let key = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);
	let result = $state.raw<{ ok: boolean; text: string } | null>(null);

	const origin = (address: string) => {
		try {
			return new URL(address).origin;
		} catch {
			return address;
		}
	};
	/** The key stays only while the address is of the same server. */
	const keeps = $derived(!!info?.hasKey && origin(url.trim()) === origin(info.url));
	const changed = $derived(!!info && (url.trim() !== info.url || model.trim() !== info.model || !!key.trim()));

	function show(next: ServerInfo) {
		info = next;
		({ url, model } = next);
		key = '';
	}

	async function load() {
		error = null;
		try {
			show(await api.server());
		} catch (e) {
			error = `The server could not be read: ${errorMessage(e)}`;
		}
	}
	onMount(load);

	async function save(server: { url: string; model?: string; key?: string }) {
		busy = true;
		error = result = null;
		try {
			show(await api.saveServer(server));
			onsaved();
			// It is saved even if the server is off: it may be started later.
			const status = await api.chatStatus();
			chat.url = status.url;
			chat.model = status.model;
			if (status.ok) chat.error = null;
			result = status.ok ? { ok: true, text: `Saved. It answers with ${status.model}.` } : { ok: false, text: `Saved, but it does not answer: ${status.error}` };
		} catch (e) {
			error = `It was not saved: ${errorMessage(e)}`;
		}
		busy = false;
	}
	function onsubmit(e: SubmitEvent) {
		e.preventDefault();
		void save({ url, model, ...(key.trim() ? { key } : {}) });
	}
</script>

<p class="help" id={`${id}-help`}>Address, model and key. The key is stored only on this computer, outside Git, and never shown again.</p>
{#if info}
	<form class="pg-form" {onsubmit}>
		<label class="pg-field"><span>Address</span><input class="input" type="url" bind:value={url} required autocomplete="off" spellcheck="false" placeholder="http://127.0.0.1:8080/v1" /></label>
		<label class="pg-field"><span>Model</span><input class="input" bind:value={model} required={keeps || !!key.trim()} autocomplete="off" spellcheck="false" placeholder="The first one the server offers" /></label>
		<label class="pg-field"><span>Key</span><input class="input" type="password" bind:value={key} autocomplete="off" aria-describedby={`${id}-help`} placeholder={keeps ? 'There is one saved. Write another to replace it' : 'Only if the service asks for one'} /></label>
		<p class="small">It works with any OpenAI-compatible server, on this computer or online. With a service that charges, each call costs money, also the reviews the AI does on its own.</p>
		<div class="pg-actions">
			<button class="btn primary" disabled={busy || !changed}>{busy ? 'Checking…' : 'Save'}</button>
			{#if keeps && info.chosen}<button type="button" class="btn" disabled={busy} onclick={() => save({ url: info!.url, model: info!.model, key: '' })}>Remove the key</button>{/if}
			<button type="button" class="btn" disabled={busy || !info.chosen} title={info.chosen ? undefined : 'It is the one in use'} onclick={() => save({ url: '' })}>Default server</button>
		</div>
	</form>
{:else if !error}<Skeleton shape="form" count={3} />{/if}
<p class={{ result, ok: result?.ok }} role="status">{result?.text ?? ''}</p>
{#if error}
	<p class="error-text" role="alert">{error}</p>
	{#if !info}<button class="btn" onclick={load}>Retry</button>{/if}
{/if}

<style>
	p { margin: 0; }
	.help { margin-bottom: 14px; color: var(--text-dim); }
	form { gap: 10px; }
	.small { font-size: 14px; color: var(--text-dim); }
	.result { margin: 8px 0 0; font-size: 14px; color: var(--warn); overflow-wrap: anywhere; }
	.result.ok { color: var(--ok); }
</style>
