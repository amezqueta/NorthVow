/** A design being drawn: the bar shows it and it can be stopped from there. */
class Designing {
	since = $state<number | null>(null);
	/** What it is doing, for the bar. */
	doing = $state('');
	private controller: AbortController | null = null;

	start(doing: string): AbortSignal {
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

export const designing = new Designing();
