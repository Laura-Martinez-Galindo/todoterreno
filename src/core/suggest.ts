import { z } from 'zod';
import type { Asked } from './chat.ts';
import type { PersonAction } from './state.ts';

const line = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\r\n]+$/, 'Va en una sola línea');
/** Lo que Claude Code echó de menos. Dos como mucho: más ya no es revisar, es otro plan. */
export const suggestionsSchema = z.array(z.strictObject({ title: line(60), detail: line(300) })).max(2);
export type Suggestion = z.infer<typeof suggestionsSchema>[number];

/** Solo donde una corrección vuelve a los agentes. En lo demás, corregir descarta o detiene. */
const OPEN: ReadonlySet<PersonAction['kind']> = new Set<PersonAction['kind']>(['approve-qualities', 'approve-spec', 'approve-ticket', 'review-contracts', 'review-ticket', 'review-style', 'review-pipeline']);
export const acceptsSuggestions = (kind: PersonAction['kind']): boolean => OPEN.has(kind);

const WHOSE = 'Sugerencia de Claude Code, no de la fábrica.';
const correction = (items: readonly Suggestion[]) => ({ accept: false, correction: `La persona pidió agregar esto: ${items.map(({ title, detail }) => `${title}. ${detail}`).join(' También: ')}` }) as const;

/** Las pone como opciones, con su dueño a la vista. Escoger una nunca aprueba: vuelve como corrección y se pregunta otra vez. */
export function withSuggestions(asked: Asked, items: readonly Suggestion[]): Asked {
  const [accept, ...rest] = asked.question.options;
  if (items.length === 0 || accept === undefined) return asked;
  const added = items.map((item) => ({ label: `Agregar: ${item.title}`, description: `${WHOSE} ${item.detail}`, reply: correction([item]) }));
  // Claude Code muestra cuatro opciones. Con dos sugerencias, «las dos» vale más que «después»: cerrar la pregunta también la deja pendiente.
  const last = items.length === 1 ? [] : [{ label: 'Agregar las dos', description: `${WHOSE} Entran juntas y se corrige una sola vez`, reply: correction(items) }];
  const own = [...added, ...last];
  return {
    ...asked,
    question: { ...asked.question, options: [accept, ...own.map(({ label, description }) => ({ label, description })), ...(items.length === 1 ? rest : [])] },
    replies: { ...asked.replies, ...Object.fromEntries(own.map(({ label, reply }) => [label, reply])) },
  };
}

export const suggestionsText = (items: readonly Suggestion[]): string =>
  items.length === 0 ? '' : `\n\nSugerencias de Claude Code. No son de la fábrica y solo entran si las escoges:\n${items.map(({ title, detail }) => `- ${title}: ${detail}`).join('\n')}`;
