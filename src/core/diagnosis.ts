import { z } from 'zod';
import { ticketDraftSchema } from './artifacts.ts';
import { file, text } from './fields.ts';

/** El arreglo de un error, de una vez con su ticket. null: no es un arreglo corto y sigue el camino completo. */
export const diagnosisSchema = z.strictObject({
  bug: z.strictObject({
    cause: text(600),
    evidence: z.array(z.strictObject({ fact: text(300), file })).min(1).max(6),
    expected: text(300),
    ticket: ticketDraftSchema.omit({ after: true, decisions: true, newScreen: true, screenKind: true, requirements: true }),
  }).nullable(),
  reason: text(300),
});
