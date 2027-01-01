import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { brainOf } from '../../src/core/models.ts';
import { claudeArguments } from '../../src/adapters/arguments.ts';
import { loadInstructions } from '../../src/adapters/claude.ts';
import { failureReason } from '../../src/adapters/stream.ts';
import { versionProblem } from '../../src/adapters/doctor.ts';
import { isPublic } from '../../src/adapters/links.ts';
import { readJson } from '../../src/adapters/files.ts';
import { fileStore } from '../../src/adapters/store.ts';
import type { Run } from '../../src/core/artifacts.ts';
import { configSchema } from '../../src/core/config.ts';
import { findMissing, repeatedFailures } from '../../src/core/detector.ts';
import type { State } from '../../src/core/state.ts';
import { type StepName, STEPS } from '../../src/core/handoffs.ts';
import { inputText } from '../../src/core/input-text.ts';
import { builderPaths, filesOutside, matches, realRisk } from '../../src/core/policy.ts';
import { assertBudget } from '../../src/core/prompt.ts';
import { config, newRepo, ticketDraft } from '../support.ts';

const root = join(import.meta.dirname, '..', '..');
const steps = Object.keys(STEPS) as StepName[];

test('los patrones no dejan salir de la carpeta permitida', () => {
  assert.equal(matches('src/a/b.ts', ['src/**']), true);
  assert.equal(matches('src/../package.json', ['src/**']), false);
  assert.equal(matches('src2/a.ts', ['src/**']), false);
  assert.equal(matches('a/b.ts', ['*.ts']), false);
  for (const [path, pattern] of [['auth/a.ts', '**/auth/**'], ['src/auth/a.ts', '**/auth/**'], ['middleware.ts', '**/middleware.*'], ['tests/a.e2e.js', 'tests/**/*.e2e.js'], ['tests/x/y/a.e2e.js', 'tests/**/*.e2e.js']] as const) assert.equal(matches(path, [pattern]), true, pattern);
  assert.equal(matches('oauth/a.ts', ['**/auth/**']), false);
  assert.equal(matches('lib/a.test.ts', ['lib/**', '!**/*.test.ts']), false);
});

test('ni una configuración permisiva deja tocar aprobaciones, controles o contratos', () => {
  const open = { ...config, profiles: { todo: { paths: ['**'], skills: [] } } };
  const files = ['factory/approvals/T001.json', 'factory.config.json', '.github/workflows/a.yml', '.claude/settings.json', 'src/contracts/a.js', 'tests/lessons/a.js', 'tests/acceptance/a.js'];
  assert.deepEqual(filesOutside(files, builderPaths(open, 'todo')), files);
  assert.deepEqual(filesOutside(['src/a.js'], builderPaths(open, 'todo')), []);
});

test('un agente puede subir el riesgo, nunca bajarlo', () => {
  assert.equal(realRisk({ files: ['src/pagos/a.js'], risk: 'low' }, config.risk), 'high');
  assert.equal(realRisk({ files: ['README.md'], risk: 'high' }, config.risk), 'high');
  assert.equal(realRisk({ files: ['README.md'], risk: 'low' }, config.risk), 'low');
});

test('un texto demasiado largo no inicia la sesión', () => {
  assert.throws(() => { assertBudget('Ticket', 'x'.repeat(11), 10); }, /el tope es 10/);
});

const toolsOf = (step: StepName): string[] => {
  const args = claudeArguments(step, '', config);
  assert.ok(args.includes('--restricted'));
  assert.match(args[args.indexOf('--json-schema') + 1] ?? '', /draft-07/);
  return args[args.indexOf('--tools') + 1]?.split(',') ?? [];
};

test('nadie recibe terminal, y nadie tiene a la vez internet y el código', () => {
  for (const step of steps) {
    const tools = toolsOf(step);
    assert.ok(!tools.includes('Bash'), step);
    assert.ok(!(tools.includes('WebFetch') && tools.includes('Read')), step);
  }
  const editors = steps.filter((step) => toolsOf(step).includes('Write'));
  assert.deepEqual(editors, ['contracts', 'tests', 'style', 'screens', 'build', 'defend', 'pipeline', 'lesson']);
});

test('cada paso tiene instrucciones que caben en el tope', async () => {
  for (const step of steps) assertBudget(step, await loadInstructions(root, step), 6500);
});

test('un artefacto de más o de menos detiene el paso', () => {
  const ticket = { ...ticketDraft, id: 'T001', spec: 'S001', after: [] };
  const input = { ticket, decisions: [], changes: '', results: [], screen: null, app: null };
  assert.match(inputText('verify', input), /## ticket/);
  assert.throws(() => inputText('verify', { ...input, delivery: 'Confía en mí' }), /delivery/);
  assert.throws(() => inputText('verify', { ...input, ticket: undefined }), /ticket/);
});

const run = (ticket: string, source: string): Run => ({
  ticket, base: 'a', round: 1, stuck: false, status: 'superseded', reason: '', commit: null, contractRequest: null, progress: null, deliveries: [], reports: [], unnoticed: [], attacks: [], breaches: [], sensitive: [], notices: [], pull: null, failures: [{ source, detail: '', commit: 'b' }],
});
const entry = (id: string, source: string): State['tickets'][number] => ({
  ticket: { ...ticketDraft, id, spec: 'S001', after: [] }, approved: true, merged: true, run: run(id, source),
});

test('un error repetido en dos tickets se avisa y llega al planificador', () => {
  assert.deepEqual(repeatedFailures([entry('T001', 'tipos'), entry('T002', 'linter')]), []);
  assert.deepEqual(repeatedFailures([entry('T001', 'tipos'), entry('T002', 'tipos')]), ['«tipos» falló en T001, T002']);
});

test('una regla que nunca se dispara se propone para borrar', () => {
  const lesson = { id: 'L001', ticket: 'T001', failure: 0, title: 'Vieja', explanation: '', commit: 'c', discarded: null, evidence: null, createdAfter: 0 };
  const tickets = Array.from({ length: 15 }, (_, index) => entry(`T${String(index + 1).padStart(3, '0')}`, `control ${index}`));
  const state = (count: number): State => ({ config, specs: [], decisions: [], tickets: tickets.slice(0, count), lessons: [{ lesson, merged: true }], signals: [], notes: [], screens: [], releases: [], wholes: [], tastes: [], architecture: null, style: { missing: false, draft: null, restyle: null }, pipeline: { missing: [], draft: null } });
  assert.deepEqual(findMissing(state(14)).notices, []);
  assert.match(findMissing(state(15)).notices.join(), /Considera borrarla: Vieja/);
});

test('las fuentes nunca apuntan al propio computador ni a la red local', () => {
  assert.equal(isPublic('https://docs.python.org/3/'), true);
  for (const address of ['http://a.com', 'https://localhost', 'https://127.0.0.1', 'https://[::1]/', 'https://192.168.0.1', 'https://nas.local', 'https://intranet', 'https://a.com:8443', 'https://2130706433', 'file:///etc/passwd', 'nada']) {
    assert.equal(isPublic(address), false, address);
  }
});

test('un archivo dañado es un error, no una ausencia', async () => {
  const repo = await newRepo({ 'factory/specs/S001.json': '{' });
  await assert.rejects(fileStore(repo, '', config).state(config), /S001\.json no es válido/);
});

test('la configuración de este repositorio es válida y sus skills existen', async () => {
  const own = await readJson(join(root, 'factory.config.json'), configSchema);
  assert.ok(own !== null);
  const names = [...Object.values(own.profiles), ...Object.values(config.profiles)].flatMap(({ skills }) => skills);
  for (const name of names) await access(join(root, 'skills', `${name.replace('factory:', '')}.md`));
});

test('una versión de Claude Code sin aislamiento completo no sirve', () => {
  assert.match(versionProblem('2.1.240 (Claude Code)') ?? '', /2\.1\.240/);
  assert.match(versionProblem('2.1.99 (Claude Code)') ?? '', /2\.1\.99/);
  assert.notEqual(versionProblem('otra cosa'), null);
  assert.equal(versionProblem('2.1.316 (Claude Code)'), null);
  assert.equal(versionProblem('2.2.0 (Claude Code)'), null);
});

test('un fallo de Claude Code muestra su motivo, no una salida cortada', () => {
  const stdout = JSON.stringify({ type: 'result', usage: 'x'.repeat(900), is_error: true, result: 'Credit balance is too low' });
  assert.equal(failureReason(stdout, ''), 'Credit balance is too low');
  assert.equal(failureReason('', 'opción desconocida'), 'opción desconocida');
});

test('cada paso usa el modelo que necesita, también en proyectos ya preparados', () => {
  const old = { planner: { model: 'opus', maxUsd: 2 }, researcher: { model: 'opus', maxUsd: 3 }, builder: { model: 'sonnet', maxUsd: 3 }, qa: { model: 'opus', maxUsd: 3 } };
  assert.deepEqual(brainOf({ agents: old }, 'research'), { model: 'sonnet', effort: 'medium', maxUsd: 3 });
  assert.deepEqual(brainOf({ agents: old }, 'verify'), { model: 'opus', effort: 'low', maxUsd: 3 });
  assert.deepEqual(brainOf({ agents: old }, 'spec'), { model: 'opus', effort: 'medium', maxUsd: 2 });
  assert.deepEqual(brainOf({ agents: {} }, 'build'), { model: 'sonnet', effort: 'medium', maxUsd: 3 });
  assert.deepEqual(brainOf({ agents: { builder: { model: 'opus' }, researcher: { model: 'opus', effort: 'high' } } }, 'build').model, 'opus');
  assert.deepEqual(brainOf({ agents: { researcher: { model: 'opus', effort: 'high' } } }, 'research'), { model: 'opus', effort: 'high', maxUsd: 3 });
});
