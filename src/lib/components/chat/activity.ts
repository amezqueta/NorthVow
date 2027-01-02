/** Phrase for each tool; used by the interface and by the summary the model receives. */
const LABELS: Record<string, { doing: string; did: string; failed: string; arg?: string }> = {
	list_project: { doing: 'Looking at the project structure', did: 'Looked at the project structure', failed: 'Could not look at the project structure' },
	read_file: { doing: 'Reading', did: 'Read', failed: 'Could not read', arg: 'path' },
	write_file: { doing: 'Preparing', did: 'Proposed', failed: 'Could not propose', arg: 'path' },
	edit_file: { doing: 'Preparing a change to', did: 'Proposed changing', failed: 'Could not propose a change to', arg: 'path' },
	rename_file: { doing: 'Preparing a new name for', did: 'Proposed renaming', failed: 'Could not propose renaming', arg: 'from' },
	draw_design: { doing: 'Drawing the design', did: 'Drew the design', failed: 'Could not draw the design', arg: 'path' },
	create_folder: { doing: 'Preparing the folder', did: 'Proposed the folder', failed: 'Could not propose the folder', arg: 'name' },
	change_variable: { doing: 'Preparing a change to', did: 'Proposed changing', failed: 'Could not propose a change to', arg: 'key' },
	propose_rule: { doing: 'Proposing a rule', did: 'Proposed a rule', failed: 'Could not propose a rule' },
	withdraw_finding: { doing: 'Withdrawing the finding', did: 'Withdrew the finding', failed: 'Could not withdraw the finding', arg: 'finding' },
	search: { doing: 'Searching', did: 'Searched', failed: 'Could not search', arg: 'query' },
	list_code: { doing: 'Looking at the code files', did: 'Looked at the code files', failed: 'Could not look at the code files' },
	read_code: { doing: 'Reading the code of', did: 'Read the code of', failed: 'Could not read the code of', arg: 'path' },
	search_code: { doing: 'Searching the code for', did: 'Searched the code for', failed: 'Could not search the code for', arg: 'query' },
	validate: { doing: 'Validating the project', did: 'Validated the project', failed: 'Could not validate the project' }
};

export function describeTool(name: string, args: Record<string, unknown>, state: 'doing' | 'did' | 'failed'): string {
	const label = LABELS[name];
	if (!label) return `Unknown tool: ${name}`;
	const value = label.arg ? args[label.arg] : undefined;
	if (typeof value !== 'string' || !value) return label[state];
	const parent = name === 'create_folder' && typeof args.parent === 'string' && args.parent ? args.parent + '/' : '';
	return `${label[state]} ${name.startsWith('search') ? `"${value}"` : parent + value}`;
}