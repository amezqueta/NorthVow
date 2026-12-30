/** From here on, what a change removes has to be seen without opening it. */
export const MANY_LINES = 8;

/** Lines a text loses with a change, without the ones it gets in their place. */
export function linesLost(before: string, after: string): number {
	const lines = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean);
	const [old, next] = [lines(before), lines(after)];
	return Math.max(0, old.filter((l) => !next.includes(l)).length - next.filter((l) => !old.includes(l)).length);
}
