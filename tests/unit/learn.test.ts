import assert from 'node:assert/strict';
import test from 'node:test';
import { git } from '../../src/adapters/git.ts';
import { config, delivery, type Factory, newFactory, RIGHT, type Script, testFile, ticketDraft, untilBuilt, write } from '../support.ts';

const CONCATENATES = 'export const sum = (a, b) => a + b; // sin validar\n';
const VALIDATES = "export const sum = (a, b) => { if (typeof a !== 'number') throw new TypeError('número'); return a + b; };\n";
const RULE = testFile('L001: rechaza textos', "assert.throws(() => sum('2', 3))");

/** Un cambio que la persona rechaza, se corrige y se integra. */
async function rejectedThenFixed(script: Script): Promise<Factory> {
  const { title, problem, requirements, criteria, misuse, interfaces, outOfScope, files, profiles, risk } = ticketDraft;
  const factory = await newFactory({
    build: async (_, cwd, call) => {
      await write(cwd, { 'src/sum.js': call === 0 ? CONCATENATES : VALIDATES });
      return delivery;
    },
    replan: () => ({ ticket: { title, problem, requirements, criteria, misuse, interfaces, outOfScope, files, profiles, risk }, question: null }),
    ...script,
  });
  await untilBuilt(factory);
  await factory.answer('review-ticket', { accept: false, correction: 'Con textos concatena en vez de fallar' });
  await factory.advance();
  await factory.answer('approve-ticket');
  await factory.advance();
  await factory.answer('review-ticket');
  return factory;
}
const lessons = async (factory: Factory) => (await factory.deps.store.state(config)).lessons;

test('lo que rechaza una persona se vuelve una prueba, y ella decide si queda', async () => {
  const factory = await rejectedThenFixed({
    lesson: async (_, cwd) => {
      await write(cwd, { 'tests/lessons/L001.test.js': RULE });
      return { title: 'Rechazar textos', explanation: 'La suma solo acepta números', automatable: true };
    },
  });
  assert.match(factory.calls.find(({ step }) => step === 'replan')?.text ?? '', /concatena/);
  const missing = await factory.advance();
  assert.deepEqual(missing.person.map(({ action }) => action.kind), ['review-lesson']);
  assert.equal((await git(factory.repo, 'ls-files', 'tests/lessons')).trim(), '');
  await factory.answer('review-lesson');
  assert.equal((await git(factory.repo, 'ls-files', 'tests/lessons')).trim(), 'tests/lessons/L001.test.js');
  assert.deepEqual((await factory.advance()).person, []);
});

test('una regla que no detecta el fallo, o que molesta, se descarta', async () => {
  const cases = [
    { rule: testFile('L001: suma', 'assert.equal(sum(2, 3), 5)'), reason: /no falla con el código que tenía el error/ },
    { rule: testFile('L001: nada sirve', 'assert.equal(sum(2, 3), 6)'), reason: /también falla con código correcto/ },
    { rule: RULE.replace('L001', 'regla'), reason: /su mensaje no incluye L001/ },
  ];
  for (const { rule, reason } of cases) {
    const factory = await rejectedThenFixed({
      lesson: async (_, cwd, call) => {
        await write(cwd, { 'tests/lessons/a.test.js': `${rule}// ${call}\n` });
        return { title: 'Una regla', explanation: 'Explicación', automatable: true };
      },
    });
    assert.deepEqual((await factory.advance()).person, []);
    const [entry] = await lessons(factory);
    assert.match(entry?.lesson.discarded ?? '', reason);
    assert.equal(factory.calls.filter(({ step }) => step === 'lesson').length, 3);
  }
});

test('si no se puede automatizar, queda anotado y no se insiste', async () => {
  const factory = await rejectedThenFixed({ lesson: () => ({ title: 'Tono del texto', explanation: 'Es cuestión de gusto', automatable: false }) });
  const missing = await factory.advance();
  assert.deepEqual([missing.agent, missing.person], [[], []]);
  assert.match((await lessons(factory))[0]?.lesson.discarded ?? '', /Ninguna prueba automática/);
});

test('un fallo que ya atrapó un control no genera otra regla', async () => {
  const factory = await newFactory({
    build: async (_, cwd, call) => {
      await write(cwd, { 'src/sum.js': call === 0 ? 'export const sum = () => 0;\n' : RIGHT });
      return delivery;
    },
  });
  await untilBuilt(factory);
  await factory.answer('review-ticket');
  assert.deepEqual((await factory.advance()).person, []);
  assert.ok(!factory.calls.some(({ step }) => step === 'lesson'));
});
