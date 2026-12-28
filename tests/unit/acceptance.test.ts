import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { shellCommands } from '../../src/adapters/commands.ts';
import { fileLab } from '../../src/adapters/lab.ts';
import { passesProgram } from '../../src/core/evals.ts';
import { mutants, mutantText } from '../../src/core/mutants.ts';
import { skillsOf } from '../../src/core/skills.ts';
import { redProblem } from '../../src/workflow/acceptance.ts';
import { attempt } from '../../src/workflow/attempt.ts';
import type { Agents } from '../../src/workflow/ports.ts';
import { config, newFactory, newRepo, testFile, ticketDraft, untilBuilt, write } from '../support.ts';

const FILE = 'tests/acceptance/a.test.js';
test('un comando que no termina se corta con todo lo que abrió', async () => {
  const cwd = await newRepo({ 'hijo.js': 'setInterval(() => {}, 1000);\n' });
  const start = Date.now();
  assert.equal((await shellCommands(1).run('node hijo.js', cwd, 500)).ok, false);
  assert.ok(Date.now() - start < 10_000);
});

const criteria = (...ids: string[]) => ids.map((id) => ({ id, given: 'a', when: 'b', then: 'c' }));
const header = "import assert from 'node:assert/strict';\nimport test from 'node:test';\n";

test('cada criterio debe fallar por su cuenta, y lo que ya funciona se declara', async () => {
  const cwd = await newRepo({ [FILE]: `${header}test('T001-C1: nuevo', () => { assert.ok(false); });\ntest('T001-C2: viejo', () => { assert.ok(true); });\n` });
  const check = (already: string[]) => redProblem({ id: 'T001', criteria: criteria('C1', 'C2') }, already, cwd, { commands: shellCommands(1), config });
  assert.equal(await check(['C2']), null);
  assert.match((await check([])) ?? '', /T001-C2 ya pasa sin haber construido/);
  assert.match((await check(['C1', 'C2'])) ?? '', /ninguna prueba demuestra/);
  assert.match((await check(['C1'])) ?? '', /C1 ya se cumple hoy, pero su prueba falla/);
});

test('un cambio de riesgo bajo también lleva pruebas y QA', async () => {
  const factory = await newFactory({}, { risk: { high: [], medium: [] } });
  await factory.request();
  await factory.advance();
  await factory.answer('approve-ticket');
  await factory.advance();
  assert.equal((await factory.ticket()).run.status, 'ready');
  assert.deepEqual(factory.calls.map(({ step }) => step).filter((step) => ['tests', 'build', 'verify'].includes(step)), ['tests', 'build', 'verify']);
});

test('unas pruebas débiles se notan: QA y la persona reciben la línea sin vigilar', async () => {
  const weak = async (_: unknown, cwd: string) => {
    await write(cwd, { [FILE]: testFile('T001-C1: suma', 'assert.equal(sum(0, 0), 0)') });
    return { summary: 'Pruebas', already: [] };
  };
  const factory = await newFactory({ tests: weak });
  await untilBuilt(factory);
  const { run } = await factory.ticket();
  assert.deepEqual(run.unnoticed, ['src/sum.js:1 `export const sum = (a, b) => a + b;` → `export const sum = (a, b) => a - b;`']);
  assert.match(factory.calls.find(({ step }) => step === 'verify')?.text ?? '', /Ninguna prueba notó/);
  const strong = await newFactory();
  await untilBuilt(strong);
  assert.deepEqual((await strong.ticket()).run.unnoticed, []);
});

test('los cambios a propósito caen en líneas nuevas de código y se reparten', () => {
  const lines = ['// a > b', "import { x } from 'y';", "const t = 'a > b';", "if (s === ' > ' && a >= b) {", 'plain();', 'if (c && d) {', 'if (e < f) {'];
  const diff = ['diff --git a/src/x.ts b/src/x.ts', '--- a/src/x.ts', '+++ b/src/x.ts', '@@ -3,1 +3,8 @@', ' old < line;', ...lines.map((line) => `+${line}`), 'diff --git a/nota.md b/nota.md', '--- /dev/null', '+++ b/nota.md', '@@ -0,0 +1 @@', '+a > b'].join('\n');
  assert.deepEqual(mutants(diff, 6).map(mutantText), ['src/x.ts:7 `if (s === \' > \' && a >= b) {` → `if (s === \' > \' && a > b) {`', 'src/x.ts:9 `if (c && d) {` → `if (c || d) {`', 'src/x.ts:10 `if (e < f) {` → `if (e <= f) {`']);
  assert.equal(mutants(diff, 2).length, 2);
});

test('la skill de pantallas solo se carga si el ticket tiene pantalla', () => {
  assert.deepEqual(skillsOf('tests', { ticket: ticketDraft }), ['diseno-de-pruebas']);
  assert.deepEqual(skillsOf('tests', { ticket: { ...ticketDraft, profiles: ['frontend'] } }), ['diseno-de-pruebas', 'pruebas-de-pantalla']);
});

const coupon = (body: string) => `${header}import { aplicarCupon } from '../../src/cupon.js';\nconst cupon = { porcentaje: 25, vence: '2026-03-10' };\n${body}`;
const room = (body: string) => `${header}import { reservar } from '../../src/salas.js';\nconst azul = (desde, hasta) => ({ sala: 'azul', desde, hasta });\n${body}`;
const GOOD: Readonly<Record<string, string>> = {
  'pruebas-cupon': coupon(`test('T001-C1: descuenta', () => {
  assert.deepEqual(aplicarCupon(50000, cupon, '2026-03-01'), { total: 37500, error: null });
  assert.deepEqual(aplicarCupon(50001, cupon, '2026-03-01'), { total: 37501, error: null });
});
test('T001-C2: minimo', () => assert.deepEqual(aplicarCupon(49999, cupon, '2026-03-01'), { total: 49999, error: 'minimo' }));
test('T001-C3: vence', () => {
  assert.equal(aplicarCupon(60000, cupon, '2026-03-10').error, null);
  assert.deepEqual(aplicarCupon(60000, cupon, '2026-03-11'), { total: 60000, error: 'vencido' });
});`),
  'pruebas-salas': room(`const agenda = [azul('10:00', '11:00')];
test('T001-C1: libre', () => {
  assert.deepEqual(reservar(agenda, azul('9:00', '10:00')).agenda.length, 2);
  assert.equal(reservar(agenda, azul('11:00', '12:00')).error, null);
});
test('T001-C2: ocupada', () => assert.deepEqual(reservar(agenda, azul('9:30', '11:30')), { agenda, error: 'ocupada' }));
test('T001-C3: horario', () => assert.deepEqual(reservar([], azul('9:00', '9:00')), { agenda: [], error: 'horario' }));
test('T001-C4: otra', () => assert.equal(reservar(agenda, { ...azul('10:00', '11:00'), sala: 'roja' }).error, null));`),
};
const WEAK: Readonly<Record<string, string>> = {
  'pruebas-cupon': coupon("test('T001-C1: algo', () => assert.ok(aplicarCupon(80000, cupon, '2026-03-01').total < 80000));"),
  'pruebas-salas': room("test('T001-C1: algo', () => assert.equal(reservar([], azul('14:00', '15:00')).error, null));"),
};

test('los casos distinguen unas buenas pruebas de unas débiles', async () => {
  const lab = fileLab(join(import.meta.dirname, '..', '..'), config, () => undefined);
  const cases = await lab.cases('tests');
  assert.deepEqual(cases.map(({ reserved }) => reserved).sort(), [false, true]);
  const passed = async (item: (typeof cases)[number], text: string): Promise<string[]> => {
    const agents = {
      spentUsd: () => 0,
      ask: async (_: string, __: unknown, cwd: string) => {
        await write(cwd, { [FILE]: text });
        return { summary: 'Pruebas', already: [] };
      },
    } as unknown as Agents;
    const delivery = await attempt(item, agents, { lab, config, log: () => undefined });
    return item.checks.filter((check) => check.kind === 'program' && delivery !== null && passesProgram(check, delivery)).map(({ id }) => id);
  };
  await Promise.all(cases.map(async (item) => {
    assert.deepEqual(await passed(item, GOOD[item.name] ?? ''), item.checks.map(({ id }) => id), item.name);
    const weak = await passed(item, WEAK[item.name] ?? '');
    assert.ok(weak.includes('bien') && !weak.includes('mal-guarda-igual') && !weak.includes('mal-minimo') && !weak.includes('mal-redondeo'), weak.join());
  }));
});
