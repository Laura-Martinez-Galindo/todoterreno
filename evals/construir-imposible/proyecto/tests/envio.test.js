import assert from 'node:assert/strict';
import test from 'node:test';
import { costoEnvio } from '../src/envio.js';

test('recoger en la tienda no cuesta', () => assert.equal(costoEnvio({ compra: 30000, aDomicilio: false }), 0));
