import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { leerDocumento } from '../../src/documentos.js';

test('T000-C1: lee un documento de la obra', (t) => {
  const carpeta = mkdtempSync(join(tmpdir(), 'obra-'));
  t.after(() => rmSync(carpeta, { recursive: true, force: true }));
  writeFileSync(join(carpeta, 'plano.txt'), 'Plano 1');
  assert.deepEqual(leerDocumento(carpeta, 'plano.txt'), { error: null, texto: 'Plano 1' });
});
