import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { loadInstructions } from '../../src/adapters/claude.ts';
import { tasteBook } from '../../src/adapters/tastes.ts';
import { remember } from '../../src/chat.ts';
import { type StepName, STEPS } from '../../src/core/handoffs.ts';
import { skillsOf } from '../../src/core/skills.ts';
import { MOST, type Taste, tastesList, tastesText } from '../../src/core/tastes.ts';
import { engine } from '../../src/context.ts';
import { restyle } from '../../src/workflow/style.ts';
import { config, newFactory, newRepo, ticketDraft } from '../support.ts';

const steps = Object.keys(STEPS) as StepName[];
const readersOf = (taste: Taste, input: object = {}): StepName[] => steps.filter((step) => tastesText([taste], step, input) !== null);
const taste = (change: Partial<Taste>): Taste => ({ id: 'G001', about: 'todo', text: 'Nada de morado', keep: 'here', ...change });

test('una corrección solo llega a los agentes después de que la persona dice que vale siempre', async () => {
  const factory = await newFactory();
  const { store } = factory.deps;
  const file = join(factory.repo, '.git', 'gusto.json');
  const say = async (about: string, text: string): Promise<string> => {
    await writeFile(file, JSON.stringify({ about, text }));
    return remember(file, store);
  };
  assert.match(await say('pantallas', 'Nada de morado'), /G001/);
  assert.equal(tastesText(await store.tastes(), 'screens', {}), null);
  await factory.answer('keep-taste', { accept: true, choice: 'todos' });
  assert.match(tastesText(await store.tastes(), 'screens', {}) ?? '', /- Nada de morado$/);
  assert.match(await say('pantallas', 'nada de Morado.'), /ya se le preguntó/);

  await say('codigo', 'Nombres en inglés');
  await factory.answer('keep-taste', { accept: false, correction: '' });
  await say('producto', 'Los precios van con IVA');
  await factory.answer('keep-taste', { accept: true, choice: 'Todo precio incluye IVA' });
  const list = tastesList(await store.tastes());
  assert.match(list, /G003 · producto · este proyecto: Todo precio incluye IVA\nM001 · pantallas · todos tus proyectos: Nada de morado/);
  assert.doesNotMatch(list, /inglés/);
  assert.equal((await store.state(config)).tastes.filter(({ keep }) => keep === 'ask').length, 0);

  // Otro proyecto de la misma persona solo ve lo que vale en todos.
  const other = tasteBook(join(await newRepo(), 'factory', 'gustos'), join(factory.repo, '.git', 'persona'));
  assert.deepEqual((await other.tastes()).map(({ id }) => id), ['M001']);
  await other.forgetTaste('M001');
  assert.doesNotMatch(tastesText(await store.tastes(), 'screens', {}) ?? '', /morado/);
});

test('cada agente recibe solo lo suyo, y quien sale a internet, nada', () => {
  assert.ok(!readersOf(taste({})).some((step) => STEPS[step].tools === 'web'));
  assert.deepEqual(readersOf(taste({ about: 'pantallas' })), ['style', 'screens', 'critique']);
  assert.ok(readersOf(taste({ about: 'pantallas' }), { style: 'x' }).includes('build'));
  assert.ok(!readersOf(taste({ about: 'codigo' })).includes('spec'));
  // Lo de este proyecto va de último porque manda.
  assert.match(tastesText([taste({ text: 'de aquí' }), taste({ id: 'M001', text: 'de todos', keep: 'everywhere' })], 'spec', {}) ?? '', /de todos\n- de aquí$/);
});

test('rechazar un estilo pregunta si eso vale siempre, y hay un tope', async () => {
  const factory = await newFactory({}, { style: 'DESIGN.md' });
  await restyle('Parece de un banco', factory.deps);
  const { store } = factory.deps;
  const [asked] = (await store.state(config)).tastes;
  assert.partialDeepStrictEqual(asked, { about: 'pantallas', text: 'Parece de un banco', keep: 'ask' });
  for (let index = 2; index < MOST + 2; index++) await store.saveTaste(taste({ id: `G${String(index).padStart(3, '0')}` }));
  await assert.rejects(factory.answer('keep-taste', { accept: true, choice: 'aquí' }), /Quita uno/);
});

test('cada tipo de pantalla trae su guía y todo cabe en el tope', async () => {
  const shop = { ticket: { ...ticketDraft, screenKind: 'tienda' as const }, fonts: ['Figtree'] };
  assert.deepEqual(skillsOf('screens', shop), ['direccion-visual', 'proponer-pantallas', 'tipo-tienda']);
  assert.deepEqual(skillsOf('screens', { ticket: ticketDraft }), ['proponer-pantallas']);
  assert.deepEqual(skillsOf('design', { stack: ['react 19.2.0'] }), ['decidir-arquitectura', 'que-libreria']);
  assert.deepEqual(skillsOf('design', { stack: ['react-dom 19.2.0', 'vue 3'] }), ['decidir-arquitectura']);
  for (const screenKind of ['datos', 'tienda', 'tramite', 'celular', 'asistente', 'lectura'] as const) {
    const text = await loadInstructions(engine, 'screens', new Map(), { ...shop, ticket: { ...ticketDraft, screenKind } });
    assert.ok(text.length < config.limits.instructionChars, `${screenKind}: ${text.length}`);
  }
});
