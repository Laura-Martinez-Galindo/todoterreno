import assert from 'node:assert/strict';
import test from 'node:test';
import { crearAlmacen } from '../src/almacen.js';

test('devuelve lo guardado', async () => {
  const almacen = crearAlmacen([{ codigo: 'B1', clienta: 'ana', documento: '100', saldo: 5000 }]);
  await almacen.guardar({ ...(await almacen.leer('B1')), saldo: 4000 });
  assert.equal((await almacen.leer('B1')).saldo, 4000);
  assert.equal(await almacen.leer('B2'), null);
});
