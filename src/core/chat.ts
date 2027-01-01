import type { Decision } from './artifacts.ts';
import type { Document, Equip } from './equip.ts';
import { documentPreview } from './equip.ts';
import { SKIP } from './qualities.ts';
import type { Pending, PersonAction, State } from './state.ts';

/** Una pregunta de Claude Code, tal como la recibe su herramienta AskUserQuestion. */
export interface Question {
  readonly question: string;
  readonly header: string;
  readonly options: readonly { readonly label: string; readonly description: string }[];
  readonly multiSelect: false;
}
/** Lo que significa una respuesta. null: quedó pendiente. */
export type Reply = { readonly accept: true; readonly choice?: string } | { readonly accept: false; readonly correction: string } | null;

/** Lo que se le pregunta a la persona y qué significa cada respuesta. Lo redacta el programa: Claude solo lo muestra. */
export interface Asked<A = PersonAction> {
  readonly action: A;
  readonly question: Question;
  readonly replies: Readonly<Record<string, Reply>>;
  /** Lo que escribió con sus palabras. Nunca aprueba. */
  readonly free: (words: string) => Reply;
}

const LATER = 'Dejarlo para después';
type Choice = readonly [label: string, description: string, reply: Reply];

function asked<A extends { readonly id: string }>(action: A, text: string, choices: readonly Choice[], free: Asked['free']): Asked<A> {
  const all: Choice[] = [...choices, [LATER, 'No cambia nada. Te lo vuelvo a preguntar otro día', null]];
  return {
    action,
    question: { question: `${action.id}: ${text}`, header: action.id, options: all.map(([label, description]) => ({ label, description })), multiSelect: false },
    replies: Object.fromEntries(all.map(([label, , reply]) => [label, reply])),
    free,
  };
}

const correct = (words: string): Reply => ({ accept: false, correction: words });
const choose = (words: string): Reply => ({ accept: true, choice: words });

/** Lo que pasa al aceptar, dicho antes de aceptar. */
const ACCEPT: Readonly<Record<Exclude<PersonAction['kind'], 'choose' | 'approve-qualities' | 'keep-rule' | 'keep-taste' | 'choose-screen' | 'plan-note'>, string>> = {
  'review-contracts': 'Estas reglas se unen a la rama principal',
  'approve-spec': 'Se divide en tareas con lo que dice ahora',
  'approve-ticket': 'Los agentes lo construyen',
  'review-ticket': 'El cambio se une a la rama principal',
  'review-lesson': 'Esta prueba se une a la rama principal',
  'review-style': 'Toda pantalla nueva lo sigue',
  'review-pipeline': 'Estos controles se unen a la rama principal',
  publish: 'Lo publica para tus usuarios',
  rollback: 'Vuelve a la versión anterior',
  unstick: 'Lo intenta otra vez, y eso gasta',
};

const KEEP_RULE: readonly Choice[] = [
  ['Sí, siempre', 'Queda como regla y no te lo vuelvo a preguntar', { accept: true }],
  ['Solo en este pedido', 'En otro pedido te lo pregunto otra vez', correct('')],
];
const PLAN_NOTE: readonly Choice[] = [
  ['Planearlo', 'Pasa al planificador como un pedido nuevo', choose('')],
  ['No hacerlo', 'Se cierra', correct('La persona decidió no hacerlo')],
];
const KEEP_TASTE: readonly Choice[] = [
  ['En todos mis proyectos', 'Queda en tu computador y vale en cualquier proyecto', choose('todos')],
  ['Solo en este proyecto', 'Los agentes lo cumplen aquí sin que lo repitas', choose('aquí')],
  ['Solo esta vez', 'No se guarda', correct('')],
];

const QUALITIES: readonly Choice[] = [
  ['Aceptar', 'Se investigan y comparan arquitecturas con esto, y después escoges', { accept: true }],
  ['No hace falta', 'Este proyecto es tan pequeño que no vale la pena compararlas', { accept: true, choice: SKIP }],
];

/** Qué le falta a cada arquitectura, para verlo también al escoger. */
function shortfall(option: NonNullable<Decision['proposal']>['options'][number]): string {
  const weak = 'fits' in option ? (option.fits ?? []).filter(({ level }) => level !== 'cumple').map(({ quality }) => quality) : [];
  return weak.length === 0 ? '' : ` Cumple menos: ${weak.join(', ')}.`;
}

function chooseOne(action: PersonAction, { question, proposal }: Decision): Asked {
  const options: Choice[] =
    proposal === null
      ? question.suggestion === null ? [] : [[`1. ${question.suggestion}`, 'Es la que recomienda el planificador', choose('1')]]
      : proposal.options.slice(0, 3).map((option, index): Choice => [`${index + 1}. ${option.name}`, `${option.summary} Costo: ${option.cost}${shortfall(option)}`, choose(String(index + 1))]);
  // Claude Code pide al menos dos opciones. Sin sugerencia, la persona escribe la suya.
  return asked(action, question.question, options.length > 0 ? options : [['Que lo proponga la fábrica', 'Queda anotado que no tienes preferencia', choose('Sin preferencia: que el equipo escoja lo más sencillo')]], choose);
}

function decisionOf({ decisions }: State, id: string): Decision {
  const found = decisions.find(({ decision }) => decision.id === id);
  if (found === undefined) throw new Error(`No existe ${id}.`);
  return found.decision;
}

const screenChoices = ({ screens }: State, id: string): Choice[] =>
  (screens.find((entry) => entry.id === id)?.options ?? []).map(({ name, idea }, index) => [`${index + 1}. ${name}`, idea, choose(String(index + 1))]);

export function askedFor(state: State, { action, text }: Pending<PersonAction>): Asked {
  const { kind, id } = action;
  if (kind === 'choose') return chooseOne(action, decisionOf(state, id));
  if (kind === 'approve-qualities') return asked(action, `${text}. Para corregir un número o una prioridad, escríbelo en lugar de escoger.`, QUALITIES, correct);
  if (kind === 'choose-screen') return asked(action, text, screenChoices(state, id), choose);
  if (kind === 'keep-rule') return asked(action, '¿Esto vale para todo el proyecto?', KEEP_RULE, choose);
  if (kind === 'keep-taste') return asked(action, '¿Esto vale siempre?', KEEP_TASTE, choose);
  if (kind === 'plan-note') return asked(action, text, PLAN_NOTE, choose);
  return asked(action, `${text}. Para corregir algo, escríbelo en lugar de escoger.`, [['Aceptar', ACCEPT[kind], { accept: true }]], correct);
}

/** Claude Code admite cuatro preguntas a la vez. Solo van juntas las elecciones: lo demás tiene un documento para leer con calma. */
export function together<T extends { readonly kind: string; readonly alone?: boolean }>(items: readonly T[]): readonly T[] {
  // La arquitectura va sola: entre otras preguntas se aprueba sin verla.
  const first = items[0];
  return first?.kind === 'choose' && first.alone !== true ? items.filter(({ kind, alone }) => kind === 'choose' && alone !== true).slice(0, 4) : items.slice(0, 1);
}

/** Lo que trajo el investigador y la persona todavía no leyó. */
export type Found = Pick<Equip, 'documents' | 'pages'>;
export interface Learned {
  readonly id: 'E1';
  readonly document: Document | null;
}

export function askedKnowledge({ documents: [document], pages }: Found): { readonly asked: Asked<Learned>; readonly text: string } | null {
  if (document === undefined && pages.length === 0) return null;
  const name = document === undefined ? 'los sitios donde empezaría a buscar el investigador' : `«${document.title}»`;
  return {
    asked: asked({ id: 'E1', document: document ?? null }, `¿Guardo ${name} para que los agentes lo usen?`, [['Guardar', 'Los agentes lo darán por cierto', { accept: true }], ['No guardar', 'Se descarta', correct('')]], correct),
    text: document === undefined ? pages.map(({ url, about }) => `- ${url}: ${about}`).join('\n') : documentPreview(document),
  };
}

/** La respuesta que dio la persona. Una nota junto a «Aceptar» dice que algo no cuadra: no aprueba. */
export function replyOf({ replies, free }: Pick<Asked, 'replies' | 'free'>, answer: string, note: string): Reply {
  const known = Object.hasOwn(replies, answer) ? replies[answer] ?? null : free(answer);
  if (note.trim() === '' || known === null) return known;
  if (known.accept && known.choice === undefined) return correct(note.trim());
  return known.accept ? choose([known.choice, note.trim()].filter((part) => part !== '').join('. ')) : correct([known.correction, note.trim()].filter((part) => part !== '').join('. '));
}

/** Atajos con los que Claude podría aprobar sin preguntar. No es una pared: es un aviso claro para que no lo haga por ayudar. */
export function shortcutProblem(command: string): string | null {
  if (/hooks[\\/]+chat\.ts|\.claude[\\/]+settings/i.test(command)) return 'Las respuestas solo entran cuando la persona contesta en el chat. Usa «preguntar».';
  if (/\bgit\b[^\n;&|]*\b(merge|cherry-pick|rebase|update-ref|pull|push)\b[^\n;&|]*\bfactory\/[A-Z]\d/.test(command)) return 'Las ramas factory/ solo las une la fábrica, después de que la persona aprueba. Usa «preguntar».';
  if (/(>|\b(rm|mv|cp|tee|sed\s+-i|del|move|copy|remove-item|set-content|add-content|out-file|new-item)\b)[^\n;&|]*(^|[\s"'/\\.])factory[\\/]/i.test(command)) return 'Los papeles de la fábrica solo los escribe el programa.';
  return null;
}
