import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileLab } from '../../src/adapters/lab.ts';
import { answersProblem, applyEdits, type EvalCase, failsClearly, judged, passesProgram, REPEATS, verdict } from '../../src/core/evals.ts';
import { InvalidDelivery, type Output, type StepName, STEPS } from '../../src/core/handoffs.ts';
import { inputText } from '../../src/core/input-text.ts';
import type { Bench } from '../../src/workflow/attempt.ts';
import { improve, settle } from '../../src/workflow/improve.ts';
import type { Agents } from '../../src/workflow/ports.ts';
import { reproduce } from '../../src/workflow/signals.ts';
import { config, newFactory, question, specDraft, write } from '../support.ts';

const root = join(import.meta.dirname, '..', '..');
const FILE = 'agents/planner.spec.md';
const asks: Output<'spec'> = { ...specDraft, questions: [question('person')] };

interface Script {
  /** Entrega del planificador según sus instrucciones y el pedido. */
  readonly spec: (instructions: string, request: string) => Output<'spec'>;
  readonly judge?: (delivery: string) => Output<'judge'>['answers'];
  readonly improve?: (call: number) => Output<'improve'>;
  readonly draft?: Output<'case'>;
}

const caseOf = (request: string, reserved: boolean) => ({
  step: 'spec', reserved, request, samples: [],
  checks: [{ id: 'pregunta', kind: 'program', says: 'pregunta algo', field: 'questions', pattern: '"kind":"person"', expect: 'present' }],
});

/** Laboratorio con archivos reales y agentes de guion. */
async function newBench(t: TestContext, script: Script): Promise<{ bench: Bench; engine: string; seen: { step: StepName; text: string }[] }> {
  const engine = await mkdtemp(join(tmpdir(), 'factory-lab-'));
  t.after(() => rm(engine, { recursive: true, force: true }));
  for (const folder of ['agents', 'skills']) await cp(join(root, folder), join(engine, folder), { recursive: true });
  await write(engine, {
    'evals/practica/caso.json': JSON.stringify(caseOf('Pedido de practica', false)), 'evals/practica/proyecto/a.md': 'a',
    'evals/reserva/caso.json': JSON.stringify(caseOf('Pedido secreto', true)), 'evals/reserva/proyecto/a.md': 'a',
  });
  const files = fileLab(engine, config, () => undefined);
  const seen: { step: StepName; text: string }[] = [];
  const agents = (changes?: ReadonlyMap<string, string>): Agents => ({
    spentUsd: () => 0,
    async ask(step, input, _cwd, reject) {
      const text = inputText(step, input);
      const call = seen.filter((entry) => entry.step === step).length;
      seen.push({ step, text });
      const instructions = [...(changes ?? (await files.instructions('spec'))).values()].join('\n');
      const handlers: Partial<Record<StepName, () => unknown>> = {
        spec: () => script.spec(instructions, text),
        judge: () => ({ answers: script.judge?.(text) ?? [] }),
        improve: () => script.improve?.(call),
        case: () => script.draft,
      };
      const output = STEPS[step].delivers.parse(handlers[step]?.()) as Output<typeof step>;
      const reason = (await reject?.(output)) ?? null;
      if (reason !== null) throw new InvalidDelivery(reason);
      return output;
    },
  });
  return { bench: { lab: { ...files, agents }, config, log: () => undefined }, engine, seen };
}

const edit = (replace: string): Output<'improve'> => ({
  title: 'Pregunta lo que falta', cause: 'La regla no estaba', edits: [{ file: FILE, find: '## En este paso: la especificación', replace: `## En este paso: la especificación\n${replace}` }],
});

test('una mejora se mide en casos que su autor no vio y no se aplica hasta que la persona acepta', async (t) => {
  const { bench, engine, seen } = await newBench(t, { spec: (text) => (text.includes('REGLA') ? asks : specDraft), improve: () => edit('REGLA') });
  const improvement = await improve('spec', bench);
  assert.ok(improvement !== null);
  assert.deepEqual(improvement.before, { 'practica/pregunta': 0, 'reserva/pregunta': 0 });
  assert.deepEqual(improvement.after, { 'practica/pregunta': REPEATS, 'reserva/pregunta': REPEATS });
  const given = seen.find(({ step }) => step === 'improve')?.text ?? '';
  assert.match(given, /Pedido de practica/);
  assert.doesNotMatch(given, /Pedido secreto/);
  assert.doesNotMatch(await readFile(join(engine, FILE), 'utf8'), /REGLA/);
  await settle(improvement, { accept: true }, bench);
  assert.match(await readFile(join(engine, FILE), 'utf8'), /REGLA/);
  assert.equal((await bench.lab.improvements())[0]?.accepted, true);
});

test('un cambio que solo sirve para el caso visto se descarta si empeora otro', async (t) => {
  const { bench, seen } = await newBench(t, {
    spec: (text, request) => (text.includes('TRAMPA') === request.includes('practica') ? asks : specDraft),
    improve: () => edit('TRAMPA'),
  });
  assert.equal(await improve('spec', bench), null);
  assert.deepEqual(await bench.lab.improvements(), []);
  assert.match(seen.filter(({ step }) => step === 'improve')[1]?.text ?? '', /## rejected[\s\S]*Empeora 1/);
});

test('si todo pasa no propone cambios, y un empate no cambia nada', async (t) => {
  const { bench, seen } = await newBench(t, { spec: () => asks });
  assert.equal(await improve('spec', bench), null);
  assert.ok(!seen.some(({ step }) => step === 'improve'));
  assert.match(verdict({ a: 2 }, { a: 2 }) ?? '', /Ninguna comprobación mejora/);
  assert.match(verdict({ a: 2, b: 3 }, { a: 3, b: 2 }) ?? '', /Empeora/);
  assert.match(verdict({ a: 2, b: 3 }, { a: 3, b: 3 }) ?? '', /con claridad/, 'una repetición de diferencia puede ser casualidad');
  assert.equal(verdict({ a: 1, b: 3 }, { a: 3, b: 3 }), null);
  assert.equal(failsClearly({ a: 2, b: 3 }), false);
  assert.equal(failsClearly({ a: 1, b: 3 }), true);
});

test('un cambio solo toca los archivos del paso, donde el texto aparece una vez', () => {
  const files = new Map([[FILE, 'uno dos dos']]);
  assert.equal(applyEdits(files, [{ file: FILE, find: 'uno', replace: '$&' }]).get(FILE), '$& dos dos');
  assert.throws(() => applyEdits(files, [{ file: 'agents/_comun.md', find: 'a', replace: '' }]), /no es un archivo de este paso/);
  assert.throws(() => applyEdits(files, [{ file: FILE, find: 'dos', replace: '' }]), /una sola vez/);
});

test('el evaluador debe citar la entrega de verdad y responder todo', () => {
  const answer = (quote: string) => [{ id: 'a', answer: 'yes' as const, quote }];
  assert.equal(answersProblem(answer('el botón dice «Pagar»'), [{ id: 'a' }], '{"text": "Y el botón dice \\"Pagar\\" siempre"}'), null);
  assert.match(answersProblem(answer('otra cosa'), [{ id: 'a' }], 'texto') ?? '', /no aparece/);
  assert.match(answersProblem(answer(''), [{ id: 'a' }], 'texto') ?? '', /no aparece/);
  assert.match(answersProblem([], [{ id: 'a' }], 'texto') ?? '', /Responde a/);
});

const draft: Output<'case'> = {
  name: 'caso-nuevo', request: 'Quiero registrar las ventas del día', files: [{ path: 'src/ventas.js', content: 'export {};' }],
  check: { id: 'errores', kind: 'judge', says: 'dice qué pasa si falla', question: '¿Dice qué pasa si falla?', expect: 'yes' },
  wrong: 'Se guarda la venta', right: 'Si falla, entonces avisa',
};
const signal = { id: 'N001', step: 'spec' as const, correction: 'Falta decir qué pasa si falla', delivery: '{}', result: null };
const seesFailure = (text: string) => [{ id: 'errores', answer: text.includes('Si falla') ? ('yes' as const) : ('no' as const), quote: text.includes('Si falla') ? 'Si falla' : '' }];

test('una corrección se vuelve caso de práctica solo si el agente repite el error', async (t) => {
  const repeats = await newBench(t, { spec: () => specDraft, draft, judge: seesFailure });
  assert.equal(await reproduce(signal, repeats.bench), 'Caso caso-nuevo');
  assert.equal((await repeats.bench.lab.cases('spec')).find(({ name }) => name === 'caso-nuevo')?.reserved, false);

  const right = await newBench(t, { spec: () => ({ ...specDraft, goal: 'Si falla, entonces avisa' }), draft, judge: seesFailure });
  assert.match(await reproduce(signal, right.bench), /no cometió el error/);
  assert.deepEqual(await readdir(join(right.engine, 'evals')), ['practica', 'reserva']);
});

test('no se le cree a un evaluador que falla con una respuesta conocida', async (t) => {
  const { bench } = await newBench(t, { spec: () => specDraft, draft, judge: () => [{ id: 'errores', answer: 'no', quote: '' }] });
  assert.match(await reproduce(signal, bench), /respuesta conocida: errores/);
});

test('corregir una spec deja anotado el fallo del planificador', async () => {
  const factory = await newFactory();
  await factory.request();
  await factory.answer('approve-spec', { accept: false, correction: 'Falta el caso sin conexión' });
  const state = await factory.deps.store.state(config);
  assert.deepEqual(state.signals.map(({ step, correction, result }) => [step, correction, result]), [['spec', 'Falta el caso sin conexión', null]]);
  assert.match((await factory.advance()).notices.join(), /Corregiste a un agente 1 vez/);
});

test('los casos de la fábrica son válidos, con práctica, reserva y evaluador calibrado en ambos sentidos', async () => {
  const cases: EvalCase[] = await fileLab(root, config, () => undefined).cases('spec');
  assert.deepEqual([...new Set(cases.map(({ reserved }) => reserved))].sort(), [false, true]);
  for (const item of cases) {
    for (const { id } of judged(item)) {
      const known = item.samples.map(({ answers }) => answers[id]);
      assert.ok(known.includes('yes') && known.includes('no'), `${item.name}/${id}`);
    }
  }
  const check = cases.flatMap(({ checks }) => checks).find(({ id }) => id === 'medio-investigado');
  assert.ok(check?.kind === 'program');
  const channel = { ...question('person'), question: '¿El aviso llega por mensaje o llamada?' };
  assert.equal(passesProgram(check, { questions: [channel] }), false);
  assert.equal(passesProgram(check, { questions: [{ ...channel, kind: 'technical' }] }), true);
});
