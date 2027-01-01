import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { claudeArguments } from '../../src/adapters/arguments.ts';
import { loadSessions, saveSession } from '../../src/adapters/sessions.ts';
import { readChars, resultOf } from '../../src/adapters/stream.ts';
import { decisionText } from '../../src/core/present.ts';
import { healthText, type Session } from '../../src/core/health.ts';
import { isKnown } from '../../src/core/inbox.ts';
import { jot } from '../../src/workflow/inbox.ts';
import { noteAnswer } from '../../src/terminal.ts';
import { approved, config, delivery, newFactory, RIGHT, untilBuilt, write } from '../support.ts';

const page = { title: 'La página de contacto no abre en el celular', why: 'El botón queda tapado y nadie puede escribir', file: 'src/index.js' };
const notesOf = async (factory: Awaited<ReturnType<typeof newFactory>>) => (await factory.deps.store.state(config)).notes;

test('lo que un agente ve fuera de su ticket llega al planificador solo si tú aceptas', async () => {
  const factory = await newFactory({
    build: async (_, cwd) => {
      await write(cwd, { 'src/sum.js': RIGHT });
      return { ...delivery, later: [page] };
    },
    // QA vio lo mismo y lo contó con otras palabras.
    verify: () => ({ ...approved, later: [{ ...page, title: 'En celular la página de contacto no abre' }] }),
  });
  await untilBuilt(factory);
  const [note, ...others] = await notesOf(factory);
  assert.partialDeepStrictEqual(note, { id: 'P001', from: 'build', ticket: 'T001', status: 'open' });
  assert.equal(others.length, 0);
  const state = await factory.deps.store.state(config);
  assert.match(decisionText(state, { kind: 'plan-note', id: 'P001' }, []), /tapado[^]*T001[^]*src\/index\.js/);
  assert.equal(factory.calls.filter(({ step }) => step === 'spec').length, 1);
  await factory.answer('plan-note', { accept: true, choice: 'también en tabletas' });
  assert.match(factory.calls.filter(({ step }) => step === 'spec')[1]?.text ?? '', /contacto[^]*src\/index\.js[^]*también en tabletas/);
  const [planned] = await notesOf(factory);
  assert.partialDeepStrictEqual(planned, { status: 'planned', spec: 'S002' });
});

test('lo que un agente vio se guarda aunque su ticket se detenga', async () => {
  const factory = await newFactory({ build: () => ({ ...delivery, blocked: { criterion: 'C1', reason: 'Se contradice' }, later: [page] }), replan: () => { throw new Error('fin'); } });
  await factory.request();
  await factory.answer('approve-spec');
  await factory.advance();
  await factory.answer('approve-ticket');
  await assert.rejects(factory.advance(), /fin/);
  assert.equal((await notesOf(factory)).length, 1);
});

test('lo descartado guarda el motivo y no se vuelve a preguntar', async () => {
  const factory = await newFactory();
  await jot('Cambiar el logo del encabezado', factory.deps.store);
  await factory.answer('plan-note', { accept: false, correction: 'El logo se queda' });
  const notes = await notesOf(factory);
  assert.deepEqual([notes[0]?.status, notes[0]?.reason], ['discarded', 'El logo se queda']);
  assert.ok(isKnown({ title: 'Cambiar logo del encabezado', file: null }, notes));
  assert.ok(!isKnown({ title: 'Cambiar el correo del soporte', file: null }, notes));
  assert.equal(factory.calls.length, 0);
});

test('en la terminal, el código acepta con o sin ajuste, y otra cosa es el motivo para no hacerlo', () => {
  assert.deepEqual(noteAnswer(' p001 ', 'P001'), { accept: true, choice: '' });
  assert.deepEqual(noteAnswer('P001: solo en celular', 'P001'), { accept: true, choice: 'solo en celular' });
  assert.deepEqual(noteAnswer('no, ya no hace falta', 'P001'), { accept: false, correction: 'no, ya no hace falta' });
  assert.equal(noteAnswer('  ', 'P001'), null);
});

test('ningún agente lee por su cuenta los papeles de la fábrica', () => {
  for (const step of ['spec', 'build', 'verify', 'attack'] as const) {
    const args = claudeArguments(step, '', config);
    assert.match(args[args.indexOf('--disallowedTools') + 1] ?? '', /Read\(factory\/\*\*\)/, step);
  }
});

test('cuenta lo que leyó un agente y separa lo que le dio la fábrica', () => {
  const line = (value: unknown) => JSON.stringify(value);
  const stdout = [
    line({ type: 'system' }),
    line({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a', name: 'Grep', input: {} }, { type: 'tool_use', id: 'b', name: 'Read', input: {} }] } }),
    line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: 'x'.repeat(30) }] } }),
    line({ type: 'user', message: { content: [{ type: 'tool_result', content: [{ type: 'text', text: 'y'.repeat(12) }, { type: 'image', source: {} }] }] } }),
    line({ type: 'user', message: { content: 'hola' } }),
    line({ type: 'result', is_error: false, total_cost_usd: 0.5, structured_output: { a: 1 } }),
  ].join('\n');
  assert.deepEqual(readChars(stdout), { read: 42, searched: 30 });
  assert.deepEqual([resultOf(stdout)?.total_cost_usd, resultOf(stdout)?.structured_output], [0.5, { a: 1 }]);
  assert.equal(resultOf('cortado'), undefined);
});

const session = (change: Partial<Session> = {}): Session => ({ at: '2026-01-01', step: 'build', role: 'builder', attempt: 1, usd: 0.1, seconds: 9, given: 100, read: 900, ...change });

test('la salud de la fábrica dice qué agente mejorar, y calla si hay pocos datos', () => {
  const few = healthText([session(), session({ attempt: 2 })], { tickets: [] });
  assert.match(few, /10 % del contexto/);
  assert.match(few, /Todavía no hay una mejora clara/);
  const many = [...Array.from({ length: 4 }, () => session({ given: 900, read: 100 })), session({ attempt: 2 }), session({ attempt: 2 })];
  const text = healthText(many, { tickets: [] });
  assert.match(text, /«constructor» se le devuelve 50 %[^]*mejorar constructor/);
  assert.match(text, /«constructor» gasta \d+ % de su contexto en instrucciones/);
});

test('las sesiones se guardan una por línea y una línea dañada no borra las demás', async () => {
  const { repo } = await newFactory();
  await saveSession(repo, session());
  await saveSession(repo, session({ usd: 0.2 }));
  const path = join(repo, '.factory', 'sesiones.jsonl');
  await writeFile(path, `${await readFile(path, 'utf8')}{"at":`);
  assert.deepEqual((await loadSessions(repo)).map(({ usd }) => usd), [0.1, 0.2]);
});
