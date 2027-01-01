import { architectureQuestion } from '../core/architecture.ts';
import type { Decision } from '../core/artifacts.ts';
import { standing, standingText } from '../core/foundation.ts';
import { optionsText } from '../core/options.ts';
import { EMPTY, PROJECT, qualitiesProblem, SKIP } from '../core/qualities.ts';
import type { State } from '../core/state.ts';
import type { Answer } from './decide.ts';
import { withWorkspace } from './gates.ts';
import { correctTicket, propose } from './planning.ts';
import type { Dependencies } from './ports.ts';

const unbuilt = ({ tickets }: State): State['tickets'] => tickets.filter(({ merged }) => !merged);
const worksOf = (state: State): string[] => [
  ...state.specs.map(({ spec }) => `${spec.id}: ${spec.title}. ${spec.goal.slice(0, 400)}`),
  ...unbuilt(state).map(({ ticket }) => `${ticket.id}, por construir: ${ticket.title}`),
];

/** Primero qué debe cumplir el producto: comparar sin eso es escoger por gusto. */
export async function proposeQualities(state: State, deps: Dependencies): Promise<void> {
  deps.log('Arquitecto: propone lo que el producto debe cumplir');
  const architecture = state.architecture ?? EMPTY;
  const input = {
    charter: await deps.store.charter('qualities'), stack: await deps.store.stack(), works: worksOf(state),
    standing: standing(state, null).map(standingText), previous: architecture.qualities, correction: architecture.reason,
  };
  const draft = await withWorkspace(deps, async (workspace) =>
    deps.agents.ask('qualities', input, await workspace.open(await deps.repository.head()), qualitiesProblem));
  await deps.store.saveArchitecture({ ...architecture, ...draft, status: 'propuesta' });
}

export async function reviewQualities({ architecture }: State, _: string, answer: Answer, { store }: Dependencies): Promise<void> {
  if (architecture === null) throw new Error('No hay atributos para revisar.');
  if (!answer.accept) return store.saveArchitecture({ ...architecture, status: 'pedida', reason: answer.correction });
  return store.saveArchitecture({ ...architecture, status: answer.choice?.startsWith(SKIP) === true ? 'no hace falta' : 'aprobada' });
}

/** El investigador trae estudios, normas y casos; el arquitecto compara contra lo que aprobó la persona; ella escoge. */
export async function compareArchitecture(state: State, deps: Dependencies): Promise<void> {
  const { architecture } = state;
  if (architecture === null) throw new Error('Faltan los atributos de calidad.');
  const { qualities, reason } = architecture;
  const question = architectureQuestion(state.specs.map(({ spec }) => spec.title));
  const works = [...worksOf(state), ...(reason === null ? [] : [`La persona pidió: ${reason}`])];
  const proposed = await propose(state, { spec: null, qualities, works }, question, deps);
  const id = await deps.store.nextId('D');
  await deps.store.saveDecision({ id, spec: PROJECT, question, ...proposed, qualities, choice: null, contracts: null, correction: null });
  await deps.store.saveArchitecture({ ...architecture, status: 'comparada', decision: id });
}

/** Queda escrita para leerla después, y lo planeado que la contradice vuelve al planificador. */
export async function settleArchitecture(state: State, decision: Decision, deps: Dependencies): Promise<void> {
  const { id, choice, proposal } = decision;
  await deps.store.saveArchitectureText(`# Arquitectura del proyecto\n\n**Se escogió:** ${choice ?? ''}\n\n${optionsText(decision)}\n`);
  const chosen = (proposal?.options ?? []).find(({ name }) => choice?.startsWith(name) === true);
  const changes = chosen !== undefined && 'changes' in chosen ? (chosen.changes ?? []) : [];
  for (const { ticket, why } of changes) await correctTicket(state, ticket, `La arquitectura que se escogió en ${id} cambia este ticket: ${why}`, deps);
}

/** La persona quiere verla o cambiarla, también en un proyecto que ya tiene código. */
export async function reviewArchitecture(reason: string | null, { store, config }: Dependencies): Promise<void> {
  const { architecture } = await store.state(config);
  await store.saveArchitecture({ ...(architecture ?? EMPTY), status: 'pedida', reason });
}
