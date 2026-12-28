import type { Config } from '../core/config.ts';
import type { EvalCase } from '../core/evals.ts';
import { InvalidDelivery } from '../core/handoffs.ts';
import { filesOutside } from '../core/policy.ts';
import { specProblem } from '../core/plan-check.ts';
import type { Agents, Lab } from './ports.ts';
import { attack, review } from './review.ts';

export interface Bench {
  readonly lab: Lab;
  readonly config: Config;
  readonly log: (message: string) => void;
}
export type Delivery = Readonly<Record<string, unknown>>;

const plan = (request: string, cwd: string, agents: Agents): Promise<Delivery> =>
  agents.ask('spec', { request, charter: null, previous: null, decisions: [], otherSpecs: [], repeatedFailures: [] }, cwd, (output) => specProblem(output, null));

async function verify({ ticket, app }: NonNullable<EvalCase['work']>, cwd: string, { agents, lab, log }: Omit<Bench, 'config'> & { agents: Agents }): Promise<Delivery> {
  const request = { ticket, decisions: [], changes: 'Todo lo que hay en esta carpeta es nuevo.', results: [], screen: null };
  const { report, failure } = await review(request, cwd, { agents, log, openApp: (folder) => lab.openApp(app, folder) });
  if (report === null) throw new Error(failure?.detail);
  return report;
}

async function breakIt({ ticket, app }: NonNullable<EvalCase['work']>, cwd: string, { agents, lab, log }: Omit<Bench, 'config'> & { agents: Agents }): Promise<Delivery> {
  const request = { ticket, decisions: [], changes: 'Todo lo que hay en esta carpeta es nuevo.', sensitive: [], previous: [] };
  const result = await attack(request, cwd, { agents, log, openApp: (folder) => lab.openApp(app, folder) });
  if ('problem' in result) throw new Error(result.problem);
  return result;
}

/** Unas pruebas valen si aceptan las soluciones correctas y rechazan las equivocadas. Eso lo dice el programa. */
async function writeTests(name: string, { ticket, run, folders, e2e, breaches }: NonNullable<EvalCase['trial']>, cwd: string, agents: Agents, lab: Lab): Promise<Delivery> {
  const note = breaches.length > 0 ? await agents.ask('defend', { ticket, breaches, folders }, cwd) : await agents.ask('tests', { ticket, decisions: [], folders, e2e }, cwd);
  const results = await lab.tryVersions(name, cwd, run);
  // Una corrida sin pruebas también termina bien: aceptar las soluciones correctas no vale si nada falla antes.
  if (results['antes'] === 'pasa') throw new InvalidDelivery('Ninguna prueba falla antes del cambio, o no están en la carpeta indicada');
  return { ...note, ...results };
}

/** Construye con un solo agente y comprueba el resultado con pruebas que él nunca vio. */
async function construct(name: string, { ticket, profiles, runs }: NonNullable<EvalCase['build']>, cwd: string, agents: Agents, lab: Lab): Promise<Delivery> {
  const folders = Object.values(profiles).flatMap((profile) => profile.folders);
  const skills = await lab.skills(Object.values(profiles).map(({ skill }) => skill));
  const outside = async (): Promise<string | null> => {
    const files = filesOutside(await lab.changed(name, cwd), folders);
    return files.length === 0 ? null : `Editaste archivos que no te corresponden: ${files.join(', ')}`;
  };
  const note = await agents.ask('build', { ticket, decisions: [], profile: Object.keys(profiles).join(' y '), otherProfiles: [], skills, failure: null, folders, screen: null }, cwd, outside);
  return { ...note, files: await lab.changed(name, cwd), ...(await lab.tryHidden(name, cwd, runs)) };
}

/** Corre un caso una vez. null: el agente no logró una entrega válida, y cuenta como fallo de todas las comprobaciones. */
export async function attempt(item: EvalCase, agents: Agents, { lab, log }: Bench): Promise<Delivery | null> {
  try {
    return await lab.inProject(item.name, (cwd) => {
      if (item.build !== null) return construct(item.name, item.build, cwd, agents, lab);
      if (item.trial !== null) return writeTests(item.name, item.trial, cwd, agents, lab);
      if (item.work === null) return plan(item.request, cwd, agents);
      return (item.step === 'attack' ? breakIt : verify)(item.work, cwd, { agents, lab, log });
    });
  } catch (error) {
    if (!(error instanceof InvalidDelivery)) throw error;
    // Sin el motivo, una entrega rechazada parece un error de criterio del agente.
    log(`  ${item.name}: entrega rechazada. ${error.message}`);
    return null;
  }
}
