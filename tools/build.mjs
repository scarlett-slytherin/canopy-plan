import { access, cp, lstat, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const source = join(project, 'site');
const output = join(project, 'dist');

await access(join(source, 'index.html'));
try {
  const outputInfo = await lstat(output);
  if (!outputInfo.isDirectory() || outputInfo.isSymbolicLink() || dirname(await realpath(output)) !== project) {
    throw new Error('Build output must be a real dist directory in this project.');
  }
  await rm(output, { recursive: true, force: true });
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
await cp(source, output, { recursive: true });

const files = (await readdir(output)).sort();
const version = createHash('sha256');
for (const file of files) {
  version.update(file);
  version.update(await readFile(join(output, file)));
}
const template = await readFile(join(project, 'tools', 'offline-worker.js'), 'utf8');
version.update(template);
const offlineWorker = template
  .replace('/* @version */ null', JSON.stringify(version.digest('hex').slice(0, 16)))
  .replace('/* @files */ []', JSON.stringify(['./', ...files.map(file => `./${file}`)]));
const page = await readFile(join(output, 'index.html'), 'utf8');
await writeFile(join(output, 'index.html'), page.replace('</head>', '  <meta name="canopy-offline" content="enabled">\n</head>'));
await writeFile(join(output, 'worker.js'), offlineWorker);
await cp(join(project, 'LICENSE'), join(output, 'LICENSE.txt'));

console.log(`Built static site in ${output}`);
