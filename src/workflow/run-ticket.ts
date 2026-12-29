import type { Decision, Delivery, Failure, Report, Risk, Run, Ticket } from '../core/artifacts.ts';
import { builderPaths, highestRisk, minimumRisk, needsRedTeam, realRisk } from '../core/policy.ts';
import { InvalidDelivery } from '../core/handoffs.ts';
import { docsOf } from '../core/project.ts';
import { doubtful } from '../core/misuse.ts';
import { notices, sensitive } from '../core/inspect.ts';
import { failureText, trimOutput } from '../core/prompt.ts';
import type { Attack, Breach } from '../core/security.ts';
import { qualityProblem, repeat, unnoticed, writeTests } from './acceptance.ts';
import { strangeColors } from '../core/style.ts';
import { type Found, redTeam } from './assault.ts';
import { outsideProblem, runGates, setup, Stop, withWorkspace } from './gates.ts';
import { defend } from './defense.ts';
import { review } from './review.ts';
import type { Dependencies, Workspace } from './ports.ts';

interface Job {
  readonly ticket: Ticket;
  readonly decisions: readonly Decision[];
  readonly base: string;
  readonly risk: Risk;
  readonly workspace: Workspace;
  /** La pantalla que escogió la persona. */
  readonly screen: string | null;
}
interface Record {
  readonly failures: Failure[];
  deliveries: Delivery[];
  reports: Report[];
  unnoticed: string[];
  sensitive: string[];
  notices: string[];
  attacks: Attack[];
  /** Se acumulan: el equipo rojo los repite en cada intento. */
  readonly breaches: Breach[];
}

const MAX_ROUNDS = 4;
const gist = (reason: string): string => reason.replace(/\d+/g, '').slice(0, 160);
const isStuck = (previous: Run | null, reason: string): boolean => previous !== null && (gist(previous.reason) === gist(reason) || previous.round + 1 >= MAX_ROUNDS);

/** Lleva un ticket aprobado hasta una rama comprobada. Nunca integra: eso lo decide una persona. */
export async function runTicket(ticket: Ticket, decisions: readonly Decision[], previous: Run | null, deps: Dependencies): Promise<Run> {
  const base = await deps.repository.head();
  const risk = realRisk(ticket, deps.config.risk);
  const record: Record = { failures: [...(previous?.failures ?? [])], deliveries: [], reports: [], unnoticed: [], sensitive: [], notices: [], attacks: [], breaches: [] };
  const finish = (status: Run['status'], reason: string, commit: string | null): Run => ({
    ticket: ticket.id, base, round: (previous?.round ?? 0) + 1, stuck: status === 'stopped' && isStuck(previous, reason), status, reason, commit, contractRequest: null, pull: null, ...record,
  });
  return withWorkspace(deps, async (workspace) => {
    const job = { ticket, decisions, base, risk, workspace, screen: await deps.store.chosenScreen(ticket.id) };
    try {
      await requireGreenBase(job, deps);
      const tests = await writeTests(ticket, decisions, base, workspace, deps);
      const commit = await buildUntilGreen(job, tests, record, deps);
      await deps.repository.keep(`${ticket.id}/good`, commit);
      await deps.repository.publish(ticket.id, commit);
      return finish('ready', 'Pasó todos los controles', commit);
    } catch (error) {
      if (!(error instanceof Stop)) throw error;
      return { ...finish('stopped', error.message, null), contractRequest: error instanceof ContractRequest ? error.message : null };
    }
  });
}

/** Si algo ya falla sin el cambio, el constructor gastaría sus intentos en un error ajeno. */
async function requireGreenBase({ base, workspace }: Job, deps: Dependencies): Promise<void> {
  deps.log('Control: el proyecto debe pasar sus controles antes de empezar');
  const failure = await runGates(await workspace.open(base), deps);
  // No es culpa del ticket, así que no vuelve al planificador: lo arregla una persona.
  if (failure !== null) throw new Error(`El proyecto ya falla sin el cambio. Control «${failure.source}»:\n${failure.detail}`);
}

async function buildUntilGreen(job: Job, written: string, record: Record, deps: Dependencies): Promise<string> {
  const { ticket, workspace } = job;
  const { attempts } = deps.config.limits;
  let tests = written;
  const cwd = await workspace.open(job.base);
  const docs = await installedDocs(cwd, workspace, deps);
  const checkDir = await workspace.open(tests);
  let failure: Failure | null = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    deps.log(`Constructor (${ticket.profiles.join(' y ')}): intento ${attempt} de ${attempts}`);
    const { delivery, commit } = await build({ ...job, docs }, cwd, failure, deps);
    record.deliveries = [delivery];
    const candidate = await workspace.combine(checkDir, tests, commit);
    const found = await check({ ...job, tests }, candidate, checkDir, record, deps);
    if (found === null) return candidate;
    const { breaches = [], defense: ready, ...plain } = found;
    failure = { ...plain, commit: candidate };
    if (breaches.length > 0) {
      const defense = ready ?? await defend(ticket, breaches, { candidate, tests }, workspace, deps);
      tests = defense.tests;
      failure.detail = defense.detail;
    }
    await deps.repository.keep(`${ticket.id}/bad-${record.failures.length}`, candidate);
    record.failures.push(failure);
  }
  throw new Stop(`Falló ${attempts} veces. El último fallo fue ${failure === null ? '' : failureText(failure)}`);
}

const MAX_DOCS = 5;

/** Instala lo del proyecto en la copia del constructor, para que lea los tipos y la documentación de la versión exacta. */
async function installedDocs(cwd: string, workspace: Workspace, deps: Dependencies): Promise<string[]> {
  if (deps.config.setup === null) return [];
  await setup(cwd, deps);
  // Instalar puede tocar un archivo del proyecto, y ese cambio no es del constructor.
  const touched = await workspace.changed(cwd);
  if (touched.length > 0) await workspace.discard(cwd, touched);
  const found: string[] = [];
  for (const path of docsOf(await deps.store.stack())) if (found.length < MAX_DOCS && (await workspace.exists(cwd, path))) found.push(path);
  return found;
}

/** Un solo constructor hace todo el ticket, con las skills de cada parte: quien escribe la pantalla ya conoce el servidor. */
async function build(job: Job & { docs: string[] }, cwd: string, failure: Failure | null, deps: Dependencies) {
  const { ticket, decisions, workspace } = job;
  const { profiles } = deps.config;
  const parts = ticket.profiles.map((profile) => builderPaths(deps.config, profile));
  const skills = [...new Set(ticket.profiles.flatMap((profile) => profiles[profile]?.skills ?? []))];
  const delivery = await deps.agents.ask(
    'build',
    {
      ticket,
      decisions: [...decisions],
      profile: ticket.profiles.join(' y '),
      skills: await deps.store.skills(skills),
      failure: failure === null ? null : failureText(failure),
      folders: parts.map((allowed) => allowed.join(', ')),
      screen: job.screen,
      style: ticket.profiles.includes('frontend') ? await deps.store.style() : null,
      docs: job.docs,
    },
    cwd,
    () => outsideProblem(workspace, cwd, ...parts),
  ).catch((error: unknown) => {
    // Si insiste en salirse de sus carpetas, el ticket está mal planteado: lo recibe el planificador.
    throw error instanceof InvalidDelivery ? new Stop(error.message) : error;
  });
  requirePossible(delivery);
  requireProgress(await workspace.changed(cwd), job, deps);
  return { delivery, commit: await workspace.commit(cwd, `feat(${ticket.id}): ${ticket.title}`) };
}

class ContractRequest extends Stop {}

/** El constructor no decide solo: pide otro contrato o dice que el ticket no se puede cumplir. */
function requirePossible(delivery: Delivery): void {
  if (delivery.contractChange !== null) {
    const { contract, reason, proposal } = delivery.contractChange;
    throw new ContractRequest(`El constructor pide cambiar el contrato ${contract}. Motivo: ${reason} Propuesta: ${proposal}`);
  }
  if (delivery.blocked !== null) throw new Stop(`El constructor dice que ${delivery.blocked.criterion} no se puede cumplir: ${delivery.blocked.reason}`);
}

function requireProgress(files: readonly string[], { risk }: Job, { config }: Dependencies): void {
  if (files.length === 0) throw new Stop('El constructor no cambió ningún archivo');
  const actual = highestRisk(risk, minimumRisk(files, config.risk));
  if (actual !== risk) throw new Stop(`El cambio resultó de riesgo ${actual} y se aprobó como ${risk}`);
}

/** Primero los controles automáticos; QA solo mira lo que ya los pasó y nunca recibe la nota del constructor. */
async function check(job: Job & { tests: string }, candidate: string, cwd: string, record: Record, deps: Dependencies): Promise<Found | null> {
  const { ticket, decisions, workspace, risk, tests } = job;
  const built = await workspace.diff(tests, candidate);
  const quality = qualityProblem(built);
  if (quality !== null) return { source: 'claves y pruebas confiables', detail: quality };
  const failure = await runGates(cwd, deps);
  if (failure !== null) return failure;
  const { failure: unstable, ms } = await repeat(cwd, deps);
  if (unstable !== null) return unstable;
  Object.assign(record, { reports: [], attacks: [], sensitive: sensitive(built), notices: notices(built) });
  record.notices.push(...doubtful(ticket, record.sensitive), ...strangeColors(built, await deps.store.style()));
  record.unnoticed = risk === 'low' ? [] : await unnoticed(built, ms, cwd, candidate, workspace, deps);
  const changes = trimOutput(await workspace.diff(job.base, candidate), 60_000);
  const results = resultsText(record, deps);
  const { report, notes, failure: found } = await review({ ticket, decisions: [...decisions], changes, results, screen: job.screen }, cwd, deps);
  record.notices.push(...notes);
  if (report !== null) record.reports = [report];
  if (found !== null) return found;
  // Un hueco que ya se abrió se vuelve a intentar siempre.
  return needsRedTeam(risk, [...record.sensitive, ...record.breaches.map(({ id }) => id)]) ? redTeam({ ticket, decisions, changes, candidate, tests, cwd, workspace }, record, deps) : null;
}

/** Lo que QA necesita saber de los controles: qué pasó y dónde mirar con más cuidado. */
function resultsText({ unnoticed: lines, sensitive: delicate }: Record, { config }: Dependencies): string[] {
  return [
    ...[...config.gates.map(({ name }) => name), 'reglas aprendidas', 'aceptación', 'claves en el código', 'pruebas estables'].map((name) => `${name}: pasó`),
    ...(lines.length > 0 ? [`Ninguna prueba notó estos cambios a propósito, así que míralos con cuidado: ${lines.join('; ')}`] : []),
    ...(delicate.length > 0 ? [`Partes delicadas para la seguridad: ${delicate.join('; ')}`] : []),
  ];
}
