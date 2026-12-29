import { getContext, setContext } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import type { Camera } from './layout.ts';

/** How the person left the map. Each pane has its own; the last one changed is saved in this browser. */
export class MapView {
	/** Folded folders. At the start there are none: the whole project is visible. */
	closed = new SvelteSet<string>();
	/** null until it is placed for the first time. */
	camera = $state.raw<Camera | null>(null);
	/** Shown whole: if the pane size changes, it is fitted again. */
	fitted = true;
	/** Only the cards in this state. */
	only = $state<'written' | 'empty' | 'conflict' | null>(null);
	/** Folder list visible. */
	list = $state(false);
	/** The sheet takes the whole map, to read or write calmly. */
	wide = $state(false);
	private key = '';

	open(project: string) {
		const key = `projectbook:map:${project}`;
		if (this.key === key) return;
		this.key = key;
		this.closed.clear();
		this.camera = null;
		this.fitted = true;
		try {
			const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
			for (const id of saved?.closed ?? []) this.closed.add(id);
			if ([saved?.camera?.x, saved?.camera?.y, saved?.camera?.z].every(Number.isFinite) && saved.camera.z > 0) {
				this.camera = saved.camera;
				this.fitted = saved.fitted === true;
			}
			this.list = saved?.list === true;
		} catch {
			// No access or broken data: start from scratch.
		}
	}

	save() {
		try {
			localStorage.setItem(this.key, JSON.stringify({ camera: this.camera, fitted: this.fitted, closed: [...this.closed], list: this.list }));
		} catch {
			// It is only a convenience.
		}
	}

	toggle(id: string) {
		if (!this.closed.delete(id)) this.closed.add(id);
	}
}

export const setMapView = () => setContext('map', new MapView());
export const getMapView = () => getContext<MapView>('map');