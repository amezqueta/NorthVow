import type { SearchHit } from '#lib/types.ts';
import { byRelevance, readQuery, searchProject } from './files.ts';
import { listQuestions } from './questions.ts';

/** The project and the open questions: what is still in doubt is looked for in the same place. */
export async function searchAll(query: string): Promise<SearchHit[]> {
	const q = readQuery(query);
	if (!q) return [];
	const [hits, questions] = await Promise.all([searchProject(query), listQuestions().catch(() => [])]);
	return byRelevance([...hits, ...questions.filter((x) => q.matches(`${x.title} ${x.body}`)).map((x): SearchHit => (
		{ path: x.target, kind: 'question', title: x.title, snippet: '', rank: q.rank([x.title], x.body) }
	))]);
}
