import type { Decision, Failure, Ticket } from '../core/artifacts.ts';
import { type Audit, missingCategories, suspicionOf } from '../core/audit.ts';
import { InvalidDelivery } from '../core/handoffs.ts';
import { breachText } from '../core/prompt.ts';
import type { Attack, Breach } from '../core/security.ts';
import { defend, type Defended } from './defense.ts';
import { attack } from './review.ts';
import type { Dependencies, Workspace } from './ports.ts';

export type Found = Omit<Failure, 'commit'> & { readonly breaches?: readonly Breach[]; readonly defense?: Defended };

interface Target {
  readonly ticket: Ticket;
  readonly decisions: readonly Decision[];
  readonly changes: string;
  readonly candidate: string;
  /** Commit de las pruebas de aceptación. */
  readonly tests: string;
  readonly cwd: string;
  readonly workspace: Workspace;
}
interface Record {
  readonly sensitive: string[];
  readonly notices: string[];
  attacks: Attack[];
  /** Se acumulan: el equipo rojo los repite en cada intento. */
  readonly breaches: Breach[];
}

const NOT_AUDITED = 'EL EQUIPO ROJO NO REVISÓ ESTE CAMBIO. Su seguridad está sin revisar: que la mire una persona que sepa antes de aprobarlo';
const NOT_ATTACKED = 'El equipo rojo no atacó la aplicación abierta. Solo cuenta lo que se vio leyendo el código';

const notDelivered = (error: unknown): null => {
  if (error instanceof InvalidDelivery) return null;
  throw error;
};

/** Primero se lee el código y cada sospecha se confirma con una prueba. Atacar la aplicación abierta es opcional. */
export async function redTeam(target: Target, record: Record, deps: Dependencies): Promise<Found | null> {
  const found = await audit(target, record, deps);
  return found ?? (deps.config.liveAttack ? assault(target, record, deps) : null);
}

/** El número no se repite aunque una sospecha se haya descartado: da nombre a su prueba. */
const numbered = (attacks: readonly Attack[], { breaches }: Record): Breach[] => {
  const last = Math.max(0, ...breaches.map(({ id }) => Number(id.slice(1))));
  return attacks.map((item, index) => ({ ...item, id: `A${last + index + 1}` }));
};

async function audit(target: Target, record: Record, deps: Dependencies): Promise<Found | null> {
  const { ticket, decisions, changes, cwd, workspace } = target;
  deps.log('Equipo rojo: revisa la seguridad del código');
  const input = { ticket, decisions: [...decisions], charter: await deps.store.charter('audit'), changes, sensitive: record.sensitive, previous: record.breaches };
  const report = await deps.agents.ask('audit', input, cwd, (output) => auditProblem(output, cwd, workspace)).catch(notDelivered);
  if (report === null) {
    record.notices.push(NOT_AUDITED);
    return null;
  }
  if (report.weaknesses.length === 0) return null;
  const suspicions = numbered(report.weaknesses.map(suspicionOf), record);
  const defense = await defend(ticket, suspicions, target, workspace, deps, true);
  record.notices.push(...defense.unproven.map(({ goal, evidence }) => `Sospecha de seguridad que nadie pudo comprobar: ${goal} ${evidence}`));
  if (defense.proven.length === 0) return null;
  record.breaches.push(...defense.proven);
  return { source: 'equipo rojo', detail: defense.detail, breaches: defense.proven, defense };
}

/** Una sospecha debe señalar una línea que exista. Sin eso no hay nada que comprobar. */
export async function auditProblem(output: Audit, cwd: string, workspace: Pick<Workspace, 'contains'>): Promise<string | null> {
  const missing = missingCategories(output);
  if (missing.length > 0) return `Falta la conclusión de: ${missing.join(', ')}`;
  for (const { file, line } of output.weaknesses) if (!(await workspace.contains(cwd, [file], line.trim()))) return `En ${file} no está la línea «${line}». Cópiala tal cual`;
  return null;
}

async function assault({ ticket, decisions, changes, cwd }: Target, record: Record, deps: Dependencies): Promise<Found | null> {
  const result = await attack({ ticket, decisions: [...decisions], changes, sensitive: record.sensitive, previous: record.breaches }, cwd, deps).catch(notDelivered);
  // Claude puede negarse a probar ataques. No se insiste ni se da por seguro: lo ve la persona al revisar.
  if (result === null || ('attacks' in result && result.attacks.every(({ result: outcome }) => outcome === 'untested'))) {
    deps.log('Equipo rojo: no pudo atacar. Queda escrito para tu revisión');
    record.notices.push(NOT_ATTACKED);
    record.attacks = result === null ? [] : result.attacks;
    return null;
  }
  if ('problem' in result) return { source: 'abrir la aplicación', detail: result.problem };
  record.attacks = result.attacks;
  const breaches = numbered(result.attacks.filter((item) => item.result === 'broke'), record);
  record.breaches.push(...breaches);
  return breaches.length === 0 ? null : { source: 'equipo rojo', detail: breaches.map(breachText).join('\n\n'), breaches };
}
