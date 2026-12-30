import type { Variable } from './types.ts';

/** What is read where a variable is cited. null: it does not exist or has no value yet. */
export function shownValue(v: Variable | undefined): string | null {
	if (v?.type === 'env') return v.key;
	if (v?.value == null) return null;
	return typeof v.value === 'string' ? v.value : JSON.stringify(v.value);
}

/** Keys cited as {{key}}. */
export const refsIn = (text: string) => [...text.matchAll(/\{\{([^}\n]+)\}\}/g)].map((m) => m[1]);

/** Replaces {{key}} with its value; unknown keys are left as they are. */
export function resolveRefs(text: string, variables: Variable[]): string {
	const byKey = new Map(variables.map((v) => [v.key, v]));
	return text.replace(/\{\{([^}]+)\}\}/g, (ref, key) => shownValue(byKey.get(key)) ?? ref);
}