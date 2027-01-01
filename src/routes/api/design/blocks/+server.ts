import { listBlocks } from '#lib/server/blocks.ts';
import { route } from '#lib/server/http.ts';
import type { RequestHandler } from './$types';

/** The names of the blocks that repeat in several designs. */
export const GET: RequestHandler = route(() => listBlocks());
