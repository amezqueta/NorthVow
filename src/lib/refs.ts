import type { Variable } from './types.ts';

/** Keys cited as {{key}}. */
export const refsIn = (text: string) => [...text.matchAll(/\{\{([^}\n]+)\}\}/g)].map((m) => m[1]);

/** Replaces {{key}} with its value; unknown keys are left as they are. */
export function resolveRefs(text: string, variables: Variable[]): string {
	const values = new Map(variables.map((v) => [v.key, v.type === 'env' ? v.key : v.value]));
	return text.replace(/\{\{([^}]+)\}\}/g, (ref, key) => {
		if (values.get(key) == null) return ref;
		const value = values.get(key);
		return typeof value === 'string' ? value : JSON.stringify(value);
	});
}