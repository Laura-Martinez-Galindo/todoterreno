import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { askText, ready, saveFound, suggest } from '../../src/chat.ts';
import type { Context } from '../../src/context.ts';
import { connect } from '../../src/adapters/connect.ts';
import { inspectProject } from '../../src/adapters/prepare.ts';
import { git } from '../../src/adapters/git.ts';
import { replyOf, shortcutProblem } from '../../src/core/chat.ts';
import { configSchema } from '../../src/core/config.ts';
import { prepareConfig } from '../../src/core/prepare.ts';
import { after, before } from '../../src/hooks/chat.ts';
import { asking, config, type Factory, newFactory, newRepo, research, specDraft, write } from '../support.ts';

const files = { 'factory.config.json': JSON.stringify(config) };
const contextOf = ({ repo, deps }: Factory): Context => ({ ...deps, repo });
type Question = Awaited<ReturnType<typeof ready>>[number]['question'];
const event = (cwd: string, questions: readonly Question[], extra: object = {}) => ({ hook_event_name: 'PreToolUse', cwd, tool_name: 'AskUserQuestion', tool_input: { questions: questions.map((question) => ({ ...question })), ...extra }, tool_response: undefined as unknown });
const answered = (cwd: string, question: Question, answer: string, notes?: string) => ({
  ...event(cwd, [question]),
  tool_response: { questions: [question], answers: { [question.question]: answer }, annotations: notes === undefined ? {} : { [question.question]: { notes } } },
});
const only = async (factory: Factory): Promise<Awaited<ReturnType<typeof ready>>[number]> => {
  const [item] = await ready(contextOf(factory));
  if (item === undefined) throw new Error('No hay preguntas.');
  return item;
};

test('la respuesta del chat aprueba justo lo que se mostró', async () => {
  const factory = await newFactory({ spec: () => ({ ...specDraft, risk: 'medium' }) }, {}, files);
  await factory.request();
  const { question } = await only(factory);
  assert.match(await askText(contextOf(factory), []), /Se pueden sumar dos números[^]*AskUserQuestion/);
  assert.equal(await before(event(factory.repo, [question])), null);
  assert.match((await after(answered(factory.repo, question, 'Aceptar'))) ?? '', /S001: guardé su respuesta\. Aceptó/);
  const state = await factory.deps.store.state(factory.deps.config);
  assert.equal(state.specs[0]?.approved, true);
  // La misma respuesta otra vez ya no corresponde a nada.
  assert.match((await after(answered(factory.repo, question, 'Aceptar'))) ?? '', /NO se guardó/);
});

test('Claude no puede cambiar la pregunta ni contestarla', async () => {
  const factory = await newFactory({ spec: () => ({ ...specDraft, risk: 'medium' }) }, {}, files);
  await factory.request();
  const { question } = await only(factory);
  const twisted = { ...question, options: question.options.map((option) => ({ ...option, description: 'No pasa nada' })) };
  assert.match((await before(event(factory.repo, [twisted]))) ?? '', /no es la que escribió la fábrica/);
  assert.match((await before(event(factory.repo, [question], { answers: { [question.question]: 'Aceptar' } }))) ?? '', /la escribe la persona/);
  assert.equal(await before(event(factory.repo, [{ ...question, question: '¿Prefieres café?' }])), null);
});

test('dejarlo para después, no contestar o anotar un «pero» no aprueba', async () => {
  const factory = await newFactory({ spec: () => ({ ...specDraft, risk: 'medium' }) }, {}, files);
  await factory.request();
  const { question, replies, free } = await only(factory);
  assert.match((await after(answered(factory.repo, question, 'Dejarlo para después'))) ?? '', /pendiente/);
  assert.match((await after(answered(factory.repo, question, ''))) ?? '', /pendiente/);
  assert.equal((await factory.deps.store.state(factory.deps.config)).specs[0]?.approved, false);
  assert.deepEqual(replyOf({ replies, free }, 'Aceptar', 'pero sin decimales'), { accept: false, correction: 'pero sin decimales' });
  assert.deepEqual(replyOf({ replies, free }, 'Sí, dale', ''), { accept: false, correction: 'Sí, dale' });
  assert.equal(await askText(contextOf(factory), ['S001']), 'No hay nada que preguntar. Continúa con: seguir');
});

test('escoger guarda la opción completa, o las palabras de la persona', async () => {
  for (const [answer, expected] of [['2. Opción B', /^Opción B: Un camino/], ['Ninguna: usa papel', /^Ninguna: usa papel$/]] as const) {
    const factory = await newFactory({ spec: asking('business'), research: () => research('https://uno.test') }, {}, files);
    await factory.request();
    await factory.advance();
    const { question } = await only(factory);
    assert.match((await after(answered(factory.repo, question, answer))) ?? '', /guardé su respuesta/);
    assert.match((await factory.deps.store.state(factory.deps.config)).decisions[0]?.decision.choice ?? '', expected);
  }
});

test('lo que trajo el investigador se guarda solo si la persona lo acepta', async () => {
  const factory = await newFactory({}, {}, files);
  const fact = { claim: 'Dura 15 años', url: 'https://uno.test', quote: 'quince años', date: '2026' };
  await saveFound(factory.repo, { documents: [{ title: 'Historia clínica', about: 'Cuánto se guarda', agents: ['planner'], facts: [fact, fact] }], pages: [{ url: 'https://dos.test', about: 'Normas' }] });
  await after(answered(factory.repo, (await only(factory)).question, 'Guardar'));
  assert.match(await readFile(join(factory.repo, 'docs/conocimiento/historia-clinica.md'), 'utf8'), /Dura 15 años/);
  await after(answered(factory.repo, (await only(factory)).question, 'No guardar'));
  assert.equal((await ready(contextOf(factory))).length, 0);
  assert.doesNotMatch(await readFile(join(factory.repo, 'factory.config.json'), 'utf8'), /dos\.test/);
});

test('los atajos para aprobar sin preguntar se niegan y el trabajo normal pasa', () => {
  for (const command of ['echo {} | node "C:/motor/src/hooks/chat.ts"', 'git merge factory/T001', 'git push origin factory/T001:main', 'echo x > factory/tickets/T001.json', 'rm -rf .factory/x', "Set-Content factory\\tickets\\T001.json 'x'"]) assert.notEqual(shortcutProblem(command), null, command);
  for (const command of ['git add factory && git commit -m "Aprobar"', 'node "C:/software-factory/src/cli.ts" seguir > /tmp/salida.txt', 'cat factory/specs/S001.json', 'git push origin main', 'node "C:/motor/src/cli.ts" preguntar 2>&1']) assert.equal(shortcutProblem(command), null, command);
});

test('conectar conserva lo que había, no se repite y no ensucia Git', async () => {
  const { repo } = await newFactory({}, {}, { '.claude/settings.json': '{}' });
  await writeFile(join(repo, '.claude', 'settings.local.json'), JSON.stringify({ model: 'opus', permissions: { allow: ['Bash(ls)'] }, hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'mio' }] }] } }));
  await connect(repo, join(import.meta.dirname, '..', '..'));
  const once = await readFile(join(repo, '.claude', 'settings.local.json'), 'utf8');
  await connect(repo, join(import.meta.dirname, '..', '..'));
  assert.equal(await readFile(join(repo, '.claude', 'settings.local.json'), 'utf8'), once);
  assert.match(once, /Bash\(ls\)[^]*"mio"[^]*hooks\/chat\.ts[^]*"model": "opus"/);
  assert.match(await readFile(join(repo, '.claude', 'skills', 'todoterreno', 'SKILL.md'), 'utf8'), /node ".*\/src\/cli\.ts" <comando>/);
  assert.equal((await git(repo, 'status', '--porcelain')).trim(), '');
});

test('al completar un proyecto nuevo siguen las rutas delicadas y los servicios', () => {
  const service = { name: 'db', image: 'postgres:17-alpine', variables: {}, ready: 'pg_isready' };
  const previous = configSchema.parse({ ...config, gates: [], risk: { high: ['src/dicom/**'], medium: [] }, isolation: { image: 'node:22', services: [service], variables: { DATABASE_URL: 'x' } } });
  const manifest = { scripts: { test: 'node --test' }, dependencies: {}, devDependencies: {} };
  const made = configSchema.parse(prepareConfig({ manifest, files: [], githubBranch: null, docker: true, playwright: null, previous, unisolated: false }, { business: '', size: '', delicate: '', rules: '', pulls: false, url: '' }).config);
  assert.ok(made.risk.high.includes('src/dicom/**') && made.risk.high.includes('**/auth/**'));
  assert.partialDeepStrictEqual(made.isolation, { services: [{ name: 'db' }], variables: { DATABASE_URL: 'x' } });
});

test('quien escribió isolation: null no vuelve a encontrarlo puesto, y su env sigue', async () => {
  const base = { ...config, gates: [], env: ['ORTHANC_URL'] };
  for (const [content, expected] of [[{ ...base, isolation: null }, true], [{ ...base, isolation: undefined }, false]] as const) {
    const repo = await newRepo({ 'package.json': '{"scripts":{"test":"node --test"}}', 'factory.config.json': JSON.stringify(content) });
    const found = await inspectProject(repo);
    assert.equal(found.unisolated, expected);
    const made = configSchema.parse(prepareConfig({ ...found, docker: true }, { business: '', size: '', delicate: '', rules: '', pulls: false, url: '' }).config);
    assert.deepEqual([made.isolation === null, made.env], [expected, ['ORTHANC_URL']]);
  }
});

test('lo que sugiere Claude Code sale como opción suya, y escogerlo corrige en lugar de aprobar', async () => {
  const factory = await newFactory({ spec: (_, __, call) => ({ ...specDraft, risk: 'medium', goal: call === 0 ? 'Sumar.' : 'Sumar y salir.' }) }, {}, files);
  await factory.request();
  const deps = contextOf(factory);
  const file = join(factory.repo, '.factory', 'ideas.json');
  const [exit, print] = [{ title: 'Cerrar sesión', detail: 'Se entra, pero no se sale.' }, { title: 'Imprimir', detail: 'Lo piden en caja.' }];
  await write(factory.repo, { '.factory/ideas.json': JSON.stringify([exit, print]) });
  await assert.rejects(suggest(deps, 'S009', file), /no espera/);
  await suggest(deps, 'S001', file);
  assert.deepEqual((await only(factory)).question.options.map(({ label }) => label), ['Aceptar', 'Agregar: Cerrar sesión', 'Agregar: Imprimir', 'Agregar las dos']);
  await write(factory.repo, { '.factory/ideas.json': JSON.stringify([exit]) });
  await suggest(deps, 'S001', file);
  const { question, text } = await only(factory);
  assert.deepEqual(question.options.map(({ label }) => label), ['Aceptar', 'Agregar: Cerrar sesión', 'Dejarlo para después']);
  assert.match(question.options[1]?.description ?? '', /^Sugerencia de Claude Code, no de la fábrica/);
  assert.match(text, /No son de la fábrica[^]*Se entra, pero no se sale/);
  assert.equal(await before(event(factory.repo, [question])), null);
  // El hook abre sus propios agentes, así que aquí se aplica la respuesta con los del guion.
  const item = await only(factory);
  const reply = replyOf(item, 'Agregar: Cerrar sesión', '');
  assert.ok(reply?.accept === false);
  await item.apply(reply);
  const { spec, approved } = (await factory.deps.store.state(config)).specs[0] ?? {};
  assert.equal(approved, false);
  assert.match(spec?.request ?? '', /pidió agregar esto: Cerrar sesión/);
  // Cambió lo que se lee: la sugerencia vieja ya no aparece.
  assert.deepEqual((await only(factory)).question.options.map(({ label }) => label), ['Aceptar', 'Dejarlo para después']);
});
