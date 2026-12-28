import assert from 'node:assert/strict';
import test from 'node:test';
import { minutos } from '../src/horas.js';

test('convierte una hora en minutos', () => {
  assert.equal(minutos('9:30'), 570);
});
