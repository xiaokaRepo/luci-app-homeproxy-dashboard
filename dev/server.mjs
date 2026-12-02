#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const port = Number(process.env.PORT || 4173);

const MIME = {
	'.html': 'text/html; charset=utf-8',
	'.js':   'application/javascript; charset=utf-8',
	'.css':  'text/css; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.svg':  'image/svg+xml',
	'.png':  'image/png'
};

function resolveFile(urlPath) {
	const clean = decodeURIComponent(urlPath.split('?')[0]);
	if (clean === '/' || clean === '/index.html')
		return path.join(rootDir, 'dev/index.html');
	if (clean.startsWith('/dev/'))
		return path.join(rootDir, clean);
	if (clean.startsWith('/luci-static/'))
		return path.join(rootDir, 'htdocs', clean);
	return null;
}

const server = http.createServer((req, res) => {
	const file = resolveFile(req.url || '/');
	if (!file || !file.startsWith(rootDir) || !fs.existsSync(file)) {
		res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
		res.end('Not found');
		return;
	}
	const ext = path.extname(file);
	res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
	fs.createReadStream(file).pipe(res);
});

server.listen(port, '127.0.0.1', () => {
	console.log(`HomeProxy Dashboard local preview: http://127.0.0.1:${port}/`);
});
