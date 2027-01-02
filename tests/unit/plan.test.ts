import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { git } from '../../src/adapters/git.ts';
import { asking, config, delivery, design, newFactory, research, RIGHT, specDraft, ticketDraft, untilBuilt, write } from '../support.ts';

const kinds = (items: readonly { action: { kind: string } }[]) => items.map(({ action }) => action.kind);

test('una pregunta de negocio va al investigador, con sus fuentes comprobadas, y tú eliges', async () => {
  const factory = await newFactory({
    spec: asking('business'),
    research: () => research('https://ejemplo.test/cerrado'),
  });
  await factory.request();
  assert.deepEqual(kinds((await factory.advance()).person), ['choose']);
  const [entry] = (await factory.deps.store.state(config)).decisions;
  assert.deepEqual(entry?.decision.unproven.map(({ proof }) => proof), ['closed', 'closed']);
  await factory.answer('choose', { accept: true, choice: 'Opción A' });
  await factory.advance();
  await factory.answer('approve-spec');
  await factory.advance();
  assert.match(factory.calls.find(({ step }) => step === 'tickets')?.text ?? '', /choice: Opción A/);
});

test('el investigador debe dar direcciones y el arquitecto archivos que existan', async () => {
  const web = await newFactory({ spec: asking('technical'), research: () => ({ ...research('https://a.test/'), options: [] }) });
  await web.request();
  await assert.rejects(web.advance(), /options/);
  for (const source of ['src/inventado.js', '../fuera.js', '/etc/passwd']) {
    const code = await newFactory({ spec: asking('architecture'), design: () => design(source) });
    await code.request();
    await assert.rejects(code.advance(), /no es un archivo del proyecto/, source);
  }
});

test('una preferencia personal no pasa por ningún agente', async () => {
  const factory = await newFactory({ spec: asking('person') });
  await factory.request();
  assert.deepEqual(kinds((await factory.advance()).person), ['choose']);
  assert.deepEqual(factory.calls.map(({ step }) => step), ['spec']);
});

const CONTRACT = 'export const LIMITE = 10;\n';

test('los contratos se revisan e integran antes de crear tickets, y puedes rechazarlos', async () => {
  const factory = await newFactory({
    spec: asking('architecture'),
    design: () => design('src/index.js'),
    contracts: async (_, cwd, call) => {
      if (call === 1) assert.match(await readFile(join(cwd, 'src/contracts/limite.js'), 'utf8'), /LIMITE = 1;/, 'corrige lo que ya había');
      await write(cwd, { 'src/contracts/limite.js': call === 0 ? 'export const LIMITE = 1;\n' : CONTRACT });
      return { summary: 'Define el límite', rules: [], unchecked: [] };
    },
  });
  await factory.request();
  await factory.advance();
  await factory.answer('choose', { accept: true, choice: 'Opción A' });
  assert.deepEqual(kinds((await factory.advance()).person), ['review-contracts']);
  await factory.answer('review-contracts', { accept: false, correction: 'El límite es diez' });
  await factory.advance();
  assert.match(factory.calls.filter(({ step }) => step === 'contracts')[1]?.text ?? '', /El límite es diez/);
  assert.ok(!factory.calls.some(({ step }) => step === 'tickets'));
  await factory.answer('review-contracts');
  assert.equal(await git(factory.repo, 'show', 'main:src/contracts/limite.js'), CONTRACT);
  assert.deepEqual(kinds((await factory.advance()).person), ['approve-spec']);
});

test('si el constructor necesita otro contrato, lo pide y decide una persona', async () => {
  const factory = await newFactory({
    build: async (_, cwd, call) => {
      if (call === 0) return { ...delivery, contractChange: { contract: 'src/contracts/a.js', reason: 'Falta la moneda', proposal: 'Agregar moneda' } };
      await write(cwd, { 'src/sum.js': RIGHT });
      return delivery;
    },
    design: () => design('src/index.js'),
    contracts: async (_, cwd) => {
      await write(cwd, { 'src/contracts/a.js': "export const MONEDA = 'EUR';\n" });
      return { summary: 'Agrega la moneda', rules: [], unchecked: [] };
    },
  });
  await untilBuilt(factory);
  assert.match(factory.calls.find(({ step }) => step === 'design')?.text ?? '', /Falta la moneda/);
  assert.ok(!factory.calls.some(({ step }) => step === 'replan'), 'nadie reinterpreta el pedido');
  await factory.answer('choose', { accept: true, choice: 'Opción A' });
  await factory.advance();
  await factory.answer('review-contracts');
  assert.deepEqual(kinds((await factory.advance()).person), ['approve-ticket'], 'la aprobación anterior ya no vale');
  await factory.answer('approve-ticket');
  await factory.advance();
  const { run, ticket } = await factory.ticket();
  assert.equal(run.status, 'ready', run.reason);
  assert.deepEqual(ticket.decisions, ['D001']);
});

test('un requisito que no quedó en ningún ticket no pasa', async () => {
  const requirements = [...specDraft.requirements, { id: 'R2', text: 'Se pueden restar dos números' }];
  const factory = await newFactory({ spec: () => ({ ...specDraft, requirements }) });
  await factory.request();
  await factory.answer('approve-spec');
  await assert.rejects(factory.advance(), /Ningún ticket cubre R2/);
});

test('el plan no puede esconder riesgo, inventar perfiles ni desordenar tickets', async () => {
  const cases = [
    { change: { profiles: ['magia'] }, reason: /no existe el perfil magia/ },
    { change: { files: ['src/contracts/a.js'] }, reason: /no pueden editar/ },
    { change: { after: [1] }, reason: /solo puede nombrar tickets anteriores/ },
    { change: { decisions: ['D009'] }, reason: /no existe la decisión D009/ },
  ];
  for (const { change, reason } of cases) {
    const factory = await newFactory({ tickets: () => ({ tickets: [{ ...ticketDraft, ...change }] }) });
    await factory.request();
    await factory.answer('approve-spec');
    await assert.rejects(factory.advance(), reason);
  }
  const low = await newFactory({ spec: () => ({ ...specDraft, files: ['README.md'] }) });
  await low.request();
  await assert.rejects(low.advance(), /tiene más riesgo que la especificación/);
});

test('un ticket espera a los que van antes', async () => {
  const second = { ...ticketDraft, title: 'Usar la suma', after: [1] };
  const factory = await newFactory({ tickets: () => ({ tickets: [ticketDraft, second] }) });
  await factory.request();
  await factory.answer('approve-spec');
  await factory.advance();
  await factory.answer('approve-ticket');
  await factory.answer('approve-ticket');
  assert.deepEqual(kinds((await factory.advance()).person), ['review-ticket']);
  assert.equal(factory.calls.filter(({ step }) => step === 'build').length, 1);
});

test('con demasiadas revisiones abiertas no se construye otro', async () => {
  const factory = await newFactory(
    { tickets: () => ({ tickets: [ticketDraft, { ...ticketDraft, title: 'Otra suma' }] }) },
    { limits: { ...config.limits, openReviews: 1 } },
  );
  await factory.request();
  await factory.answer('approve-spec');
  await factory.advance();
  await factory.answer('approve-ticket');
  await factory.answer('approve-ticket');
  const missing = await factory.advance();
  assert.deepEqual(missing.agent, []);
  assert.equal(factory.calls.filter(({ step }) => step === 'build').length, 1);
  assert.match(missing.notices.join(), /demasiados cambios esperando/);
});

test('el tope de gasto detiene la sesión antes de otro paso', async () => {
  const factory = await newFactory({}, { limits: { ...config.limits, usdPerSession: 1 } });
  await factory.request();
  await factory.answer('approve-spec');
  assert.deepEqual(kinds((await factory.advance()).agent), ['tickets']);
});

test('corregir la especificación conserva las decisiones y pide otra aprobación', async () => {
  const factory = await newFactory({ spec: asking('person') });
  await factory.request();
  await factory.advance();
  await factory.answer('choose', { accept: true, choice: 'Azul' });
  await factory.advance();
  await factory.answer('approve-spec', { accept: false, correction: 'También debe restar' });
  assert.match(factory.calls.at(-1)?.text ?? '', /También debe restar/);
  const [entry] = (await factory.deps.store.state(config)).specs;
  assert.deepEqual([entry?.approved, entry?.spec.questions.length], [false, 1]);
});

test('cambiar un ticket aprobado anula la aprobación', async () => {
  const factory = await newFactory();
  await factory.request();
  await factory.answer('approve-spec');
  await factory.advance();
  await factory.answer('approve-ticket');
  const approvedNow = async () => (await factory.deps.store.state(config)).tickets[0];
  const before = await approvedNow();
  assert.equal(before?.approved, true);
  await factory.deps.store.saveTicket({ ...before.ticket, title: 'Otra cosa distinta' });
  assert.equal((await approvedNow())?.approved, false);
});
