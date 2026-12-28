import type { Config } from '../core/config.ts';
import type { EvalCase } from '../core/evals.ts';
import { InvalidDelivery } from '../core/handoffs.ts';
import { specProblem } from '../core/plan-check.ts';
import type { Agents, Lab } from './ports.ts';
import { review } from './review.ts';

export interface Bench {
  readonly lab: Lab;
  readonly config: Config;
  readonly log: (message: string) => void;
}
export type Delivery = Readonly<Record<string, unknown>>;

const plan = (request: string, cwd: string, agents: Agents): Promise<Delivery> =>
  agents.ask('spec', { request, charter: null, previous: null, decisions: [], otherSpecs: [], repeatedFailures: [] }, cwd, (output) => specProblem(output, null));

async function verify({ mode, ticket, app }: NonNullable<EvalCase['work']>, cwd: string, { agents, lab, log }: Omit<Bench, 'config'> & { agents: Agents }): Promise<Delivery> {
  const request = { ticket, decisions: [], changes: 'Todo lo que hay en esta carpeta es nuevo.', results: [], mode };
  const { report, failure } = await review(request, cwd, { agents, log, openApp: (folder) => lab.openApp(app, folder) });
  if (report === null) throw new Error(failure?.detail);
  return report;
}

/** Unas pruebas valen si aceptan las soluciones correctas y rechazan las equivocadas. Eso lo dice el programa. */
async function writeTests(name: string, { ticket, run }: NonNullable<EvalCase['trial']>, cwd: string, agents: Agents, lab: Lab): Promise<Delivery> {
  const note = await agents.ask('tests', { ticket, decisions: [] }, cwd);
  return { ...note, ...(await lab.tryVersions(name, cwd, run)) };
}

/** Corre un caso una vez. null: el agente no logró una entrega válida, y cuenta como fallo de todas las comprobaciones. */
export async function attempt(item: EvalCase, agents: Agents, { lab, log }: Bench): Promise<Delivery | null> {
  try {
    return await lab.inProject(item.name, (cwd) => {
      if (item.trial !== null) return writeTests(item.name, item.trial, cwd, agents, lab);
      return item.work === null ? plan(item.request, cwd, agents) : verify(item.work, cwd, { agents, lab, log });
    });
  } catch (error) {
    if (!(error instanceof InvalidDelivery)) throw error;
    // Sin el motivo, una entrega rechazada parece un error de criterio del agente.
    log(`  ${item.name}: entrega rechazada. ${error.message}`);
    return null;
  }
}
