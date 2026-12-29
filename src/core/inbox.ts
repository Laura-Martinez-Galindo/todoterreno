import { z } from 'zod';
import { file, text } from './fields.ts';

/** Trabajo que un agente encontró fuera de su ticket. No lo hace: lo deja para que la persona decida. */
export const laterSchema = z
  .array(z.strictObject({ title: text(100), why: text(400), file: file.nullable() }))
  .max(3)
  .default([]);
export type Later = z.infer<typeof laterSchema>[number];

export const noteSchema = z.strictObject({
  id: z.string().regex(/^P\d{3,}$/),
  /** El paso que lo encontró, o `persona`. */
  from: z.string(),
  ticket: z.string().nullable(),
  title: text(100),
  why: z.string().max(2000),
  file: file.nullable(),
  /** null: espera decisión. Si se acepta, `spec` dice en qué especificación quedó. */
  status: z.enum(['open', 'planned', 'discarded']),
  spec: z.string().nullable(),
  /** Por qué se descartó. */
  reason: z.string().nullable(),
});
export type Note = z.infer<typeof noteSchema>;

const words = (title: string): Set<string> =>
  new Set(title.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 3));

/** Dos agentes cuentan lo mismo con otras palabras. También se compara con lo descartado: no se pregunta dos veces. */
export function isKnown(item: Pick<Later, 'title' | 'file'>, notes: readonly Pick<Note, 'title' | 'file'>[]): boolean {
  const own = words(item.title);
  return notes.some((note) => {
    const other = words(note.title);
    const shared = [...own].filter((word) => other.has(word)).length;
    const likeness = shared / Math.max(1, Math.min(own.size, other.size));
    return likeness >= (item.file !== null && item.file === note.file ? 0.5 : 0.8);
  });
}

/** Lo que recibe el planificador cuando la persona acepta. */
export const requestOf = ({ title, why, file: path }: Note, change: string): string =>
  [title, why, ...(path === null ? [] : [`Se vio en ${path}.`]), ...(change === '' ? [] : [`La persona agregó: ${change}`])].join('\n\n');

export const noteText = ({ from, ticket, title, why, file: path }: Note): string =>
  [title, why, `Lo encontró: ${from}${ticket === null ? '' : ` mientras trabajaba en ${ticket}`}${path === null ? '' : `, en ${path}`}`, 'Si lo aceptas, el planificador escribe su especificación y te hace preguntas. Todavía no se construye nada.'].join('\n\n');
