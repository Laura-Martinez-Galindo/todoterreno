import { z } from 'zod';
import { text } from './fields.ts';
import { type StepName, STEPS } from './handoffs.ts';

/** De qué trata algo que la persona pidió siempre, y qué pasos lo reciben. */
const READERS = {
  pantallas: ['screens', 'critique', 'style'],
  producto: ['spec', 'qualities', 'diagnose', 'tickets', 'replan', 'screens', 'whole'],
  codigo: ['design', 'contracts', 'tests', 'build', 'defend', 'lesson'],
  preguntas: ['spec', 'diagnose', 'design', 'tickets', 'replan', 'screens'],
} as const satisfies Record<string, readonly StepName[]>;

/** Más de esto deja de ser un gusto y empieza a estorbar al código. */
export const MOST = 20;

export const tasteDraftSchema = z.strictObject({ about: z.enum(['pantallas', 'producto', 'codigo', 'preguntas', 'todo']), text: text(300) });
export const tasteSchema = tasteDraftSchema.extend({
  id: z.string().regex(/^[GM]\d{3,}$/),
  /** `ask`: la persona no ha dicho si vale siempre. `everywhere`: quedó en su lista de todos los proyectos. */
  keep: z.enum(['ask', 'here', 'everywhere', 'no']),
});
export type TasteDraft = z.infer<typeof tasteDraftSchema>;
export type Taste = z.infer<typeof tasteSchema>;

const same = (words: string): string => words.trim().toLowerCase().replace(/[\s.]+/g, ' ').trim();
/** Ya se preguntó, aunque haya dicho que no. */
export const isAsked = (draft: TasteDraft, tastes: readonly Taste[]): boolean => tastes.some((taste) => same(taste.text) === same(draft.text));

/** Lo que sigue valiendo: lo de este proyecto y lo de todos. */
export const active = (tastes: readonly Taste[]): Taste[] => tastes.filter(({ id, keep }) => keep === 'here' || (keep === 'everywhere' && id.startsWith('M')));

/** Un investigador sale a internet: no recibe los gustos de nadie. El constructor ve los de pantallas solo si hace una. */
function reads({ about }: Taste, step: StepName, screen: boolean): boolean {
  const { tools, role } = STEPS[step];
  if (tools === 'web' || role === 'evaluator') return false;
  if (about === 'todo') return true;
  const readers: readonly StepName[] = READERS[about];
  return readers.includes(step) || (about === 'pantallas' && step === 'build' && screen);
}

/** null si no hay nada para ese paso. */
export function tastesText(tastes: readonly Taste[], step: StepName, input: object): string | null {
  const screen = 'style' in input && input.style !== null;
  const own = active(tastes).filter((taste) => reads(taste, step, screen));
  if (own.length === 0) return null;
  // Lo de este proyecto va al final porque manda sobre lo general.
  const ordered = [...own].sort((a, b) => b.id.charCodeAt(0) - a.id.charCodeAt(0));
  return `## Lo que la persona ya pidió siempre\nSon sus palabras. Cúmplelo en lo que hagas en este paso; no agrega trabajo nuevo. Si choca con lo que pide ahora, manda lo de ahora. Si dos se contradicen, manda la de más abajo.\n${ordered.map(({ text: words }) => `- ${words}`).join('\n')}`;
}

/** «todos» y «aquí» guardan sus palabras como están. Cualquier otra cosa las reemplaza en este proyecto. */
export function keptTaste(taste: Taste, choice: string): Taste {
  const [, scope, more = ''] = /^(todos|aquí)(?:\. (.+))?$/s.exec(choice) ?? [];
  if (scope === undefined) return { ...taste, text: choice, keep: 'here' };
  return { ...taste, text: more === '' ? taste.text : `${taste.text}. ${more}`, keep: scope === 'todos' ? 'everywhere' : 'here' };
}

export const tasteText = ({ about, text: words }: Taste): string =>
  `«${words}»\n\nSi vale siempre, lo reciben los agentes que trabajan en esto (${about}) cada vez, y no tienes que repetirlo.`;

export const tastesList = (tastes: readonly Taste[]): string => {
  const lines = active(tastes).map(({ id, about, text: words }) => `${id} · ${about} · ${id.startsWith('M') ? 'todos tus proyectos' : 'este proyecto'}: ${words}`);
  return lines.length === 0 ? 'Todavía no hay correcciones ni gustos guardados.' : `${lines.join('\n')}\n\nPara quitar uno: factory olvidar ${active(tastes)[0]?.id ?? ''}`;
};
