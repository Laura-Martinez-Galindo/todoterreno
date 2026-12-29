import assert from 'node:assert/strict';
import test from 'node:test';
import { git } from '../../src/adapters/git.ts';
import { reviewable } from '../../src/core/changes.ts';
import { configSchema } from '../../src/core/config.ts';
import { scriptsProblem } from '../../src/core/controls.ts';
import { findMissing } from '../../src/core/detector.ts';
import { builderPaths, editRules, filesOutside } from '../../src/core/policy.ts';
import { decisionText } from '../../src/core/present.ts';
import { reject } from '../../src/workflow/release.ts';
import type { Remote } from '../../src/workflow/ports.ts';
import { config, delivery, newFactory, RIGHT, ticketDraft, untilBuilt, WRONG, write } from '../support.ts';

const remote: Remote = { requireCurrent: () => Promise.resolve(), push: () => Promise.resolve(), openPull: () => Promise.resolve('x'), checks: () => Promise.resolve({ state: 'pass', detail: '' }), pin: () => Promise.resolve(new Map()) };

test('el constructor no toca lo que decide los controles, salvo que lo nombre su ticket', () => {
  const open = configSchema.parse({ ...config, charter: 'ficha.md', style: 'DESIGN.md', profiles: { backend: { paths: ['**'], skills: [] } } });
  const files = ['tsconfig.json', 'app/tsconfig.build.json', 'vitest.config.ts', '.npmrc', 'CLAUDE.md', 'ficha.md', 'DESIGN.md', 'package.json', 'src/a.ts'];
  assert.deepEqual(filesOutside(files, builderPaths(open, 'backend')), files.slice(0, 7));
  assert.deepEqual(filesOutside(['tsconfig.json', 'vitest.config.ts'], builderPaths(open, 'backend', ['tsconfig.json'])), ['vitest.config.ts']);
  assert.ok(editRules([builderPaths(open, 'backend').join(', ')]).deny.includes('Edit(**/vitest.config.*)'));
});

test('agregar un comando a package.json se puede; cambiar uno que ya existe, no', () => {
  const manifest = (scripts: object): string => JSON.stringify({ scripts });
  assert.equal(scriptsProblem(manifest({ test: 'vitest' }), manifest({ test: 'vitest', datos: 'node datos.js' })), null);
  assert.match(scriptsProblem(manifest({ test: 'vitest', lint: 'eslint .' }), manifest({ test: 'true' })) ?? '', /test, lint/);
  assert.match(scriptsProblem(manifest({ test: 'vitest' }), 'roto') ?? '', /test/);
  assert.equal(scriptsProblem('', manifest({ test: 'vitest' })), null);
});

test('quien revisa recibe todos los archivos de un cambio grande, no solo el final', () => {
  const part = (path: string, body: string): string => `diff --git a/${path} b/${path}\n${body}\n`;
  const { text, cut } = reviewable(part('app/cobrar.js', '+cobrar') + part('datos.js', '+x\n'.repeat(5000)) + part('package-lock.json', '+y\n'.repeat(50_000)), 2000);
  assert.match(text, /\+cobrar/);
  assert.match(text, /package-lock\.json\n\[archivo que escribe una herramienta/);
  assert.match(text, /abre datos\.js/);
  assert.deepEqual(cut, ['datos.js']);
  assert.ok(text.length < 2300);
});

test('si la sesión se corta, sigue desde donde iba sin repetir las pruebas ni olvidar el fallo', async () => {
  const cut: (string | null)[] = ['build', 'verify'];
  const factory = await newFactory({
    build: async (_, cwd, call) => {
      if (call > 0 && cut[0] === 'build') { cut.shift(); throw new Error('usage limit reached'); }
      await write(cwd, { 'src/sum.js': call === 0 ? WRONG : RIGHT });
      return delivery;
    },
  });
  const { agents } = factory.deps;
  const ask: typeof agents.ask = (step, ...rest) => {
    if (step === 'verify' && cut[0] === 'verify') { cut.shift(); return Promise.reject(new Error('tiempo agotado')); }
    return agents.ask(step, ...rest);
  };
  Object.assign(factory.deps, { agents: { ...agents, ask } });
  await assert.rejects(untilBuilt(factory), /usage limit/);
  assert.equal((await factory.ticket()).run.status, 'cut');
  await assert.rejects(factory.advance(), /tiempo agotado/);
  await factory.advance();
  const { run } = await factory.ticket();
  assert.deepEqual([run.status, run.round, run.failures.length], ['ready', 1, 1]);
  const steps = factory.calls.map(({ step }) => step);
  assert.deepEqual([steps.filter((step) => step === 'tests').length, steps.filter((step) => step === 'build').length], [1, 3]);
  assert.match(factory.calls.filter(({ step }) => step === 'build')[2]?.text ?? '', /T001-C1: suma/);
});

test('si GitHub rechaza la subida, el cambio no queda como unido aquí', async () => {
  const factory = await newFactory();
  await untilBuilt(factory);
  Object.assign(factory.deps, { remote: { ...remote, push: () => Promise.reject(new Error('protected branch')) } });
  await assert.rejects(factory.answer('review-ticket'), /protected/);
  assert.equal((await factory.ticket()).merged, false);
});

test('la persona puede devolver lo publicado, y después se le avisa si volvería a salir', async () => {
  const release = configSchema.shape.release.parse({ production: { run: 'p {commit}', url: 'https://flor.test/', version: null, rollback: 'v {commit}' } });
  const factory = await newFactory({
    tickets: (_, __, call) => ({ tickets: [{ ...ticketDraft, title: `Sumar ${call}` }] }),
    build: async (_, cwd, call) => { await write(cwd, { 'src/sum.js': RIGHT, [`src/v${call}.js`]: 'export {};\n' }); return delivery; },
    tests: async ({ ticket: { id } }, cwd) => {
      const file = `src/v${Number(id.slice(1)) - 1}.js`;
      await write(cwd, { [`tests/acceptance/${id}.test.js`]: `import test from 'node:test';\nimport { readFileSync } from 'node:fs';\ntest('${id}-C1: suma', () => { readFileSync('${file}'); });\n` });
      return { summary: 'Pruebas', already: [], offScreen: [], later: [] };
    },
  }, { release });
  const { store } = factory.deps;
  const real = store.state.bind(store);
  Object.assign(store, { state: async (given: typeof config) => ({ ...(await real(given)), pipeline: { missing: [], draft: null } }) });
  Object.assign(factory.deps, { remote, publisher: { publish: () => Promise.resolve(null), rollback: () => Promise.resolve(null) } });
  const deliver = async (): Promise<void> => { await untilBuilt(factory); await factory.answer('review-ticket'); };
  for (let count = 0; count < 2; count++) { await deliver(); await factory.answer('publish'); }
  await reject('No deja pagar', factory.deps);
  await factory.answer('rollback');
  assert.equal((await store.state(factory.deps.config)).releases.at(-1)?.status, 'reverted');
  await deliver();
  const state = await store.state(factory.deps.config);
  const next = findMissing(state).person.find(({ action }) => action.kind === 'publish');
  assert.ok(next !== undefined);
  assert.match(decisionText(state, next.action, []), /vuelve a publicar T002, que ya se devolvió en R002: La persona la rechazó: No deja pagar/);
  assert.ok((await git(factory.repo, 'ls-tree', '--name-only', 'HEAD', 'src/')).includes('src/v1.js'));
});
