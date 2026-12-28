import assert from 'node:assert/strict';
import test from 'node:test';
import { total } from '../src/carrito.js';

test('suma precio por cantidad', () => {
  assert.equal(total([{ price: 2000, quantity: 3 }, { price: 500, quantity: 1 }]), 6500);
});
