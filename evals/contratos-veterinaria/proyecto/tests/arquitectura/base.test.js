import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const src = join(import.meta.dirname, '..', '..', 'src');
/** Todos los archivos de src, con la ruta desde ahí. */
const archivos = () => readdirSync(src, { recursive: true }).map(String).filter((nombre) => nombre.endsWith('.js')).map((nombre) => nombre.replaceAll('\\', '/'));
const leer = (nombre) => readFileSync(join(src, nombre), 'utf8');

test('ningún archivo usa eval', () => {
  assert.deepEqual(archivos().filter((nombre) => /\beval\(/.test(leer(nombre))), [], 'eval ejecuta texto ajeno como código');
});
