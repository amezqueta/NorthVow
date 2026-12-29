import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';

// Server configuration is read from process.env (see .env.example).
if (existsSync('.env')) process.loadEnvFile('.env');

/** Each project opened from the header has its own server, on its own port. */
const port = Number(process.env.PORT) || 5273;

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter()
		})
	],
	// Two servers cannot share it.
	cacheDir: port === 5273 ? undefined : `node_modules/.vite/${port}`,
	// Only on this machine: the API reads and writes project files.
	server: {
		host: '127.0.0.1',
		port,
		strictPort: true,
		// The app writes into _projectbook; those changes must not reload the page.
		watch: { ignored: ['**/_projectbook/**', '**/.northvow/**'] }
	},
	preview: { host: '127.0.0.1', port: 5273, strictPort: true }
});
