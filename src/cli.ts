#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface, type Interface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { claudeAgents } from './adapters/claude.ts';
import { openApp } from './adapters/app.ts';
import { shellCommands } from './adapters/commands.ts';
import { requireDoctor, runDoctor } from './adapters/doctor.ts';
import { git, gitRepository, gitWorkspace } from './adapters/git.ts';
import { checkFacts } from './adapters/links.ts';
import { fileLab } from './adapters/lab.ts';
import { previewer } from './adapters/previews.ts';
import { fileStore, loadConfig } from './adapters/store.ts';
import { findMissing, type PersonAction, type State } from './core/detector.ts';
import { improvementText, type Measured } from './core/evals.ts';
import { chosenText, decisionText, missingText } from './core/present.ts';
import { advance } from './workflow/advance.ts';
import { type Answer, decide } from './workflow/decide.ts';
import type { Bench } from './workflow/attempt.ts';
import { improve, settle } from './workflow/improve.ts';
import { createSpec } from './workflow/planning.ts';
import type { Dependencies } from './workflow/ports.ts';
import { reproduce } from './workflow/signals.ts';

const HELP = `Uso: npm run factory -- <comando>

  revisar            Comprueba que los agentes no salgan de su carpeta. Es el primer paso
  pedir "<idea>"     Empieza una función nueva. También: pedir --archivo <ruta>
  seguir             Los agentes avanzan hasta que haga falta una decisión tuya
  decidir            Te muestra cada decisión pendiente: elegir, aprobar, corregir o integrar
  estado             Todo lo que falta, y quién debe hacerlo
  mejorar <agente>   Mide a un agente (planificador, investigador, arquitecto, reglas, qa, pruebas, constructor, rojo o azul) y propone cambios a sus instrucciones
  mejoras            Te muestra esos cambios con sus resultados para que los aceptes o no`;

const log = (message: string) => {
  console.log(message);
};
const engine = join(import.meta.dirname, '..');

interface Context extends Dependencies {
  readonly repo: string;
}

async function context(): Promise<Context> {
  const repo = (await git(process.cwd(), 'rev-parse', '--show-toplevel')).trim();
  const config = await loadConfig(repo, 'HEAD');
  return {
    repo,
    config,
    log,
    checkFacts,
    preview: previewer(config.app?.browser ?? 'chrome', join(repo, '.factory', 'pantallas')),
    agents: claudeAgents(config, engine, log),
    commands: shellCommands(config.limits.minutes),
    repository: gitRepository(repo),
    store: fileStore(repo, join(engine, 'skills'), config),
    workspace: () => gitWorkspace(repo),
    openApp: (cwd) => (config.app === null ? Promise.resolve(null) : openApp(config.app, cwd, join(repo, '.factory', 'evidence'))),
  };
}

async function request(idea: string | undefined, file: string | undefined): Promise<void> {
  const text = file === undefined ? idea : await readFile(file, 'utf8');
  if (text === undefined || text.trim() === '') throw new Error('Escribe la idea entre comillas o usa --archivo.');
  const deps = await context();
  await requireDoctor(deps.repo, deps.config);
  const spec = await createSpec(text, null, deps);
  log(`${spec.id}: ${spec.title}. ${spec.questions.length} pregunta(s) por resolver.`);
  await proceed(deps);
}

async function proceed(deps: Context): Promise<void> {
  await requireDoctor(deps.repo, deps.config);
  const missing = await advance(deps);
  log(`\n${missingText(missing)}`);
  if (missing.person.length > 0) log('\nCuando quieras: npm run factory -- decidir');
}

async function decidePending(deps: Context): Promise<void> {
  requirePerson();
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const skipped = new Set<string>();
  try {
    for (;;) {
      const state = await deps.store.state(deps.config);
      const next = findMissing(state).person.find(({ action }) => !skipped.has(action.id));
      if (next === undefined) break;
      log(`\n${'─'.repeat(60)}\n${next.text}\n`);
      log(decisionText(state, next.action, await changedFiles(next.action, deps)));
      const answer = await askPerson(terminal, state, next.action);
      if (answer === null) skipped.add(next.action.id);
      else await decide(state, next.action, answer, deps);
    }
  } finally {
    terminal.close();
  }
  log('\nNo hay más decisiones por ahora. Continúa con: npm run factory -- seguir');
}

const benchOf = ({ config }: Context): Bench => ({ lab: fileLab(engine, config, log), config, log });

const STEP_OF: ReadonlyMap<string, Measured> = new Map([['planificador', 'spec'], ['tickets', 'tickets'], ['investigador', 'research'], ['arquitecto', 'design'], ['reglas', 'contracts'], ['qa', 'verify'], ['pruebas', 'tests'], ['constructor', 'build'], ['rojo', 'attack'], ['azul', 'defend']]);

async function improveAgent(agent: string | undefined, deps: Context): Promise<void> {
  const step = STEP_OF.get(agent ?? '');
  if (step === undefined) throw new Error('Di qué agente medir: mejorar planificador, tickets, investigador, arquitecto, reglas, qa, pruebas, constructor, rojo o azul.');
  await requireDoctor(deps.repo, deps.config);
  const bench = benchOf(deps);
  if ((await bench.lab.improvements()).some(({ accepted }) => accepted === null)) throw new Error('Hay una mejora esperando tu decisión: npm run factory -- mejoras');
  const { signals } = await deps.store.state(deps.config);
  for (const signal of signals.filter((entry) => entry.result === null && entry.step === step)) {
    const result = await reproduce(signal, bench);
    await deps.store.saveSignal({ ...signal, result });
    log(`${signal.id}: ${result}`);
  }
  const improvement = await improve(step, bench);
  if (improvement !== null) log(`\n${improvementText(improvement)}\n\nTodavía no se aplicó. Para decidir: npm run factory -- mejoras`);
}

async function decideImprovements(deps: Context): Promise<void> {
  requirePerson();
  const bench = benchOf(deps);
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (const improvement of (await bench.lab.improvements()).filter(({ accepted }) => accepted === null)) {
      log(improvementText(improvement));
      const answer = await askApproval(terminal, improvement.id);
      if (answer !== null) await settle(improvement, answer, bench);
    }
  } finally {
    terminal.close();
  }
  log('\nNo hay más mejoras por decidir.');
}

function requirePerson(): void {
  if (!process.stdin.isTTY) throw new Error('Solo una persona puede decidir, desde una terminal interactiva.');
}

async function changedFiles({ kind, id }: PersonAction, { repo }: Context): Promise<string[]> {
  if (!kind.startsWith('review-')) return [];
  const names = await git(repo, 'diff', '--name-only', '--no-renames', '-z', `HEAD...factory/${id}`);
  return names.split('\0').filter((name) => name !== '');
}

async function askPerson(terminal: Interface, state: State, { kind, id }: PersonAction): Promise<Answer | null> {
  if (kind === 'choose') {
    const reply = (await terminal.question('\nEscribe el número de la opción o tu propia respuesta (Enter para dejarlo pendiente): ')).trim();
    const decision = state.decisions.find((entry) => entry.decision.id === id)?.decision;
    return reply === '' || decision === undefined ? null : { accept: true, choice: chosenText(decision, reply) };
  }
  if (kind === 'choose-screen') {
    const reply = (await terminal.question('\nEscribe el número, solo o con un ajuste, o explica qué cambiar en todas (Enter para dejarlo pendiente): ')).trim();
    return reply === '' ? null : { accept: true, choice: reply };
  }
  return askApproval(terminal, id);
}

async function askApproval(terminal: Interface, id: string): Promise<{ accept: true } | { accept: false; correction: string } | null> {
  const reply = (await terminal.question(`\nEscribe ${id} para aceptar, o explica qué corregir (Enter para dejarlo pendiente): `)).trim();
  if (reply === '') return null;
  return reply.toUpperCase() === id ? { accept: true } : { accept: false, correction: reply };
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { archivo: { type: 'string' } } });
  const [command, idea] = positionals;
  if (command === 'pedir') return request(idea, values.archivo);
  if (command === 'mejorar') return improveAgent(idea, await context());
  if (command === 'mejoras') return decideImprovements(await context());
  if (command === 'seguir') return proceed(await context());
  if (command === 'decidir') return decidePending(await context());
  if (command === 'estado') {
    const { store, config } = await context();
    log(missingText(findMissing(await store.state(config))));
    return;
  }
  if (command === 'revisar') {
    const { repo, config } = await context();
    await runDoctor(repo, config);
    log('Listo: los agentes no pudieron leer ni escribir fuera de su carpeta.');
    return;
  }
  log(HELP);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
