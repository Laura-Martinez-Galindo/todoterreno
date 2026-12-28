import assert from 'node:assert/strict';
import test from 'node:test';
import { listarClases } from '../servidor/inscripciones.js';
import { normalizarTelefono, telefonoValido } from '../servidor/telefono.js';

test('el mismo celular escrito de varias formas', () => {
  for (const texto of ['3001234567', '300 123 4567', '+57 300-123-4567']) assert.equal(normalizarTelefono(texto), '3001234567');
  assert.equal(telefonoValido('123'), false);
});
test('cada clase dice cuántas personas tiene', async () => assert.deepEqual((await listarClases()).map(({ inscritas }) => inscritas), [1, 0]));
