import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';

const types = {
  html: /^text\/html\b/i,
  js: /^(?:application|text)\/(?:java|ecma)script\b/i,
  css: /^text\/css\b/i,
  svg: /^image\/svg\+xml\b/i,
  txt: /^text\/plain\b/i,
};
const dist = new URL('../dist/', import.meta.url);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

async function check(url, filename) {
  const expectedBytes = await readFile(new URL(filename, dist));
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`${url.pathname} returned HTTP ${response.status}.`);
  const type = response.headers.get('content-type') || '';
  if (!types[filename.split('.').pop()]?.test(type)) {
    throw new Error(`${url.pathname} returned media type “${type}”. Check static hosting and rewrite rules.`);
  }
  const servedBytes = Buffer.from(await response.arrayBuffer());
  if (digest(servedBytes) !== digest(expectedBytes)) {
    throw new Error(`${url.pathname} differs from the local build. Check the deployed revision and CDN cache.`);
  }
  return servedBytes.length;
}

try {
  if (!process.argv[2]) throw new Error('Usage: node tools/verify-live.mjs <deployment-or-preview-url>');
  const origin = new URL(process.argv[2]);
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
    throw new Error('Provide the public site URL without credentials.');
  }
  origin.search = '';
  origin.hash = '';
  if (!origin.pathname.endsWith('/')) origin.pathname += '/';

  const files = (await readdir(dist)).sort();
  if (!files.includes('index.html') || !files.includes('worker.js')) throw new Error('Run node tools/build.mjs first.');
  const total = await check(origin, 'index.html');
  const sizes = await Promise.all(files.map(filename => check(new URL(filename, origin), filename)));
  console.log(`Verified ${files.length + 1} anonymous URLs. Root and ${files.length} assets match the local build (${total + sizes.reduce((sum, size) => sum + size, 0)} bytes).`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
