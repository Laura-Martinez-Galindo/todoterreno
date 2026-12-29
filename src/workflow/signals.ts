import { type EvalCase, REPEATS, type Signal } from '../core/evals.ts';
import type { Input } from '../core/handoffs.ts';
import type { Bench } from './attempt.ts';
import { calibrationProblem, measure } from './improve.ts';

const ATTEMPTS = 2;

/**
 * Convierte la corrección de una persona en un caso de práctica con datos inventados.
 * El caso solo queda si el agente de hoy vuelve a fallar en él: si no falla, no sirve para comprobar una mejora.
 */
export async function reproduce(signal: Signal, bench: Bench): Promise<string> {
  const { lab, log } = bench;
  let rejected: Input<'case'>['rejected'] = null;
  for (let number = 1; number <= ATTEMPTS; number++) {
    log(`Evaluador: inventa un caso con el error que corregiste en ${signal.id}`);
    const input = { correction: signal.correction, delivery: signal.delivery, rejected };
    const draft = await lab.inProject(null, (cwd) => lab.agents().ask('case', input, cwd));
    const { check, name } = draft;
    const opposite = check.expect === 'yes' ? 'no' : 'yes';
    const item: EvalCase = {
      name, step: signal.step, reserved: false, request: draft.request, work: null, trial: null, build: null, tickets: null, research: null, design: null, contracts: null, checks: [check],
      samples: [{ delivery: { text: draft.wrong }, answers: { [check.id]: opposite } }, { delivery: { text: draft.right }, answers: { [check.id]: check.expect } }],
    };
    await lab.addCase(item, draft.files);
    let kept = false;
    try {
      rejected = (await calibrationProblem(item, bench)) ?? (await notReproduced(item, bench));
      kept = rejected === null;
    } finally {
      if (!kept) await lab.removeCase(name);
    }
    if (kept) return `Caso ${name}`;
    log(`  descartado: ${rejected ?? ''}`);
  }
  return `Sin caso: ${rejected ?? ''}`;
}

async function notReproduced(item: EvalCase, bench: Bench): Promise<string | null> {
  const passed = Object.values(await measure([item], new Map(), bench)).every((count) => count === REPEATS);
  return passed ? 'El agente no cometió el error en este caso' : null;
}
