import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { output, siteFiles } from './site.mjs';

const files = new Map(await siteFiles());
await mkdir(output, { recursive: true });
for (const [name] of await siteFiles(output)) {
  if (!files.has(name)) throw new Error('Remove the stale file under dist/: ' + name);
}
for (const [name, source] of files) {
  const target = join(output, name);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(source, target);
}
console.log('Built dist/ (' + files.size + ' files)');
