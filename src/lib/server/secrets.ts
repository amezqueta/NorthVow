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

const NAME = String.raw`(?:passw(?:or)?d|passphrase|secret|token|api[-_.]?key|access[-_.]?key|private[-_.]?key|credentials?)[\w.-]*`;
/** A name of something secret followed by its value. Without quotes only where values are written without them. */
const QUOTED = new RegExp(String.raw`${NAME}["'\`]?\]?\s*(?::[^=,;{}()]*?=|[:=]>?|,)\s*["'\`][^"'\`\s]{6,}["'\`]`, 'i');
const BARE = new RegExp(String.raw`${NAME}["']?\s*[:=>]\s*[^\s"'<$%{(]{6,}`, 'i');
const TOKEN = /\beyJ[\w-]{10,}\.[\w-]{10,}/;

export const hasPrivateKey = (text: string) => /-----BEGIN [A-Z ]*PRIVATE KEY/.test(text);

/** Hides the whole line, so the numbers of the others stay the same. Better one line too many than a key too many. */
export const hideSecrets = (text: string, bare: boolean) => text.split('\n').map((l) =>
	PATTERNS.some((p) => p.test(l)) || TOKEN.test(l) || QUOTED.test(l) || (bare && BARE.test(l)) ? '[hidden: it looks like a secret]' : l).join('\n');

/** Warns about what has the shape of a secret. Does not guarantee finding them all. */
export function hasSecret(source: string | Variable): boolean {
	if (typeof source === 'string') return PATTERNS.some((p) => p.test(source));
	if (source.type === 'env' || source.value === null) return false;
	const text = typeof source.value === 'string' ? source.value : JSON.stringify(source.value);
	return PATTERNS.some((p) => p.test(text)) || (source.type === 'string' && text.trim() !== '' && SECRET_KEY.test(source.key));
}