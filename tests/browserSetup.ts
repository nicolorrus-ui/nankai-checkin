import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { build } from 'vite';

const base = '/nankai-demo/';
const dist = resolve('node_modules/.cache/nankai-browser-site');
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };

export default async function setup() {
  await build({ base, logLevel: 'warn', build: { outDir: dist, emptyOutDir: true } });
  const server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
      const relative = decodeURIComponent(path.slice(base.length)) || 'index.html';
      const file = resolve(dist, relative);
      if (!path.startsWith(base) || !file.startsWith(dist + sep)) throw new Error('Not found');
      const content = await readFile(file);
      response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
      response.end(content);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(4188, '127.0.0.1', resolve);
  });
  return () => new Promise<void>((resolve, reject) => {
    server.close(error => { if (error) reject(error); else resolve(); });
    server.closeAllConnections();
  });
}
