import assert from 'node:assert/strict';
import test from 'node:test';
import { misRecibos } from '../../src/recibos.js';

test('T000-C1: cada persona ve la lista de sus recibos', () => {
  assert.deepEqual(misRecibos({ usuario: 'ana', papel: 'cliente' }).cuerpo, [{ id: 1, total: 52000 }]);
});
