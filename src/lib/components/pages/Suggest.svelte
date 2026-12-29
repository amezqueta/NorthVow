<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import { optionsFor, replaced, typingAt, type Option, type Typing } from '#lib/complete.ts';
	import { project } from '#lib/state/project.svelte.ts';

	/** Wraps the text boxes where documents are written. from: the document. null offers only variables, where a link would not work. */
	let { from = null, children }: { from?: string | null; children: Snippet } = $props();

	const id = $props.id();
	let box: HTMLTextAreaElement | null = null;
	let list = $state<HTMLElement>();
	let typing = $state.raw<Typing | null>(null);
	let chosen = $state(0);
	let place = $state({ x: 0, y: 0 });
	/** Closed with Escape: it does not come back until something else is started. */
	let dismissed = -1;

	const options = $derived(typing ? optionsFor(typing, from, project.info?.docs ?? [], project.variables) : []);

	$effect(() => {
		if (!list) return;
		if (options.length) list.showPopover();
		else list.hidePopover();
	});

	async function look(e: Event) {
		if (!(e.target instanceof HTMLTextAreaElement)) return;
		box = e.target;
		const next = box.selectionStart === box.selectionEnd ? typingAt(box.value, box.selectionStart) : null;
		if (next?.start !== dismissed) dismissed = -1;
		typing = next && next.start !== dismissed ? next : null;
		chosen = 0;
		await tick();
		if (options.length) put();
		describe();
	}

	/** Below the brackets or, if it does not fit, above them. */
	function put() {
		if (!box || !typing || !list) return;
		const at = caretAt(box, typing.start);
		const { width, height } = list.getBoundingClientRect();
		const y = at.y + at.line + 4;
		place = {
			x: Math.max(8, Math.min(at.x, innerWidth - width - 8)),
			y: y + height > innerHeight - 8 ? Math.max(8, at.y - height - 4) : y
		};
	}

	/** Where a character of the text box is on screen: a copy of the box with the same text is measured. */
	function caretAt(area: HTMLTextAreaElement, index: number): { x: number; y: number; line: number } {
		const style = getComputedStyle(area);
		const copy = document.createElement('div');
		for (const p of ['font', 'letterSpacing', 'tabSize', 'padding', 'textIndent'] as const) copy.style[p] = style[p];
		Object.assign(copy.style, { position: 'fixed', top: '0', left: '0', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', boxSizing: 'border-box', width: `${area.clientWidth}px` });
		const mark = document.createElement('span');
		mark.textContent = area.value.slice(index, index + 2);
		copy.append(area.value.slice(0, index), mark);
		document.body.append(copy);
		const [m, c, a] = [mark.getBoundingClientRect(), copy.getBoundingClientRect(), area.getBoundingClientRect()];
		copy.remove();
		return { x: a.left + area.clientLeft + m.left - c.left - area.scrollLeft, y: a.top + area.clientTop + m.top - c.top - area.scrollTop, line: m.height };
	}

	/** The focus never leaves the text box: this way a screen reader says which one is chosen. */
	function describe() {
		if (!box) return;
		if (options.length) {
			box.setAttribute('aria-controls', id);
			box.setAttribute('aria-activedescendant', `${id}-${chosen}`);
		} else {
			box.removeAttribute('aria-controls');
			box.removeAttribute('aria-activedescendant');
		}
	}

	function close() {
		typing = null;
		void tick().then(describe);
	}

	function pick(option: Option) {
		if (!box || !typing) return;
		const { start, end } = replaced(box.value, box.selectionStart, typing);
		box.focus({ preventScroll: true });
		box.setSelectionRange(start, end);
		// The only way to write that Ctrl+Z undoes.
		if (!document.execCommand('insertText', false, option.insert)) {
			box.setRangeText(option.insert, start, end, 'end');
			box.dispatchEvent(new InputEvent('input', { bubbles: true }));
		}
		close();
	}

	function onkeydown(e: KeyboardEvent) {
		if (!options.length || !typing || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			chosen = (chosen + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
			describe();
		} else if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) pick(options[chosen]);
		else if (e.key === 'Escape') {
			dismissed = typing.start;
			close();
		} else return;
		e.preventDefault();
	}

	const onkeyup = (e: KeyboardEvent) => {
		if (/^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key)) void look(e);
	};
</script>

<svelte:window onresize={put} />

<div class="around" role="presentation" oninput={look} onclick={look} {onkeydown} {onkeyup} onfocusout={close} onscrollcapture={put}>
	{@render children()}
</div>

<ul bind:this={list} {id} popover="manual" role="listbox" aria-label={typing?.kind === 'variable' ? 'Variables' : 'Documents'} style:left={`${place.x}px`} style:top={`${place.y}px`}>
	{#each options as option, i (option.id)}
		<!-- svelte-ignore a11y_click_events_have_key_events (the keys are handled in the text box) -->
		<li id={`${id}-${i}`} role="option" aria-selected={i === chosen} onpointerdown={(e) => e.preventDefault()} onmousedown={(e) => e.preventDefault()} onclick={() => pick(option)}>
			<b class={{ mono: typing?.kind === 'variable' }}>{option.label}</b><small>{option.hint}</small>
		</li>
	{/each}
</ul>

<style>
	.around { display: contents; }
	ul {
		position: fixed; inset: auto; width: min(380px, calc(100vw - 16px)); margin: 0; padding: 4px; list-style: none; color: var(--text);
		background: var(--bg-raised); border: 1px solid var(--border-strong); border-radius: var(--radius-sm); box-shadow: 0 10px 30px rgb(0 0 0 / 0.5);
	}
	li { padding: 6px 10px; border-radius: 5px; cursor: pointer; }
	li:hover { background: var(--bg-hover); }
	li[aria-selected='true'] { background: var(--accent-soft); }
	b, small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	b { font-size: 14px; font-weight: 600; }
	small { font-size: 13px; color: var(--text-dim); }
	.mono { font-family: var(--mono); font-size: 13px; }
</style>
