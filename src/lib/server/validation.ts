import type { IssueCheck, ValidationResult } from '#lib/types.ts';
import { exclusive } from './files.ts';
import { checkProject } from './handoff.ts';

const CHECKS: IssueCheck[] = [
	'Project defined', 'Conflicts resolved', 'Questions resolved', 'Variables', 'Secrets', 'Commands',
	'Rules', 'Metadata', 'Links', 'Format', 'Size'
];

/** Waits for ongoing writes to finish so as not to validate a half-done state. */
export function runValidation(): Promise<ValidationResult> {
	return exclusive(async () => {
		const issues = await checkProject();
		const checks = CHECKS.map((name) => {
			const found = issues.filter((i) => i.check === name);
			return { name, ok: !found.length, detail: found.map((i) => (i.blocking ? i.text : `Warning: ${i.text}`)).join('\n') };
		});
		return { ok: !issues.some((i) => i.blocking), checks };
	});
}