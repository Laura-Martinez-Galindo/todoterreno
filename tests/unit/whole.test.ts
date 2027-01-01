import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { inspectProject, saveProject } from '../../src/adapters/prepare.ts';
import { git } from '../../src/adapters/git.ts';
import { loadConfig } from '../../src/adapters/store.ts';
import { siteOf } from '../../src/core/project.ts';
import type { Report } from '../../src/core/artifacts.ts';
import { asking, config, design, newFactory, newRepo, question, research, type Script, specDraft, testFile, ticketDraft, write } from '../support.ts';

const result = (criterion: string, met = true): Report['criteria'][number] => ({ criterion, met, evidence: met ? 'Lo hice completo' : 'La suma no llega a la otra parte', method: 'code', screenshots: [] });
const two: Script = {
  tickets: () => ({ tickets: [ticketDraft, { ...ticketDraft, title: 'Restar dos números', after: [1] }] }),
  tests: async ({ ticket }, cwd) => {
    await write(cwd, { [`tests/acceptance/${ticket.id}.test.js`]: testFile(`${ticket.id}-C1: suma`, 'assert.equal(sum(2, 3), 5)', `../../src/${ticket.id}.js`) });
    return { summary: 'Listas', already: [], offScreen: [], later: [] };
  },
  build: async ({ ticket }, cwd) => {
    await write(cwd, { [`src/${ticket.id}.js`]: 'export const sum = (a, b) => a + b;\n' });
    return { summary: 'Hecho', doubts: [], contractChange: null, blocked: null, later: [] };
  },
};

async function untilWhole(script: Script) {
  const factory = await newFactory({ ...two, ...script }, { gates: [{ name: 'sintaxis', run: 'node --check src/index.js' }] });
  await factory.request();
  await factory.answer('approve-spec');
  await factory.advance();
  for (const id of ['T001', 'T002']) {
    await factory.answer('approve-ticket');
    await factory.advance();
    assert.equal((await factory.ticket(id)).run.status, 'ready');
    assert.equal(factory.calls.some(({ step }) => step === 'whole'), false);
    await factory.answer('review-ticket');
  }
  return factory;
}

test('al unir el último ticket, QA comprueba la idea completa una sola vez', async () => {
  const factory = await untilWhole({ whole: () => ({ criteria: [result('R1'), result('success')], findings: [], later: [] }) });
  assert.deepEqual((await factory.advance()).person, []);
  await factory.advance();
  const calls = factory.calls.filter(({ step }) => step === 'whole');
  assert.equal(calls.length, 1);
  assert.match(calls[0]?.text ?? '', /T002: Restar/);
});

test('lo que no funciona con todo unido llega a la persona como trabajo por decidir', async () => {
  const factory = await untilWhole({ whole: () => ({ criteria: [result('R1'), result('success', false)], findings: [], later: [] }) });
  const { person } = await factory.advance();
  assert.deepEqual(person.map(({ action }) => action.kind), ['plan-note']);
  assert.match(person[0]?.text ?? '', /S001 todavía no logra lo que buscaba/);
});

test('QA no puede callar si la idea sirvió', async () => {
  const factory = await untilWhole({ whole: () => ({ criteria: [result('R1')], findings: [], later: [] }) });
  await assert.rejects(factory.advance(), /Falta el resultado de success/);
});

const url = 'https://ejemplo.test/a';
test('un proyecto sin base primero decide repositorios y tecnologías, y no construye', async () => {
  const factory = await newFactory(
    { spec: () => specDraft, design: () => design('src/index.js', 'Una pieza'), research: () => research(url) },
    { gates: [] },
  );
  const spec = await factory.request();
  assert.match(spec.questions[0]?.question ?? '', /Cuántos repositorios/);
  assert.match(factory.calls[0]?.text ?? '', /asked[^]*Con qué tecnologías/);
  const { person } = await factory.advance();
  assert.deepEqual(person.map(({ action }) => action.kind), ['choose', 'choose']);
  await factory.answer('choose', { accept: true, choice: 'Uno solo' });
  await factory.answer('choose', { accept: true, choice: 'Next.js' });
  await factory.advance();
  await factory.answer('approve-spec');
  const after = await factory.advance();
  assert.deepEqual([after.agent, after.person], [[], []]);
  assert.match(after.notices[0] ?? '', /todavía no tiene base/);
  assert.deepEqual(factory.calls.map(({ step }) => step).sort(), ['design', 'evidence', 'research', 'spec', 'spec']);
});

test('lo que se decidió en una especificación llega a la siguiente', async () => {
  const factory = await newFactory({ spec: asking('technical'), research: () => research(url) });
  await factory.request();
  await factory.advance();
  await factory.answer('choose', { accept: true, choice: 'Usar Postgres' });
  await factory.advance();
  await factory.request();
  assert.match(factory.calls.at(-1)?.text ?? '', /standing[^]*D001[^]*Usar Postgres/);
});

test('una respuesta del negocio solo llega a otros pedidos si la persona dice que es una regla', async () => {
  const everywhere: Script = { spec: (_, __, call) => ({ ...specDraft, questions: call % 2 === 0 ? [{ ...question('person'), everywhere: true }] : [] }) };
  const factory = await newFactory(everywhere);
  const ask = async (choice: string): Promise<void> => {
    await factory.request();
    await factory.advance();
    await factory.answer('choose', { accept: true, choice });
  };
  await ask('Solo los dueños');
  const { person } = await factory.advance();
  assert.ok(person.some(({ action }) => action.kind === 'keep-rule'));
  await factory.answer('keep-rule', { accept: false, correction: '' });
  await ask('Tres días');
  assert.doesNotMatch(factory.calls.filter(({ step }) => step === 'spec').at(-1)?.text ?? '', /Solo los dueños/);
  await factory.answer('keep-rule', { accept: true, choice: 'Las reservas duran tres días hábiles' });
  await factory.request();
  const last = factory.calls.at(-1)?.text ?? '';
  assert.match(last, /standing[^]*D002: Las reservas duran tres días hábiles/);
  assert.doesNotMatch(last, /Solo los dueños/);
});

test('preparar un repositorio vacío deja decidir, y al tener base lo completa sin perder nada', async () => {
  const repo = await newRepo({ 'README.md': '# Hola\n' });
  await Promise.all(['package.json', 'src'].map((name) => rm(join(repo, name), { recursive: true })));
  await git(repo, 'add', '-A');
  await git(repo, 'commit', '-q', '-m', 'vacío');
  const told = { business: 'Floristería', size: '', delicate: '', rules: '', pulls: false, url: '' };
  assert.match((await saveProject(repo, await inspectProject(repo), told)).join(), /todavía no tiene base/);
  await git(repo, 'add', '-A');
  await git(repo, 'commit', '-q', '-m', 'fábrica');
  assert.deepEqual((await loadConfig(repo, 'HEAD')).gates, []);
  await write(repo, { 'package.json': '{"scripts":{"test":"node --test"}}' });
  await git(repo, 'add', '-A');
  await saveProject(repo, await inspectProject(repo), { ...told, business: '' });
  await git(repo, 'add', '-A');
  await git(repo, 'commit', '-q', '-m', 'base');
  assert.deepEqual((await loadConfig(repo, 'HEAD')).gates, [{ name: 'pruebas', run: 'npm run test' }]);
  assert.match(await git(repo, 'show', 'HEAD:ficha.md'), /Floristería/);
  await assert.rejects(inspectProject(repo), /ya tiene factory/);
  assert.ok(config.gates.length > 0);
});

test('el investigador parte del sitio oficial de cada librería', () => {
  assert.equal(siteOf('zod', '{"homepage":"https://zod.dev","repository":{"url":"git+https://github.com/colinhacks/zod.git"}}'), 'zod: https://zod.dev y https://github.com/colinhacks/zod');
  assert.equal(siteOf('x', '{"homepage":"javascript:alert(1)"}'), null);
  assert.equal(siteOf('x', 'roto'), null);
});
