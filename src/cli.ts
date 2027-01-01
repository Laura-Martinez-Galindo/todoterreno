#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { installSandbox } from './adapters/sandbox.ts';
import { requireDoctor, runDoctor } from './adapters/doctor.ts';
import { git } from './adapters/git.ts';
import { fileLab } from './adapters/lab.ts';
import { loadSessions } from './adapters/sessions.ts';
import { factoryVersion } from './adapters/version.ts';
import { connect } from './adapters/connect.ts';
import { changedFiles, type Context, engine, openContext } from './context.ts';
import { askText, remember, suggest } from './chat.ts';
import { findMissing } from './core/detector.ts';
import { improvementText, type Measured } from './core/evals.ts';
import { healthText } from './core/health.ts';
import { decisionText, missingText } from './core/present.ts';
import { tastesList } from './core/tastes.ts';
import { equip, prepare } from './setup.ts';
import { askApproval, askPerson, requirePerson } from './terminal.ts';
import { advance } from './workflow/advance.ts';
import { patiently } from './core/plan-limit.ts';
import { decide } from './workflow/decide.ts';
import type { Bench } from './workflow/attempt.ts';
import { jot } from './workflow/inbox.ts';
import { improve, settle } from './workflow/improve.ts';
import { createSpec } from './workflow/planning.ts';
import { fix } from './workflow/fix.ts';
import { reviewArchitecture } from './workflow/architecture.ts';
import { restyle } from './workflow/style.ts';
import { reject } from './workflow/release.ts';
import { reproduce } from './workflow/signals.ts';

const HELP = `Uso: factory <comando>

  conectar           Desde ahora hablas con Claude Code en este proyecto: él maneja la fábrica y te pregunta en el chat
  preparar           Configura la fábrica en un proyecto: lee sus tecnologías y te hace seis preguntas. Sin terminal: preparar --archivo <respuestas.json>
  equipar            El investigador busca lo que hay que saber de tu negocio y tú decides qué aprende la fábrica
  aislar             En Windows sin Docker: prepara otra cuenta para correr el código de los agentes. Una vez; pide permiso de administrador
  revisar            Comprueba que los agentes no salgan de su carpeta
  pedir "<idea>"     Empieza una función nueva. También: pedir --archivo <ruta>
  arreglar "<error>" Algo que ya existe falla: busca la causa y va directo al arreglo. También: --archivo <ruta>
  seguir             Los agentes avanzan hasta que haga falta una decisión tuya
  decidir            Te muestra cada decisión pendiente: elegir, aprobar, corregir o integrar
  preguntar          Lo mismo, para que Claude Code te lo pregunte en el chat
  sugerir <id>       Lo que Claude Code propone agregar a algo que vas a aprobar: --archivo <sugerencias.json>
  recordar           Lo que ya corregiste o pediste siempre. Para agregar: --archivo <gusto.json>; después te pregunta dónde vale
  olvidar <id>       Quita uno de esos
  arquitectura       Revisa o cambia la arquitectura: qué debe cumplir el producto, opciones comparadas con estudios, y tú escoges. Puedes decir el motivo
  estilo "<motivo>"  No te gusta cómo se ve: te propone tres estilos nuevos y reemplaza el que tenías. Con --archivo <captura>, parte de algo que te guste
  volver "<motivo>"  Lo último publicado está mal: te ofrece volver a la versión anterior
  anotar "<idea>"    Deja algo en la bandeja para planearlo después. No gasta
  estado             Todo lo que falta, y quién debe hacerlo
  mejorar <agente>   Mide a un agente (planificador, investigador, arquitecto, reglas, qa, pruebas, constructor, rojo o azul) y propone cambios a sus instrucciones
  salud              Dónde se traba la fábrica: qué se devuelve, cuánto cuesta y cuánto contexto es texto
  mejoras            Te muestra esos cambios con sus resultados para que los aceptes o no`;

const log = (message: string) => { console.log(message); };
const context = (): Promise<Context> => openContext(process.cwd(), log);

async function request(deps: Context, idea: string | undefined, file: string | undefined, start: typeof fix): Promise<void> {
  const text = file === undefined ? idea : await readFile(file, 'utf8');
  if (text === undefined || text.trim() === '') throw new Error('Escribe la idea entre comillas o usa --archivo.');
  await requireDoctor(deps.repo, deps.config);
  const spec = await patiently(() => start(text, deps), log);
  log(`${spec.id}: ${spec.title}. ${spec.questions.length} pregunta(s) por resolver.`);
  await proceed(deps);
}

async function proceed(deps: Context): Promise<void> {
  await requireDoctor(deps.repo, deps.config);
  const missing = await patiently(() => advance(deps), log);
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

async function jotDown(title: string | undefined, { store }: Context): Promise<void> {
  if (title === undefined || title.trim() === '') throw new Error('Escribe entre comillas lo que quieres dejar anotado.');
  log(`${await jot(title, store)} quedó en la bandeja. Para planearla: factory decidir`);
}

async function health({ repo, store, config }: Context): Promise<void> {
  log(healthText(await loadSessions(repo), await store.state(config)));
}

async function isolate(): Promise<void> {
  log('Windows va a pedir permiso de administrador para crear la cuenta «srt-sandbox» y cerrarle internet. Tu cuenta y tus programas no cambian.');
  log(await installSandbox() ? 'Listo. Pon "isolation": { "windows": true } en factory.config.json, guárdalo en Git y corre: factory revisar' : 'No diste el permiso, así que no cambió nada.');
}

const COMMANDS: Readonly<Record<string, (deps: Context, argument: string | undefined, file: string | undefined) => Promise<void>>> = {
  equipar: equip,
  pedir: (deps, idea, file) => request(deps, idea, file, (text) => createSpec(text, null, deps)),
  arreglar: (deps, error, file) => request(deps, error, file, fix),
  seguir: proceed,
  decidir: decidePending,
  preguntar: async (deps, skip) => { log(await askText(deps, (skip ?? '').split(','))); },
  anotar: (deps, title) => jotDown(title, deps),
  sugerir: async (deps, id, file) => { log(await suggest(deps, id, file)); },
  recordar: async ({ store }, _, file) => { log(file === undefined ? tastesList(await store.tastes()) : await remember(file, store)); },
  olvidar: async ({ store }, id) => { log(`Ya no vale: ${(await store.forgetTaste(id ?? '')).text}`); },
  volver: async (deps, reason) => {
    if (reason === undefined || reason.trim() === '') throw new Error('Escribe entre comillas qué está mal en lo publicado.');
    await reject(reason, deps);
  },
  estilo: async (deps, reason, file) => {
    if (reason === undefined || reason.trim() === '') throw new Error('Escribe entre comillas qué no te gusta de cómo se ve.');
    await requireDoctor(deps.repo, deps.config);
    await restyle(reason, deps, file);
    await proceed(deps);
  },
  arquitectura: async (deps, reason) => {
    await requireDoctor(deps.repo, deps.config);
    await reviewArchitecture(reason ?? null, deps);
    await proceed(deps);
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
  if (command === 'conectar') {
    log(await connect((await git(process.cwd(), 'rev-parse', '--show-toplevel')).trim(), engine));
    return;
  }
  if (command === 'aislar') return isolate();
  if (command === 'preparar') return prepare(log, values.archivo);
  const run = Object.hasOwn(COMMANDS, command) ? COMMANDS[command] : undefined;
  if (run === undefined) {
    log(HELP);
    return;
  }
  await run(await context(), argument, values.archivo);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
