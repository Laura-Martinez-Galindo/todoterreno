import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { git } from '../../src/adapters/git.ts';
import type { Config } from '../../src/core/config.ts';
import type { Output } from '../../src/core/handoffs.ts';
import { type Look, defaultSigns, lookFaults, lookHabits, sameLook } from '../../src/core/looks.ts';
import { previewer } from '../../src/adapters/previews.ts';
import { snapshotter } from '../../src/adapters/snapshots.ts';
import { restyle } from '../../src/workflow/style.ts';
import { config, delivery, type Factory, newFactory, newRepo, RIGHT, type Script, ticketDraft, untilBuilt, write } from '../support.ts';

const page = (font: string, ground: string, place: string) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0;font:16px "${font}";background:${ground};color:#111}</style></head><body><h2>Otros estados</h2><div style="${place}"><p>Ana</p><p>Bruno</p><p>Carla</p><button>Guardar</button></div></body></html>`;
const PAGES = { '1.html': page('Figtree', '#f2f5f3', ''), '2.html': page('Archivo', '#dfe6ee', 'margin:200px 0 0 60px'), '3.html': page('Public Sans', '#ffffff', 'margin:500px 0 0 120px') };
const option = (file: keyof typeof PAGES, look?: string) => ({ file, name: file, idea: 'Lo urgente primero', better: 'Rápida', worse: 'Muestra menos', ...(look === undefined ? {} : { look }) });
const draft = (look?: string): Output<'screens'> => ({ options: [option('1.html', look), option('2.html', look), option('3.html', look)], recommendation: 'La primera' });
const visible = { ...ticketDraft, files: ['src/ui/sum.js'], profiles: ['frontend'], newScreen: 'La pantalla de sumar' };
const factoryWith = (script: Script = {}, tickets = [visible], change: Partial<Config> = {}) => newFactory({
  tickets: () => ({ tickets }),
  screens: async (_, cwd) => {
    await write(cwd, Object.fromEntries(Object.entries(PAGES).map(([name, html]) => [`pantallas-propuestas/${name}`, html])));
    return draft('Como la planilla del taller');
  },
  style: async (_, cwd) => {
    await write(cwd, { 'DESIGN.md': STYLE() });
    return { summary: 'Claro y sobrio' };
  },
  tests: async ({ ticket }, cwd) => {
    await write(cwd, { [`tests/acceptance/${ticket.id}.test.js`]: `import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { sum } from '../../src/ui/sum.js';\ntest('${ticket.id}-C1: suma', () => assert.equal(sum(2, 3), 5));\n` });
    return { summary: 'Pruebas', already: [], offScreen: [] };
  },
  build: async (_, cwd) => {
    await write(cwd, { 'src/ui/sum.js': RIGHT });
    return delivery;
  },
  ...script,
}, { style: 'DESIGN.md', ...change });
const ask = (factory: Factory, step: string) => factory.calls.filter((call) => call.step === step).map(({ text }) => text);

const STYLE = (text = '#ffffff') => `---
name: Flor
colors:
  primary: "#1A1C1E"
  on-primary: "${text}"
typography:
  body-md:
    fontFamily: Figtree
    fontSize: 1rem
  title:
    fontFamily: Figtree
    fontSize: 24px
  small:
    fontFamily: Figtree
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
  const factory = await factoryWith({
    style: async (_, cwd, call) => {
      await write(cwd, { 'DESIGN.md': call === 0 ? STYLE('#333333') : STYLE() });
      return { summary: 'Oscuro y sobrio' };
    },
  });
  await untilBuilt(factory);
  await factory.answer('choose-screen', { accept: true, choice: '1' });
  await assert.rejects(factory.advance(), /contrast/);
  const missing = await factory.advance();
  assert.deepEqual(missing.person.map(({ action }) => action.kind), ['review-style']);
  assert.ok(!factory.calls.some(({ step }) => step === 'build'));
  await access(join(factory.repo, '.factory', 'pantallas', 'estilo', 'index.html'));
  await factory.answer('review-style');
  assert.match(await git(factory.repo, 'show', 'HEAD:DESIGN.md'), /Flor/);
  assert.match(await git(factory.repo, 'ls-tree', '-r', '--name-only', 'HEAD', 'fuentes'), /figtree-LICENCIA\.txt\nfuentes\/figtree\.woff2/);
  const state = await factory.deps.store.state({ ...config, style: 'DESIGN.md' });
  assert.deepEqual(state.style, { missing: false, draft: null, restyle: null });
  await factory.advance();
  assert.match(factory.calls.find(({ step }) => step === 'build')?.text ?? '', /## style[^]*Sobrio/);
});

test('sin estilo, el diseñador recibe letras y datos del oficio, y otra sesión mira lo que dibujó', async () => {
  const factory = await factoryWith({ critique: () => ({ problems: [{ file: '2.html', sees: 'No se sabe de quién es', change: 'Pon la planilla', weight: 'grave' }] }) });
  await untilBuilt(factory);
  const [given = ''] = ask(factory, 'screens');
  assert.match(given, /## fonts[^]*Figtree[^]*## references[^]*caso\.test[^]*referencias\/2\.png: Una tabla Toma: La hora manda/);
  assert.doesNotMatch(given, /referencias\/1\.png/, 'la que no abrió no se ofrece');
  assert.match(ask(factory, 'critique')[0] ?? '', /pantallas-propuestas\/capturas\/1-celular\.png/);
  // Si la corrección no sirve, no se pierde lo que ya abría bien.
  const { screens: [screens] } = await factory.deps.store.state(factory.deps.config);
  assert.equal(screens?.options[0]?.look, 'Como la planilla del taller');
  assert.match(await readFile(join(factory.repo, '.factory', 'pantallas', 'T001', '1.html'), 'utf8'), /@font-face\{font-family:"Figtree"/);
  assert.doesNotMatch(await readFile(join(factory.repo, 'factory', 'screens', 'T001', '1.html'), 'utf8'), /font-face/);

  await factory.answer('choose-screen', { accept: false, correction: 'Menos gris' });
  await factory.advance();
  assert.equal(ask(factory, 'references').length, 1, 'no vuelve a pagar la búsqueda');
});

test('sin estilo, cada opción debe decir cómo se ve', async () => {
  const factory = await factoryWith({ screens: async (_, cwd) => {
    await write(cwd, Object.fromEntries(Object.entries(PAGES).map(([name, html]) => [`pantallas-propuestas/${name}`, html])));
    return draft();
  } });
  await assert.rejects(untilBuilt(factory), /`look`/);
});

test('mientras se escoge el estilo solo se dibuja una pantalla', async () => {
  const other = { ...visible, title: 'Otra pantalla', requirements: ['R1'] };
  const factory = await factoryWith({}, [visible, other], { limits: { ...config.limits, openReviews: 3 } });
  await factory.request();
  await factory.advance();
  await factory.answer('approve-spec').catch(() => undefined);
  await factory.advance();
  for (const { ticket } of (await factory.deps.store.state(factory.deps.config)).tickets) await factory.deps.store.approve(ticket);
  await factory.advance();
  assert.equal(ask(factory, 'screens').length, 1);
  await factory.answer('choose-screen', { accept: true, choice: '1' });
  await factory.advance();
  await factory.answer('review-style');
  await factory.advance();
  const [, second = ''] = ask(factory, 'screens');
  assert.match(second, /T002[^]*## style[^]*Sobrio/);
  assert.doesNotMatch(second, /## fonts/);
});

test('un estilo que no gustó se cambia antes de construir, y el nuevo reemplaza al anterior', async () => {
  const factory = await factoryWith({ style: async (_, cwd, call) => {
    await write(cwd, { 'DESIGN.md': call === 0 ? STYLE() : STYLE().replace('name: Flor', `name: Noche ${call}`) });
    return { summary: 'Listo' };
  } });
  await untilBuilt(factory);
  await factory.answer('choose-screen', { accept: true, choice: '1' });
  await factory.advance();
  await factory.answer('review-style');
  for (const round of [1, 2]) {
    // La segunda vez manda una captura de algo que le gusta.
    await restyle('Parece de un banco', factory.deps, round === 2 ? join(factory.repo, '.factory', 'pantallas', 'T001', '1-computador.png') : undefined);
    await factory.advance();
    assert.ok(!factory.calls.some(({ step }) => step === 'build'));
    assert.match(ask(factory, 'screens')[round] ?? '', /## fonts[^]*## rejected\n[^]*Parece de un banco[^]*name: /);
    assert.equal(/persona\.png: captura que mandó la persona[^]*#[\da-f]{6} \d+ %/.test(ask(factory, 'screens')[round] ?? ''), round === 2);
    await factory.answer('choose-screen', { accept: true, choice: '2' });
    await factory.advance();
    await factory.answer('review-style');
    assert.match(await git(factory.repo, 'show', 'HEAD:DESIGN.md'), new RegExp(`Noche ${round}`));
    assert.equal((await factory.deps.store.state(factory.deps.config)).style.restyle, null);
  }
  await factory.advance();
  assert.equal((await factory.ticket()).run.status, 'ready');

  // Ya construida, cambiarla es un trabajo nuevo.
  await restyle('Muy apagado', factory.deps);
  assert.match(ask(factory, 'spec').at(-1) ?? '', /newScreen[^]*/);
  assert.match(ask(factory, 'spec').at(-1) ?? '', /Muy apagado/);
});

const LOOK: Look = { font: 'Figtree', ground: '#f2f5f3', vivid: ['#0b6b4f'], sizes: 4, smallest: 13, cards: 2, stripes: 0, capitals: 0, faint: [], clipped: [], nested: 0, tiles: 0, longLines: 0 };
const signs = (look: Look): string[] => [...lookFaults(look), ...lookHabits(look), ...defaultSigns(look)];
test('el programa reconoce las costumbres de una pantalla sin decidir', () => {
  assert.deepEqual(signs(LOOK), []);
  const cases: readonly (readonly [Partial<Look>, RegExp])[] = [
    [{ font: 'system-ui' }, /system-ui, no con una/], [{ font: '' }, /letra del navegador/], [{ vivid: ['#6366f1'] }, /morado/], [{ vivid: ['#7c3aed'] }, /morado/],
    [{ ground: '#faf6ee', vivid: ['#c2613a'] }, /crema con terracota/], [{ cards: 9 }, /9 cajas/], [{ stripes: 1 }, /rayas/], [{ sizes: 8 }, /8 tamaños/], [{ smallest: 10 }, /10 píxeles/], [{ faint: ['«Ana»'] }, /«Ana»/], [{ capitals: 4 }, /mayúsculas/], [{ clipped: ['«Ana»'] }, /cortado/], [{ nested: 2 }, /dentro de otras/], [{ tiles: 3 }, /cuadrito/], [{ longLines: 1 }, /95 letras/],
  ];
  for (const [change, sign] of cases) assert.match(signs({ ...LOOK, ...change }).join('; '), sign);
  assert.match(sameLook([{ ...LOOK, name: '1' }, { ...LOOK, name: '2', ground: '#f4f6f5' }]) ?? '', /1 y 2/);
  assert.equal(sameLook([{ ...LOOK, name: '1' }, { ...LOOK, name: '2', ground: '#14201c' }]), null);
});

test('el programa mide en el navegador lo que se ve, no lo que dice el código', async () => {
  const body = `<h2>Otros estados</h2><style>.caja{border:1px solid #ccc;border-radius:12px;width:300px;height:120px}.raya{border-left:4px solid #d22}</style>
    <div class="caja"><div class="caja" style="width:200px;height:60px">Dentro</div></div><div class="caja raya">Raya</div>
    <p style="color:#bbb;font-size:10px">Casi no se lee</p><p style="width:60px;overflow:hidden;white-space:nowrap">Un texto que su caja corta</p>
    <div><span style="display:block;width:40px;height:40px;border-radius:8px;background:#def"><svg></svg></span><h3>Rápido</h3></div>`;
  const html = PAGES['1.html'].replace('<h2>Otros estados</h2>', body);
  const folder = await newRepo({ 'p/1.html': html, 'p/2.html': PAGES['2.html'], 'p/3.html': PAGES['3.html'] });
  const result = await previewer('chrome', join(folder, 'salida'))('T001', join(folder, 'p'), ['1.html', '2.html', '3.html']);
  assert.ok('pages' in result, JSON.stringify(result));
  const [first, second] = result.pages;
  const { nested, stripes, tiles, smallest, faint, clipped, font } = first?.look ?? LOOK;
  assert.deepEqual({ nested, stripes, tiles, smallest, faint, clipped, font }, { nested: 1, stripes: 1, tiles: 1, smallest: 10, faint: ['«Casi no se lee»'], clipped: ['«Un texto que su caja corta»'], font: 'Figtree' });
  assert.deepEqual(second === undefined ? null : signs(second.look), []);
  assert.deepEqual(await snapshotter('chrome')(['https://localhost/x', 'https://192.168.0.1/'], join(folder, 'fotos')), [null, null]);
});
