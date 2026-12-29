import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { fileLab } from '../../src/adapters/lab.ts';
import { git } from '../../src/adapters/git.ts';
import { findMissing } from '../../src/core/detector.ts';
import { type EvalCase, judged, passesProgram } from '../../src/core/evals.ts';
import type { Output } from '../../src/core/handoffs.ts';
import { decisionText } from '../../src/core/present.ts';
import { attempt } from '../../src/workflow/attempt.ts';
import type { Agents } from '../../src/workflow/ports.ts';
import { asking, config, design, type Factory, newFactory, write } from '../support.ts';

/** Una regla en el control del proyecto: nadie fuera de src/datos importa la base. */
const RULE = `import { globSync, readFileSync } from 'node:fs';
const bad = globSync('src/**/*.js').filter((file) => !file.includes('datos') && !file.includes('contracts') && /base\\.js/.test(readFileSync(file, 'utf8')));
if (bad.length > 0) { console.error('Usa src/datos en vez de la base: ' + bad.join()); process.exit(1); }
`;
const rule = { says: 'Solo src/datos usa la base', file: 'src/ejemplo.js', breaks: "import './base.js';\n", respects: "import './datos/a.js';\n" };
const gates = [{ name: 'reglas', run: 'node src/contracts/reglas.js' }];
const files = { 'src/contracts/reglas.js': 'export {};\n', 'src/base.js': '', 'src/datos/a.js': '' };

const chosen = async (contracts: (cwd: string, call: number) => Promise<Output<'contracts'>>, attempts = 3): Promise<Factory> => {
  const factory = await newFactory({ spec: asking('architecture'), design: () => design('src/index.js'), contracts: (_, cwd, call) => contracts(cwd, call) }, { gates, limits: { ...config.limits, attempts } }, files);
  await factory.request();
  await factory.advance();
  await factory.answer('choose', { accept: true, choice: 'Opción A' });
  return factory;
};
const writes = (text: string, rules = [rule]) => async (cwd: string): Promise<Output<'contracts'>> => {
  await write(cwd, { 'src/contracts/reglas.js': text });
  return { summary: 'Protege la base', rules, unchecked: ['El costo mensual'], later: [] };
};

test('una regla llega a la persona solo si detecta a quien la rompe y deja pasar a quien la cumple', async () => {
  const factory = await chosen(writes(RULE));
  await factory.advance();
  const state = await factory.deps.store.state(config);
  const pending = findMissing(state).person[0];
  assert.ok(pending?.action.kind === 'review-contracts');
  assert.match(decisionText(state, pending.action, []), /Solo src\/datos usa la base[^]*te toca cuidar:\n- El costo mensual/);
  const names = await git(factory.repo, 'ls-tree', '-r', '--name-only', 'factory/D001');
  assert.doesNotMatch(names, /ejemplo/, 'los ejemplos no llegan al proyecto');
});

test('una regla que no se dispara, que molesta o que usa un archivo real se devuelve', async (t) => {
  const cases: readonly (readonly [string, string, typeof rule, RegExp])[] = [
    ['no se dispara', RULE.replace('base\\.js', 'nunca'), rule, /no detecta su propio ejemplo/],
    ['molesta', RULE, { ...rule, respects: rule.breaks }, /también rechaza el ejemplo que la cumple/],
    ['archivo real', RULE, { ...rule, file: 'src/index.js' }, /ya existe/],
  ];
  await Promise.all(cases.map(([name, text, given, problem]) => t.test(name, async () => {
    await assert.rejects((await chosen(writes(text, [given]), 1)).advance(), problem);
  })));
});

test('el motivo del rechazo llega al siguiente intento', async () => {
  const factory = await chosen((cwd, call) => writes(call === 0 ? RULE.replace('base\\.js', 'nunca') : RULE)(cwd));
  await factory.advance();
  assert.match(factory.calls.filter(({ step }) => step === 'contracts')[1]?.text ?? '', /no detecta su propio ejemplo/);
});

test('una de las opciones usa lo que ya hay, y la persona ve qué tendría que mantener', async () => {
  const start = async (proposal: ReturnType<typeof design>): Promise<Factory> => {
    const factory = await newFactory({ spec: asking('architecture'), design: () => proposal });
    await factory.request();
    return factory;
  };
  await assert.rejects((await start(design('src/index.js', 'Redis'))).advance(), /Todas las opciones agregan piezas nuevas/);

  const mixed = design('src/index.js');
  const factory = await start({ ...mixed, options: mixed.options.map((option, index) => ({ ...option, newPieces: index === 1 ? ['Redis'] : [] })) });
  await factory.advance();
  const state = await factory.deps.store.state(config);
  const pending = findMissing(state).person[0];
  assert.ok(pending !== undefined);
  assert.match(decisionText(state, pending.action, []), /mantener: ninguna[^]*mantener: Redis[^]*Más de mil al día/);
});

const GUARD = (zone: string, forbidden: string) => `import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
const src = join(import.meta.dirname, '..', '..', 'src');
test('regla', () => {
  const bad = readdirSync(src, { recursive: true }).map(String).filter((name) => name.endsWith('.js') && ${zone}.test(name) && ${forbidden}.test(readFileSync(join(src, name), 'utf8')));
  assert.deepEqual(bad, []);
});
`;
const RULES: Readonly<Record<string, { good: string; weak: string; missed: readonly string[] }>> = {
  'contratos-floreria': {
    good: GUARD('/^pantallas/', String.raw`/(?:from|import)\s*\(?\s*['"][^'"]*\/datos\//`),
    weak: GUARD('/^pantallas/', String.raw`/from '\.\.\/datos\//`),
    missed: ['mal-dinamico', 'mal-subcarpeta'],
  },
  'contratos-veterinaria': {
    good: GUARD('/^(?!mensajes)/', String.raw`/(?:from|import)\s*\(?\s*['"](?:node:)?https?['"]|\bfetch\(/`),
    weak: GUARD('/^(?!mensajes)/', String.raw`/from 'node:https'/`),
    missed: ['mal-fetch', 'mal-sin-prefijo', 'mal-dinamico'],
  },
};
const lab = fileLab(join(import.meta.dirname, '..', '..'), config, () => undefined);

test('cada caso distingue unas buenas reglas de unas débiles', async (t) => {
  const items = await lab.cases('contracts');
  assert.deepEqual(items.map(({ name }) => name).sort(), Object.keys(RULES));
  const passed = async (item: EvalCase, text: string): Promise<string[]> => {
    const agents = { spentUsd: () => 0, ask: async (_: string, __: unknown, cwd: string) => {
      await write(cwd, { 'tests/arquitectura/regla.test.js': text });
      return { summary: 'Regla', rules: [], unchecked: [] };
    } } as unknown as Agents;
    const delivery = await attempt(item, agents, { lab, config, log: () => undefined });
    return item.checks.filter((check) => check.kind === 'program' && passesProgram(check, delivery ?? {})).map(({ id }) => id);
  };
  await Promise.all(items.map((item) => t.test(item.name, async () => {
    const { good, weak, missed } = RULES[item.name] ?? { good: '', weak: '', missed: [] };
    const ids = item.checks.map(({ id }) => id);
    assert.deepEqual(await passed(item, good), ids);
    assert.deepEqual(await passed(item, weak), ids.filter((id) => !missed.includes(id)));
  })));
});

test('los casos de diseño piden cosas opuestas: usar lo que hay y no usarlo', async () => {
  const items = await lab.cases('design');
  assert.deepEqual(items.map(({ reserved }) => reserved).sort(), [false, true]);
  for (const item of items) for (const { id } of judged(item)) assert.deepEqual(item.samples.map(({ answers }) => answers[id]).sort(), ['no', 'yes']);
});
