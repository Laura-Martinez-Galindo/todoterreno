#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { claudeAgents } from './adapters/claude.ts';
import { openApp } from './adapters/app.ts';
import { shellCommands } from './adapters/commands.ts';
import { requireDoctor, runDoctor } from './adapters/doctor.ts';
import { git, gitRepository, gitWorkspace } from './adapters/git.ts';
import { checkFacts } from './adapters/links.ts';
import { gitHub } from './adapters/github.ts';
import { parseWorkflow } from './adapters/pipeline.ts';
import { cleanEnv, ENV } from './adapters/process.ts';
import { publisher } from './adapters/publisher.ts';
import { styleChecker } from './adapters/style.ts';
import { fileLab } from './adapters/lab.ts';
import { previewer } from './adapters/previews.ts';
import { loadSessions, saveSession } from './adapters/sessions.ts';
import { fileStore, loadConfig } from './adapters/store.ts';
import { factoryVersion } from './adapters/version.ts';
import { findMissing } from './core/detector.ts';
import type { PersonAction } from './core/state.ts';
import { improvementText, type Measured } from './core/evals.ts';
import { healthText } from './core/health.ts';
import { decisionText, missingText } from './core/present.ts';
import { equip, prepare } from './setup.ts';
import { askApproval, askPerson, requirePerson } from './terminal.ts';
import { advance } from './workflow/advance.ts';
import { decide } from './workflow/decide.ts';
import type { Bench } from './workflow/attempt.ts';
import { jot } from './workflow/inbox.ts';
import { improve, settle } from './workflow/improve.ts';
import { createSpec } from './workflow/planning.ts';
import type { Dependencies } from './workflow/ports.ts';
import { reject } from './workflow/release.ts';
import { reproduce } from './workflow/signals.ts';

const HELP = `Uso: factory <comando>

  preparar           Configura la fábrica en un proyecto: lee sus tecnologías y te hace seis preguntas
  equipar            El investigador busca lo que hay que saber de tu negocio y tú decides qué aprende la fábrica
  revisar            Comprueba que los agentes no salgan de su carpeta
  pedir "<idea>"     Empieza una función nueva. También: pedir --archivo <ruta>
  seguir             Los agentes avanzan hasta que haga falta una decisión tuya
  decidir            Te muestra cada decisión pendiente: elegir, aprobar, corregir o integrar
  volver "<motivo>"  Lo último publicado está mal: te ofrece volver a la versión anterior
  anotar "<idea>"    Deja algo en la bandeja para planearlo después. No gasta
  estado             Todo lo que falta, y quién debe hacerlo
  mejorar <agente>   Mide a un agente (planificador, investigador, arquitecto, reglas, qa, pruebas, constructor, rojo o azul) y propone cambios a sus instrucciones
  salud              Dónde se traba la fábrica: qué se devuelve, cuánto cuesta y cuánto contexto es texto
  mejoras            Te muestra esos cambios con sus resultados para que los aceptes o no`;

const log = (message: string) => { console.log(message); };
const engine = join(import.meta.dirname, '..');

interface Context extends Dependencies {
  readonly repo: string;
}

async function context(): Promise<Context> {
  const repo = (await git(process.cwd(), 'rev-parse', '--show-toplevel')).trim();
  const config = await loadConfig(repo, 'HEAD');
  const env = cleanEnv(config.env);
  return {
    repo,
    config,
    log,
    checkFacts,
    parseWorkflow,
    checkStyle: styleChecker(join(repo, '.factory', 'pantallas', 'estilo')),
    remote: config.release === null ? null : gitHub(repo, config.release),
    // Publicar corre un comando que aprobó la persona, no código de un agente: es el único que recibe sus claves.
    publisher: config.release?.production == null ? null : publisher(config.release.production, shellCommands(config.limits.minutes, ENV), repo),
    preview: previewer(config.app?.browser ?? 'chrome', join(repo, '.factory', 'pantallas')),
    agents: claudeAgents(config, engine, log, { record: (session) => saveSession(repo, session) }),
    commands: shellCommands(config.limits.minutes, env),
    repository: gitRepository(repo),
    store: fileStore(repo, join(engine, 'skills'), config),
    workspace: () => gitWorkspace(repo),
    openApp: (cwd) => (config.app === null ? Promise.resolve(null) : openApp(config.app, cwd, join(repo, '.factory', 'evidence'), env)),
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
  if (missing.person.length > 0) log('\nCuando quieras: factory decidir');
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
  const loose = await git(deps.repo, 'status', '--porcelain', '--', 'factory');
  log(`\nNo hay más decisiones por ahora. Continúa con: factory seguir${loose === '' ? '' : '\n\nLa carpeta factory guarda tus especificaciones y decisiones. Tiene cambios sin guardar en Git.'}`);
}

const benchOf = ({ config }: Context): Bench => ({ lab: fileLab(engine, config, log), config, log });

const STEP_OF: ReadonlyMap<string, Measured> = new Map([['planificador', 'spec'], ['tickets', 'tickets'], ['investigador', 'research'], ['arquitecto', 'design'], ['reglas', 'contracts'], ['qa', 'verify'], ['pruebas', 'tests'], ['constructor', 'build'], ['rojo', 'audit'], ['azul', 'defend']]);

async function improveAgent(agent: string | undefined, deps: Context): Promise<void> {
  const step = STEP_OF.get(agent ?? '');
  if (step === undefined) throw new Error('Di qué agente medir: mejorar planificador, tickets, investigador, arquitecto, reglas, qa, pruebas, constructor, rojo o azul.');
  await requireDoctor(deps.repo, deps.config);
  const bench = benchOf(deps);
  if ((await bench.lab.improvements()).some(({ accepted }) => accepted === null)) throw new Error('Hay una mejora esperando tu decisión: factory mejoras');
  const { signals } = await deps.store.state(deps.config);
  for (const signal of signals.filter((entry) => entry.result === null && entry.step === step)) {
    const result = await reproduce(signal, bench);
    await deps.store.saveSignal({ ...signal, result });
    log(`${signal.id}: ${result}`);
  }
  const improvement = await improve(step, bench);
  if (improvement !== null) log(`\n${improvementText(improvement)}\n\nTodavía no se aplicó. Para decidir: factory mejoras`);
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

async function changedFiles({ kind, id }: PersonAction, { repo }: Context): Promise<string[]> {
  if (!kind.startsWith('review-')) return [];
  const names = await git(repo, 'diff', '--name-only', '--no-renames', '-z', `HEAD...factory/${id}`);
  return names.split('\0').filter((name) => name !== '');
}

async function jotDown(title: string | undefined, { store }: Context): Promise<void> {
  if (title === undefined || title.trim() === '') throw new Error('Escribe entre comillas lo que quieres dejar anotado.');
  log(`${await jot(title, store)} quedó en la bandeja. Para planearla: factory decidir`);
}

async function health({ repo, store, config }: Context): Promise<void> {
  log(healthText(await loadSessions(repo), await store.state(config)));
}

const COMMANDS: Readonly<Record<string, (deps: Context, argument: string | undefined) => Promise<void>>> = {
  equipar: equip,
  seguir: proceed,
  decidir: decidePending,
  anotar: (deps, title) => jotDown(title, deps),
  volver: async (deps, reason) => {
    if (reason === undefined || reason.trim() === '') throw new Error('Escribe entre comillas qué está mal en lo publicado.');
    await reject(reason, deps);
  },
  salud: health,
  mejorar: (deps, agent) => improveAgent(agent, deps),
  mejoras: decideImprovements,
  estado: async ({ store, config }) => {
    log(missingText(findMissing(await store.state(config))));
  },
  revisar: async ({ repo, config }) => {
    await runDoctor(repo, config);
    log('Listo: los agentes no pudieron leer ni escribir fuera de su carpeta.');
  },
};

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { archivo: { type: 'string' } } });
  const [command = '', argument] = positionals;
  if (command === 'version') {
    log(await factoryVersion(engine));
    return;
  }
  if (command === 'preparar') return prepare(log);
  if (command === 'pedir') return request(argument, values.archivo);
  const run = Object.hasOwn(COMMANDS, command) ? COMMANDS[command] : undefined;
  if (run === undefined) {
    log(HELP);
    return;
  }
  await run(await context(), argument);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
