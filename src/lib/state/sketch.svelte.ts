/** A sketch in progress: the bar shows it and it can be stopped from there. */
class Sketching {
	since = $state<number | null>(null);
	/** What it is doing, for the bar. */
	doing = $state('');
	private controller: AbortController | null = null;

	start(doing = 'Drawing the sketch'): AbortSignal {
		this.doing = doing;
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
