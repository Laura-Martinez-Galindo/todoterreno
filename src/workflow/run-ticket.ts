import type { Decision, Delivery, Failure, Report, Risk, Run, Ticket } from '../core/artifacts.ts';
import { builderPaths, highestRisk, minimumRisk, needsRedTeam, realRisk } from '../core/policy.ts';
import { InvalidDelivery } from '../core/handoffs.ts';
import { notices, sensitive } from '../core/inspect.ts';
import { breachText, failureText, trimOutput } from '../core/prompt.ts';
import type { Attack, Breach } from '../core/security.ts';
import { qualityProblem, repeat, unnoticed, writeTests } from './acceptance.ts';
import { outsideProblem, runGates, Stop, withWorkspace } from './gates.ts';
import { defend } from './defense.ts';
import { attack, review } from './review.ts';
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
type Found = Omit<Failure, 'commit'> & { readonly breaches?: readonly Breach[] };

/** Lleva un ticket aprobado hasta una rama comprobada. Nunca integra: eso lo decide una persona. */
export async function runTicket(ticket: Ticket, decisions: readonly Decision[], previous: Run | null, deps: Dependencies): Promise<Run> {
  const base = await deps.repository.head();
  const risk = realRisk(ticket, deps.config.risk);
  const record: Record = { failures: [...(previous?.failures ?? [])], deliveries: [], reports: [], unnoticed: [], sensitive: [], notices: [], attacks: [], breaches: [] };
  const finish = (status: Run['status'], reason: string, commit: string | null): Run => ({
    ticket: ticket.id, base, status, reason, commit, contractRequest: null, ...record,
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
  const builders: { profile: string; cwd: string; commit: string }[] = [];
  for (const profile of ticket.profiles) builders.push({ profile, cwd: await workspace.open(job.base), commit: job.base });
  const checkDir = await workspace.open(tests);
  let failure: Failure | null = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    deps.log(`Constructor (${ticket.profiles.join(' y ')}): intento ${attempt} de ${attempts}`);
    const feedback = failure;
    // Cada perfil trabaja en su copia y al mismo tiempo; solo comparten el ticket y los contratos.
    const results = await Promise.allSettled(builders.map((builder) => buildOne(job, builder, feedback, deps)));
    const broken = results.find((result) => result.status === 'rejected');
    if (broken !== undefined) throw broken.reason;
    record.deliveries = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value.delivery] : []));
    requireProgress(results.flatMap((result) => (result.status === 'fulfilled' ? [result.value.files] : [])), job, deps);
    const candidate = await workspace.combine(checkDir, tests, ...new Set(builders.map(({ commit }) => commit)));
    const found = await check({ ...job, tests }, candidate, checkDir, record, deps);
    if (found === null) return candidate;
    const { breaches = [], ...plain } = found;
    failure = { ...plain, commit: candidate };
    if (breaches.length > 0) {
      const defense = await defend(ticket, breaches, { candidate, tests }, workspace, deps);
      tests = defense.tests;
      failure.detail = defense.detail;
    }
    await deps.repository.keep(`${ticket.id}/bad-${record.failures.length}`, candidate);
    record.failures.push(failure);
  }
  throw new Stop(`Falló ${attempts} veces. El último fallo fue ${failure === null ? '' : failureText(failure)}`);
}

async function buildOne(job: Job, builder: { profile: string; cwd: string; commit: string }, failure: Failure | null, deps: Dependencies) {
  const { ticket, decisions, workspace } = job;
  const { profile, cwd } = builder;
  const folders = builderPaths(deps.config, profile);
  const delivery = await deps.agents.ask(
    'build',
    {
      ticket,
      decisions: [...decisions],
      profile,
      otherProfiles: ticket.profiles.filter((other) => other !== profile),
      skills: await deps.store.skills(deps.config.profiles[profile]?.skills ?? []),
      failure: failure === null ? null : failureText(failure),
      folders,
      screen: profile === 'frontend' ? job.screen : null,
    },
    cwd,
    () => outsideProblem(workspace, cwd, folders),
  ).catch((error: unknown) => {
    // Si insiste en salirse de su parte, el ticket está mal repartido: lo recibe el planificador.
    throw error instanceof InvalidDelivery ? new Stop(error.message) : error;
  });
  requirePossible(delivery, profile);
  const files = await workspace.changed(cwd);
  if (files.length > 0) builder.commit = await workspace.commit(cwd, `feat(${ticket.id}): ${ticket.title}`);
  return { delivery, files };
}

class ContractRequest extends Stop {}

/** El constructor no decide solo: pide otro contrato o dice que el ticket no se puede cumplir. */
function requirePossible(delivery: Delivery, profile: string): void {
  if (delivery.contractChange !== null) {
    const { contract, reason, proposal } = delivery.contractChange;
    throw new ContractRequest(`El constructor (${profile}) pide cambiar el contrato ${contract}. Motivo: ${reason} Propuesta: ${proposal}`);
  }
  if (delivery.blocked !== null) throw new Stop(`El constructor dice que ${delivery.blocked.criterion} no se puede cumplir: ${delivery.blocked.reason}`);
}

function requireProgress(changes: readonly string[][], { risk }: Job, { config }: Dependencies): void {
  const all = changes.flat();
  if (all.length === 0) throw new Stop('El constructor no cambió ningún archivo');
  const repeated = all.filter((path, index) => all.indexOf(path) !== index);
  if (repeated.length > 0) throw new Stop(`Dos constructores cambiaron el mismo archivo: ${repeated.join(', ')}`);
  const actual = highestRisk(risk, minimumRisk(all, config.risk));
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
  record.unnoticed = risk === 'low' ? [] : await unnoticed(built, ms, cwd, candidate, workspace, deps);
  const changes = trimOutput(await workspace.diff(job.base, candidate), 60_000);
  const results = resultsText(record, deps);
  const { report, failure: found } = await review({ ticket, decisions: [...decisions], changes, results, screen: job.screen }, cwd, deps);
  if (report !== null) record.reports = [report];
  if (found !== null) return found;
  // Un hueco que ya se abrió se vuelve a intentar siempre.
  return needsRedTeam(risk, [...record.sensitive, ...record.breaches.map(({ id }) => id)]) ? assault(job, changes, cwd, record, deps) : null;
}

async function assault({ ticket, decisions }: Job, changes: string, cwd: string, record: Record, deps: Dependencies): Promise<Found | null> {
  const result = await attack({ ticket, decisions: [...decisions], changes, sensitive: record.sensitive, previous: record.breaches }, cwd, deps);
  if ('problem' in result) return { source: 'abrir la aplicación', detail: result.problem };
  record.attacks = result.attacks;
  const breaches = result.attacks.filter((item) => item.result === 'broke').map((item, index) => ({ ...item, id: `A${record.breaches.length + index + 1}` }));
  record.breaches.push(...breaches);
  return breaches.length === 0 ? null : { source: 'equipo rojo', detail: breaches.map(breachText).join('\n\n'), breaches };
}

/** Lo que QA necesita saber de los controles: qué pasó y dónde mirar con más cuidado. */
function resultsText({ unnoticed: lines, sensitive: delicate }: Record, { config }: Dependencies): string[] {
  return [
    ...[...config.gates.map(({ name }) => name), 'reglas aprendidas', 'aceptación', 'claves en el código', 'pruebas estables'].map((name) => `${name}: pasó`),
    ...(lines.length > 0 ? [`Ninguna prueba notó estos cambios a propósito, así que míralos con cuidado: ${lines.join('; ')}`] : []),
    ...(delicate.length > 0 ? [`Partes delicadas para la seguridad: ${delicate.join('; ')}`] : []),
  ];
}
