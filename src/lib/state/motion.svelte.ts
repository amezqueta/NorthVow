import { cubicInOut, cubicOut } from 'svelte/easing';
import { MediaQuery } from 'svelte/reactivity';
import type { TransitionConfig } from 'svelte/transition';
import { api } from '#lib/api.ts';
import type { Animations } from '#lib/settings.ts';

/** Whether what changes is animated. What the person moves by hand never is. */
class Motion {
	private reduced = new MediaQuery('prefers-reduced-motion: reduce');
	choice = $state<Animations>('system');
	on = $derived(this.choice === 'system' ? !this.reduced.current : this.choice === 'on');

	async load() {
		// Without it, the system decides.
		this.choice = (await api.settings().catch(() => null))?.animations ?? 'system';
	}
}

export const motion = new Motion();

const NONE: TransitionConfig = { duration: 0 };

/** Something settled gets small and closes its space, so it is seen where it goes. settled: it left because of a decision, and not because another thing is shown. */
export function shrink(node: HTMLElement, settled: () => boolean): TransitionConfig {
	if (!motion.on || !settled()) return NONE;
	const height = node.offsetHeight;
	const parent = node.parentElement && getComputedStyle(node.parentElement);
	const gap = (parent && /grid|flex/.test(parent.display) && parseFloat(parent.rowGap)) || 0;
	const { marginBottom } = getComputedStyle(node);
	const below = parseFloat(marginBottom) || 0;
	return {
		duration: 520,
		easing: cubicInOut,
		// First it gets small, and then what is under it goes up.
		css: (t) => {
			const [small, closed] = [Math.min(1, (1 - t) * 1.7), Math.max(0, Math.min(1, (0.6 - t) / 0.6))];
			return `transform-origin: left top; transform: scale(${1 - small * 0.3}); opacity: ${1 - small * 0.55 - closed * 0.45}; height: ${height * (1 - closed)}px; min-height: 0; margin-bottom: ${below - (gap + below) * closed}px; overflow: hidden; pointer-events: none;`;
		}
	};
}

/** Something that has just arrived. */
export const appear = (_: Element): TransitionConfig =>
	motion.on ? { duration: 260, easing: cubicOut, css: (t, u) => `opacity: ${t}; transform: translateY(${-8 * u}px);` } : NONE;
