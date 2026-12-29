import type { Variable } from '#lib/types.ts';

/** Value as it is written in the table. */
export function valueText(v: Pick<Variable, 'type' | 'value'>): string {
	return v.value === null ? '' : typeof v.value === 'string' ? v.value : JSON.stringify(v.value);
}

export const isEmpty = (v: Variable) => v.type !== 'env' && valueText(v).trim() === '';

/** Infers the type from what was written. Text that looked like a number is still text: it may be a code. */
export function parseValue(text: string, current?: Pick<Variable, 'type' | 'value'>): Pick<Variable, 'type' | 'value'> {
	const clean = text.trim();
	if (!clean) return { type: 'null', value: null };
	const codeLike = current?.type === 'string' && typeof current.value === 'string' && /^-?[\d.]+$/.test(current.value);
	if (codeLike) return { type: 'string', value: clean };
	// "1,5" is also a decimal: many languages write it that way.
	if (/^-?\d+([.,]\d+)?$/.test(clean) && !/^-?0\d/.test(clean)) return { type: 'number', value: Number(clean.replace(',', '.')) };
	if (/^(true|yes)$/i.test(clean) && current?.type === 'boolean') return { type: 'boolean', value: true };
	if (/^(false|no)$/i.test(clean) && current?.type === 'boolean') return { type: 'boolean', value: false };
	if (/^(true|false)$/.test(clean)) return { type: 'boolean', value: clean === 'true' };
	if (/^[[{]/.test(clean)) {
		try {
			const value = JSON.parse(clean);
			return { type: Array.isArray(value) ? 'array' : 'object', value };
		} catch {
			// Not JSON: it is saved as text.
		}
	}
	return { type: 'string', value: clean };
}