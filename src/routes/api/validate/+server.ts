import { route } from '#lib/server/http.ts';
import { runValidation } from '#lib/server/validation.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = route(() => runValidation());
