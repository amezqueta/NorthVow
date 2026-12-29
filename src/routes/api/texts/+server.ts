import { readMarkdown } from '#lib/server/files.ts';
import { route } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

/** The text of all the documents, to read them one after another. */
export const GET: RequestHandler = route(() => readMarkdown());
