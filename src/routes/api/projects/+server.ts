import { readBody, route, text } from '#lib/server/http.ts';
import { forgetProject, listProjects, newFolder, openProject } from '#lib/server/projects.ts';
import type { RequestHandler } from './$types';

/** Address the browser is using. Not event.url: in production it comes from ORIGIN. */
const address = (request: Request) => new URL(`http://${request.headers.get('host')}`);
const portOf = (request: Request) => Number(address(request).port) || 80;

export const GET: RequestHandler = route(({ request }) => listProjects(portOf(request)));

export const POST: RequestHandler = route(async ({ request }) => {
	const url = address(request);
	const { path, create } = await readBody(request);
	const folder = create === undefined ? text(path, 'path') : await newFolder(text(path, 'path'), text(create, 'create'));
	url.port = String(await openProject(folder, portOf(request)));
	return { url: url.href };
});

export const DELETE: RequestHandler = route(async ({ request }) => {
	await forgetProject(text((await readBody(request)).path, 'path'));
	return listProjects(portOf(request));
});
