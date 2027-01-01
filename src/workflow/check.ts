import type { Decision, Delivery, Failure, Report, Risk, Run, Ticket } from '../core/artifacts.ts';
import { reviewable } from '../core/changes.ts';
import { delicateTopics, notices, sensitive } from '../core/inspect.ts';
import { doubtful } from '../core/misuse.ts';
import { controlFiles, needsRedTeam } from '../core/policy.ts';
import type { Attack, Breach } from '../core/security.ts';
import { strangeColors } from '../core/style.ts';
import { qualityProblem, repeat, unnoticed } from './acceptance.ts';
import { type Found, redTeam } from './assault.ts';
import { explore } from './explore.ts';
import { runGates } from './gates.ts';
import type { Dependencies, Workspace } from './ports.ts';
import { review } from './review.ts';

export interface Job {
  readonly ticket: Ticket;
  readonly decisions: readonly Decision[];
  readonly base: string;
  readonly risk: Risk;
  readonly workspace: Workspace;
  /** La pantalla que escogió la persona. */
  readonly screen: string | null;
}
export interface Record {
  readonly failures: Failure[];
  deliveries: Delivery[];
  reports: Report[];
  unnoticed: string[];
  sensitive: string[];
  notices: string[];
  attacks: Attack[];
  /** Se acumulan: el equipo rojo los repite en cada intento. */
  readonly breaches: Breach[];
  /** Hasta dónde se llegó, por si la sesión se corta. */
  progress: Run['progress'];
}

/** Primero los controles automáticos; QA solo mira lo que ya los pasó y nunca recibe la nota del constructor. */
export async function check(job: Job & { tests: string }, candidate: string, cwd: string, record: Record, deps: Dependencies): Promise<Found | null> {
  const { ticket, decisions, workspace, risk, tests } = job;
  const built = await workspace.diff(tests, candidate);
  const quality = qualityProblem(built);
  if (quality !== null) return { source: 'claves y pruebas confiables', detail: quality };
  const failure = await runGates(cwd, deps);
  if (failure !== null) return failure;
  const { failure: unstable, ms } = await repeat(cwd, deps);
  if (unstable !== null) return unstable;
  Object.assign(record, { reports: [], attacks: [], sensitive: [...delicateTopics(ticket), ...sensitive(built)], notices: notices(built) });
  record.notices.push(...doubtful(ticket, record.sensitive), ...strangeColors(built, await deps.store.style()));
  record.unnoticed = risk === 'low' ? [] : await unnoticed(built, ms, cwd, candidate, workspace, deps);
  const { text: changes, cut } = reviewable(await workspace.diff(job.base, candidate), 60_000);
  record.notices.push(...scopeNotices(ticket, cut));
  const results = resultsText(record, deps);
  const found = await used(job, { changes, results }, cwd, record, deps);
  if (found !== null) return found;
  // Un hueco que ya se abrió se vuelve a intentar siempre.
  return needsRedTeam(risk, [...record.sensitive, ...record.breaches.map(({ id }) => id)]) ? redTeam({ ticket, decisions, changes, candidate, tests, cwd, workspace }, record, deps) : null;
}

/** QA usa la aplicación con criterio; después el programa la toca sin ninguno. */
async function used({ ticket, decisions, screen, base, workspace }: Job, { changes, results }: { changes: string; results: string[] }, cwd: string, record: Record, deps: Dependencies): Promise<Found | null> {
  const { report, notes, failure } = await review({ ticket, decisions: [...decisions], changes, results, screen }, cwd, deps);
  record.notices.push(...notes);
  if (report !== null) record.reports = [report];
  return failure ?? explore({ ticket, base, cwd, workspace }, record, deps);
}

function scopeNotices({ files }: Ticket, cut: readonly string[]): string[] {
  const controls = controlFiles(files);
  return [
    ...(cut.length > 0 ? [`El cambio es muy grande y quien revisó recibió recortados estos archivos, con el aviso de abrirlos: ${cut.join(', ')}`] : []),
    ...(controls.length > 0 ? [`El ticket permite cambiar archivos que deciden los controles: ${controls.join(', ')}`] : []),
  ];
}

/** Lo que QA necesita saber de los controles: qué pasó y dónde mirar con más cuidado. */
function resultsText({ unnoticed: lines, sensitive: delicate }: Record, { config }: Dependencies): string[] {
  return [
    ...[...config.gates.map(({ name }) => name), 'reglas aprendidas', 'aceptación', 'claves en el código', 'pruebas estables'].map((name) => `${name}: pasó`),
    ...(lines.length > 0 ? [`Ninguna prueba notó estos cambios a propósito, así que míralos con cuidado: ${lines.join('; ')}`] : []),
    ...(delicate.length > 0 ? [`Partes delicadas para la seguridad: ${delicate.join('; ')}`] : []),
  ];
}
