import { onDestroy } from 'svelte';
import { getHere, panes } from '#lib/state/panes.svelte.ts';

/** Warns before changing or closing the pane with unsaved changes. Call it when initializing the component. */
export function guardUnsaved(isDirty: () => boolean) {
	onDestroy(panes.guard(getHere().id, isDirty));
}
