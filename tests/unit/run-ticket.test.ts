import assert from 'node:assert/strict';
import test from 'node:test';
import { git } from '../../src/adapters/git.ts';
import { RIGHT, runScript, WRONG } from '../support.ts';

test('un cambio correcto termina en una rama propia y main queda igual', async () => {
  const { repo, result, builderSawTests } = await runScript({ builds: [{ 'src/sum.js': RIGHT }] });
  assert.equal(result.status, 'ready', result.reason);
  assert.equal(result.branch, 'factory/T001');
  assert.equal(await git(repo, 'show', 'factory/T001:src/sum.js'), RIGHT);
  assert.equal((await git(repo, 'rev-parse', 'main')).trim(), result.base);
  assert.equal(builderSawTests, false);
  assert.equal((await git(repo, 'worktree', 'list')).trim().split('\n').length, 1);
});

test('un error puesto a propósito nunca llega a una rama', async () => {
  const variants = ['a', 'b', 'c'].map((name) => ({ 'src/sum.js': `${WRONG}// ${name}\n` }));
  const { repo, result, builderTasks } = await runScript({ builds: variants });
  assert.equal(result.status, 'stopped');
  assert.equal(builderTasks.length, 3);
  assert.equal((await git(repo, 'branch', '--list', 'factory/*')).trim(), '');
});

test('el constructor recibe el fallo, lo corrige y el fallo queda registrado', async () => {
  const { result, builderTasks } = await runScript({ builds: [{ 'src/sum.js': WRONG }, { 'src/sum.js': RIGHT }] });
  assert.equal(result.status, 'ready', result.reason);
  assert.equal(result.failures.length, 1);
  assert.match(builderTasks[1] ?? '', /C1: suma/);
});

test('el constructor no puede escribir pruebas ni cambiar los controles', async () => {
  for (const path of ['tests/acceptance/sum.test.js', 'package.json', 'factory.config.json', '.github/workflows/check.yml']) {
    const { result } = await runScript({ builds: [{ 'src/sum.js': WRONG, [path]: '{}\n' }] });
    assert.equal(result.status, 'stopped', path);
    assert.match(result.reason, /no le corresponden/);
  }
});

test('el autor de pruebas no puede escribir la implementación', async () => {
  const { result } = await runScript({ tests: { 'src/sum.js': RIGHT }, builds: [{}] });
  assert.match(result.reason, /El autor de pruebas tocó archivos/);
});

test('una prueba que pasa antes de construir se rechaza', async () => {
  const empty = "import test from 'node:test';\ntest('C1: nada', () => {});\n";
  const { result, builderTasks } = await runScript({ tests: { 'tests/acceptance/sum.test.js': empty }, builds: [{}] });
  assert.match(result.reason, /no demuestran el cambio/);
  assert.equal(builderTasks.length, 0);
});

test('si el proyecto ya falla, no se gasta en agentes', async () => {
  for (const broken of [{ acceptance: 'node no-existe.js' }, { gate: 'node no-existe.js' }]) {
    const { result, builderTasks } = await runScript({ builds: [{}], ...broken });
    assert.match(result.reason, /ya falla sin el cambio/);
    assert.equal(builderTasks.length, 0);
  }
});

test('un fallo del verificador devuelve el trabajo al constructor', async () => {
  const finding = { criterion: 'C1', problem: 'Con textos concatena en vez de sumar', reproduction: 'sum("2", 3) devuelve "23"' };
  const { result, builderTasks } = await runScript({
    builds: [{ 'src/sum.js': RIGHT }, { 'src/sum.js': `// v2\n${RIGHT}` }],
    findings: [[finding], []],
  });
  assert.equal(result.status, 'ready', result.reason);
  assert.match(builderTasks[1] ?? '', /concatena/);
});

test('si el cambio toca una zona de más riesgo que la aprobada, se detiene', async () => {
  const { result } = await runScript({ builds: [{ 'src/sum.js': RIGHT, 'src/pagos/cobro.js': 'export {};\n' }] });
  assert.match(result.reason, /riesgo high y se aprobó como medium/);
});
