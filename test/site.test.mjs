import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { previewHandler } from '../scripts/serve.mjs';
import { siteFiles } from '../scripts/site.mjs';

const files = new Map(await siteFiles());
const read = name => {
  assert.ok(files.has(name), name);
  return readFile(files.get(name));
};
const json = async name => JSON.parse(await read(name));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const prefix = 'atlases/aan-exc001/';

test('the viewer and its attribution page resolve local links', async () => {
  const license = await readFile(new URL('../LICENSE', import.meta.url));
  assert.deepEqual(await read('LICENSE.txt'), license);
  for (const page of ['index.html', 'data.html']) {
    const html = (await read(page)).toString('utf8');
    for (const [, name] of html.matchAll(/(?:href|src)="([^"#]+)"/g)) {
      if (!name.startsWith('https://')) await read(name);
    }
  }
});

test('the EXC001 catalog, masks and native-frame surfaces agree', async () => {
  const { atlases } = await json('source-atlas-index.json');
  assert.deepEqual(atlases.map(atlas => atlas.id), ['aan-exc001']);
  const catalog = await json(atlases[0].catalog);
  const manifestName = prefix + 'source-manifest.json';
  const manifest = await json(manifestName);
  const context = await json(prefix + catalog.context_mesh);
  assert.equal(manifest.dataset, 'ds004640');
  assert.equal(manifest.license, 'CC0-1.0');
  assert.equal(sha256(await read(manifestName)), catalog.source_manifest_sha256);
  assert.equal(catalog.regions.length, 16);
  assert.deepEqual(catalog.regions.map(region => region.id), manifest.sources.map(source => source.id));
  assert.equal(context.coordinates, catalog.coordinate_space);
  assert.equal(context.affine_applied, true);
  assert.equal(context.source_masks.length, catalog.regions.length);
  const paths = new Set();
  for (const [i, source] of manifest.sources.entries()) {
    assert.equal(catalog.regions[i].mesh, source.mesh);
    assert.ok(!paths.has(source.mesh), source.mesh);
    paths.add(source.mesh);
    const name = prefix + source.mesh;
    assert.equal(sha256(await read(name)), source.mesh_sha256, name);
    const mesh = await json(name);
    assert.equal(mesh.coordinates, catalog.coordinate_space);
    assert.equal(mesh.affine_applied, true);
    assert.equal(mesh.source_nii_sha256, source.source_sha256);
    assert.ok(mesh.vertices.length && mesh.faces.length, name);
  }
  assert.ok(context.vertices.length && context.faces.length);
});

test('preview serves only the web directory and supports GET and HEAD', async () => {
  const handler = await previewHandler();
  for (const [method, url, status] of [
    ['GET', '/', 200],
    ['GET', '/data.html', 200],
    ['HEAD', '/index.html', 200],
    ['GET', '/.git/config', 404],
    ['GET', '/%2e%2e%2fLICENSE', 404],
    ['GET', '/%', 400],
    ['POST', '/', 405],
  ]) {
    const response = {
      writeHead(code) {
        assert.equal(code, status, url);
        this.written = true;
        return this;
      },
      end(body) {
        assert.equal(Boolean(body), method === 'GET' && status === 200, url);
      },
    };
    await handler({ method, url }, response);
    assert.equal(response.written, true, url);
  }
});
