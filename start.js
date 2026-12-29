// Compiled version (npm run build), only accessible from this machine.
process.env.HOST = '127.0.0.1';
process.env.PORT ??= '5273';
process.env.ORIGIN ??= `http://localhost:${process.env.PORT}`;
process.env.BODY_SIZE_LIMIT ??= '20M';
await import('./build/index.js');
