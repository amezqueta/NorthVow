/** A sketch in progress: the bar shows it and it can be stopped from there. */
class Sketching {
	since = $state<number | null>(null);
	private controller: AbortController | null = null;

	start(): AbortSignal {
		this.controller = new AbortController();
		this.since = Date.now();
		return this.controller.signal;
	}

	stop() {
		this.controller?.abort();
	}

	end() {
		this.since = null;
	}
}

export const sketching = new Sketching();
