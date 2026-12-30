import { ENTRY_DOCS } from '#lib/entries.ts';
import { SKEPTIC, TECHNICAL } from '#lib/reviewers.ts';
import type { Edit, Proposal } from '#lib/types.ts';

const KINDS = {
	conflict: { label: 'Conflict', color: 'var(--danger)' },
	code: { label: 'The code does not match', color: 'var(--danger)' },
	change: { label: 'This would also need changing', color: 'var(--warn)' },
	friction: { label: 'Point of friction', color: 'var(--accent-text)' },
	rule: { label: 'New rule', color: 'var(--accent-text)' }
};
export const labelOf = (p: Proposal) => (!p.by && p.kind === 'change' ? { label: 'Proposed change', color: 'var(--accent-text)' } : p.replaces ? { ...KINDS.rule, label: 'Change to a rule' } : KINDS[p.kind]);

/** The change of a proposal. */
export interface Version {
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

export function changeOf(p: Proposal): Version | null {
	const edits = p.rule ? [ruleEdit(p.title, p.rule, p.replaces)] : p.edits;
	return edits.length ? { edits, stale: p.stale === 'change' } : null;
}

/** Three questions that help decide a finding. The fourth is written by the person. */
const READY = {
	conflict: ['Which of the two do I keep?', 'What changes for whoever uses it?', 'Give me another way to solve it'],
	code: ['Which of the two should change?', 'What does the code do exactly?', 'What changes for whoever uses it?'],
	change: ['What happens if I do not change it?', 'What else does it affect?', 'Give me another way to do it'],
	friction: ['Is it really that annoying for whoever uses it?', 'What do I lose if I change it?', 'Give me another way to improve it'],
	rule: []
};
/** These two do not talk about what annoys whoever uses it. */
export const readyFor = (p: Proposal): string[] => (p.kind === 'friction' && [TECHNICAL.id, SKEPTIC.id].includes(p.by?.id ?? '') ? ['What happens if I leave it as it is?', ...READY.friction.slice(1)] : READY[p.kind]);

/** The documents a change writes in. */
export const targets = (v: Version) => [...new Set(v.edits.map((e) => e.path))];

/** The product does not do it yet: accepting it only changes what the documents say. If the AI did not say, a point of friction usually asks for something new. */
export const hasToBeBuilt = (p: Proposal) => p.builds ?? p.kind === 'friction';
