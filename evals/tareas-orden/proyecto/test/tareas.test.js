import assert from 'node:assert/strict';
import test from 'node:test';
import { lista } from '../src/tareas.js';

test('muestra las tareas', () => {
  assert.equal(lista([{ texto: 'Leer', terminada: false }]), '[ ] Leer');
  assert.equal(lista([]), 'No hay tareas.');
});
