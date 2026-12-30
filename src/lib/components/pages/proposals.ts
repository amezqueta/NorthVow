import { ENTRY_DOCS } from '#lib/entries.ts';
import type { Edit, Proposal } from '#lib/types.ts';

const KINDS = {
	conflict: { label: 'Conflict', color: 'var(--danger)' },
	code: { label: 'The code does not match', color: 'var(--danger)' },
	change: { label: 'This would also need changing', color: 'var(--warn)' },
	friction: { label: 'Point of friction', color: 'var(--accent-text)' },
	rule: { label: 'New rule', color: 'var(--accent-text)' }
};
export const labelOf = (p: Proposal) => (p.session && p.kind === 'change' ? { label: 'Proposed change', color: 'var(--accent-text)' } : p.replaces ? { ...KINDS.rule, label: 'Change to a rule' } : KINDS[p.kind]);

/** The change of a proposal: the initial one or another the person asked for. */
export interface Version {
	/** Id of the answer that brought it. Without it, it is the initial one. */
	answer?: string;
	/** What the person asked to get it. */
	asked?: string;
	edits: Edit[];
	/** It no longer fits what the documents say. */
	stale: boolean;
}

const { path: RULES, fields } = ENTRY_DOCS.rules;
/** A rule as a change in its document, to see it like any other. */
const ruleEdit = (title: string, values: Record<string, string>, replaces?: string): Edit => ({
	path: RULES,
	before: replaces ? `## ${replaces}` : '',
	after: [`## ${title}`, ...fields.filter((f) => values[f.key]).map((f) => `- ${f.label}: ${values[f.key]}`)].join('\n')
});

/** Every change that can be accepted, in the order they came. */
export function versionsOf(p: Proposal): Version[] {
	const lost = p.stale === 'change';
	const first = p.rule ? [ruleEdit(p.title, p.rule, p.replaces)] : p.edits;
	return [
		...(first.length ? [{ edits: first, stale: lost }] : []),
		...(p.talk ?? []).flatMap((t): Version[] => {
			if (t.rule) return [{ answer: t.id, asked: t.question, edits: [ruleEdit(t.rule.title, t.rule.fields, p.replaces)], stale: lost }];
			return t.edits.length ? [{ answer: t.id, asked: t.question, edits: t.edits, stale: !!t.stale }] : [];
		})
	];
}

/** The documents a change writes in. */
export const targets = (v: Version) => [...new Set(v.edits.map((e) => e.path))];

/** The product does not do it yet: accepting it only changes what the documents say. If the AI did not say, a point of friction usually asks for something new. */
export const hasToBeBuilt = (p: Proposal) => p.builds ?? p.kind === 'friction';
