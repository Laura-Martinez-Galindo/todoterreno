import { hasNoBase } from './foundation.ts';
import { PIPELINE } from './release.ts';
import { forAgent, forPerson, type Pending, type State, type TicketState } from './state.ts';
import { STYLE } from './style.ts';

/** La primera pantalla fija el estilo: se construye cuando la persona ya lo aprobó. */
export const needsStyle = ({ ticket, approved, merged }: TicketState, { style, screens }: State): boolean =>
  (style.missing || style.restyle !== null) && approved && !merged && ticket.newScreen !== null &&
  screens.some(({ id, choice, restyle }) => id === ticket.id && choice !== null && (style.restyle === null || restyle === true));

/** La pantalla de donde sale el estilo: una sola, para no dibujar otras que todavía no saben cómo verse. */
export function styleLeader({ tickets, screens, style }: Pick<State, 'tickets' | 'screens' | 'style'>, ready: (spec: string) => boolean): string | null {
  const waiting = tickets.filter(({ ticket, approved, merged, run }) => approved && !merged && ticket.newScreen !== null && (run === null || run.status === 'superseded') && ready(ticket.spec));
  const begun = waiting.find(({ ticket }) => screens.some(({ id, restyle }) => id === ticket.id && (style.restyle === null || restyle === true)));
  return (begun ?? waiting[0])?.ticket.id ?? null;
}

export function missingStyle(state: State): Pending[] {
  const first = state.tickets.find((entry) => needsStyle(entry, state));
  if (first === undefined) return [];
  const { draft } = state.style;
  return draft === null || draft.correction !== null
    ? [forAgent('Escribir el estilo del proyecto con la pantalla que escogiste', { kind: 'style', ticket: first.ticket.id })]
    : [forPerson('Aprobar el estilo del proyecto', 'review-style', STYLE)];
}

export function missingPipeline({ config, pipeline: { missing, draft } }: State): Pending[] {
  if (missing.length === 0 || hasNoBase(config)) return [];
  return draft === null || draft.correction !== null
    ? [forAgent(`Controles que GitHub todavía no corre: ${missing.length}`, { kind: 'pipeline' })]
    : [forPerson('Revisar los controles de GitHub y la publicación', 'review-pipeline', PIPELINE)];
}

/** Tickets integrados que todavía no llegaron a los usuarios. */
export function unpublished({ tickets, releases }: Pick<State, 'tickets' | 'releases'>): string[] {
  const live = new Set(releases.filter(({ status }) => status === 'live').flatMap((release) => release.tickets));
  return tickets.filter(({ ticket, merged }) => merged && !live.has(ticket.id)).map(({ ticket }) => ticket.id);
}

/** Lo que la persona dejó sin publicar o devolvió no se vuelve a ofrecer solo: espera a que haya algo nuevo. */
export function missingRelease(state: State): Pending[] {
  if (state.config.release?.production == null) return [];
  const last = state.releases.findLast(({ status }) => status !== 'skipped');
  if (last?.status === 'failed') return [forPerson(`La publicación ${last.id} no quedó bien`, 'rollback', last.id)];
  const waiting = unpublished(state);
  const seen = new Set(state.releases.flatMap(({ tickets }) => tickets));
  return waiting.every((id) => seen.has(id)) ? [] : [forPerson(`Publicar para tus usuarios: ${waiting.join(', ')}`, 'publish', `R${String(state.releases.length + 1).padStart(3, '0')}`)];
}
