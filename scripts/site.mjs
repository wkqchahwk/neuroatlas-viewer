import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const web = fileURLToPath(new URL('../web/', import.meta.url));
export const output = fileURLToPath(new URL('../dist/', import.meta.url));

export async function siteFiles(directory = web, prefix = '') {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = prefix + entry.name;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await siteFiles(path, name + '/'));
    else if (entry.isFile()) files.push([name, path]);
    else throw new Error('Unexpected file type: ' + name);
  }
  return files;
}
