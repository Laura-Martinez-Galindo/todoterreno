import type { Failure, Run, Ticket } from './artifacts.ts';
import type { Config } from './config.ts';
import { isRetired, missingArchitecture, waitsArchitecture } from './architecture.ts';
import { couldBeRule, hasNoBase, NO_BASE } from './foundation.ts';
import { missingPipeline, missingRelease, missingStyle, needsStyle, styleLeader } from './outside.ts';
import { realRisk } from './policy.ts';
import { type AgentAction, forAgent, forPerson, type Pending, type PersonAction, type State, type TicketState } from './state.ts';
import { missingWhole } from './whole.ts';

export interface Missing {
  readonly agent: readonly Pending<AgentAction>[];
  readonly person: readonly Pending<PersonAction>[];
  /** Avisos que no detienen nada. */
  readonly notices: readonly string[];
}

const LESSON_REVIEW_AFTER = 15;

/** Lista todo lo que falta. Es una función pura: el mismo proyecto produce siempre la misma lista. */
export function findMissing(state: State): Missing {
  const items = [
    ...state.tastes.filter(({ keep }) => keep === 'ask').map(({ id, text }) => forPerson(`Decidir si vale siempre: ${text}`, 'keep-taste', id)),
    ...missingArchitecture(state, (id) => state.decisions.some((entry) => entry.decision.id === id && isSettled(entry, state.config))),
    ...state.decisions.filter(({ decision }) => !isRetired(decision, state)).flatMap((entry) => missingInDecision(entry)),
    ...state.specs.flatMap((entry) => missingInSpec(entry, state)),
    ...missingStyle(state),
    ...state.tickets.flatMap((entry) => missingInTicket(entry, state)),
    ...missingWhole(state),
    ...missingPipeline(state),
    ...missingRelease(state),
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
    hasNoBase(config) ||
    (decision.contracts !== null && (decision.contracts.commit === null || merged)));

function missingInDecision({ decision, merged }: State['decisions'][number]): Pending[] {
  if (decision.choice === null) return [forPerson(`Elegir: ${decision.question.question}`, 'choose', decision.id)];
  if (decision.contracts?.commit != null && !merged) {
    return [forPerson(`Revisar los contratos de ${decision.id}`, 'review-contracts', decision.id)];
  }
  return couldBeRule(decision) ? [forPerson(`Decidir si es una regla del proyecto: ${decision.question.question}`, 'keep-rule', decision.id)] : [];
}

function missingInSpec({ spec, approved }: State['specs'][number], state: State): Pending[] {
  const own = state.decisions.filter(({ decision }) => decision.spec === spec.id);
  const unasked = spec.questions.filter(({ id }) => !own.some(({ decision }) => decision.question.id === id));
  const waits = waitsArchitecture(state) && spec.bug === undefined;
  if (unasked.length > 0) {
    // Los repositorios y las tecnologías se escogen para una arquitectura, no al revés.
    return unasked.filter(({ kind }) => !waits || kind === 'business' || kind === 'person').map((q) => forAgent(`Pregunta sin opciones: ${q.question}`, { kind: 'options', spec: spec.id, question: q.id }));
  }
  if (waits) return [];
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
  if (!approved && spec.bug === undefined && realRisk(spec, config.risk) !== 'low') {
    return [forPerson(`Aprobar la especificación: ${spec.title}`, 'approve-spec', spec.id)];
  }
  if (hasNoBase(config)) return [];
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
  return approved ? missingBeforeBuild(entry, state) : [forPerson(`Aprobar el ticket: ${ticket.title}`, 'approve-ticket', ticket.id)];
}

function missingBeforeBuild(entry: TicketState, state: State): Pending[] {
  const { ticket } = entry;
  const screen = missingScreen(ticket, state);
  if (screen !== null) return screen;
  const waits = ticket.newScreen !== null && state.style.restyle !== null;
  return !waits && hasArchitecture(state) && !needsStyle(entry, state) && canStart(ticket, state) ? [forAgent(`Construir ${ticket.id}: ${ticket.title}`, { kind: 'run', ticket: ticket.id })] : [];
}

/** Escogida y con sus reglas ya unidas. Las pantallas no la esperan. */
const hasArchitecture = (state: State): boolean =>
  !waitsArchitecture(state) && (state.architecture?.status !== 'comparada' || state.decisions.some((entry) => entry.decision.id === state.architecture?.decision && isSettled(entry, state.config)));

/** Mientras se escoge el estilo solo se dibuja una pantalla: las demás todavía no saben cómo verse. */
const canDraw = (id: string, state: State): boolean =>
  (!state.style.missing && state.style.restyle === null) || styleLeader(state, (spec) => !hasOpenDecisions(spec, state)) === id;

/** Dibujada con el estilo que la persona ya no quiere. Solo se repite la que escoge el nuevo. */
const isOld = (screens: State['screens'][number], state: State): boolean => state.style.restyle !== null && screens.restyle !== true && canDraw(screens.id, state);

/** Antes de escribir pruebas o código, la persona escoge cómo se ve. */
function missingScreen({ id, title, newScreen }: Ticket, state: State): Pending[] | null {
  if (newScreen === null) return null;
  const proposed = state.screens.find((entry) => entry.id === id);
  if (proposed === undefined || proposed.correction !== null || isOld(proposed, state)) return canDraw(id, state) ? [forAgent(`Proponer pantallas para ${id}: ${title}`, { kind: 'screens', ticket: id })] : [];
  return proposed.choice === null ? [forPerson(`Escoger la pantalla: ${title}`, 'choose-screen', id)] : null;
}

const missingInRun = ({ id, title }: Ticket, run: Run): Pending =>
  run.status === 'ready'
    ? forPerson(`Revisar el cambio: ${title}`, 'review-ticket', id)
    : run.status === 'cut'
      ? forAgent(`Continuar ${id}, que se cortó: ${firstLine(run.reason)}`, { kind: 'run', ticket: id })
    : run.stuck
      ? forPerson(`${id} se detuvo ${run.round} veces: ${firstLine(run.reason)}`, 'unstick', id)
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
    ...(hasNoBase(config) ? [NO_BASE] : []),
    ...repeatedFailures(tickets).map((text) => `Error repetido: ${text}`),
    ...idle.map(({ lesson }) => `${lesson.id} no se ha disparado en ${LESSON_REVIEW_AFTER} cambios. Considera borrarla: ${lesson.title}`),
    ...(corrected > 0 ? [`Corregiste a un agente ${corrected} vez(es). Para que aprenda de eso: factory mejorar planificador`] : []),
    ...(openReviews(state) >= config.limits.openReviews ? ['Hay demasiados cambios esperando tu revisión. No se construye otro hasta que revises.'] : []),
  ];
}

const firstLine = (text: string): string => text.split('\n')[0] ?? '';
