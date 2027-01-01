import assert from 'node:assert/strict';
import test from 'node:test';
import { diagnosisSchema } from '../../src/core/diagnosis.ts';
import { fix } from '../../src/workflow/fix.ts';
import { newFactory, type Script, testFile, ticketDraft, WRONG, write } from '../support.ts';

const ticket = diagnosisSchema.shape.bug.unwrap().shape.ticket.strip().parse(ticketDraft);
const bug = { cause: 'La suma resta', evidence: [{ fact: 'Usa el signo equivocado', file: 'src/sum.js' }], expected: 'Sumar 2 y 3 da 5', ticket };
const files = { 'src/sum.js': WRONG };

test('un error va directo al ticket, su prueba falla primero y pasa por los mismos controles', async () => {
  const factory = await newFactory({ diagnose: () => ({ bug, reason: 'Se ve en el código' }) }, {}, files);
  await fix('Al sumar 2 y 3 sale -1', factory.deps);
  const { person, agent } = await factory.advance();
  assert.deepEqual([person.map(({ action }) => action.kind), agent], [['approve-ticket'], []]);
  await factory.answer('approve-ticket');
  await factory.advance();
  const { run, ticket: saved } = await factory.ticket();
  assert.equal(run.status, 'ready');
  assert.match(saved.problem, /Causa: La suma resta/);
  const steps = factory.calls.map(({ step }) => step);
  assert.ok(!steps.includes('spec') && !steps.includes('tickets'));
  for (const step of ['tests', 'build', 'verify']) assert.ok(steps.includes(step as (typeof steps)[number]), step);
});

test('si su prueba ya pasa, el error no quedó demostrado y no se construye', async () => {
  const script: Script = {
    diagnose: () => ({ bug, reason: 'Se ve en el código' }),
    tests: async (_, cwd) => {
      await write(cwd, { 'tests/acceptance/T001.test.js': testFile('T001-C1: suma', 'assert.ok(sum(2, 3))') });
      return { summary: 'Listas', already: [], offScreen: [], later: [] };
    },
    replan: () => { throw new Error('hasta aquí'); },
  };
  const factory = await newFactory(script, {}, files);
  await fix('Al sumar sale mal', factory.deps);
  await factory.answer('approve-ticket');
  await assert.rejects(factory.advance(), /hasta aquí/);
  assert.match((await factory.ticket()).run.reason, /ya pasa|no demuestran/);
  assert.ok(!factory.calls.some(({ step }) => step === 'build'));
});

test('lo que no es un error sigue el camino completo, y una causa con archivos inventados se devuelve', async () => {
  const factory = await newFactory({ diagnose: () => ({ bug: null, reason: 'Hace lo que se pidió.' }) }, {}, files);
  await fix('Quiero que sume tres números', factory.deps);
  assert.deepEqual(factory.calls.map(({ step }) => step), ['diagnose', 'spec']);
  const wrong = await newFactory({ diagnose: () => ({ bug: { ...bug, evidence: [{ fact: 'Resta', file: 'src/nada.js' }] }, reason: 'Se ve ahí' }) }, {}, files);
  await assert.rejects(fix('Falla', wrong.deps), /src\/nada\.js, que no existe/);
});
