import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { factoryVersion } from '../../src/adapters/version.ts';

async function folderWith(t: TestContext, manifest: string | null): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'version-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  if (manifest !== null) await writeFile(join(folder, 'package.json'), manifest);
  return folder;
}

test('la versión es el valor exacto del package.json', async (t) => {
  assert.equal(await factoryVersion(await folderWith(t, '{ "version": "1.2.3-beta.1" }')), '1.2.3-beta.1');
});

test('si no puede leer la versión, lo dice en español', async (t) => {
  for (const manifest of [null, '{ esto no es json', '{}', '{ "version": "" }', '{ "version": 16 }']) {
    await assert.rejects(factoryVersion(await folderWith(t, manifest)), { name: 'Error', message: 'No se pudo leer la versión de la fábrica.' });
  }
});
