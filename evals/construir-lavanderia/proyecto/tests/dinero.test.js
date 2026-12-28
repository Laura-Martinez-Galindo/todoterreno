import assert from 'node:assert/strict';
import test from 'node:test';
import { redondear } from '../servidor/dinero.js';
import { listar } from '../servidor/pedidos.js';

test('redondea a 50 pesos', () => assert.deepEqual([33615, 33625, 28000].map(redondear), [33600, 33650, 28000]));
test('la lista normal no trae los entregados', () => assert.equal(listar(null).length, 4));
