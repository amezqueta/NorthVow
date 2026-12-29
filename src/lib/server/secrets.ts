import type { Variable } from '#lib/types.ts';

const PATTERNS = [
	/-----BEGIN [A-Z ]*PRIVATE KEY-----/,
	/\b(?:sk|pk|rk)[-_](?:live|test|proj|ant)[-_][\w-]{12,}/,
	/\bsk-[\w-]{24,}/,
	/\bgh[pousr]_\w{30,}/,
	/\bgithub_pat_\w{20,}/,
	/\bAKIA[0-9A-Z]{16}\b/,
	/\bAIza[\w-]{35}/,
	/\bxox[abprs]-[\w-]{10,}/,
	// Username and password inside a URL.
	/:\/\/[^\s:@/`]+:[^\s@/`]{3,}@/
];
const SECRET_KEY = /passw|secret|token$|api[-_.]?key|private[-_.]?key|credential/i;

/** Warns about what has the shape of a secret. Does not guarantee finding them all. */
export function hasSecret(source: string | Variable): boolean {
	if (typeof source === 'string') return PATTERNS.some((p) => p.test(source));
	if (source.type === 'env' || source.value === null) return false;
	const text = typeof source.value === 'string' ? source.value : JSON.stringify(source.value);
	return PATTERNS.some((p) => p.test(text)) || (source.type === 'string' && text.trim() !== '' && SECRET_KEY.test(source.key));
}