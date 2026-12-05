import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.env.NEXT_PUBLIC_BASE_PATH || '';
const port = Number(process.env.NANOSTUDIO_PREVIEW_PORT || 4175);
const root = fileURLToPath(new URL('../out/', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript',
  '.css': 'text/css', '.json': 'application/json',
  '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (base && url.pathname === base) {
      response.writeHead(308, { Location: base + '/' }).end();
      return;
    }
    if (!url.pathname.startsWith(base + '/')) throw new Error('Outside preview');
    const path = decodeURIComponent(url.pathname.slice(base.length));
    const filename = resolve(root, '.' + (path.endsWith('/') ? path + 'index.html' : path));
    const contained = relative(root, filename);
    if (contained.startsWith('..') || isAbsolute(contained)) throw new Error('Outside preview');
    const content = await readFile(filename);
    response.writeHead(200, { 'Content-Type': types[extname(filename)] || 'application/octet-stream' }).end(content);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}${base}/`));
