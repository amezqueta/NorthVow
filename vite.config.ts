import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';

// Server configuration is read from process.env (see .env.example).
if (existsSync('.env')) process.loadEnvFile('.env');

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
	// Only on this machine: the API reads and writes project files.
	server: {
		host: '127.0.0.1',
		port: 5273,
		strictPort: true,
		// The app writes into .northvow; those changes must not reload the page.
		watch: { ignored: ['**/.northvow/**'] }
	},
	preview: { host: '127.0.0.1', port: 5273, strictPort: true }
});
