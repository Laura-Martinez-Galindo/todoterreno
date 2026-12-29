import type { Decision, Delivery, Failure, Run, Ticket } from '../core/artifacts.ts';
import { scriptsProblem } from '../core/controls.ts';
import { InvalidDelivery } from '../core/handoffs.ts';
import { builderPaths, highestRisk, minimumRisk, realRisk } from '../core/policy.ts';
import { docsOf } from '../core/project.ts';
import { failureText } from '../core/prompt.ts';
import { writeTests } from './acceptance.ts';
import type { Found } from './assault.ts';
import { check, type Job, type Record } from './check.ts';
import { defend } from './defense.ts';
import { outsideProblem, runGates, setup, Stop, withWorkspace } from './gates.ts';
import type { Dependencies, Workspace } from './ports.ts';

const MAX_ROUNDS = 4;
const gist = (reason: string): string => reason.replace(/\d+/g, '').slice(0, 160);
const isStuck = (previous: Run | null, reason: string): boolean => previous !== null && (gist(previous.reason) === gist(reason) || previous.round + 1 >= MAX_ROUNDS);

type Progress = NonNullable<Run['progress']>;
/** Un corte ajeno al ticket no borra lo que ya se pagó: la próxima vez sigue desde ahí. */
const cutBefore = (previous: Run | null): Run | null => (previous?.status === 'cut' ? previous : null);

function recordFrom(previous: Run | null): Record {
  const fresh = { failures: [...(previous?.failures ?? [])], deliveries: [], reports: [], unnoticed: [], sensitive: [], notices: [], attacks: [], breaches: [], progress: null };
  const cut = cutBefore(previous);
  return cut === null ? fresh : { ...fresh, deliveries: cut.deliveries, breaches: [...cut.breaches], progress: cut.progress };
}

const roundAfter = (previous: Run | null): number => cutBefore(previous)?.round ?? (previous?.round ?? 0) + 1;

/** Lleva un ticket aprobado hasta una rama comprobada. Nunca integra: eso lo decide una persona. */
export async function runTicket(ticket: Ticket, decisions: readonly Decision[], previous: Run | null, deps: Dependencies): Promise<Run> {
  const base = cutBefore(previous)?.base ?? await deps.repository.head();
  const record = recordFrom(previous);
  const finish = (status: Run['status'], reason: string, commit: string | null): Run => ({
    ticket: ticket.id, base, round: roundAfter(previous), stuck: status === 'stopped' && isStuck(previous, reason), status, reason, commit, contractRequest: null, pull: null, ...record,
  });
  return withWorkspace(deps, async (workspace) => {
    const job = { ticket, decisions, base, risk: realRisk(ticket, deps.config.risk), workspace, screen: await deps.store.chosenScreen(ticket.id) };
    try {
      record.progress ??= await prepareTests(job, deps);
      const commit = await buildUntilGreen(job, record.progress, record, deps);
      await deps.repository.keep(`${ticket.id}/good`, commit);
      await deps.repository.publish(ticket.id, commit);
      return finish('ready', 'Pasó todos los controles', commit);
    } catch (error) {
      if (error instanceof Stop) return { ...finish('stopped', error.message, null), contractRequest: error instanceof ContractRequest ? error.message : null };
      if (record.progress !== null) await deps.store.saveRun(finish('cut', error instanceof Error ? error.message : String(error), null));
      throw error;
    }
  });
}

async function prepareTests(job: Job, deps: Dependencies): Promise<Progress> {
  await requireGreenBase(job, deps);
  const tests = await writeTests(job.ticket, job.decisions, job.base, job.workspace, deps);
  await deps.repository.keep(`${job.ticket.id}/tests`, tests);
  return { tests, built: null, checked: false };
}

/** Si algo ya falla sin el cambio, el constructor gastaría sus intentos en un error ajeno. */
async function requireGreenBase({ base, workspace }: Job, deps: Dependencies): Promise<void> {
  deps.log('Control: el proyecto debe pasar sus controles antes de empezar');
  const failure = await runGates(await workspace.open(base), deps);
  // No es culpa del ticket, así que no vuelve al planificador: lo arregla una persona.
  if (failure !== null) throw new Error(`El proyecto ya falla sin el cambio. Control «${failure.source}»:\n${failure.detail}`);
}

async function buildUntilGreen(job: Job, start: Progress, record: Record, deps: Dependencies): Promise<string> {
  const { workspace } = job;
  const { attempts } = deps.config.limits;
  const cwd = await workspace.open(start.built ?? job.base);
  const docs = await installedDocs(cwd, workspace, deps);
  const checkDir = await workspace.open(start.tests);
  let { tests } = start;
  /** Lo que se cortó ya construido y sin comprobar. */
  let ready = start.checked ? null : start.built;
  let failure = start.checked ? lastFailure(record) : null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const commit: string = ready ?? await nextBuild({ ...job, docs }, cwd, failure, attempt, record, deps);
    ready = null;
    record.progress = { tests, built: commit, checked: false };
    const candidate = await workspace.combine(checkDir, tests, commit);
    const found = await check({ ...job, tests }, candidate, checkDir, record, deps);
    if (found === null) return candidate;
    ({ failure, tests } = await answered(found, { ...job, tests }, candidate, deps));
    await deps.repository.keep(`${job.ticket.id}/bad-${record.failures.length}`, candidate);
    record.failures.push(failure);
    record.progress = { tests, built: commit, checked: true };
  }
  throw new Stop(`Falló ${attempts} veces. El último fallo fue ${record.failures.slice(-1).map(failureText).join('')}`);
}

const lastFailure = ({ failures }: Record): Failure | null => failures.at(-1) ?? null;

/** Si el fallo es un hueco de seguridad, el equipo azul lo vuelve pruebas antes de devolverlo. */
async function answered({ breaches = [], defense, ...plain }: Found, { ticket, tests, workspace }: Job & { tests: string }, candidate: string, deps: Dependencies): Promise<{ failure: Failure; tests: string }> {
  const failure = { ...plain, commit: candidate };
  if (breaches.length === 0) return { failure, tests };
  const { detail, tests: guarded } = defense ?? await defend(ticket, breaches, { candidate, tests }, workspace, deps);
  return { failure: { ...failure, detail }, tests: guarded };
}

async function nextBuild(job: Job & { docs: string[] }, cwd: string, failure: Failure | null, attempt: number, record: Record, deps: Dependencies): Promise<string> {
  deps.log(`Constructor (${job.ticket.profiles.join(' y ')}): intento ${attempt} de ${deps.config.limits.attempts}`);
  const { delivery, commit } = await build(job, cwd, failure, deps);
  record.deliveries = [delivery];
  await deps.repository.keep(`${job.ticket.id}/built`, commit);
  return commit;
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
  const parts = ticket.profiles.map((profile) => builderPaths(deps.config, profile, ticket.files));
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
    async () => (await outsideProblem(workspace, cwd, ...parts)) ?? (await weakerProblem(cwd, workspace)),
  ).catch((error: unknown) => {
    // Si insiste en salirse de sus carpetas, el ticket está mal planteado: lo recibe el planificador.
    throw error instanceof InvalidDelivery ? new Stop(error.message) : error;
  });
  requirePossible(delivery);
  requireProgress(await workspace.changed(cwd), job, deps);
  return { delivery, commit: await workspace.commit(cwd, `feat(${ticket.id}): ${ticket.title}`) };
}

/** `package.json` se puede tocar para agregar una librería, no para cambiar lo que corre un control. */
async function weakerProblem(cwd: string, workspace: Workspace): Promise<string | null> {
  const manifests = (await workspace.changed(cwd)).filter((file) => /(^|\/)package\.json$/.test(file));
  for (const file of manifests) {
    const problem = scriptsProblem(await workspace.before(cwd, file), await workspace.read(cwd, file).catch(() => ''));
    if (problem !== null) return `${file}: ${problem}`;
  }
  return null;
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
