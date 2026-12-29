import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanEnv } from '../../src/adapters/process.ts';
import { charterFor, docsOf, nodeStack } from '../../src/core/project.ts';
import { tells } from '../../src/core/style.ts';
import { asking, design, newFactory, research } from '../support.ts';

const CHARTER = '# Ficha\n\n## Negocio\nFloristería en Colombia\n\n## Tamaño\n200 pedidos al mes\n\n## Datos delicados\nDirecciones\n\n## Reglas\nNunca se cobra dos veces\n';

test('cada agente lee solo su parte de la ficha, y el que tiene internet no ve los datos delicados', () => {
  assert.equal(charterFor(CHARTER, 'research'), '## Negocio\nFloristería en Colombia\n\n## Tamaño\n200 pedidos al mes');
  assert.match(charterFor(CHARTER, 'spec') ?? '', /Colombia[^]*Direcciones[^]*dos veces/);
  assert.equal(charterFor(CHARTER, 'audit'), '## Datos delicados\nDirecciones');
  assert.equal(charterFor(CHARTER, 'build'), null);
  assert.equal(charterFor('Nunca vender datos', 'spec'), 'Nunca vender datos');
  assert.equal(charterFor(null, 'spec'), null);
});

test('las tecnologías llevan la versión instalada, y lo privado del proyecto no sale', () => {
  const stack = nodeStack({ dependencies: { next: '^16.0.0', '@casa/ui': 'workspace:*', sinLock: '^1.0.0' } }, { packages: { 'node_modules/next': { version: '16.2.1' } } });
  assert.deepEqual(stack, ['next 16.2.1', 'sinLock ^1.0.0']);
  assert.ok(docsOf(stack).includes('node_modules/next/dist/docs'));
});

test('el investigador y el arquitecto conocen el negocio y las versiones', async () => {
  const files = { 'ficha.md': CHARTER, 'package.json': '{"type":"module","dependencies":{"next":"16.2.1"}}' };
  for (const [kind, step] of [['technical', 'research'], ['architecture', 'design']] as const) {
    const factory = await newFactory({ spec: asking(kind), research: () => research('https://a.test/'), design: () => design('src/index.js') }, { charter: 'ficha.md' }, files);
    await factory.request();
    await factory.advance();
    assert.match(factory.calls.find((call) => call.step === step)?.text ?? '', /Floristería[^]*next 16\.2\.1/);
  }
});

test('el constructor recibe la documentación instalada, e instalar no cuenta como cambio suyo', async () => {
  const setup = `node -e "const f=require('fs');f.mkdirSync('node_modules/lib/dist/docs',{recursive:true});f.writeFileSync('node_modules/lib/dist/docs/a.md','x');f.writeFileSync('instalado.txt','x')"`;
  const factory = await newFactory({}, { setup }, { '.gitignore': 'node_modules\n', 'package.json': '{"type":"module","dependencies":{"lib":"1.0.0"}}' });
  await factory.request();
  await factory.answer('approve-spec');
  await factory.advance();
  await factory.answer('approve-ticket');
  await factory.advance();
  assert.match(factory.calls.find(({ step }) => step === 'build')?.text ?? '', /## docs[^]*node_modules\/lib\/dist\/docs/);
  assert.equal((await factory.ticket()).run.status, 'ready');
});

test('un control no recibe las claves de este computador, salvo las que el proyecto pide', () => {
  const env = { Path: 'x', HOME: 'y', GITHUB_TOKEN: 'z', AWS_SECRET_ACCESS_KEY: 'z', PRUEBA_URL: 'u' };
  assert.deepEqual(cleanEnv(['PRUEBA_URL'], env), { Path: 'x', HOME: 'y', PRUEBA_URL: 'u' });
});

test('las señales de plantilla se reconocen sin molestar a una pantalla sobria', () => {
  assert.deepEqual(tells('<h2>Pedidos</h2><style>p{text-transform:uppercase}</style>'), []);
  assert.equal(tells('<h2>🚀 Pedidos</h2><style>h1{background-clip:text}b{background:linear-gradient(90deg,#667eea,#764ba2)}</style>').length, 3);
});
