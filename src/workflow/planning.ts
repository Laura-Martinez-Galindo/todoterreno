import type { Decision, Question, Risk, Run, Spec, Ticket } from '../core/artifacts.ts';
import { builderPaths, filesOutside, highestRisk, realRisk } from '../core/policy.ts';
import { firstQuestions, hasNoBase, standing, standingText } from '../core/foundation.ts';
import { designProblem } from '../core/design.ts';
import { fitsProblem, type Quality } from '../core/qualities.ts';
import { backingProblem, type Evidence } from '../core/sources.ts';
import { repeatedFailures } from '../core/detector.ts';
import type { State } from '../core/state.ts';
import type { Output } from '../core/handoffs.ts';
import { allProblems, criteriaProblem, specProblem } from '../core/plan-check.ts';
import { withWorkspace } from './gates.ts';
import type { Dependencies } from './ports.ts';
import { gather, research } from './research.ts';

export function find<T>(items: readonly T[], match: (item: T) => boolean, name: string): T {
  const item = items.find(match);
  if (item === undefined) throw new Error(`No existe ${name}.`);
  return item;
}
export const specOf = (state: State, id: string): Spec => find(state.specs, ({ spec }) => spec.id === id, id).spec;
const decisionsOf = (state: State, spec: string | null): Decision[] =>
  state.decisions.map(({ decision }) => decision).filter((decision) => decision.spec === spec && decision.choice !== null);
/** Las suyas y las de otras especificaciones que valen para todo el proyecto. */
export const reachable = (state: State, spec: string): Decision[] => [...standing(state, spec), ...decisionsOf(state, spec)];

/** Agrega preguntas con números nuevos, sin tocar las que ya tienen una decisión. */
function addQuestions(current: readonly Question[], added: readonly Omit<Question, 'id'>[]): Question[] {
  const last = Math.max(0, ...current.map(({ id }) => Number(id.slice(1))));
  return [...current, ...added.map((question, index) => ({ ...question, id: `Q${last + index + 1}` }))];
}

const inProject = <T>(deps: Dependencies, work: (cwd: string) => Promise<T>): Promise<T> =>
  withWorkspace(deps, async (workspace) => work(await workspace.open(await deps.repository.head())));

const firstOf = ({ config, specs }: State): typeof firstQuestions => (hasNoBase(config) && specs.length === 0 ? firstQuestions : () => []);
const answeredIn = ({ decisions }: State, previous: Spec | null): Question[] =>
  (previous?.questions ?? []).filter((question) => decisions.some(({ decision }) => decision.spec === previous?.id && decision.question.id === question.id));

export async function createSpec(request: string, previous: Spec | null, deps: Dependencies): Promise<Spec> {
  const state = await deps.store.state(deps.config);
  const id = previous?.id ?? null;
  const decisions = decisionsOf(state, id);
  const first = firstOf(state);
  const input = {
    request,
    charter: await deps.store.charter('spec'),
    previous,
    decisions,
    otherSpecs: state.specs.filter(({ spec }) => spec.id !== id).map(({ spec }) => `${spec.id}: ${spec.title}`),
    repeatedFailures: repeatedFailures(state.tickets),
    standing: standing(state, id).map(standingText),
    asked: first('').map(({ question }) => question),
  };
  deps.log(previous === null ? 'Planificador: escribe la especificación' : 'Planificador: actualiza la especificación');
  const draft = await withWorkspace(deps, async (workspace) => {
    const cwd = await workspace.open(await deps.repository.head());
    return deps.agents.ask('spec', input, cwd, async (output) => {
      for (const { file } of output.today) if (!(await workspace.exists(cwd, file))) return `\`today\` cita ${file}, que no existe en el proyecto`;
      return specProblem(output, previous);
    });
  });
  const spec = {
    ...draft,
    id: id ?? (await deps.store.nextId('S')),
    request,
    questions: addQuestions(answeredIn(state, previous), [...first(draft.title), ...draft.questions]),
    round: (previous?.round ?? 0) + 1,
    integrated: decisions.map(({ id }) => id),
  };
  await deps.store.saveSpec(spec);
  return spec;
}

/** Las respuestas cambian los requisitos: la persona aprueba el resultado, no un texto anterior a sus decisiones. */
export async function integrateAnswers(state: State, specId: string, deps: Dependencies): Promise<void> {
  const spec = specOf(state, specId);
  await createSpec(spec.request, spec, deps);
}

/** Cada pregunta va a un solo rol: lo que está fuera del código lo busca el investigador; lo de adentro, el arquitecto, con fuentes que le trae el investigador. */
export async function findOptions(state: State, specId: string, questionId: string, deps: Dependencies): Promise<void> {
  const spec = specOf(state, specId);
  const question = find(spec.questions, ({ id }) => id === questionId, questionId);
  const proposed = await propose(state, { spec, qualities: [], works: [] }, question, deps);
  const id = await deps.store.nextId('D');
  await deps.store.saveDecision({ id, spec: specId, question, ...proposed, choice: null, contracts: null, correction: null });
}

type Proposed = Pick<Decision, 'proposal' | 'evidence' | 'unproven'>;

/** De qué se decide: un pedido, o el proyecto completo con lo que debe cumplir. */
interface Frame {
  readonly spec: Spec | null;
  readonly qualities: Quality[];
  readonly works: string[];
}

export async function propose(state: State, frame: Frame, question: Question, deps: Dependencies): Promise<Proposed> {
  if (question.kind === 'person') return { proposal: null, evidence: [], unproven: [] };
  const step = question.kind === 'architecture' ? 'evidence' : 'research';
  const input = { question, charter: await deps.store.charter(step), stack: await deps.store.stack(), sites: await deps.store.sites(), decided: standing(state, frame.spec?.id ?? null).map(standingText) };
  if (step === 'research') return withWorkspace(deps, async (workspace) => ({ evidence: [], ...(await research(input, await workspace.empty(), deps)) }));
  const evidence = await withWorkspace(deps, async (workspace) => gather({ ...input, qualities: frame.qualities }, await workspace.empty(), deps));
  return { proposal: await compare(state, frame, question, evidence, deps), evidence, unproven: [] };
}

/** El arquitecto ve el código y los datos ya comprobados, pero no internet: quien lee páginas ajenas no lee el proyecto. */
async function compare(state: State, { spec, qualities, works }: Frame, question: Question, evidence: readonly Evidence[], deps: Dependencies): Promise<Decision['proposal']> {
  deps.log('Arquitecto: compara opciones');
  const input = {
    question, spec, qualities, works, charter: await deps.store.charter('design'), stack: await deps.store.stack(), decisions: spec === null ? standing(state, null) : reachable(state, spec.id),
    evidence: evidence.map((fact, index) => ({ number: index + 1, ...fact })),
  };
  return withWorkspace(deps, async (workspace) => {
    const cwd = await workspace.open(await deps.repository.head());
    return deps.agents.ask('design', input, cwd, async ({ options }) => {
      for (const file of options.flatMap(({ sources }) => sources)) {
        if (!input.decisions.some(({ id }) => id === file) && !(await workspace.exists(cwd, file))) return `La fuente ${file} no es un archivo del proyecto ni una de sus decisiones`;
      }
      const pending = state.tickets.filter(({ merged }) => !merged).map(({ ticket }) => ticket.id);
      return designProblem(options, hasNoBase(deps.config)) ?? backingProblem(options, evidence.length) ?? (qualities.length === 0 ? null : fitsProblem(options, qualities, evidence.length, pending));
    });
  });
}

export async function createTickets(state: State, specId: string, requirements: readonly string[], deps: Dependencies): Promise<void> {
  const spec = specOf(state, specId);
  const decisions = reachable(state, specId);
  // Con las carpetas de cada parte, el planificador no nombra archivos que nadie puede tocar.
  const profiles = Object.keys(deps.config.profiles).map((name) => `${name}: ${builderPaths(deps.config, name).join(', ')}`);
  const input = { spec, decisions, requirements: [...requirements], profiles, repeatedFailures: repeatedFailures(state.tickets) };
  deps.log('Planificador: divide la especificación en tickets');
  const { tickets } = await inProject(deps, (cwd) => deps.agents.ask('tickets', input, cwd, (plan) => planProblem(plan, spec, input, deps)));
  const ids: string[] = [];
  for (const draft of tickets) {
    const id = await deps.store.nextId('T');
    await deps.store.saveTicket({ ...draft, id, spec: specId, after: draft.after.flatMap((position) => ids[position - 1] ?? []) });
    ids.push(id);
  }
}

function planProblem({ tickets }: Output<'tickets'>, spec: Spec, input: { requirements: string[]; decisions: Decision[] }, deps: Dependencies): string | null {
  const uncovered = input.requirements.filter((id) => !tickets.some((ticket) => ticket.requirements.includes(id)));
  if (uncovered.length > 0) return `Ningún ticket cubre ${uncovered.join(', ')}`;
  const allowed = highestRisk(spec.risk, realRisk(spec, deps.config.risk));
  return allProblems(tickets.map((ticket, index) => {
    const unknown = ticket.decisions.filter((id) => !input.decisions.some((decision) => decision.id === id));
    const problem = allProblems([ticketProblem(ticket, spec, deps), orderProblem(ticket.after, index), riskProblem(ticket, allowed, deps), unknown.length > 0 ? `no existe la decisión ${unknown.join(', ')}` : null]);
    return problem === null ? null : `Ticket ${index + 1}: ${problem}`;
  }));
}

const orderProblem = (after: readonly number[], index: number): string | null =>
  after.some((position) => position > index) ? '`after` solo puede nombrar tickets anteriores' : null;

/** Una especificación de riesgo bajo no pasa por aprobación, así que no puede esconder un ticket más riesgoso. */
const riskProblem = (ticket: Pick<Ticket, 'files' | 'risk'>, allowed: Risk, { config }: Dependencies): string | null =>
  allowed === 'low' && realRisk(ticket, config.risk) !== 'low' ? 'tiene más riesgo que la especificación' : null;

export function ticketProblem(ticket: Pick<Ticket, 'files' | 'profiles' | 'requirements' | 'criteria' | 'misuse'> & Partial<Pick<Ticket, 'newScreen'>>, spec: Spec, { config }: Dependencies): string | null {
  const unknown = ticket.profiles.filter((profile) => !(profile in config.profiles));
  if (unknown.length > 0) return `no existe el perfil ${unknown.join(', ')}`;
  if (ticket.newScreen != null && !ticket.profiles.includes('frontend')) return '`newScreen` solo va en un ticket que construye el perfil frontend';
  if (new Set(ticket.profiles).size !== ticket.profiles.length) return 'repite un perfil';
  const invented = ticket.requirements.filter((id) => !spec.requirements.some((requirement) => requirement.id === id));
  if (invented.length > 0) return `no existe el requisito ${invented.join(', ')}`;
  const outside = ticket.files.filter((path) => ticket.profiles.every((profile) => filesOutside([path], builderPaths(config, profile, ticket.files)).length > 0));
  return allProblems([outside.length === 0 ? null : `sus constructores no pueden editar ${outside.join(', ')}`, criteriaProblem(ticket)]);
}

/** Vuelve al planificador con el motivo. */
export async function correctTicket(state: State, id: string, reason: string, { store, repository }: Dependencies): Promise<void> {
  const { run } = find(state.tickets, (entry) => entry.ticket.id === id, id);
  await store.saveRun({
    ticket: id, base: await repository.head(), round: 1, stuck: false, status: 'stopped', reason, commit: null, contractRequest: null, progress: null,
    failures: run?.failures ?? [], deliveries: [], reports: [], unnoticed: [], attacks: [], breaches: [], sensitive: [], notices: [], pull: null,
  });
}

/** Un ticket detenido vuelve al planificador. Siempre necesita una aprobación nueva, aunque el texto no cambie. */
export async function replan(state: State, ticketId: string, deps: Dependencies): Promise<void> {
  const { ticket, run } = find(state.tickets, (entry) => entry.ticket.id === ticketId, ticketId);
  if (run === null) throw new Error(`${ticketId} todavía no se ha construido.`);
  const spec = specOf(state, ticket.spec);
  const { revised, question } = await reviseTicket(state, ticket, run, spec, deps);
  await deps.store.revoke(ticketId);
  await deps.store.saveTicket(revised);
  if (question !== null) await deps.store.saveSpec({ ...spec, questions: addQuestions(spec.questions, [question]) });
  await deps.store.saveRun({ ...run, status: 'superseded', contractRequest: null });
}

async function reviseTicket(state: State, ticket: Ticket, run: Run, spec: Spec, deps: Dependencies) {
  if (run.contractRequest !== null) {
    const question: Question = { id: 'Q1', kind: 'architecture', question: `¿Cambiamos el contrato que usa ${ticket.id}?`, context: run.contractRequest.slice(0, 1500), why: 'El ticket no se puede construir con el contrato actual.', suggestion: null };
    return { revised: ticket, question };
  }
  deps.log(`Planificador: corrige ${ticket.id}`);
  const input = { ticket, spec, decisions: reachable(state, spec.id), reason: run.reason, failures: run.failures.slice(-3) };
  const revision = await inProject(deps, (cwd) => deps.agents.ask('replan', input, cwd, (output) => ticketProblem(output.ticket, spec, deps)));
  return { revised: { ...ticket, ...revision.ticket, requirements: ticket.requirements }, question: revision.question };
}
