import type { Proposal } from '#lib/types.ts';

const KINDS = {
	conflict: { label: 'Conflict', color: 'var(--danger)' },
	change: { label: 'This would also need changing', color: 'var(--warn)' },
	friction: { label: 'Point of friction', color: 'var(--accent-text)' },
	rule: { label: 'New rule', color: 'var(--accent-text)' }
};
export const labelOf = (p: Proposal) => (p.session && p.kind === 'change' ? { label: 'Proposed change', color: 'var(--accent-text)' } : p.replaces ? { ...KINDS.rule, label: 'Change to a rule' } : KINDS[p.kind]);