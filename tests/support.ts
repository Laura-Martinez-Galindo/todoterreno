import { ATTACKS, type Attack } from '../src/core/security.ts';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after } from 'node:test';
import type { z } from 'zod';
import { openAny } from '../src/adapters/open.ts';
import { shellCommands } from '../src/adapters/commands.ts';
import { git, gitRepository, gitWorkspace } from '../src/adapters/git.ts';
import { parseWorkflow } from '../src/adapters/pipeline.ts';
import { cleanEnv } from '../src/adapters/process.ts';
import { styleChecker } from '../src/adapters/style.ts';
import { placeFonts } from '../src/adapters/fonts.ts';
import { previewer } from '../src/adapters/previews.ts';
import { exampleIn } from '../src/adapters/example.ts';
import { fileStore } from '../src/adapters/store.ts';
import type { Question, Spec, Ticket, TicketDraft } from '../src/core/artifacts.ts';
import type { Design, Research } from '../src/core/proposals.ts';
import { type Config, configSchema } from '../src/core/config.ts';
import { findMissing } from '../src/core/detector.ts';
import { type Input, InvalidDelivery, type Output, type StepName, STEPS } from '../src/core/handoffs.ts';
import { inputText } from '../src/core/input-text.ts';
import { advance } from '../src/workflow/advance.ts';
import { type Answer, decide } from '../src/workflow/decide.ts';
import { EMPTY } from '../src/core/qualities.ts';
import { references } from './references.ts';
import { createSpec } from '../src/workflow/planning.ts';
import type { Dependencies } from '../src/workflow/ports.ts';

const agent = { model: 'x', maxUsd: 1 };
export const config: Config = configSchema.parse({
  claude: 'claude',
  charter: null,
  setup: null,
  gates: [{ name: 'sintaxis', run: 'node --check src/index.js' }],
  acceptance: { run: 'node --test "tests/acceptance/**/*.test.js"', one: 'node --test --test-name-pattern "{name}" "tests/acceptance/**/*.test.js"', paths: ['tests/acceptance/**'] },
  lessons: { run: 'node --test "tests/lessons/**/*.test.js"', paths: ['tests/lessons/**'] },
  contracts: ['src/contracts/**'],
  profiles: { backend: { paths: ['src/**', '!src/ui/**'], skills: ['factory:backend'] }, frontend: { paths: ['src/ui/**'], skills: ['factory:frontend'] } },
  risk: { high: ['src/pagos/**'], medium: ['src/**'] },
  limits: { attempts: 3, openReviews: 3, instructionChars: 12_000, inputChars: 60_000, minutes: 1, usdPerSession: 100 },
  agents: { researcher: agent, planner: agent, architect: agent, testAuthor: agent, builder: agent, qa: agent },
});

type Files = Readonly<Record<string, string>>;
export async function write(root: string, files: Files): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
}

const repos: string[] = [];
after(() => Promise.all(repos.map((repo) => rm(repo, { recursive: true, force: true, maxRetries: 5 }))));

export async function newRepo(files: Files = {}): Promise<string> {
  const repo = await mkdtemp(join(tmpdir(), 'factory-test-'));
  repos.push(repo);
  await git(repo, 'init', '-q', '-b', 'main');
  await git(repo, 'config', 'user.email', 'test@example.test');
  await git(repo, 'config', 'user.name', 'Test');
  await write(repo, { 'package.json': '{"type":"module"}\n', 'src/index.js': 'export {};\n', ...files });
  await git(repo, 'add', '-A');
  await git(repo, 'commit', '-q', '-m', 'inicio');
  return repo;
}

export const RIGHT = 'export const sum = (a, b) => a + b;\n';
export const WRONG = 'export const sum = (a, b) => a - b;\n';
export const testFile = (name: string, body: string, from = '../../src/sum.js') => `import assert from 'node:assert/strict';
import test from 'node:test';
import { sum } from '${from}';
test('${name}', () => { ${body} });
`;

export const specDraft: Output<'spec'> = {
  title: 'Sumar dos números',
  goal: 'La app necesita sumar dos números.',
  requirements: [{ id: 'R1', text: 'Se pueden sumar dos números' }],
  success: 'sum(2, 3) devuelve 5',
  today: [],
  assumptions: [],
  omissions: { errors: 'No aplica', permissions: 'No aplica', emptyData: 'No aplica', personalData: 'No aplica', mobile: 'No aplica', repeated: 'No aplica', wayBack: 'No aplica' },
  outOfScope: [],
  questions: [],
  files: ['src/sum.js'],
  risk: 'low',
};
export const ticketDraft: TicketDraft = {
  title: 'Sumar dos números',
  problem: 'Hace falta una función que sume.',
  requirements: ['R1'],
  criteria: [{ id: 'C1', given: 'Dos números', when: 'Se llama a sum(2, 3)', then: 'Devuelve 5' }],
  misuse: (['ajeno', 'repetido', 'invalido', 'cortado', 'expuesto', 'exceso'] as const).map((kind) => ({ kind, criterion: null, why: 'Solo es un cálculo' })),
  interfaces: ['src/sum.js exporta sum(a, b)'],
  outOfScope: [],
  files: ['src/sum.js'],
  profiles: ['backend'],
  decisions: [],
  after: [],
  newScreen: null,
  risk: 'low',
};
export const question = (kind: Question['kind']): Question => ({ id: 'Q1', kind, question: '¿Qué camino tomamos?', context: '', why: 'Cambia lo que se construye', suggestion: 'El camino corto' });
/** Pregunta en la primera ronda; en la segunda ya integró la respuesta. */
export const asking = (kind: Question['kind']) => (_: unknown, __: string, call: number): Output<'spec'> => ({ ...specDraft, questions: call === 0 ? [question(kind)] : [] });
const base = { summary: 'Un camino', value: 'Alto', cost: 'Bajo', risk: 'Bajo', difficulty: 'Baja', reversibility: 'Fácil' };
const rest = { recommendation: 'Opción A', unconfirmed: [] };
const fact = (url: string, stance: 'for' | 'against') => ({ claim: 'Sirve', url, quote: 'Una frase que sí aparece en la página', stance, date: 'sin fecha' });
/** Cada opción lleva un dato a favor de `url` y otro en contra de un sitio distinto. */
export const research = (url: string): Research => {
  const facts = [fact(url, 'for'), fact('https://otro.test/contra', 'against')];
  return { options: [{ name: 'Opción A', ...base, facts }, { name: 'Opción B', ...base, facts }], ...rest };
};
/** Datos para el arquitecto: el primero de `url` y los demás de otro sitio. */
export const evidence = (url: string): Output<'evidence'> => ({ unconfirmed: [], facts: [url, 'https://otro.test/a', 'https://otro.test/b'].map((page) => ({ claim: 'Lo que pasó', url: page, quote: 'Una frase que sí aparece en la página', date: '2026' })) });
export const design = (source: string, ...newPieces: readonly string[]): Design => {
  const option = { ...base, sources: [source], backing: [{ fact: 1, stance: 'for' as const }], newPieces: [...newPieces], failure: 'Se llena el disco y avisa el registro', revisit: 'Más de mil al día', release: 'Sale con el resto y se vuelve atrás igual', data: 'No cambia datos', outage: 'No usa servicios externos' };
  return { options: [{ name: 'Opción A', ...option }, { name: 'Opción B', ...option }], ...rest };
};
export const delivery: Output<'build'> = { summary: 'Hecho', doubts: [], contractChange: null, blocked: null, later: [] };
export const approved: Output<'verify'> = { criteria: [{ criterion: 'C1', met: true, evidence: 'sum(2, 3) devuelve 5', method: 'code', screenshots: [] }], findings: [], later: [] };

/** Un intento por categoría. `broke` reemplaza el de esa categoría. */
export const assault = (...broke: readonly Attack[]): Output<'attack'> => ({
  attacks: [...broke, ...ATTACKS.filter((category) => !broke.some((item) => item.category === category)).map((category): Attack => ({ category, goal: 'Romperlo', steps: 'Probar', result: 'resisted', evidence: 'Lo impidió', screenshots: [] }))],
});

/** Lo que escribe un agente antes de validarlo: los campos con valor por defecto pueden faltar. */
type Raw<S extends StepName> = z.input<(typeof STEPS)[S]['delivers']>;
type Weakness = Raw<'audit'>['weaknesses'][number];
/** Una revisión de seguridad completa, con las sospechas que se le den. */
export const audited = (...weaknesses: readonly Weakness[]): Raw<'audit'> => ({ weaknesses: [...weaknesses], reviewed: ATTACKS.map((category) => ({ category, conclusion: 'Lo cuida el servidor' })) });
export type Script = { [S in StepName]?: (input: Input<S>, cwd: string, call: number) => Promise<Raw<S>> | Raw<S> };

const DEFAULT: Script = {
  spec: () => specDraft,
  evidence: () => evidence('https://caso.test'), tickets: () => ({ tickets: [ticketDraft] }),
  tests: async ({ ticket }, cwd) => {
    await write(cwd, { [`tests/acceptance/${ticket.id}.test.js`]: testFile(`${ticket.id}-C1: suma`, 'assert.equal(sum(2, 3), 5)') });
    return { summary: 'Pruebas listas', already: [], offScreen: [], later: [] };
  },
  build: (_, cwd) => write(cwd, { 'src/sum.js': RIGHT }).then(() => delivery),
  references: () => references, critique: () => ({ problems: [] }), verify: () => approved, audit: () => audited(), attack: () => assault(),
};

export interface Factory {
  readonly repo: string;
  readonly deps: Dependencies;
  /** Entradas que recibió cada paso, en orden y ya como texto. */
  readonly calls: { step: StepName; text: string }[];
  request(): Promise<Spec>;
  advance(): Promise<ReturnType<typeof findMissing>>;
  answer(kind: string, answer?: Answer): Promise<void>;
  ticket(id?: string): Promise<{ ticket: Ticket; run: NonNullable<Awaited<ReturnType<Dependencies['store']['state']>>['tickets'][number]['run']>; merged: boolean }>;
}

/** Flujo real con Git, archivos y comandos reales; solo los agentes siguen un guion. */
export async function newFactory(script: Script = {}, change: Partial<Config> = {}, files: Files = {}): Promise<Factory> {
  const settled: Files = script.qualities === undefined ? { 'factory/arquitectura.json': JSON.stringify({ ...EMPTY, status: 'no hace falta' }) } : {};
  const repo = await newRepo({ ...settled, ...files });
  const settings = { ...config, ...change };
  const calls: Factory['calls'] = [];
  const steps = { ...DEFAULT, ...script };
  const store = fileStore(repo, join(import.meta.dirname, '..', 'skills'), settings, join(repo, '.git', 'persona'));
  const deps: Dependencies = {
    config: settings,
    store,
    repository: gitRepository(repo),
    commands: shellCommands(1, cleanEnv([])), parseWorkflow,
    checkStyle: styleChecker(join(repo, '.factory', 'pantallas', 'estilo')),
    placeFonts, remote: null, publisher: null, example: exampleIn(join(repo, '.factory', 'referencia'), 'chrome'),
    workspace: () => gitWorkspace(repo),
    openApp: (cwd) => (settings.app === null ? Promise.resolve(null) : openAny(settings.app, cwd, join(repo, '.factory', 'evidence'), settings)),
    snapshot: (urls) => Promise.resolve(urls.map((_, index) => (index === 0 ? null : `${index + 1}.png`))),
    preview: previewer('chrome', join(repo, '.factory', 'pantallas')),
    checkFacts: (facts) => Promise.resolve(facts.map(({ url }) => (url.includes('roto') ? 'broken' : url.includes('cerrado') ? 'closed' : 'found'))),
    log: () => undefined,
    agents: {
      spentUsd: () => calls.length,
      async ask(step, input, cwd, reject) {
        const text = inputText(step, input);
        const call = calls.filter((entry) => entry.step === step).length;
        calls.push({ step, text });
        const handler = steps[step] as ((given: typeof input, cwd: string, call: number) => unknown) | undefined;
        if (handler === undefined) throw new Error(`El guion no espera el paso ${step}`);
        const output = STEPS[step].delivers.parse(await handler(input, cwd, call)) as Output<typeof step>;
        const reason = (await reject?.(output)) ?? null;
        if (reason !== null) throw new InvalidDelivery(reason);
        return output;
      },
    },
  };
  return {
    repo, deps, calls,
    request: () => createSpec('Quiero sumar', null, deps),
    advance: () => advance(deps),
    async answer(kind, answer = { accept: true }) {
      const state = await store.state(settings);
      const pending = findMissing(state).person;
      const next = pending.find(({ action }) => action.kind === kind);
      if (next === undefined) throw new Error(`No espera ${kind}, sino ${pending.map(({ action }) => action.kind).join(', ')}`);
      await decide(state, next.action, answer, deps);
    },
    async ticket(id = 'T001') {
      const found = (await store.state(settings)).tickets.find(({ ticket }) => ticket.id === id);
      if (found?.run == null) throw new Error(`${id} no se ha construido`);
      return { ticket: found.ticket, run: found.run, merged: found.merged };
    },
  };
}

/** Lleva la fábrica hasta el primer resultado de construir. */
export async function untilBuilt(factory: Factory): Promise<void> {
  await factory.request();
  await factory.answer('approve-spec');
  await factory.advance();
  await factory.answer('approve-ticket');
  await factory.advance();
}
