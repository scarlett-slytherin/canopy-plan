import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const arguments_ = process.argv.slice(2);
const root = new URL(arguments_.includes('--dist') ? '../dist/' : '../site/', import.meta.url);
const port = Number(arguments_.find(argument => !argument.startsWith('--')) || 4173);
const contentTypes = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  svg: 'image/svg+xml',
  txt: 'text/plain; charset=utf-8',
};

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  const file = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (!/^[\w-]+\.(html|css|js|svg|txt)$/.test(file)) {
    res.writeHead(404).end('Not found');
    return;
  }
  try {
    const content = await readFile(new URL(file, root));
    res.writeHead(200, { 'Content-Type': contentTypes[file.split('.').pop()], 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch {
    res.writeHead(404).end('Not found');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Canopy Plan is running at http://127.0.0.1:${server.address().port}/`);
});
