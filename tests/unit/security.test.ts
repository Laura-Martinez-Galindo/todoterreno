import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { claudeArguments } from '../../src/adapters/arguments.ts';
import { loadInstructions } from '../../src/adapters/claude.ts';
import { git, gitWorkspace } from '../../src/adapters/git.ts';
import { type Input, InvalidDelivery, type Output } from '../../src/core/handoffs.ts';
import { decisionText } from '../../src/core/present.ts';
import type { Attack } from '../../src/core/security.ts';
import { skillsOf } from '../../src/core/skills.ts';
import { defend } from '../../src/workflow/defense.ts';
import { attackProblem } from '../../src/workflow/review.ts';
import { assault, audited, config, delivery, newFactory, RIGHT, type Script, specDraft, ticketDraft, untilBuilt, write } from '../support.ts';

const high = { files: ['src/pagos/cobro.js', 'src/sum.js'] };
const OPEN = 'export const charge = (amount) => amount;\n';
const CLOSED = 'export const charge = (amount) => Math.max(0, amount);\n';
const TESTS = 'tests/acceptance/ataques.test.js';
const attackTests = (attack: string, use: string, prefix = 'T001-') => `import assert from 'node:assert/strict';
import test from 'node:test';
import { charge } from '../../src/pagos/cobro.js';
test('${prefix}A1: no cobra negativos', () => { ${attack} });
test('${prefix}U1: cobra lo normal', () => { ${use} });
`;
const GOOD = attackTests('assert.ok(charge(-7) >= 0);', 'assert.equal(charge(7), 7);');
const negative: Attack = { category: 'negocio', goal: 'Cobrar un valor negativo', steps: 'charge(-5)', result: 'broke', evidence: 'Devolvió -5', screenshots: [] };
const defense: Output<'defend'> = { defenses: [{ breach: 'A1', cause: 'No hay un mínimo', defense: 'Rechazar valores negativos en charge', siblings: ['src/sum.js'] }], later: [], refuted: [] };

const live = { liveAttack: true };
const risky = (script: Script): Script => ({
  spec: () => ({ ...specDraft, ...high }),
  tickets: () => ({ tickets: [{ ...ticketDraft, ...high }] }),
  build: async (_, cwd, call) => {
    await write(cwd, { 'src/sum.js': RIGHT, 'src/pagos/cobro.js': call === 0 ? OPEN : CLOSED });
    return delivery;
  },
  attack: (_, __, call) => (call === 0 ? assault(negative) : assault()),
  ...script,
});

test('rojo abre el hueco, azul lo vuelve prueba, el constructor lo cierra y rojo lo repite', async () => {
  const factory = await newFactory(risky({
    defend: async (_, cwd) => {
      await write(cwd, { [TESTS]: GOOD });
      return defense;
    },
  }), live);
  await untilBuilt(factory);
  const { run } = await factory.ticket();
  assert.equal(run.status, 'ready', run.reason);
  assert.deepEqual(factory.calls.map(({ step }) => step).slice(-9), ['build', 'verify', 'audit', 'attack', 'defend', 'build', 'verify', 'audit', 'attack']);
  assert.equal(run.failures[0]?.source, 'equipo rojo');
  const retry = factory.calls.filter(({ step }) => step === 'build')[1]?.text ?? '';
  assert.match(retry, /charge\(-5\)[\s\S]*Defensa propuesta: Rechazar valores negativos[\s\S]*src\/sum\.js/);
  assert.match(factory.calls.at(-1)?.text ?? '', /## previous[\s\S]*id: A1/);
  assert.match(await git(factory.repo, 'show', `factory/T001:${TESTS}`), /T001-A1/);
  assert.equal(await git(factory.repo, 'show', 'factory/T001:src/pagos/cobro.js'), CLOSED);
  const state = await factory.deps.store.state(factory.deps.config);
  assert.match(decisionText(state, { kind: 'review-ticket', id: 'T001' }, []), /Huecos de seguridad que se confirmaron y ya se cerraron:\n- negocio: Cobrar[\s\S]*permisos \(resistió\)/);
});

test('si el equipo rojo no pudo atacar, no se insiste y la persona lo ve antes de aprobar', async () => {
  const blocked = { attacks: assault().attacks.map((item) => ({ ...item, result: 'untested' as const })) };
  for (const attack of [() => blocked, () => { throw new InvalidDelivery('No respondió'); }]) {
    const factory = await newFactory(risky({ attack }), live);
    await untilBuilt(factory);
    const { run } = await factory.ticket();
    assert.equal(run.status, 'ready', run.reason);
    assert.equal(factory.calls.filter(({ step }) => step === 'attack').length, 1);
    const state = await factory.deps.store.state(factory.deps.config);
    assert.match(decisionText(state, { kind: 'review-ticket', id: 'T001' }, []), /no atacó la aplicación abierta/);
  }
});

test('un arreglo que no cierra el hueco no llega a QA: lo detiene la prueba del equipo azul', async () => {
  const factory = await newFactory(risky({
    defend: async (_, cwd) => {
      await write(cwd, { [TESTS]: GOOD });
      return defense;
    },
    build: async (_, cwd, call) => {
      await write(cwd, { 'src/sum.js': RIGHT, 'src/pagos/cobro.js': [OPEN, OPEN.replace('=> amount', '=> (amount === -5 ? 0 : amount)'), CLOSED][call] ?? CLOSED });
      return delivery;
    },
  }), live);
  await untilBuilt(factory);
  assert.deepEqual((await factory.ticket()).run.failures.map(({ source }) => source), ['equipo rojo', 'aceptación']);
  assert.equal(factory.calls.filter(({ step }) => step === 'verify').length, 2);
});

test('una prueba del equipo azul solo vale si repite el ataque y respeta el uso normal', async () => {
  const cases = [
    { files: { [TESTS]: attackTests('assert.ok(charge(7) >= 0);', 'assert.equal(charge(7), 7);') }, reason: /T001-A1 pasa con el hueco todavía abierto/ },
    { files: { [TESTS]: attackTests('assert.ok(charge(-7) >= 0);', 'assert.equal(charge(7), 0);') }, reason: /T001-U1 debe pasar hoy/ },
    { files: { [TESTS]: attackTests('', '', 'X-') }, reason: /Falta la prueba T001-A1/ },
    { files: { 'tests/acceptance/T001.test.js': GOOD }, reason: /Cambiaste pruebas que ya existían/ },
    { files: { [TESTS]: GOOD }, siblings: ['src/no-existe.js'], reason: /no-existe\.js no existe/ },
  ];
  const factory = await newFactory({}, {}, { 'src/pagos/cobro.js': OPEN, 'tests/acceptance/T001.test.js': "import test from 'node:test';\ntest('viejo', () => {});\n" });
  const head = await factory.deps.repository.head();
  const ticket = { ...ticketDraft, id: 'T001', spec: 'S001', after: [] };
  for (const { files, siblings = [], reason } of cases) {
    const logs: string[] = [];
    const script = await newFactory({
      defend: async (_: Input<'defend'>, cwd) => {
        await write(cwd, files);
        return { defenses: defense.defenses.map((item) => ({ ...item, siblings })) };
      },
    });
    const workspace = await gitWorkspace(factory.repo);
    const deps = { ...factory.deps, agents: script.deps.agents, log: (message: string) => logs.push(message) };
    const result = await defend(ticket, [{ ...negative, id: 'A1' }], { candidate: head, tests: head }, workspace, deps);
    await workspace.close();
    assert.match(logs.join('\n'), reason);
    assert.equal(result.tests, head);
    assert.match(result.detail, /charge\(-5\)/);
    assert.doesNotMatch(result.detail, /Defensa propuesta/);
  }
});

test('el equipo rojo no puede callar una categoría ni inventar una captura', () => {
  const { attacks } = assault();
  assert.equal(attackProblem(attacks, null), null);
  assert.match(attackProblem(attacks.slice(1), null) ?? '', /Falta decir qué pasó con: permisos/);
  assert.match(attackProblem(assault(negative).attacks, ['a.png']) ?? '', /no trae una captura/);
  assert.match(attackProblem(assault({ ...negative, screenshots: ['b.png'] }).attacks, ['a.png']) ?? '', /b\.png no existe/);
});

test('ninguno de los dos tiene terminal ni internet, y rojo no puede editar', async () => {
  const tools = (step: 'attack' | 'defend') => claudeArguments(step, '', config)[claudeArguments(step, '', config).indexOf('--tools') + 1];
  assert.equal(tools('attack'), 'Read,Glob,Grep');
  assert.equal(tools('defend'), 'Read,Glob,Grep,Edit,Write');
  assert.deepEqual(skillsOf('attack', { app: 'http://localhost:1' }), ['ataque', 'explorar-app']);
  const engine = join(import.meta.dirname, '..', '..');
  for (const step of ['attack', 'defend'] as const) assert.ok((await loadInstructions(engine, step, new Map(), { app: 'x' })).length < config.limits.instructionChars);
});

const weakness = { category: 'negocio' as const, file: 'src/pagos/cobro.js', line: OPEN.trim(), problem: 'No hay un mínimo.', harm: 'La tienda paga en lugar de cobrar', check: 'Cobrar -7 debe negarse' };

test('una sospecha del equipo rojo solo detiene el cambio si una prueba la confirma', async () => {
  const factory = await newFactory(risky({
    audit: (_, __, call) => (call === 0 ? audited(weakness) : audited()),
    defend: async (_, cwd) => {
      await write(cwd, { [TESTS]: GOOD });
      return defense;
    },
  }));
  await untilBuilt(factory);
  const { run } = await factory.ticket();
  assert.equal(run.status, 'ready', run.reason);
  assert.deepEqual(factory.calls.map(({ step }) => step).slice(-7), ['build', 'verify', 'audit', 'defend', 'build', 'verify', 'audit']);
  assert.match(factory.calls.find(({ step }) => step === 'defend')?.text ?? '', /## suspected\ntrue/);
  assert.match(await git(factory.repo, 'show', `factory/T001:${TESTS}`), /T001-A1/);
});

test('una sospecha descartada o sin comprobar no gasta otro intento del constructor', async () => {
  const cases = [
    { defend: () => ({ defenses: [], refuted: [{ breach: 'A1', why: 'Ya hay un mínimo', file: 'src/sum.js' }] }), notice: null },
    { defend: () => ({ defenses: [], refuted: [] }), notice: /Sospecha de seguridad que nadie pudo comprobar: La tienda paga/ },
  ];
  for (const { defend: reply, notice } of cases) {
    const factory = await newFactory(risky({ audit: () => audited(weakness), defend: reply }));
    await untilBuilt(factory);
    const { run } = await factory.ticket();
    assert.equal(run.status, 'ready', run.reason);
    assert.equal(factory.calls.filter(({ step }) => step === 'build').length, 1);
    if (notice === null) assert.ok(!run.notices.some((text) => text.includes('Sospecha')));
    else assert.match(run.notices.join(), notice);
  }
});

test('si nadie revisó la seguridad, la persona lo lee antes de aprobar', async () => {
  const factory = await newFactory(risky({ audit: () => audited({ ...weakness, line: 'esto no está en el archivo' }) }));
  await untilBuilt(factory);
  assert.match((await factory.ticket()).run.notices.join(), /NO REVISÓ ESTE CAMBIO/);
});
