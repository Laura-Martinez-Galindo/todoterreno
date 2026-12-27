import type { Decision, Delivery, Failure, Report, Risk, Run, Ticket } from '../core/artifacts.ts';
import { builderPaths, highestRisk, minimumRisk, realRisk, reviewModes } from '../core/policy.ts';
import { failureText, reportFailure, trimOutput } from '../core/prompt.ts';
import { requireAllowed, runGates, setup, Stop, withWorkspace } from './gates.ts';
import type { Dependencies, Workspace } from './ports.ts';

interface Job {
  readonly ticket: Ticket;
  readonly decisions: readonly Decision[];
  readonly base: string;
  readonly risk: Risk;
  readonly workspace: Workspace;
}
interface Record {
  readonly failures: Failure[];
  deliveries: Delivery[];
  reports: Report[];
}

/** Lleva un ticket aprobado hasta una rama comprobada. Nunca integra: eso lo decide una persona. */
export async function runTicket(ticket: Ticket, decisions: readonly Decision[], previous: Run | null, deps: Dependencies): Promise<Run> {
  const base = await deps.repository.head();
  const risk = realRisk(ticket, deps.config.risk);
  const record: Record = { failures: [...(previous?.failures ?? [])], deliveries: [], reports: [] };
  const finish = (status: Run['status'], reason: string, commit: string | null): Run => ({
    ticket: ticket.id, base, status, reason, commit, contractRequest: null, ...record,
  });
  return withWorkspace(deps, async (workspace) => {
    const job = { ticket, decisions, base, risk, workspace };
    try {
      await requireGreenBase(job, deps);
      const tests = risk === 'low' ? base : await writeTests(job, deps);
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
async function requireGreenBase({ base, risk, workspace }: Job, deps: Dependencies): Promise<void> {
  deps.log('Control: el proyecto debe pasar sus controles antes de empezar');
  const failure = await runGates(await workspace.open(base), risk, deps);
  // No es culpa del ticket, así que no vuelve al planificador: lo arregla una persona.
  if (failure !== null) throw new Error(`El proyecto ya falla sin el cambio. Control «${failure.source}»:\n${failure.detail}`);
}

async function writeTests({ ticket, decisions, base, workspace }: Job, deps: Dependencies): Promise<string> {
  const { agents, commands, config, log } = deps;
  const cwd = await workspace.open(base);
  log('Autor de pruebas: escribe las pruebas sin ver la implementación');
  await agents.ask('tests', { ticket, decisions: [...decisions] }, cwd);
  const files = await requireAllowed(workspace, cwd, config.acceptance.paths, 'El autor de pruebas');
  for (const { id } of ticket.criteria) {
    const name = `${ticket.id}-${id}`;
    if (!(await workspace.contains(cwd, files, name))) throw new Stop(`Falta la prueba del criterio ${name}`);
  }
  const commit = await workspace.commit(cwd, `test(${ticket.id}): criterios de aceptación`);
  log('Control: las pruebas nuevas deben fallar antes de construir');
  await setup(cwd, deps);
  if ((await commands.run(config.acceptance.run, cwd)).ok) {
    throw new Stop('Las pruebas nuevas pasan sin haber construido nada, así que no demuestran el cambio');
  }
  return commit;
}

async function buildUntilGreen(job: Job, tests: string, record: Record, deps: Dependencies): Promise<string> {
  const { ticket, workspace } = job;
  const { attempts } = deps.config.limits;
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
    const found = await check(job, candidate, checkDir, record, deps);
    if (found === null) return candidate;
    failure = { ...found, commit: candidate };
    await deps.repository.keep(`${ticket.id}/bad-${record.failures.length}`, candidate);
    record.failures.push(failure);
  }
  throw new Stop(`Falló ${attempts} veces. El último fallo fue ${failure === null ? '' : failureText(failure)}`);
}

async function buildOne(job: Job, builder: { profile: string; cwd: string; commit: string }, failure: Failure | null, deps: Dependencies) {
  const { ticket, decisions, workspace } = job;
  const { profile, cwd } = builder;
  const delivery = await deps.agents.ask(
    'build',
    {
      ticket,
      decisions: [...decisions],
      profile,
      otherProfiles: ticket.profiles.filter((other) => other !== profile),
      skills: await deps.store.skills(deps.config.profiles[profile]?.skills ?? []),
      failure: failure === null ? null : failureText(failure),
    },
    cwd,
  );
  if (delivery.contractChange !== null) {
    const { contract, reason, proposal } = delivery.contractChange;
    throw new ContractRequest(`El constructor (${profile}) pide cambiar el contrato ${contract}. Motivo: ${reason} Propuesta: ${proposal}`);
  }
  const files = await requireAllowed(workspace, cwd, builderPaths(deps.config, profile), `El constructor (${profile})`);
  if (files.length > 0) builder.commit = await workspace.commit(cwd, `feat(${ticket.id}): ${ticket.title}`);
  return { delivery, files };
}

class ContractRequest extends Stop {}

function requireProgress(changes: readonly string[][], { risk }: Job, { config }: Dependencies): void {
  const all = changes.flat();
  if (all.length === 0) throw new Stop('El constructor no cambió ningún archivo');
  const repeated = all.filter((path, index) => all.indexOf(path) !== index);
  if (repeated.length > 0) throw new Stop(`Dos constructores cambiaron el mismo archivo: ${repeated.join(', ')}`);
  const actual = highestRisk(risk, minimumRisk(all, config.risk));
  if (actual !== risk) throw new Stop(`El cambio resultó de riesgo ${actual} y se aprobó como ${risk}`);
}

/** Primero los controles automáticos; QA solo mira lo que ya los pasó y nunca recibe la nota del constructor. */
async function check(job: Job, candidate: string, cwd: string, record: Record, deps: Dependencies): Promise<Omit<Failure, 'commit'> | null> {
  const { ticket, decisions, workspace, risk } = job;
  const failure = await runGates(cwd, risk, deps);
  if (failure !== null) return failure;
  const changes = trimOutput(await workspace.diff(job.base, candidate), 60_000);
  const results = [...deps.config.gates.map(({ name }) => `${name}: pasó`), 'reglas aprendidas: pasó', 'aceptación: pasó'];
  record.reports = [];
  for (const mode of reviewModes(risk)) {
    deps.log(mode === 'attack' ? 'QA: intenta romper el cambio' : 'QA: comprueba cada criterio');
    const report = await deps.agents.ask('verify', { ticket, decisions: [...decisions], changes, results, mode }, cwd, (output) => {
      const missing = ticket.criteria.filter(({ id }) => !output.criteria.some(({ criterion }) => criterion === id));
      return missing.length === 0 ? null : `Falta el resultado de ${missing.map(({ id }) => id).join(', ')}`;
    });
    record.reports.push(report);
    const detail = reportFailure(report);
    if (detail !== null) return { source: 'QA', detail };
  }
  return null;
}
