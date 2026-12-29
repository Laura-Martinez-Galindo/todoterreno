import { z } from 'zod';
import { text } from './fields.ts';

export const lessonDraftSchema = z.strictObject({
  title: text(120),
  explanation: text(600),
  /** false si ninguna prueba ni regla podría detectarlo. */
  automatable: z.boolean(),
});
export const lessonSchema = z.strictObject({
  id: z.string().regex(/^L\d{3,}$/),
  ticket: z.string(),
  failure: z.int().min(0),
  title: z.string(),
  explanation: z.string(),
  commit: z.string().nullable(),
  discarded: z.string().nullable(),
  /** Otros trabajos correctos donde no molesta, y otros fallos parecidos que también detecta. */
  evidence: z.strictObject({ quietOn: z.int(), alsoDetects: z.int(), similar: z.int() }).nullable(),
  createdAfter: z.int().min(0),
});
export type Lesson = z.infer<typeof lessonSchema>;
