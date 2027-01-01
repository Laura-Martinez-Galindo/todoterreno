import type { Decision } from './artifacts.ts';
import { PROJECT } from './qualities.ts';
import { forAgent, forPerson, type Pending, type State } from './state.ts';

const ARCHITECTURE = 'A001';

type Known = Pick<State, 'architecture' | 'specs' | 'tickets' | 'decisions'>;

/** Antes de construir lo primero. En un proyecto que ya tiene código unido, solo si la persona la pide. */
function needsArchitecture({ architecture, specs, tickets }: Known): boolean {
  if (architecture !== null) return architecture.status !== 'no hace falta';
  return specs.some(({ spec }) => spec.bug === undefined) && !tickets.some(({ merged }) => merged);
}

const current = ({ architecture, decisions }: Known): Decision | null =>
  architecture?.status === 'comparada' ? (decisions.find(({ decision }) => decision.id === architecture.decision)?.decision ?? null) : null;

/** La persona todavía no escoge la arquitectura: lo que depende de ella espera. */
export const waitsArchitecture = (state: Known): boolean => needsArchitecture(state) && (current(state)?.choice ?? null) === null;

/** Mientras se revisa, la anterior no vuelve a preguntar nada. */
export const isRetired = (decision: Decision, { architecture }: Pick<State, 'architecture'>): boolean =>
  decision.spec === PROJECT && (decision.id !== architecture?.decision || architecture.status !== 'comparada');

/** Una revisión reemplaza a la anterior: dos arquitecturas a la vez se contradicen. */
export const isOldArchitecture = ({ id, spec }: Decision, { architecture }: Pick<State, 'architecture'>): boolean => spec === PROJECT && id !== architecture?.decision;

/** `settled`: sus reglas ya están en la rama principal, o no las necesita. */
export function missingArchitecture(state: Known, settled: (id: string) => boolean): Pending[] {
  if (!needsArchitecture(state)) return [];
  const decision = current(state);
  if (decision === null) return [beforeChoosing(state.architecture?.status ?? 'pedida')];
  if (decision.choice === null || settled(decision.id) || decision.contracts !== null) return [];
  return [forAgent(`Arquitectura sin contratos: ${decision.id}`, { kind: 'contracts', decision: decision.id })];
}

function beforeChoosing(status: string): Pending {
  if (status === 'pedida') return forAgent('Proponer lo que el producto debe cumplir, para comparar arquitecturas', { kind: 'qualities' });
  if (status === 'propuesta') return forPerson('Aprobar lo que el producto debe cumplir', 'approve-qualities', ARCHITECTURE);
  return forAgent('Investigar y comparar arquitecturas', { kind: 'architecture' });
}

/** Lo que pregunta el programa, para que ningún agente la dé por hecha. */
export const architectureQuestion = (works: readonly string[]): Decision['question'] => ({
  id: 'Q1',
  kind: 'architecture',
  question: '¿Con qué arquitectura se construye el proyecto?',
  context: `Es la forma de todo el sistema: sus partes, dónde vive cada dato, cómo se hablan y dónde corren. Lo que se va a construir: ${works.join('. ')}`.slice(0, 1500),
  why: 'De esto salen el costo, lo que se daña primero y qué tan fácil es crecer. Cambiarla después es lo más caro.',
  suggestion: null,
});
