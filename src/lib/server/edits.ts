import type { Edit } from '#lib/types.ts';
import { AppError } from './http.ts';

/** Applies a change to a text. The fragment must still be there and be unique: if not, nothing is touched. */
export function applyEdit(text: string | null, edit: Edit): string {
	const lf = (s: string) => s.replace(/\r\n?/g, '\n');
	if (edit.before === null) {
		if (text) throw new AppError(`${edit.path} already exists`, 409);
		return lf(edit.after);
	}
	const parts = (text ?? '').split(lf(edit.before));
	if (parts.length === 1) throw new AppError(`${edit.path} has changed since it was proposed and the change no longer fits`, 409);
	if (parts.length > 2) throw new AppError(`The fragment being changed appears ${parts.length - 1} times in ${edit.path}`, 409);
	return parts.join(lf(edit.after));
}
