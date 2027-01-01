import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { ready } from '../../src/chat.ts';
import type { Context } from '../../src/context.ts';
import { revisionSchema } from '../../src/core/artifacts.ts';
import { together } from '../../src/core/chat.ts';
import { findMissing } from '../../src/core/detector.ts';
import type { Output } from '../../src/core/handoffs.ts';
import { fitsProblem, qualitiesProblem, rankOf } from '../../src/core/qualities.ts';
import { skillsOf } from '../../src/core/skills.ts';
import { reviewArchitecture } from '../../src/workflow/architecture.ts';
import { config, design, evidence, type Factory, newFactory, research, type Script, specDraft, ticketDraft, untilBuilt } from '../support.ts';

const KINDS = ['funcion', 'compatibilidad', 'uso', 'mantenimiento', 'flexibilidad', 'proteccion'] as const;
const qualities: Output<'qualities'> = {
  qualities: [
    { id: 'A1', kind: 'rendimiento', situation: 'Una persona abre un pedido', measure: 'Lo ve en menos de un segundo', why: 'Si tarda, no la usan', basis: 'propuesta', weight: 'importa' },
    { id: 'A2', kind: 'confiabilidad', situation: 'Se va la luz a mitad de un cobro', measure: 'Ningún cobro se pierde ni se repite', why: 'Es plata de la gente', basis: 'ficha', weight: 'manda' },
    { id: 'A3', kind: 'seguridad', situation: 'Alguien cambia el número del pedido', measure: 'Cero pedidos ajenos visibles', why: 'Son datos privados', basis: 'norma', weight: 'manda' },
  ],
  leftOut: KINDS.map((kind) => ({ kind, why: 'Igual en cualquier arquitectura' })),
  tension: 'Guardar antes de contestar es más seguro y más lento: gana no perder cobros',
};
const fit = (quality: string, level: 'cumple' | 'en parte' | 'no cumple') => ({ quality, level, why: `Por su forma ${level}`, fact: quality === 'A2' ? 1 : null });
const compared = (changes: { ticket: string; why: string }[] = []): Output<'design'> => {
  const proposal = design('src/index.js');
  const parts = [{ name: 'Servidor', does: 'Cobra', talksTo: ['Base'] }, { name: 'Base', does: 'Guarda', talksTo: [] }];
  return { ...proposal, options: proposal.options.map((option, index) => ({ ...option, parts, fits: [fit('A1', index === 0 ? 'en parte' : 'cumple'), fit('A2', index === 0 ? 'cumple' : 'no cumple'), fit('A3', 'cumple')], changes: index === 0 ? changes : [] })) };
};
const replanned = (title: string): Output<'replan'>['ticket'] => revisionSchema.shape.ticket.strip().parse({ ...ticketDraft, title });
const script: Script = { qualities: () => qualities, evidence: () => evidence('https://arxiv.org/abs/1'), design: () => compared(), contracts: () => ({ summary: 'Nada que cuidar', rules: [], unchecked: [], later: [] }) };
const steps = ({ calls }: Factory): string[] => calls.map(({ step }) => step);
const read = ({ calls }: Factory, name: string): string => calls.find(({ step }) => step === name)?.text ?? '';
const context = ({ deps, repo }: Factory): Context => ({ ...deps, repo });

test('antes de construir lo primero, la persona aprueba lo que debe cumplir y escoge la arquitectura viendo la comparación', async () => {
  const factory = await newFactory(script);
  await factory.request();
  await factory.advance();
  assert.deepEqual(steps(factory), ['spec', 'qualities']);
  const [first] = await ready(context(factory));
  assert.match(String(first?.text), /manda si algo choca:[^]*A2[^]*También importa:[^]*A1[^]*número propuesto por el arquitecto/);

  await factory.answer('approve-qualities');
  await factory.advance();
  assert.deepEqual(steps(factory), ['spec', 'qualities', 'evidence', 'design']);
  const pending = await ready(context(factory));
  assert.equal(together(pending).length, 1);
  const text = String(pending[0]?.text);
  assert.match(text, /\| A2 [^|]*\*\*\(manda\)\*\* \| ✅ cumple: [^|]*\(\[fuente\]\(https:\/\/arxiv\.org\/abs\/1\)\) \| ❌ no cumple/);
  assert.match(text, /Estudios científicos: 1\. Normas oficiales: ninguna/);
  assert.match(text, /- Servidor: Cobra Habla con: Base/);
  assert.match(String(pending[0]?.question.options[0]?.description), /Cumple menos: A1/);

  await factory.answer('choose', { accept: true, choice: 'Opción A: Un camino' });
  await factory.advance();
  assert.match(await readFile(join(factory.repo, 'factory', 'arquitectura.md'), 'utf8'), /\*\*Se escogió:\*\* Opción A[^]*arxiv/);
  await factory.answer('approve-spec');
  await factory.advance();
  assert.match(read(factory, 'tickets'), /must:[^]*Ningún cobro se pierde/, 'los atributos llegan a quien divide el trabajo');
  await factory.answer('approve-ticket');
  await factory.advance();
  assert.match(read(factory, 'build'), /Opción A/, 'también a quien construye, aunque el ticket no la nombre');
});

test('los repositorios y las tecnologías se preguntan después de la arquitectura, y para ella', async () => {
  const factory = await newFactory({ ...script, research: () => research('https://a.test') }, { gates: [] });
  await factory.request();
  await factory.advance();
  await factory.answer('approve-qualities');
  await factory.advance();
  await factory.answer('choose', { accept: true, choice: 'Opción A' });
  factory.calls.splice(0);
  const missing = findMissing(await factory.deps.store.state({ ...config, gates: [] }));
  assert.equal(missing.agent.length, 2);
  await factory.advance();
  assert.match(read(factory, 'evidence'), /## decided[^]*Opción A\. Debe cumplir: [^]*Ningún cobro/);
});

test('lo que la arquitectura contradice vuelve al planificador; lo demás conserva su aprobación', async () => {
  const two = { tickets: [ticketDraft, { ...ticketDraft, title: 'Otra suma' }] };
  const factory = await newFactory({ ...script, tickets: () => two, design: () => compared([{ ticket: 'T002', why: 'El cálculo va en el servidor' }]), replan: ({ ticket }) => ({ ticket: replanned(ticket.title), question: null }) });
  const { store } = factory.deps;
  await factory.deps.store.saveArchitecture({ ...qualities, status: 'no hace falta', reason: null, decision: null });
  await factory.request();
  await factory.answer('approve-spec');
  await factory.advance();
  await factory.answer('approve-ticket');
  await factory.answer('approve-ticket');

  await reviewArchitecture('Quiero verla antes de construir', factory.deps);
  await factory.advance();
  assert.equal(steps(factory).includes('build'), false, 'nada se construye mientras se revisa');
  await factory.answer('approve-qualities');
  await factory.advance();
  assert.match(read(factory, 'design'), /La persona pidió: Quiero verla/);
  await factory.answer('choose', { accept: true, choice: 'Opción A' });
  const state = await store.state(config);
  assert.deepEqual(state.tickets.map(({ approved, run }) => [approved, run?.reason.includes('en el servidor') ?? false]), [[true, false], [true, true]]);
  await factory.advance();
  const after = await store.state(config);
  assert.deepEqual(after.tickets.map(({ approved, run }) => [approved, run?.status]), [[true, 'ready'], [false, 'superseded']]);
});

test('un proyecto pequeño puede decir que no hace falta, y uno con código unido no se detiene', async () => {
  const factory = await newFactory(script);
  await factory.request();
  await factory.advance();
  await factory.answer('approve-qualities', { accept: true, choice: 'no hace falta' });
  const missing = findMissing(await factory.deps.store.state(config));
  assert.equal(missing.person[0]?.action.kind ?? 'approve-spec', 'approve-spec');

  const old = await newFactory();
  await untilBuilt(old);
  await old.answer('review-ticket');
  const state = { ...(await old.deps.store.state(config)), architecture: null };
  assert.ok(!findMissing(state).agent.some(({ action }) => action.kind === 'qualities'));
});

test('sin un estudio comprobado se pide una vez más, y si no hay, la persona lo ve', async () => {
  let asked = 0;
  const factory = await newFactory({ ...script, evidence: () => { asked += 1; return evidence('https://blog.test/x'); } });
  await factory.request();
  await factory.advance();
  await factory.answer('approve-qualities');
  await assert.rejects(factory.advance(), /Falta al menos un estudio científico/);
  assert.equal(asked, 1);
  assert.equal(rankOf('https://arxiv.org/pdf/1'), 'estudio');
  assert.equal(rankOf('https://www.iso.org/standard/78176.html'), 'norma');
  assert.equal(rankOf('https://www.sic.gov.co/x'), 'norma');
  assert.equal(rankOf('https://arxiv.org.falso.test/x'), null);
});

test('no se salta ninguna característica, no todo manda y ninguna opción lo cumple todo', () => {
  assert.equal(qualitiesProblem(qualities), null);
  assert.match(qualitiesProblem({ ...qualities, leftOut: qualities.leftOut.slice(1) }) ?? '', /Falta responder por funcion/);
  assert.match(qualitiesProblem({ ...qualities, qualities: qualities.qualities.map((item) => ({ ...item, weight: 'importa' as const })) }) ?? '', /y hay 0/);
  const options = compared([{ ticket: 'T009', why: 'Cambia todo' }]).options;
  assert.match(fitsProblem(options, qualities.qualities, 3, ['T001']) ?? '', /T009, que no está por construir/);
  assert.equal(fitsProblem(options, qualities.qualities, 3, ['T009']), null);
  assert.match(fitsProblem(options, qualities.qualities, 0, ['T009']) ?? '', /usa el dato 1, y solo hay 0/);
  const perfect = options.map((option) => ({ ...option, fits: (option.fits ?? []).map((item) => ({ ...item, level: 'cumple' as const })) }));
  assert.match(fitsProblem(perfect, qualities.qualities, 3, ['T009']) ?? '', /Toda arquitectura sacrifica algo/);
  assert.match(fitsProblem(design('a').options, qualities.qualities, 3, []) ?? '', /A1, A2, A3/);
  assert.deepEqual(skillsOf('evidence', { qualities: [] }), ['investigar']);
  assert.deepEqual(skillsOf('design', { qualities: qualities.qualities, stack: ['react 19'] }), ['decidir-arquitectura', 'arquitectura-completa']);
  assert.ok(specDraft.title !== '');
});
