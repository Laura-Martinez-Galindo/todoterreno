import type { Decision, Run, Spec, Ticket } from './artifacts.ts';
import type { Config } from './config.ts';
import type { Signal } from './evals.ts';
import type { Note } from './inbox.ts';
import type { Lesson } from './lessons.ts';
import type { Pipeline, Release } from './release.ts';
import type { Screens } from './screens.ts';
import type { Style } from './style.ts';
import type { Restyle } from './looks.ts';
import type { Taste } from './tastes.ts';
import type { Whole } from './whole.ts';
import type { Architecture } from './qualities.ts';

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
  /** `missing`: el proyecto pide un estilo y todavía no lo tiene. `draft`: la propuesta que espera a la persona. `restyle`: pidió cambiarlo. */
  readonly style: { readonly missing: boolean; readonly draft: Style | null; readonly restyle: Restyle | null };
  /** Controles que GitHub no corre en los pull requests, y la propuesta para que los corra. */
  readonly pipeline: { readonly missing: readonly string[]; readonly draft: Pipeline | null };
  readonly releases: readonly Release[];
  readonly wholes: readonly Whole[];
  readonly tastes: readonly Taste[];
  /** null: nadie la ha pedido todavía. */
  readonly architecture: Architecture | null;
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
  | { readonly kind: 'whole'; readonly spec: string }
  | { readonly kind: 'replan'; readonly ticket: string }
  | { readonly kind: 'style'; readonly ticket: string }
  | { readonly kind: 'pipeline' | 'qualities' | 'architecture' }
  | { readonly kind: 'screens'; readonly ticket: string }
  | { readonly kind: 'run'; readonly ticket: string }
  | { readonly kind: 'lesson'; readonly ticket: string; readonly failure: number };
export type PersonAction = {
  readonly kind: 'choose' | 'approve-qualities' | 'keep-rule' | 'keep-taste' | 'review-contracts' | 'approve-spec' | 'approve-ticket' | 'choose-screen' | 'review-ticket' | 'review-lesson' | 'plan-note' | 'unstick' | 'review-style' | 'review-pipeline' | 'publish' | 'rollback';
  readonly id: string;
};
export interface Pending<A = AgentAction | PersonAction> {
  readonly who: 'agente' | 'persona';
  readonly text: string;
  readonly action: A;
}

export const forAgent = (text: string, action: AgentAction): Pending<AgentAction> => ({ who: 'agente', text, action });
export const forPerson = (text: string, kind: PersonAction['kind'], id: string): Pending<PersonAction> => ({ who: 'persona', text, action: { kind, id } });
