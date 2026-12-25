import type { Config } from '../core/config.ts';
import { filesOutside, highestRisk, minimumRisk, ticketRisk, verifierRuns } from '../core/policy.ts';
import { findingsText, ticketText, trimOutput } from '../core/prompt.ts';
import type { Risk } from '../core/ticket.ts';
import type { Agents, Commands, Job, RunResult, Workspace } from './ports.ts';

export interface Dependencies {
  readonly config: Config;
  readonly agents: Agents;
  readonly workspace: Workspace;
  readonly commands: Commands;
  readonly log: (message: string) => void;
}

class Stop extends Error {}

/** Lleva un ticket aprobado hasta una rama comprobada. Nunca integra: eso lo decide una persona. */
export async function runTicket(job: Job, deps: Dependencies): Promise<RunResult> {
  const failures: string[] = [];
  const result = { ticketId: job.ticket.id, base: job.base, failures };
  try {
    const risk = ticketRisk(job.ticket, deps.config.risk);
    await requireGreenBase(job, risk, deps);
    const tests = risk === 'low' ? job.base : await writeTests(job, deps);
    const commit = await build(job, risk, tests, deps, failures);
    const branch = await deps.workspace.publish(job.ticket.id, commit);
    return { ...result, status: 'ready', reason: 'Pasó todos los controles', branch };
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    return { ...result, status: 'stopped', reason: error.message, branch: null };
  } finally {
    await deps.workspace.close();
  }
}

/** Si algo ya falla sin el cambio, el constructor gastaría sus intentos en un error ajeno. */
async function requireGreenBase({ base }: Job, risk: Risk, deps: Dependencies): Promise<void> {
  deps.log('Control: el proyecto debe pasar sus controles antes de empezar');
  const failure = await runGates(await deps.workspace.open('base', base), risk, deps);
  if (failure !== null) throw new Stop(`El proyecto ya falla sin el cambio. ${failure}`);
}

async function writeTests({ ticket, base }: Job, deps: Dependencies): Promise<string> {
  const { agents, workspace, commands, config, log } = deps;
  const cwd = await workspace.open('tests', base);
  log('Autor de pruebas: escribe las pruebas de aceptación');
  await agents.edit('testAuthor', ticketText(ticket), cwd);
  await requireAllowed(cwd, config.paths.testAuthor, 'El autor de pruebas', deps);
  const commit = await workspace.commit(cwd, `test(${ticket.id}): criterios de aceptación`);

  log('Control: las pruebas nuevas deben fallar antes de construir');
  await setup(cwd, deps);
  if ((await commands.run(config.acceptance, cwd)).ok) {
    throw new Stop('Las pruebas nuevas pasan sin haber construido nada, así que no demuestran el cambio');
  }
  return commit;
}

async function build(job: Job, risk: Risk, tests: string, deps: Dependencies, failures: string[]): Promise<string> {
  const { agents, workspace, config, log } = deps;
  const buildDir = await workspace.open('build', job.base);
  const checkDir = await workspace.open('check', tests);
  let feedback = '';
  for (let attempt = 1; attempt <= config.limits.attempts; attempt++) {
    log(`Constructor: intento ${attempt} de ${config.limits.attempts}`);
    await agents.edit('builder', ticketText(job.ticket) + feedback, buildDir);
    const changed = await requireAllowed(buildDir, config.paths.builder, 'El constructor', deps);
    requireSameRisk(risk, changed, config);
    const built = await workspace.commit(buildDir, `feat(${job.ticket.id}): ${job.ticket.title}`);
    const candidate = await workspace.combine(checkDir, tests, built);
    const failure = (await runGates(checkDir, risk, deps)) ?? (await verify(job, risk, checkDir, deps));
    if (failure === null) return candidate;
    failures.push(failure);
    feedback = `\n\n## El intento anterior falló\n${failure}`;
  }
  throw new Stop(`Falló ${config.limits.attempts} veces. Revisa el ticket antes de seguir`);
}

async function requireAllowed(cwd: string, allowed: readonly string[], who: string, deps: Dependencies): Promise<string[]> {
  const changed = await deps.workspace.changed(cwd);
  if (changed.length === 0) throw new Stop(`${who} no cambió ningún archivo`);
  const outside = filesOutside(changed, allowed);
  if (outside.length > 0) throw new Stop(`${who} tocó archivos que no le corresponden: ${outside.join(', ')}`);
  return changed;
}

function requireSameRisk(approved: Risk, changed: readonly string[], config: Config): void {
  const actual = highestRisk(approved, minimumRisk(changed, config.risk));
  if (actual !== approved) throw new Stop(`El cambio resultó de riesgo ${actual} y se aprobó como ${approved}`);
}

async function setup(cwd: string, { commands, config }: Dependencies): Promise<void> {
  if (config.setup === null) return;
  const result = await commands.run(config.setup, cwd);
  if (!result.ok) throw new Stop(`No se pudo preparar el proyecto:\n${trimOutput(result.output)}`);
}

async function runGates(cwd: string, risk: Risk, deps: Dependencies): Promise<string | null> {
  await setup(cwd, deps);
  const acceptance = risk === 'low' ? [] : [{ name: 'aceptación', run: deps.config.acceptance }];
  for (const gate of [...deps.config.gates, ...acceptance]) {
    deps.log(`Control: ${gate.name}`);
    const result = await deps.commands.run(gate.run, cwd);
    if (!result.ok) return `Control «${gate.name}»:\n${trimOutput(result.output)}`;
  }
  return null;
}

async function verify(job: Job, risk: Risk, cwd: string, deps: Dependencies): Promise<string | null> {
  for (let run = 1; run <= verifierRuns(risk); run++) {
    deps.log(`Verificador: revisión ${run} de ${verifierRuns(risk)}`);
    const diff = trimOutput(await deps.workspace.diff(cwd, job.base), 60_000);
    const findings = await deps.agents.verify(`${ticketText(job.ticket)}\n\n## Cambios\n${diff}`, cwd);
    if (findings.length > 0) return findingsText(findings);
  }
  return null;
}
