import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { git } from '../../src/adapters/git.ts';
import type { Config } from '../../src/core/config.ts';
import type { Output } from '../../src/core/handoffs.ts';
import { alikeProblem, htmlProblem, screenAnswer } from '../../src/core/screens.ts';
import { config, delivery, newFactory, RIGHT, type Script, ticketDraft, untilBuilt, write } from '../support.ts';

const head = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0}</style></head><body><h2>Otros estados</h2>';
const row = '<p>Ana</p><p>Bruno</p><p>Carla</p><p>Diego</p>';
const PAGES = {
  '1.html': `${head}<h1>Clientes</h1>${row}<button>Guardar</button>`,
  '2.html': `${head}<button>Guardar</button><h1 style="margin-top:300px">Clientes</h1><div style="margin-left:100px">${row}</div>`,
  '3.html': `${head}<div style="margin:600px 0 0 60px">${row}</div><h1>Clientes</h1><button>Guardar</button>`,
};
const option = (file: '1.html' | '2.html' | '3.html') => ({ file, name: `Opción ${file}`, idea: 'Lo urgente primero', better: 'Rápida', worse: 'Muestra menos' });
const draft: Output<'screens'> = { options: [option('1.html'), option('2.html'), option('3.html')], recommendation: 'La primera' };
const draws = (pages: Readonly<Record<string, string>>) => async (_: unknown, cwd: string): Promise<Output<'screens'>> => {
  await write(cwd, Object.fromEntries(Object.entries(pages).map(([name, html]) => [`pantallas-propuestas/${name}`, html])));
  return draft;
};
const visible = { ...ticketDraft, files: ['src/ui/sum.js'], profiles: ['frontend'], newScreen: 'La pantalla de sumar' };
const screenFactory = (pages: Readonly<Record<string, string>>, script: Script = {}, change: Partial<Config> = {}) => newFactory({
  tickets: () => ({ tickets: [visible] }),
  screens: draws(pages),
  tests: async (_, cwd) => {
    await write(cwd, { 'tests/acceptance/T001.test.js': "import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { sum } from '../../src/ui/sum.js';\ntest('T001-C1: suma', () => assert.equal(sum(2, 3), 5));\n" });
    return { summary: 'Pruebas', already: [], offScreen: [] };
  },
  build: async (_, cwd) => {
    await write(cwd, { 'src/ui/sum.js': RIGHT });
    return delivery;
  },
  ...script,
}, change);

test('la persona escoge entre tres pantallas antes de que alguien construya', async () => {
  const factory = await screenFactory(PAGES);
  await untilBuilt(factory);
  assert.ok(!factory.calls.some(({ step }) => step === 'tests' || step === 'build'));
  for (const file of ['index.html', '1-celular.png', '3-computador.png']) await access(join(factory.repo, '.factory', 'pantallas', 'T001', file));

  await factory.answer('choose-screen', { accept: false, correction: 'Con letras más grandes' });
  await factory.advance();
  assert.match(factory.calls.filter(({ step }) => step === 'screens')[1]?.text ?? '', /letras más grandes/);

  await factory.answer('choose-screen', { accept: true, choice: '2, con el botón abajo' });
  await factory.advance();
  const { run } = await factory.ticket();
  assert.equal(run.status, 'ready', run.reason);
  const sees = factory.calls.filter(({ text }) => /Ajuste que pidió la persona: con el botón abajo[^]*margin-top:300px/.test(text)).map(({ step }) => step);
  assert.deepEqual(sees, ['build', 'verify']);
  assert.equal(await readFile(join(factory.repo, 'factory', 'screens', 'T001', '2.html'), 'utf8'), PAGES['2.html']);
});

test('una propuesta que no cabe, llama a internet o repite otra vuelve al constructor', async (t) => {
  const cases: readonly (readonly [string, Readonly<Record<string, string>>, RegExp])[] = [
    ['no cabe', { ...PAGES, '2.html': `${head}<div style="width:900px">Ancho</div>` }, /2\.html no cabe en celular: mide 900/],
    ['internet', { ...PAGES, '3.html': `${head}<img src="https://a.com/x.png">` }, /3\.html carga algo de internet/],
    ['iguales', { ...PAGES, '2.html': PAGES['1.html'].replace('margin:0', 'margin:0;color:red') }, /1\.html y 2\.html son casi iguales/],
    ['se rompe', { ...PAGES, '1.html': `${head}<p>Hola</p><script>nada()</script>` }, /1\.html tiene un error/],
    ['falta una', { '1.html': PAGES['1.html'], '2.html': PAGES['2.html'] }, /Falta pantallas-propuestas\/3\.html/],
    ['toca el código', { ...PAGES, '../src/index.js': 'export const a = 1;\n' }, /no te corresponden/],
  ];
  await Promise.all(cases.map(([name, pages, problem]) => t.test(name, async () => {
    const factory = await screenFactory(pages);
    await assert.rejects(untilBuilt(factory), problem);
  })));
});

test('un número elige, con o sin ajuste, y lo demás pide otras propuestas', () => {
  assert.deepEqual(screenAnswer('2'), { choice: '2.html', note: '' });
  assert.deepEqual(screenAnswer(' 3, sin la foto'), { choice: '3.html', note: 'sin la foto' });
  assert.deepEqual(screenAnswer('Ninguna, más simple'), { correction: 'Ninguna, más simple' });
  assert.deepEqual(screenAnswer('20 clientes por página'), { correction: '20 clientes por página' });
});

test('una propuesta se abre sola, y mover poco no la hace distinta', () => {
  assert.equal(htmlProblem(PAGES['1.html']), null);
  assert.match(htmlProblem(`${head}<script src="a.js"></script>`) ?? '', /otro archivo/);
  assert.match(htmlProblem('<p>Hola</p>') ?? '', /viewport/);
  assert.match(htmlProblem(PAGES['1.html'].replace('Otros estados', '')) ?? '', /Otros estados/);
  const places = { a: [0, 0], b: [0, 100], c: [0, 200] } as const;
  assert.match(alikeProblem([{ name: 'uno', places }, { name: 'dos', places: { ...places, c: [0, 220] } }]) ?? '', /3 de 3/);
  assert.equal(alikeProblem([{ name: 'uno', places }, { name: 'dos', places: { a: [0, 300], b: [200, 0], c: [0, 200] } }]), null);
});

test('un ticket sin pantalla no puede pedir que la escojan', async () => {
  const factory = await newFactory({ tickets: () => ({ tickets: [{ ...ticketDraft, newScreen: 'Una' }] }) }, { app: config.app });
  await assert.rejects(untilBuilt(factory), /newScreen/);
});

const STYLE = (text = '#ffffff') => `---
name: Flor
colors:
  primary: "#1A1C1E"
  on-primary: "${text}"
typography:
  body-md:
    fontFamily: Georgia
    fontSize: 1rem
  title:
    fontFamily: Georgia
    fontSize: 24px
  small:
    fontFamily: Georgia
    fontSize: 14px
components:
  button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
---

## Overview
Sobrio.
`;

test('el estilo nace de la primera pantalla que escoges, y sin tu aprobación no se construye', async () => {
  const factory = await screenFactory(PAGES, {
    style: async (_, cwd, call) => {
      await write(cwd, { 'DESIGN.md': call === 0 ? STYLE('#333333') : STYLE() });
      return { summary: 'Oscuro y sobrio' };
    },
  }, { style: 'DESIGN.md' });
  await factory.request();
  await factory.answer('approve-spec');
  await factory.advance();
  await factory.answer('approve-ticket');
  await factory.advance();
  await factory.answer('choose-screen', { accept: true, choice: '1' });
  await assert.rejects(factory.advance(), /contrast/);
  const missing = await factory.advance();
  assert.deepEqual(missing.person.map(({ action }) => action.kind), ['review-style']);
  assert.ok(!factory.calls.some(({ step }) => step === 'build'));
  await access(join(factory.repo, '.factory', 'pantallas', 'estilo', 'index.html'));
  await factory.answer('review-style');
  assert.match(await git(factory.repo, 'show', 'HEAD:DESIGN.md'), /Flor/);
  const state = await factory.deps.store.state({ ...config, style: 'DESIGN.md' });
  assert.deepEqual(state.style, { missing: false, draft: null });
  await factory.advance();
  assert.match(factory.calls.find(({ step }) => step === 'build')?.text ?? '', /## style[^]*Sobrio/);
});
