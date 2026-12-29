import type { Decision, Failure, Lesson, Run, Spec, Ticket } from './artifacts.ts';
import type { Config } from './config.ts';
import type { Signal } from './evals.ts';
import type { Note } from './inbox.ts';
import { realRisk } from './policy.ts';
import type { Screens } from './screens.ts';

/** Foto del proyecto. `merged` se calcula con Git: nadie tiene que anotarlo. */
export interface State {
  readonly config: Config;
  readonly specs: readonly { readonly spec: Spec; readonly approved: boolean }[];
  readonly decisions: readonly { readonly decision: Decision; readonly merged: boolean }[];
  readonly tickets: readonly TicketState[];
  readonly screens: readonly Screens[];
  readonly lessons: readonly { readonly lesson: Lesson; readonly merged: boolean }[];
  readonly signals: readonly Signal[];
  /** Trabajo que alguien dejó para planear después. */
  readonly notes: readonly Note[];
}
export interface TicketState {
  readonly ticket: Ticket;
  readonly approved: boolean;
  readonly run: Run | null;
  readonly merged: boolean;
}

export type AgentAction =
  | { readonly kind: 'options'; readonly spec: string; readonly question: string }
  | { readonly kind: 'integrate'; readonly spec: string }
  | { readonly kind: 'contracts'; readonly decision: string }
  | { readonly kind: 'tickets'; readonly spec: string; readonly requirements: readonly string[] }
  | { readonly kind: 'replan'; readonly ticket: string }
  | { readonly kind: 'screens'; readonly ticket: string }
  | { readonly kind: 'run'; readonly ticket: string }
  | { readonly kind: 'lesson'; readonly ticket: string; readonly failure: number };
export type PersonAction = {
  readonly kind: 'choose' | 'review-contracts' | 'approve-spec' | 'approve-ticket' | 'choose-screen' | 'review-ticket' | 'review-lesson' | 'plan-note';
  readonly id: string;
};
interface Pending<A = AgentAction | PersonAction> {
  readonly who: 'agente' | 'persona';
  readonly text: string;
  readonly action: A;
}
export interface Missing {
  readonly agent: readonly Pending<AgentAction>[];
  readonly person: readonly Pending<PersonAction>[];
  /** Avisos que no detienen nada. */
  readonly notices: readonly string[];
}

const LESSON_REVIEW_AFTER = 15;
const forAgent = (text: string, action: AgentAction): Pending<AgentAction> => ({ who: 'agente', text, action });
const forPerson = (text: string, kind: PersonAction['kind'], id: string): Pending<PersonAction> => ({ who: 'persona', text, action: { kind, id } });

/** Lista todo lo que falta. Es una función pura: el mismo proyecto produce siempre la misma lista. */
export function findMissing(state: State): Missing {
  const items = [
    ...state.decisions.flatMap((entry) => missingInDecision(entry)),
    ...state.specs.flatMap((entry) => missingInSpec(entry, state)),
    ...state.tickets.flatMap((entry) => missingInTicket(entry, state)),
    ...missingLessons(state),
    // Va al final: primero se termina lo empezado.
    ...state.notes.filter(({ status }) => status === 'open').map(({ id, title }) => forPerson(`Decidir si se planea: ${title}`, 'plan-note', id)),
  ];
  return {
    agent: items.filter((item): item is Pending<AgentAction> => item.who === 'agente'),
    person: items.filter((item): item is Pending<PersonAction> => item.who === 'persona'),
    notices: notices(state),
  };
}

const isSettled = ({ decision, merged }: State['decisions'][number], config: Config): boolean =>
  decision.choice !== null &&
  (decision.question.kind !== 'architecture' ||
    config.contracts.length === 0 ||
    (decision.contracts !== null && (decision.contracts.commit === null || merged)));

function missingInDecision({ decision, merged }: State['decisions'][number]): Pending[] {
  if (decision.choice === null) return [forPerson(`Elegir: ${decision.question.question}`, 'choose', decision.id)];
  if (decision.contracts?.commit != null && !merged) {
    return [forPerson(`Revisar los contratos de ${decision.id}`, 'review-contracts', decision.id)];
  }
  return [];
}

function missingInSpec({ spec, approved }: State['specs'][number], state: State): Pending[] {
  const own = state.decisions.filter(({ decision }) => decision.spec === spec.id);
  const unasked = spec.questions.filter(({ id }) => !own.some(({ decision }) => decision.question.id === id));
  if (unasked.length > 0) {
    return unasked.map((q) => forAgent(`Pregunta sin opciones: ${q.question}`, { kind: 'options', spec: spec.id, question: q.id }));
  }
  const open = own.filter((entry) => !isSettled(entry, state.config));
  if (open.length > 0) {
    return open
      .filter(({ decision }) => decision.choice !== null && decision.contracts === null)
      .map(({ decision }) => forAgent(`Decisión sin contratos: ${decision.id}`, { kind: 'contracts', decision: decision.id }));
  }
  const tickets = state.tickets.filter(({ ticket }) => ticket.spec === spec.id);
  if (!approved && tickets.length === 0) {
    const pending = own.filter(({ decision }) => !spec.integrated.includes(decision.id));
    if (pending.length > 0) return [forAgent(`Respuestas sin llevar a la especificación: ${pending.length}`, { kind: 'integrate', spec: spec.id })];
  }
  return missingAfterAnswers({ spec, approved }, tickets, state.config);
}

function missingAfterAnswers({ spec, approved }: State['specs'][number], tickets: readonly TicketState[], config: Config): Pending[] {
  if (!approved && realRisk(spec, config.risk) !== 'low') {
    return [forPerson(`Aprobar la especificación: ${spec.title}`, 'approve-spec', spec.id)];
  }
  const covered = new Set(tickets.flatMap(({ ticket }) => ticket.requirements));
  const requirements = spec.requirements.map(({ id }) => id).filter((id) => !covered.has(id));
  if (requirements.length === 0) return [];
  return [forAgent(`Requisitos sin ticket: ${requirements.join(', ')}`, { kind: 'tickets', spec: spec.id, requirements })];
}

function missingInTicket(entry: TicketState, state: State): Pending[] {
  const { ticket, approved, run, merged } = entry;
  if (merged) return [];
  if (run !== null && run.status !== 'superseded') return [missingInRun(ticket, run)];
  if (hasOpenDecisions(ticket.spec, state)) return [];
  if (!approved) return [forPerson(`Aprobar el ticket: ${ticket.title}`, 'approve-ticket', ticket.id)];
  const screen = missingScreen(ticket, state);
  if (screen !== null) return [screen];
  return canStart(ticket, state) ? [forAgent(`Construir ${ticket.id}: ${ticket.title}`, { kind: 'run', ticket: ticket.id })] : [];
}

/** Antes de escribir pruebas o código, la persona escoge cómo se ve. */
function missingScreen({ id, title, newScreen }: Ticket, { screens }: State): Pending | null {
  if (newScreen === null) return null;
  const proposed = screens.find((entry) => entry.id === id);
  if (proposed === undefined || proposed.correction !== null) return forAgent(`Proponer pantallas para ${id}: ${title}`, { kind: 'screens', ticket: id });
  return proposed.choice === null ? forPerson(`Escoger la pantalla: ${title}`, 'choose-screen', id) : null;
}

const missingInRun = ({ id, title }: Ticket, run: Run): Pending =>
  run.status === 'ready'
    ? forPerson(`Revisar el cambio: ${title}`, 'review-ticket', id)
    : forAgent(`${id} se detuvo: ${firstLine(run.reason)}`, { kind: 'replan', ticket: id });

const canStart = ({ after }: Ticket, state: State): boolean =>
  openReviews(state) < state.config.limits.openReviews &&
  after.every((id) => state.tickets.some((other) => other.ticket.id === id && other.merged));

function hasOpenDecisions(specId: string, state: State): boolean {
  const spec = state.specs.find((entry) => entry.spec.id === specId)?.spec;
  const settled = state.decisions
    .filter((entry) => entry.decision.spec === specId && isSettled(entry, state.config))
    .map(({ decision }) => decision.question.id);
  return spec === undefined || spec.questions.some(({ id }) => !settled.includes(id));
}

const openReviews = (state: State): number => state.tickets.filter(({ run, merged }) => run?.status === 'ready' && !merged).length;

/** Lo que atrapó un control ya tiene quién lo vigile. Se aprende de lo que solo vieron QA o una persona. */
export const escaped = ({ source }: Failure): boolean => ['QA', 'equipo rojo', 'persona'].includes(source);

function missingLessons({ tickets, lessons }: State): Pending[] {
  const unlearned = tickets
    .filter(({ merged }) => merged)
    .flatMap(({ ticket, run }) =>
      (run?.failures ?? []).flatMap((failure, index) =>
        escaped(failure) && !lessons.some(({ lesson }) => lesson.ticket === ticket.id && lesson.failure === index)
          ? [forAgent(`Fallo de ${ticket.id} sin prueba que lo evite`, { kind: 'lesson', ticket: ticket.id, failure: index })]
          : [],
      ),
    );
  const toReview = lessons
    .filter(({ lesson, merged }) => lesson.commit !== null && lesson.discarded === null && !merged)
    .map(({ lesson }) => forPerson(`Revisar lo aprendido: ${lesson.title}`, 'review-lesson', lesson.id));
  return [...unlearned, ...toReview];
}

/** Controles que fallaron en más de un ticket. El planificador los recibe para prevenirlos. */
export function repeatedFailures(tickets: readonly TicketState[]): string[] {
  const seen = new Map<string, Set<string>>();
  for (const { ticket, run } of tickets) {
    for (const { source } of run?.failures ?? []) seen.set(source, (seen.get(source) ?? new Set()).add(ticket.id));
  }
  return [...seen].filter(([, ids]) => ids.size > 1).map(([source, ids]) => `«${source}» falló en ${[...ids].join(', ')}`);
}

function notices(state: State): string[] {
  const { tickets, lessons, config, signals } = state;
  const corrected = signals.filter(({ result }) => result === null).length;
  const merged = tickets.filter((entry) => entry.merged).length;
  const fired = tickets.flatMap(({ run }) => run?.failures ?? []).map(({ detail }) => detail);
  const idle = lessons.filter(
    ({ lesson, merged: active }) => active && merged - lesson.createdAfter >= LESSON_REVIEW_AFTER && !fired.some((detail) => detail.includes(lesson.id)),
  );
  return [
    ...repeatedFailures(tickets).map((text) => `Error repetido: ${text}`),
    ...idle.map(({ lesson }) => `${lesson.id} no se ha disparado en ${LESSON_REVIEW_AFTER} cambios. Considera borrarla: ${lesson.title}`),
    ...(corrected > 0 ? [`Corregiste a un agente ${corrected} vez(es). Para que aprenda de eso: npm run factory -- mejorar planificador`] : []),
    ...(openReviews(state) >= config.limits.openReviews ? ['Hay demasiados cambios esperando tu revisión. No se construye otro hasta que revises.'] : []),
  ];
}

const firstLine = (text: string): string => text.split('\n')[0] ?? '';
