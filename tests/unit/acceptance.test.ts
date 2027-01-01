import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { shellCommands } from '../../src/adapters/commands.ts';
import { mutants, mutantText } from '../../src/core/mutants.ts';
import { skillsOf } from '../../src/core/skills.ts';
import { missingTool } from '../../src/core/tooling.ts';
import { redProblem, writeTests } from '../../src/workflow/acceptance.ts';
import { cleanEnv } from '../../src/adapters/process.ts';
import { gitWorkspace } from '../../src/adapters/git.ts';
import { outsideProblem } from '../../src/workflow/gates.ts';
import { config, newFactory, newRepo, testFile, ticketDraft, untilBuilt, write } from '../support.ts';

const FILE = 'tests/acceptance/a.test.js';
test('no se espera a un programa que el comando dejó abierto', async () => {
  const cwd = await newRepo({ 'deja.js': "import { spawn } from 'node:child_process';\nconsole.log('listo');\nspawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'inherit', detached: true }).unref();\n" });
  const start = Date.now();
  assert.deepEqual(await shellCommands(1, cleanEnv([])).run('node deja.js', cwd), { ok: true, output: 'listo' });
  assert.ok(Date.now() - start < 15_000);
});

test('un comando que no termina se corta con todo lo que abrió', async () => {
  const cwd = await newRepo({ 'hijo.js': 'setInterval(() => {}, 1000);\n' });
  const start = Date.now();
  assert.equal((await shellCommands(1, cleanEnv([])).run('node hijo.js', cwd, { timeoutMs: 500 })).ok, false);
  assert.ok(Date.now() - start < 10_000);
});

const criteria = (...ids: string[]) => ids.map((id) => ({ id, given: 'a', when: 'b', then: 'c' }));
const header = "import assert from 'node:assert/strict';\nimport test from 'node:test';\n";

test('cada criterio debe fallar por su cuenta, y lo que ya funciona se declara', async () => {
  const cwd = await newRepo({ [FILE]: `${header}test('T001-C1: nuevo', () => { assert.ok(false); });\ntest('T001-C2: viejo', () => { assert.ok(true); });\n` });
  const check = (already: string[]) => redProblem({ id: 'T001', criteria: criteria('C1', 'C2') }, already, cwd, { commands: shellCommands(1, cleanEnv([])), config });
  assert.equal(await check(['C2']), null);
  assert.match((await check([])) ?? '', /T001-C2 ya pasa sin haber construido/);
  assert.match((await check(['C1', 'C2'])) ?? '', /ninguna prueba demuestra/);
  assert.match((await check(['C1'])) ?? '', /T001-C1 ya se cumple hoy, pero su prueba falla/);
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

test('un ticket con pantalla exige pruebas E2E de lo que se ve, y el autor sabe dónde van', async () => {
  const e2e = ['tests/acceptance/e2e/**'];
  const run = async (files: Record<string, string>, offScreen: string[]) => {
    const factory = await newFactory(
      {
        tickets: () => ({ tickets: [{ ...ticketDraft, profiles: ['backend', 'frontend'] }] }),
        tests: async (_, cwd) => {
          await write(cwd, files);
          return { summary: 'Pruebas', already: [], offScreen };
        },
        build: () => { throw new Error('llegó a construir'); },
        replan: ({ reason }) => { throw new Error(reason); },
      },
      { acceptance: { ...config.acceptance, e2e } },
    );
    const error = await untilBuilt(factory).then(() => '', (found: unknown) => String(found));
    assert.match(factory.calls.find(({ step }) => step === 'tests')?.text ?? '', /## folders[\s\S]*tests\/acceptance\/\*\*[\s\S]*## e2e/);
    return error;
  };
  const body = testFile('T001-C1: suma', 'assert.equal(sum(2, 3), 5)', '../../../src/sum.js');
  assert.match(await run({ [FILE]: testFile('T001-C1: suma', 'assert.equal(sum(2, 3), 5)') }, []), /Falta la prueba E2E de T001-C1/);
  assert.match(await run({ [FILE]: testFile('T001-C1: suma', 'assert.equal(sum(2, 3), 5)') }, ['C1']), /al menos un criterio/);
  assert.match(await run({ 'tests/acceptance/e2e/a.test.js': body }, []), /llegó a construir/);
});

test('lo escrito fuera de su carpeta se deshace, y lo demás se conserva', async () => {
  const repo = await newRepo({ 'src/a.js': 'original\n' });
  const workspace = await gitWorkspace(repo);
  const cwd = await workspace.open('HEAD');
  await write(cwd, { 'src/a.js': 'cambiado\n', 'tests/b.test.js': 'nuevo\n', [FILE]: 'bien\n' });
  assert.match((await outsideProblem(workspace, cwd, ['tests/acceptance/**'])) ?? '', /src\/a\.js, tests\/b\.test\.js.*tests\/acceptance/);
  assert.deepEqual(await workspace.changed(cwd), [FILE]);
  assert.equal(await outsideProblem(workspace, cwd, ['tests/acceptance/**']), null);
  await workspace.close();
});

test('unas pruebas débiles se notan: QA y la persona reciben la línea sin vigilar', async () => {
  const weak = async (_: unknown, cwd: string) => {
    await write(cwd, { [FILE]: testFile('T001-C1: suma', 'assert.equal(sum(0, 0), 0)') });
    return { summary: 'Pruebas', already: [], offScreen: [] };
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

test('unas pruebas que el proyecto no corre se devuelven con el comando, no como si ya pasaran', async () => {
  const reasons: string[] = [];
  const factory = await newFactory({
    tests: async (_, cwd, call) => {
      if (call > 0) await rm(join(cwd, 'tests/acceptance/T001.e2e.js'), { force: true });
      await write(cwd, { [call === 0 ? 'tests/acceptance/T001.e2e.js' : 'tests/acceptance/T001.test.js']: testFile('T001-C1: suma', 'assert.equal(sum(2, 3), 5)') });
      return { summary: 'Listas', already: [], offScreen: [], later: [] };
    },
  });
  const { agents } = factory.deps;
  const ask: typeof agents.ask = (step, input, cwd, reject, browser) => agents.ask(step, input, cwd, async (output) => {
    const reason = (await reject?.(output)) ?? null;
    if (reason !== null) reasons.push(reason);
    return reason;
  }, browser);
  const deps = { ...factory.deps, agents: { ...agents, ask } };
  const ticket = { ...ticketDraft, id: 'T001', spec: 'S001', after: [] };
  const workspace = await deps.workspace();
  const base = await deps.repository.head();
  await assert.rejects(writeTests(ticket, [], base, workspace, deps), /no corre tests\/acceptance\/T001\.e2e\.js/);
  assert.match(reasons[0] ?? '', /node --test/);
  await writeTests(ticket, [], base, workspace, deps);
  assert.equal(reasons.length, 1);
  await workspace.close();
});

test('un archivo de ayuda no es una prueba, y uno que el autor ya borró no se vuelve a reclamar', async () => {
  const reasons: (string | null)[] = [];
  const factory = await newFactory();
  const deliver = async (cwd: string, files: Record<string, string>, reject: ((output: object) => Promise<string | null>)): Promise<void> => {
    await write(cwd, files);
    reasons.push(await reject({ summary: 'Listas', already: [], offScreen: [], later: [] }));
  };
  const ask = async (_: string, __: unknown, cwd: string, reject: (output: object) => Promise<string | null>): Promise<object> => {
    const good = testFile('T001-C1: suma', 'assert.equal(sum(two, 3), 5)').replace('import test', "import { two } from './ayuda.js';\nimport test");
    await deliver(cwd, { 'tests/acceptance/T001.js': good }, reject);
    await rm(join(cwd, 'tests/acceptance/T001.js'));
    await deliver(cwd, { 'tests/acceptance/T001.test.js': good, 'tests/acceptance/ayuda.js': 'export const two = 2;\n' }, reject);
    return {};
  };
  const deps = { ...factory.deps, agents: { ...factory.deps.agents, ask: ask as unknown as typeof factory.deps.agents.ask } };
  const workspace = await deps.workspace();
  await writeTests({ ...ticketDraft, id: 'T001', spec: 'S001', after: [] }, [], await deps.repository.head(), workspace, deps);
  await workspace.close();
  assert.match(reasons[0] ?? '', /no corre tests\/acceptance\/T001\.js/);
  assert.equal(reasons[1], null);
});

test('que falte una herramienta no demuestra que falte el cambio', () => {
  assert.match(missingTool("Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'playwright' imported from /x/a.js") ?? '', /«playwright»/);
  assert.match(missingTool("Cannot find module '@playwright/test' from 'a.test.ts'") ?? '', /«@playwright\/test»/);
  assert.equal(missingTool("Cannot find module '/tmp/x/src/sum.js' imported from /tmp/x/tests/a.test.js"), null);
  assert.equal(missingTool("Cannot find module '../src/sum' from 'a.test.ts'"), null);
  assert.match(missingTool("sh: 1: vitest: not found") ?? '', /«vitest»/);
});

test('si un ticket se detiene dos veces por lo mismo, deja de gastar y te pregunta', async () => {
  const factory = await newFactory({
    build: () => ({ summary: 'Nada', doubts: [], contractChange: null, blocked: null, later: [] }),
    replan: ({ ticket: { criteria, misuse, title, problem, requirements, interfaces, outOfScope, files, profiles, risk } }) => ({ ticket: { criteria, misuse, title, problem, requirements, interfaces, outOfScope, files, profiles, risk }, question: null }),
  }, { risk: { high: [], medium: [] } });
  await factory.request();
  await factory.advance();
  await factory.answer('approve-ticket');
  await factory.advance();
  await factory.answer('approve-ticket');
  const missing = await factory.advance();
  assert.deepEqual(missing.person.map(({ action }) => action.kind), ['unstick']);
  assert.equal(factory.calls.filter(({ step }) => step === 'replan').length, 1);
  await factory.answer('unstick', { accept: false, correction: 'Usa src/sum.js' });
  await factory.advance();
  assert.match(factory.calls.findLast(({ step }) => step === 'replan')?.text ?? '', /La persona dice: Usa src\/sum\.js/);
});
