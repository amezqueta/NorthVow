import type { Handle } from '@sveltejs/kit/hooks';

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/**
 * The API writes files: only this machine and the interface itself are served.
 * The Host header is looked at, not event.url, because in production the latter comes from ORIGIN.
 */
export const handle: Handle = async ({ event, resolve }) => {
	const host = event.request.headers.get('host') ?? '';
	const origin = event.request.headers.get('origin');
	const foreign = origin !== null && origin !== `http://${host}`;
	if (!LOCAL.test(host) || (foreign && event.request.method !== 'GET')) {
		return new Response(JSON.stringify({ message: 'Origin not allowed' }), {
			status: 403,
			headers: { 'content-type': 'application/json' }
		});
	}
	return resolve(event);
};