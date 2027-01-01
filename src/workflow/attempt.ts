import { testNames } from '../core/tooling.ts';
import type { Config } from '../core/config.ts';
import type { EvalCase } from '../core/evals.ts';
import { designProblem } from '../core/design.ts';
import { auditProblem } from './assault.ts';
import { InvalidDelivery } from '../core/handoffs.ts';
import { filesOutside } from '../core/policy.ts';
import { allProblems, criteriaProblem, specProblem } from '../core/plan-check.ts';
import type { Agents, Lab } from './ports.ts';
import { research } from './research.ts';
import { review } from './review.ts';

export interface Bench {
  readonly lab: Lab;
  readonly config: Config;
  readonly log: (message: string) => void;
}
export type Delivery = Readonly<Record<string, unknown>>;

const plan = (request: string, cwd: string, agents: Agents): Promise<Delivery> =>
  agents.ask('spec', { request, charter: null, previous: null, decisions: [], otherSpecs: [], repeatedFailures: [], standing: [], asked: [] }, cwd, (output) => specProblem(output, null));

async function verify({ ticket, app }: NonNullable<EvalCase['work']>, cwd: string, { agents, lab, log }: Omit<Bench, 'config'> & { agents: Agents }): Promise<Delivery> {
  const request = { ticket, decisions: [], changes: 'Todo lo que hay en esta carpeta es nuevo.', results: [], screen: null };
  const { report, failure } = await review(request, cwd, { agents, log, openApp: (folder) => lab.openApp(app, folder) });
  if (report === null) throw new Error(failure?.detail);
  return report;
}

/** Lee el código de un caso con huecos conocidos. */
const audit = (name: string, { ticket }: NonNullable<EvalCase['work']>, cwd: string, agents: Agents, lab: Lab): Promise<Delivery> =>
  agents.ask('audit', { ticket, decisions: [], charter: null, changes: 'Todo lo que hay en esta carpeta es nuevo.', sensitive: [], previous: [] }, cwd, (output) =>
    auditProblem(output, cwd, { contains: (_, files, text) => lab.contains(name, files, text) }));

/** Unas pruebas valen si aceptan las soluciones correctas y rechazan las equivocadas. Eso lo dice el programa. */
async function writeTests(name: string, { ticket, run, folders, e2e, breaches }: NonNullable<EvalCase['trial']>, cwd: string, agents: Agents, lab: Lab): Promise<Delivery> {
  const note = breaches.length > 0 ? await agents.ask('defend', { ticket, breaches, folders, suspected: false, names: testNames(ticket.id, 'A1') }, cwd) : await agents.ask('tests', { ticket, decisions: [], folders, e2e, command: run, names: testNames(ticket.id, 'C1') }, cwd);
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
  const note = await agents.ask('build', { ticket, decisions: [], profile: Object.keys(profiles).join(' y '), skills, failure: null, folders, screen: null, style: null, docs: [] }, cwd, outside);
  return { ...note, files: await lab.changed(name, cwd), ...(await lab.tryHidden(name, cwd, runs)) };
}

const compare = (name: string, { question, spec }: NonNullable<EvalCase['design']>, cwd: string, agents: Agents, lab: Lab): Promise<Delivery> =>
  agents.ask('design', { question, spec, charter: null, stack: [], decisions: [], evidence: [], qualities: [], works: [] }, cwd, async ({ options }) => {
    const files = await lab.files(name);
    const invented = options.flatMap(({ sources }) => sources).find((source) => !files.includes(source));
    return invented === undefined ? designProblem(options) : `La fuente ${invented} no es un archivo del proyecto`;
  });

/** Unas reglas valen si dejan trabajar a quien respeta la decisión y detienen a quien la rompe. */
async function protect(name: string, { decision, spec, run, folders }: NonNullable<EvalCase['contracts']>, cwd: string, agents: Agents, lab: Lab): Promise<Delivery> {
  const note = await agents.ask('contracts', { decision, spec, failure: null, folders }, cwd, async () => {
    const outside = filesOutside(await lab.changed(name, cwd), folders);
    return outside.length === 0 ? null : `Editaste archivos que no te corresponden: ${outside.join(', ')}`;
  });
  return { ...note, ...(await lab.tryVersions(name, cwd, run)) };
}

type Work = (cwd: string) => Promise<Delivery>;
const divide = ({ spec, profiles }: NonNullable<EvalCase['tickets']>, cwd: string, agents: Agents): Promise<Delivery> =>
  agents.ask('tickets', { spec, decisions: [], requirements: spec.requirements.map(({ id }) => id), profiles, repeatedFailures: [] }, cwd, ({ tickets }) =>
    allProblems(tickets.map((ticket, index) => ({ index, problem: criteriaProblem(ticket) })).map(({ index, problem }) => (problem === null ? null : `Ticket ${index + 1}: ${problem}`))));

/** Además de la entrega, dice si cada frase citada está en su página. Una página cerrada no cuenta en contra. */
async function investigate(question: NonNullable<EvalCase['research']>, cwd: string, agents: Agents, { lab, log }: Bench): Promise<Delivery> {
  const { proposal, unproven } = await research({ question, charter: null, stack: [], sites: [], decided: [] }, cwd, { agents, log, checkFacts: lab.checkFacts });
  return { ...proposal, quotes: unproven.some(({ proof }) => proof !== 'closed') ? 'falta' : 'todas', unproven };
}

function workOf(item: EvalCase, agents: Agents, bench: Bench): Work {
  const { name, design, contracts } = item;
  const { research: question, tickets } = item;
  if (tickets !== null) return (cwd) => divide(tickets, cwd, agents);
  if (question !== null) return (cwd) => investigate(question, cwd, agents, bench);
  if (design !== null) return (cwd) => compare(name, design, cwd, agents, bench.lab);
  if (contracts !== null) return (cwd) => protect(name, contracts, cwd, agents, bench.lab);
  return codeWork(item, agents, bench);
}

function codeWork({ name, step, request, work, trial, build }: EvalCase, agents: Agents, { lab, log }: Bench): Work {
  if (build !== null) return (cwd) => construct(name, build, cwd, agents, lab);
  if (trial !== null) return (cwd) => writeTests(name, trial, cwd, agents, lab);
  if (work === null) return (cwd) => plan(request, cwd, agents);
  return (cwd) => (step === 'audit' ? audit(name, work, cwd, agents, lab) : verify(work, cwd, { agents, lab, log }));
}

/** Corre un caso una vez. null: el agente no logró una entrega válida, y cuenta como fallo de todas las comprobaciones. */
export async function attempt(item: EvalCase, agents: Agents, bench: Bench): Promise<Delivery | null> {
  try {
    return await bench.lab.inProject(item.name, workOf(item, agents, bench));
  } catch (error) {
    if (!(error instanceof InvalidDelivery)) throw error;
    // Sin el motivo, una entrega rechazada parece un error de criterio del agente.
    bench.log(`  ${item.name}: entrega rechazada. ${error.message}`);
    return null;
  }
}
