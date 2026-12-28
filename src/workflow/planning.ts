import type { Decision, Question, Risk, Run, Spec, Ticket } from '../core/artifacts.ts';
import { builderPaths, filesOutside, highestRisk, realRisk } from '../core/policy.ts';
import { repeatedFailures, type State } from '../core/detector.ts';
import type { Output } from '../core/handoffs.ts';
import { criteriaProblem, specProblem } from '../core/plan-check.ts';
import { failureText } from '../core/prompt.ts';
import { outsideProblem, runGates, withWorkspace } from './gates.ts';
import type { Dependencies } from './ports.ts';

export function find<T>(items: readonly T[], match: (item: T) => boolean, name: string): T {
  const item = items.find(match);
  if (item === undefined) throw new Error(`No existe ${name}.`);
  return item;
}
export const specOf = (state: State, id: string): Spec => find(state.specs, ({ spec }) => spec.id === id, id).spec;
export const decisionsOf = (state: State, spec: string): Decision[] =>
  state.decisions.map(({ decision }) => decision).filter((decision) => decision.spec === spec && decision.choice !== null);

/** Agrega preguntas con números nuevos, sin tocar las que ya tienen una decisión. */
function addQuestions(current: readonly Question[], added: readonly Question[]): Question[] {
  const last = Math.max(0, ...current.map(({ id }) => Number(id.slice(1))));
  return [...current, ...added.map((question, index) => ({ ...question, id: `Q${last + index + 1}` }))];
}

const inProject = <T>(deps: Dependencies, work: (cwd: string) => Promise<T>): Promise<T> =>
  withWorkspace(deps, async (workspace) => work(await workspace.open(await deps.repository.head())));

export async function createSpec(request: string, previous: Spec | null, deps: Dependencies): Promise<Spec> {
  const state = await deps.store.state(deps.config);
  const decisions = previous === null ? [] : decisionsOf(state, previous.id);
  const input = {
    request,
    charter: await deps.store.charter(),
    previous,
    decisions,
    otherSpecs: state.specs.filter(({ spec }) => spec.id !== previous?.id).map(({ spec }) => `${spec.id}: ${spec.title}`),
    repeatedFailures: repeatedFailures(state.tickets),
  };
  deps.log(previous === null ? 'Planificador: escribe la especificación' : 'Planificador: actualiza la especificación');
  const draft = await withWorkspace(deps, async (workspace) => {
    const cwd = await workspace.open(await deps.repository.head());
    return deps.agents.ask('spec', input, cwd, async (output) => {
      for (const { file } of output.today) if (!(await workspace.exists(cwd, file))) return `\`today\` cita ${file}, que no existe en el proyecto`;
      return specProblem(output, previous);
    });
  });
  const answered = previous === null ? [] : previous.questions.filter((q) => state.decisions.some(({ decision }) => decision.spec === previous.id && decision.question.id === q.id));
  const spec = {
    ...draft,
    id: previous?.id ?? (await deps.store.nextId('S')),
    request,
    questions: addQuestions(answered, draft.questions),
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

/** Cada pregunta va a un solo rol: lo que está fuera del código lo busca el investigador; lo de adentro, el arquitecto. */
export async function findOptions(state: State, specId: string, questionId: string, deps: Dependencies): Promise<void> {
  const spec = specOf(state, specId);
  const question = find(spec.questions, ({ id }) => id === questionId, questionId);
  const { proposal, brokenSources } = await propose(state, spec, question, deps);
  const id = await deps.store.nextId('D');
  await deps.store.saveDecision({ id, spec: specId, question, proposal, brokenSources, choice: null, contracts: null, correction: null });
}

async function propose(state: State, spec: Spec, question: Question, deps: Dependencies): Promise<Pick<Decision, 'proposal' | 'brokenSources'>> {
  if (question.kind === 'person') return { proposal: null, brokenSources: [] };
  if (question.kind === 'architecture') {
    deps.log('Arquitecto: compara opciones');
    const input = { question, spec, charter: await deps.store.charter(), decisions: decisionsOf(state, spec.id) };
    const proposal = await withWorkspace(deps, async (workspace) => {
      const cwd = await workspace.open(await deps.repository.head());
      return deps.agents.ask('design', input, cwd, async ({ options }) => {
        for (const file of options.flatMap(({ sources }) => sources)) {
          if (!(await workspace.exists(cwd, file))) return `La fuente ${file} no es un archivo del proyecto`;
        }
        return null;
      });
    });
    return { proposal, brokenSources: [] };
  }
  deps.log('Investigador: busca y compara opciones');
  const proposal = await withWorkspace(deps, async (workspace) =>
    deps.agents.ask('research', { question }, await workspace.empty(), ({ options }) => {
      const invalid = options.flatMap(({ sources }) => sources).find((source) => !source.startsWith('https://'));
      return invalid === undefined ? null : `La fuente ${invalid} no es una dirección https`;
    }),
  );
  return { proposal, brokenSources: await deps.brokenLinks([...new Set(proposal.options.flatMap(({ sources }) => sources))]) };
}

/** Traduce una decisión de arquitectura a código que todos comparten. La persona revisa esa rama antes que nadie la use. */
export async function writeContracts(state: State, decisionId: string, deps: Dependencies): Promise<void> {
  const { decision } = find(state.decisions, (entry) => entry.decision.id === decisionId, decisionId);
  const spec = specOf(state, decision.spec);
  deps.log(`Arquitecto: convierte ${decisionId} en contratos y reglas`);
  const contracts = await withWorkspace(deps, async (workspace) => {
    const cwd = await workspace.open(await deps.repository.head());
    const folders = deps.config.contracts;
    let failure = decision.correction;
    let commit: string | null = null;
    for (let attempt = 1; attempt <= deps.config.limits.attempts; attempt++) {
      const { summary } = await deps.agents.ask('contracts', { decision, spec, failure, folders }, cwd, () => outsideProblem(workspace, cwd, folders));
      const files = await workspace.changed(cwd);
      if (files.length > 0) commit = await workspace.commit(cwd, `feat(${decisionId}): contratos y reglas`);
      const found = commit === null ? null : await runGates(cwd, deps, { acceptance: false });
      if (found === null) return { summary, commit };
      failure = failureText({ ...found, commit: '' });
    }
    throw new Error(`Los contratos de ${decisionId} no pasan los controles. ${failure ?? ''}`);
  });
  if (contracts.commit !== null) await deps.repository.publish(decisionId, contracts.commit);
  await deps.store.saveDecision({ ...decision, contracts });
}

export async function createTickets(state: State, specId: string, requirements: readonly string[], deps: Dependencies): Promise<void> {
  const spec = specOf(state, specId);
  const decisions = decisionsOf(state, specId);
  const profiles = Object.keys(deps.config.profiles);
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
  for (const [index, ticket] of tickets.entries()) {
    const problem = ticketProblem(ticket, spec, deps) ?? orderProblem(ticket.after, index) ?? riskProblem(ticket, allowed, deps);
    if (problem !== null) return `Ticket ${index + 1}: ${problem}`;
    const unknown = ticket.decisions.filter((id) => !input.decisions.some((decision) => decision.id === id));
    if (unknown.length > 0) return `Ticket ${index + 1}: no existe la decisión ${unknown.join(', ')}`;
  }
  return null;
}

const orderProblem = (after: readonly number[], index: number): string | null =>
  after.some((position) => position > index) ? '`after` solo puede nombrar tickets anteriores' : null;

/** Una especificación de riesgo bajo no pasa por aprobación, así que no puede esconder un ticket más riesgoso. */
const riskProblem = (ticket: Pick<Ticket, 'files' | 'risk'>, allowed: Risk, { config }: Dependencies): string | null =>
  allowed === 'low' && realRisk(ticket, config.risk) !== 'low' ? 'tiene más riesgo que la especificación' : null;

function ticketProblem(ticket: Pick<Ticket, 'files' | 'profiles' | 'requirements' | 'criteria'> & Partial<Pick<Ticket, 'newScreen'>>, spec: Spec, { config }: Dependencies): string | null {
  const unknown = ticket.profiles.filter((profile) => !(profile in config.profiles));
  if (unknown.length > 0) return `no existe el perfil ${unknown.join(', ')}`;
  if (ticket.newScreen != null && !ticket.profiles.includes('frontend')) return '`newScreen` solo va en un ticket que construye el perfil frontend';
  if (new Set(ticket.profiles).size !== ticket.profiles.length) return 'repite un perfil';
  const invented = ticket.requirements.filter((id) => !spec.requirements.some((requirement) => requirement.id === id));
  if (invented.length > 0) return `no existe el requisito ${invented.join(', ')}`;
  const outside = ticket.files.filter((path) => ticket.profiles.every((profile) => filesOutside([path], builderPaths(config, profile)).length > 0));
  return outside.length === 0 ? criteriaProblem(ticket) : `sus constructores no pueden editar ${outside.join(', ')}`;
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
  const input = { ticket, spec, decisions: decisionsOf(state, spec.id), reason: run.reason, failures: run.failures.slice(-3) };
  const revision = await inProject(deps, (cwd) => deps.agents.ask('replan', input, cwd, (output) => ticketProblem(output.ticket, spec, deps)));
  return { revised: { ...ticket, ...revision.ticket, requirements: ticket.requirements }, question: revision.question };
}
