import { matches } from '../core/policy.ts';
import type { RunResult } from './ports.ts';

/** Regla 7 del video: un fallo no se cierra hasta que algo automático impida repetirlo. */
export function requireGuard(run: RunResult, guard: string | null, changedSinceBase: readonly string[], allowed: readonly string[]): void {
  if (run.status !== 'ready') throw new Error('Este ticket todavía no pasó los controles.');
  if (run.failures.length === 0) return;
  if (guard === null) {
    throw new Error(`Hubo ${run.failures.length} fallo(s). Indica con --guard qué regla o prueba evita que se repitan.`);
  }
  if (!matches(guard, allowed)) throw new Error(`${guard} no es una regla ni una prueba automática.`);
  if (!changedSinceBase.includes(guard)) throw new Error(`${guard} no cambió desde que empezó el ticket.`);
}
