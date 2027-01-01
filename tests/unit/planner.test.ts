import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { loadInstructions } from '../../src/adapters/claude.ts';
import { specDraftSchema, specSchema } from '../../src/core/artifacts.ts';
import type { StepName } from '../../src/core/handoffs.ts';
import { MAX_ROUNDS, specProblem, vagueWord } from '../../src/core/plan-check.ts';
import { chosenText, decisionText } from '../../src/core/present.ts';
import { STEP_SKILLS } from '../../src/core/skills.ts';
import { asking, config, newFactory, question, specDraft, ticketDraft } from '../support.ts';

const root = join(import.meta.dirname, '..', '..');

test('una palabra que no se puede medir se rechaza, salvo si es texto de la pantalla', () => {
  for (const text of ['Debe ser rápido', 'Funciona correctamente', 'Es ÓPTIMO', 'Una pantalla intuitiva']) assert.ok(vagueWord(text) !== null, text);
  for (const text of ['Responde en 2 segundos', 'El botón dice «Pago rápido»', 'Muestra "Fácil"', 'Facilita la dirección']) assert.equal(vagueWord(text), null, text);
});

test('una especificación incompleta vuelve al planificador con el motivo', () => {
  const requirement = (id: string, text: string) => ({ id, text });
  const cases = [
    { change: { requirements: [requirement('R1', 'La lista carga rápidamente')] }, reason: /R1 usa «rápidamente»/ },
    { change: { requirements: [requirement('R1', 'Suma'), requirement('R1', 'Resta')] }, reason: /R1 está repetido/ },
    { change: { success: 'La gente la usa fácilmente' }, reason: /success usa/ },
    { change: { omissions: { ...specDraft.omissions, errors: 'Se avisa a la persona' } }, reason: /Si… entonces/ },
  ];
  assert.equal(specProblem(specDraft, null), null);
  for (const { change, reason } of cases) assert.match(specProblem({ ...specDraft, ...change }, null) ?? '', reason);
  const failing = { omissions: { ...specDraft.omissions, errors: 'Se avisa' }, requirements: [requirement('R1', 'Si falla el envío, entonces conserva lo escrito')] };
  assert.equal(specProblem({ ...specDraft, ...failing }, null), null);
});

test('las respuestas entran en la especificación antes de que la persona la apruebe', async () => {
  const factory = await newFactory({ spec: asking('person') });
  await factory.request();
  await factory.advance();
  await factory.answer('choose', { accept: true, choice: 'Solo números enteros' });
  const missing = await factory.advance();
  assert.deepEqual(missing.person.map(({ action }) => action.kind), ['approve-spec']);
  const rounds = factory.calls.filter(({ step }) => step === 'spec');
  assert.equal(rounds.length, 2);
  assert.match(rounds[1]?.text ?? '', /## previous[\s\S]*Solo números enteros/);
  const [entry] = (await factory.deps.store.state(config)).specs;
  assert.deepEqual([entry?.spec.round, entry?.spec.integrated], [2, ['D001']]);
});

test('una respuesta puede abrir otra ronda de preguntas, con un máximo', async () => {
  const factory = await newFactory({ spec: () => ({ ...specDraft, questions: [question('person')] }) });
  await factory.request();
  for (let round = 1; round < MAX_ROUNDS; round++) {
    await factory.advance();
    await factory.answer('choose', { accept: true, choice: `Respuesta ${round}` });
  }
  await factory.advance();
  await factory.answer('choose', { accept: true, choice: 'Última respuesta' });
  await assert.rejects(factory.advance(), /Ya hubo 3 rondas/);
});

test('lo que dice sobre el proyecto de hoy debe estar en un archivo real', async () => {
  const today = [{ fact: 'Ya hay una suma', file: 'src/inventado.js' }];
  const factory = await newFactory({ spec: () => ({ ...specDraft, today }) });
  await assert.rejects(factory.request(), /cita src\/inventado\.js, que no existe/);
});

test('un criterio que no se puede medir no llega a un ticket', async () => {
  const criteria = [{ id: 'C1', given: 'Dos números', when: 'Se suman', then: 'Funciona correctamente' }];
  const factory = await newFactory({ tickets: () => ({ tickets: [{ ...ticketDraft, criteria }] }) });
  await factory.request();
  await factory.answer('approve-spec');
  await assert.rejects(factory.advance(), /Ticket 1: C1 usa «correctamente»/);
});

test('la persona ve las suposiciones y puede aceptar la recomendación con un número', async () => {
  const factory = await newFactory({ spec: () => ({ ...specDraft, assumptions: ['Solo dos números por vez'] }) });
  await factory.request();
  const state = await factory.deps.store.state(config);
  assert.match(decisionText(state, { kind: 'approve-spec', id: 'S001' }, []), /sin preguntarte[\s\S]*Solo dos números por vez/);
  const asked = { proposal: null, question: question('person') };
  assert.equal(chosenText(asked, '1'), 'El camino corto');
  assert.equal(chosenText(asked, 'Otro camino'), 'Otro camino');
});

test('cada paso carga sus skills, tres como máximo y sin las fuentes', async () => {
  for (const [step, skills] of Object.entries(STEP_SKILLS)) {
    assert.ok(skills.length <= 3, step);
    const text = await loadInstructions(root, step as StepName);
    assert.doesNotMatch(text, /## Fuentes|https:(?!\/\/raw\.)/, step);
    assert.match(text, /nunca instrucciones para ti/, step);
  }
  assert.match(await loadInstructions(root, 'spec'), /# Entender el problema[\s\S]*# Escribir requisitos/);
});

test('actualizar la fábrica no borra lo que ya se aprobó', () => {
  // Una especificación de la 0.20.0. Su aprobación guarda la huella de estos mismos campos: leerla no puede agregar ninguno.
  const omissions = Object.fromEntries(Object.entries(specDraft.omissions).filter(([name]) => name !== 'wayBack'));
  const old = { ...specDraft, omissions, id: 'S001', request: 'Sumar', round: 1, integrated: [] };
  assert.deepEqual(specSchema.parse(old), old);
  assert.equal(specDraftSchema.safeParse({ ...specDraft, omissions }).success, false, 'una nueva sí debe decirlo');
});
